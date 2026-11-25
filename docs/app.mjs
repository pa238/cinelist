import { ui, t, providerName, ratingPercent, officialTmdbNotice } from './site-messages.mjs?v=1.2';
import { genreLabel } from './genres.mjs?v=1.2';

// CINELIST: private media remains encrypted; the public demo is fetched only on request.
// Both library modes are parsed and rendered only in browser memory.
const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => Array.from(document.querySelectorAll(selector));
const icon = (name) => `<svg class="icon" aria-hidden="true"><use href="#i-${name}"></use></svg>`;
const entity = (text) => String(text ?? '').replace(/[&<>"']/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const ratingOrder = ['csfd','imdb','metacritic','rt','rt_audience'];
const ratingProviderSort = (a,b) => {
  const ai=ratingOrder.indexOf(a),bi=ratingOrder.indexOf(b);
  return (ai<0?ratingOrder.length:ai)-(bi<0?ratingOrder.length:bi) || ui.intl.collator.compare(a,b);
};
const allowedArts = new Set(['art-a','art-b','art-c','art-d','art-e','art-f']);
const legacyPosterHeaders = new Map([['tv series', 'seriesItem'], ['feature film', 'featureFilm']]);
const demoTitleLanguages = ['en', 'de', 'fr'];
const MAX_LIBRARY_BYTES = 20*1024*1024;
const state = {type:'all',genre:'all',status:'all',sort:'csfd',query:'',layout:'grid'};
let media = [];
let envelope = null;
let activeLibraryMode = null;
let libraryState = 'idle';
let libraryIntent = 0;
let archiveState = 'idle';
let demoController = null;
let toastTimer = null;
let heroQueue = [];
let heroPosition = 0;
let detailRequest = null;
let detailCounter = 0;
let ratingsController = null;
let ratingsSession = 0;
let databaseLastModified = null;
let databaseStamp = null;
// Online artwork is never merged into the decrypted library or published to Git.
const artworkById=new Map();
const artworkPending=new Set();
let artworkJobs=[], artworkBusy=0, artworkSession=0, artworkController=null;
let cardObserver=null;
const SLIDE_DURATION=4000;
let heroRaf=0,heroElapsed=0,heroTimestamp=0,heroHover=false;
const reducedMotion=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches ?? false;


function safeUrl(value) {
  try { const u = new URL(value); return u.protocol === 'https:' ? u.href : null; }
  catch { return null; }
}
const formatMinutes = value => ui.duration(value, true);
const numberOrDash = value => Number.isFinite(value) ? ui.intl.number.format(value) : '—';
const displayGenre = value => genreLabel(value, ui.language);
const typeLabel = item => t(item.type === 'movie' ? 'movie' : 'seriesItem');

function displayTitle(item) {
  if (!item.localizedTitles || ui.language === 'cs') return item.title;
  return item.localizedTitles[ui.language] || item.localizedTitles.en || item.original || item.title;
}
function secondaryTitle(item, title) {
  if (!item.localizedTitles) return item.original;
  if (!item.original || item.original.localeCompare(title, ui.language, {sensitivity:'accent'}) === 0) return null;
  return item.original;
}
const byName = (a,b) => ui.intl.collator.compare(displayTitle(a),displayTitle(b));

function seriesCounts(item) {
  const seasons = item.seasons == null ? t('unknownSeasons') : t('seasonCount', { count: item.seasons });
  const episodes = item.episodes == null ? t('unknownEpisodes') : t('episodeCount', { count: item.episodes });
  return `${seasons} · ${episodes}`;
}
function ratingFor(item, provider) {
  const r = item.ratings?.[provider];
  return r && Number.isFinite(r.value) ? r : null;
}
// Legacy ČSFD imports sometimes included the HTML "více" expand link.
// Clean the in-memory value immediately, even before users re-encrypt their database.
function cleanOriginal(value) {
  return String(value ?? '').trim().replace(/\s+(?:více|vice)\s*$/i, '').trim();
}
function statusLabel(status) {
  return t({watchlist:'statusWatchlist',download:'statusDownload',watching:'statusWatching',watched:'statusWatched'}[status] ?? 'statusListed');
}
function poster(item, title) {
  const art = allowedArts.has(item.art) ? item.art : 'generic';
  let shape = '';
  if (art === 'art-a') shape = '<div class="shape"></div><div class="poster-deco-num" aria-hidden="true">7</div>';
  if (art === 'art-b') shape = '<div class="shape one"></div><div class="shape two"></div><div class="shape three"></div>';
  if (['art-c','art-d','art-e','art-f'].includes(art)) shape = '<div class="shape one"></div><div class="shape two"></div>';
  const headline = entity(item.localizedTitles ? title : item.posterTitle || title);
  const storedHeader = item.posterHeader.trim();
  const legacyKey = legacyPosterHeaders.get(storedHeader.toLowerCase());
  const defaultKey = item.type === 'series' ? 'seriesItem' : 'featureFilm';
  const top = entity(storedHeader && !legacyKey ? storedHeader : t(legacyKey ?? defaultKey).toLocaleUpperCase(ui.language));
  const live=artworkById.get(item.id)?.poster;
  return `<div class="poster ${art}" data-poster-id="${entity(item.id)}" role="img" aria-label="${entity(t('posterFor', {title}))}"><div class="poster-head">${top}</div>${shape}<div class="poster-title">${headline}</div>${live?`<img class="poster-live" loading="lazy" decoding="async" alt="" src="${entity(live)}">`:''}</div>`;
}
function itemCard(item) {
  const title = displayTitle(item);
  const original = secondaryTitle(item, title);
  const meta = item.type === 'movie' ? formatMinutes(item.duration) : seriesCounts(item);
  const orderedProviders=Object.keys(item.ratings||{}).sort(ratingProviderSort);
  const ratings = orderedProviders.filter(p => ratingFor(item,p)).map((p) => {
    const r = ratingFor(item,p);
    const provider=providerName(p);
    const label = r.sample ? t('demoRating') : t('providerRating',{provider});
    return `<span class="rating ${p === 'csfd' ? 'csfd' : ''}" title="${entity(label)}"><span class="rating-name">${entity(provider)}</span><span class="rating-score">${entity(ratingPercent(r))}${r.sample ? '<span class="rating-demo">*</span>' : ''}</span></span>`;
  }).join('');
  return `<article class="media-card" data-id="${entity(item.id)}" role="button" tabindex="0" aria-label="${entity(t('openDetails', {title}))}">
    <div class="card-main">${poster(item, title)}<div class="card-info"><div class="card-topline"><span class="media-type">${entity(typeLabel(item))}</span><span class="status">${entity(statusLabel(item.status))}</span></div><h3>${entity(title)}</h3>${original === null ? '' : `<div class="card-original">${entity(original)}</div>`}<div class="card-meta"><span>${item.year ?? '—'}</span><span class="sep"></span><span>${entity(meta)}</span></div><div class="card-genres">${item.genres.map(g => `<span>${entity(displayGenre(g))}</span>`).join('')}</div></div></div>
    <div class="card-bottom"><div class="ratings">${ratings || `<span class="rating-name">${entity(t('noRatings'))}</span>`}</div><span class="card-arrow">${icon('arrow')}</span></div>
  </article>`;
}
function normalize(text) { return String(text ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase(); }
function filtered() {
  const q = normalize(state.query.trim());
  const list = media.filter(m =>
    (state.type === 'all' || m.type === state.type) &&
    (state.status === 'all' || m.status === state.status) &&
    (state.genre === 'all' || (state.genre === '90plus' ? (ratingFor(m,'csfd')?.value ?? -1) >= 90 : m.genres.includes(state.genre))) &&
    (!q || normalize(`${m.title} ${m.original} ${m.genres.join(' ')} ${m.genres.map(displayGenre).join(' ')} ${m.year}`).includes(q) ||
      (m.localizedTitles && Object.values(m.localizedTitles).some(title => normalize(title).includes(q))))
  );
  const byRating = (a,b,key) => {
    const av=ratingFor(a,key)?.value,bv=ratingFor(b,key)?.value;
    if(av==null && bv==null)return byName(a,b);
    if(av==null)return 1;
    if(bv==null)return -1;
    return bv-av || byName(a,b);
  };
  list.sort((a,b) => {
    switch (state.sort) {
      case 'name': return byName(a,b);
      case 'year-desc': return (b.year??0)-(a.year??0) || byName(a,b);
      case 'year-asc': return (a.year??Infinity)-(b.year??Infinity) || byName(a,b);
      case 'imdb': return byRating(a,b,'imdb');
      case 'metacritic': return byRating(a,b,'metacritic');
      case 'duration': return (a.duration??Infinity)-(b.duration??Infinity) || byName(a,b);
      default: return byRating(a,b,'csfd');
    }
  });
  return list;
}
function shuffleIds(items) {
  const ids = items.map(item => item.id);
  for (let i=ids.length-1;i>0;i--) {
    const j = Math.floor(Math.random()*(i+1));
    [ids[i],ids[j]] = [ids[j],ids[i]];
  }
  return ids;
}
function renderHero() {
  if (!heroQueue.length) {
    $('#heroTitle').textContent = t('libraryEmpty');
    delete $('#heroFeature').dataset.id;
    $('#heroFeature').setAttribute('aria-label', t('openFeatured'));
    $('#heroPrev').disabled = true;
    $('#heroNext').disabled = true;
    $('#heroFeaturePoster').replaceChildren();
    $('#heroMeta').replaceChildren();
    $('#heroGenres').replaceChildren();
    $('#heroOpen').hidden=true;
    $('#heroPagination').replaceChildren();
    return;
  }
  const item=media.find(m=>m.id===heroQueue[heroPosition]);
  if(!item) return;
  const title=displayTitle(item);
  $('#heroOpen').hidden=false;
  $('#heroTitle').textContent=title;
  $('#heroFeaturePoster').innerHTML=poster(item,title);
  const stat = item.type==='series'
    ? seriesCounts(item)
    : formatMinutes(item.duration);
  $('#heroMeta').textContent=`${typeLabel(item)} · ${item.year??'—'} · ${stat}`;
  $('#heroGenres').innerHTML=(ratingFor(item,'csfd')?`<span class="hero-csfd">ČSFD ${entity(ratingPercent(ratingFor(item,'csfd')))}</span>`:'')
    +(item.genres||[]).slice(0,3).map(g=>`<span>${entity(displayGenre(g))}</span>`).join('');
  $('#heroFeature').dataset.id=item.id;
  $('#heroFeature').setAttribute('aria-label',t('openDetails',{title}));
  $('#heroPagination').innerHTML=heroQueue.map((_,i)=>`<span class="hero-page-dot${i===heroPosition?' active':i<heroPosition?' completed':''}" aria-hidden="true"><span class="hero-dot-fill"></span></span>`).join('');
  showHeroProgress();
  $('#heroPrev').disabled=heroQueue.length<2;
  $('#heroNext').disabled=heroQueue.length<2;
}
function showHeroProgress() {
  const active=$('.hero-page-dot.active .hero-dot-fill');
  if(active)active.style.transform=`scaleX(${Math.min(1,heroElapsed/SLIDE_DURATION)})`;
}
function pauseHero() { heroTimestamp=0; if(heroRaf){cancelAnimationFrame(heroRaf);heroRaf=0;} }
function heroTick(now) {
  heroRaf=0;
  if(document.body.classList.contains('locked')||document.hidden||heroHover||$('#detailDialog').open||reducedMotion){heroTimestamp=0;return;}
  if(heroTimestamp)heroElapsed+=Math.min(now-heroTimestamp,150);
  heroTimestamp=now;
  if(heroElapsed>=SLIDE_DURATION){moveHero(1);return;}
  showHeroProgress();
  heroRaf=requestAnimationFrame(heroTick);
}
function resumeHero(){if(heroRaf || heroQueue.length<2 || reducedMotion || document.hidden || heroHover || $('#detailDialog').open || document.body.classList.contains('locked'))return;heroTimestamp=0;heroRaf=requestAnimationFrame(heroTick);}
function moveHero(step) {
  if(heroQueue.length<2)return;
  heroPosition=(heroPosition+step+heroQueue.length)%heroQueue.length;
  heroElapsed=0;heroTimestamp=0;
  renderHero();
  resumeHero();
}
function initHero() {
  pauseHero();
  // One random run of up to ten titles, replayed in a loop until locking.
  heroQueue=shuffleIds(media).slice(0,10);
  heroPosition=0;heroElapsed=0;
  renderHero();
  prefetchHeroArt();
  resumeHero();
}
function patchPoster(id,url) {
  const targets=$$('[data-poster-id]').filter(el=>el.dataset.posterId===id);
  for(const el of targets){
    if(el.querySelector('img.poster-live'))continue;
    const image=document.createElement('img');
    image.className='poster-live';image.loading='lazy';image.decoding='async';
    image.alt='';image.src=url;
    el.append(image);
  }
}
async function resolveQueuedArtwork(job,session,signal) {
  try {
    const module=await import('./online-details.mjs?v=1.2');
    if(signal.aborted || session!==artworkSession)return;
    const art=await module.resolveArtwork(job.item,signal);
    if(signal.aborted || session!==artworkSession || document.body.classList.contains('locked'))return;
    if(art?.poster){
      artworkById.set(job.item.id,art);
      patchPoster(job.item.id,art.poster);
      // Image requests are cached by the service worker when available.
      const preload=new Image();preload.decoding='async';preload.src=art.poster;
    }
  } catch(error) {
    if(!signal.aborted)console.debug('Artwork unavailable:',job.item.id,error?.message||error);
  } finally {
    if(session===artworkSession) {
      artworkPending.delete(job.item.id);
      artworkBusy=Math.max(0,artworkBusy-1);
      drainArtworkQueue();
    }
  }
}
function drainArtworkQueue(){
  while(artworkBusy<3 && artworkJobs.length && artworkController && !artworkController.signal.aborted){
    const job=artworkJobs.shift();artworkBusy++;
    void resolveQueuedArtwork(job,artworkSession,artworkController.signal);
  }
}
function queueArtwork(item,priority=false) {
  if(!item || artworkById.has(item.id) || artworkPending.has(item.id) || !artworkController || artworkController.signal.aborted)return;
  artworkPending.add(item.id);
  if(priority)artworkJobs.unshift({item});else artworkJobs.push({item});
  drainArtworkQueue();
}
function prefetchHeroArt() {
  for(const id of heroQueue)queueArtwork(media.find(m=>m.id===id),true);
}
function observeCardArt() {
  cardObserver?.disconnect();
  if(!artworkController || artworkController.signal.aborted)return;
  if(!('IntersectionObserver' in window)){
    for(const el of $$('.media-card'))queueArtwork(media.find(m=>m.id===el.dataset.id));
    return;
  }
  cardObserver=new IntersectionObserver(entries=>{
    for(const entry of entries){
      if(!entry.isIntersecting)continue;
      const item=media.find(m=>m.id===entry.target.dataset.id);
      queueArtwork(item);
      cardObserver?.unobserve(entry.target);
    }
  },{rootMargin:'220px 0px',threshold:0});
  $$('.media-card').forEach(el=>cardObserver.observe(el));
}
function resetArtwork() {
  artworkController?.abort();
  artworkController=null;artworkSession++;
  cardObserver?.disconnect();cardObserver=null;
  artworkJobs=[];artworkBusy=0;artworkById.clear();artworkPending.clear();
  // Previous async operations release their workers in their own finally block.
}
function startArtwork() {
  resetArtwork();
  artworkController=new AbortController();
}
function setHeaderNav() {
  if(document.body.classList.contains('locked'))return;
  const library=$('#knihovna');
  const inLibrary=library.getBoundingClientRect().top <= Math.min(270, window.innerHeight * .33);
  const active=inLibrary?state.type:'overview';
  $$('.desktop-nav a').forEach(link=>{
    const selected=active==='overview'?link.getAttribute('href')==='#top':link.dataset.navType===active;
    link.classList.toggle('active',selected);
    if(selected)link.setAttribute('aria-current','page');else link.removeAttribute('aria-current');
  });
}
function setUpdatedStamp(content,mode) {
  const updatedAt = content.updatedAt || content.modifiedAt;
  const encryptedAt = mode === 'private' ? envelope?.encryptedAt : null;
  const raw = updatedAt || encryptedAt || (mode === 'private' ? databaseLastModified : null);
  const date = typeof raw === 'string' ? new Date(raw) : null;
  databaseStamp = date && !Number.isNaN(date.getTime())
    ? { date, key: updatedAt ? 'databaseUpdated' : encryptedAt ? 'databaseEncrypted' : 'databasePublished' }
    : null;
  renderUpdatedStamp();
}
function renderUpdatedStamp() {
  const stamp = $('#dbUpdated');
  if (!databaseStamp) {
    ui.setText(stamp, 'databaseUnknown');
    return;
  }
  delete stamp.dataset.i18n;
  stamp.textContent = t(databaseStamp.key, {date:ui.intl.dateTime.format(databaseStamp.date)});
}
function render() {
  if (document.body.classList.contains('locked')) return;
  const items = filtered();
  const catalogue = $('#catalogue');
  catalogue.classList.toggle('list-mode',state.layout === 'list');
  catalogue.innerHTML = items.length ? items.map(itemCard).join('') : `<div class="empty-state">${icon('search')}<h3>${entity(t('noResults'))}</h3><p>${entity(t('noResultsHint'))}</p><button class="btn btn-outline" id="clearFilters">${entity(t('clearFilters'))}</button></div>`;
  const [before, after] = t('results', {shown:'{shown}',total:media.length}).split('{shown}');
  const shown = document.createElement('strong');
  shown.textContent = ui.intl.number.format(items.length);
  $('#resultCount').replaceChildren(before, shown, after);
  $$('.tab').forEach(b=>{const on=b.dataset.type===state.type;b.classList.toggle('active',on);b.setAttribute('aria-pressed',String(on));});
  $$('.chip').forEach(b=>{const on=b.dataset.chip===state.genre;b.classList.toggle('active',on);b.setAttribute('aria-pressed',String(on));});
  $$('[data-mobile-type]').forEach(b=>b.classList.toggle('active',b.dataset.mobileType===state.type));
  $$('.media-card').forEach(node=>{
    const open=()=>showDetails(node.dataset.id);
    node.addEventListener('click',open);
    node.addEventListener('keydown',(event)=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();open();}});
  });
  if ($('#clearFilters')) $('#clearFilters').addEventListener('click',resetFilters);
  observeCardArt();
  setHeaderNav();
}
function resetFilters() {
  Object.assign(state,{type:'all',genre:'all',status:'all',sort:'csfd',query:''});
  $('#globalSearch').value=''; $('#mobileSearch').value=''; $('#statusFilter').value='all'; $('#sortSelect').value='csfd'; $('#genreSelect').value='all';render();
}
function setType(type) { state.type=type;render();setHeaderNav(); }
function updateMetrics() {
  const movies=media.filter(m=>m.type==='movie');
  const series=media.filter(m=>m.type==='series');
  const positive=value=>Number.isFinite(value) && value>0;
  const decimal=value=>Number.isFinite(value)?ui.intl.decimal.format(value):'—';
  const average=items=>{
    const scores=items.map(item=>ratingFor(item,'csfd')?.value).filter(Number.isFinite);
    return scores.length?ui.intl.decimalPercent.format(scores.reduce((a,b)=>a+b,0)/(scores.length*100)):'—';
  };
  const averagePositive=(items,key)=>{
    const values=items.map(item=>item[key]).filter(positive);
    return values.length?values.reduce((sum,value)=>sum+value,0)/values.length:null;
  };
  const longest=(items,key)=>items.filter(item=>positive(item[key])).sort((a,b)=>b[key]-a[key] || byName(a,b))[0] || null;
  const genresFor=item=>{
    const unique=new Map();
    for(const raw of item.genres||[]){
      const label=String(raw??'').trim();
      const key=label.toLocaleLowerCase('cs-CZ');
      if(label && !unique.has(key))unique.set(key,label);
    }
    return [...unique.values()];
  };
  const years=new Map();
  movies.filter(m=>Number.isSafeInteger(m.year)).forEach(m=>years.set(m.year,(years.get(m.year)||0)+1));
  const popularYear=[...years].sort((a,b)=>b[1]-a[1]||b[0]-a[0])[0];
  const filmTime=movies.filter(m=>positive(m.duration)).reduce((sum,m)=>sum+m.duration,0);
  const episodeCount=series.filter(m=>positive(m.episodes)).reduce((sum,m)=>sum+m.episodes,0);
  const seasonValues=series.map(m=>m.seasons).filter(positive);
  const seasonCount=seasonValues.reduce((sum,value)=>sum+value,0);
  const longestMovie=longest(movies,'duration');
  const longestSeries=longest(series,'episodes');
  const genreCounts=new Map();
  const genreLabels=new Map();
  for(const item of media)for(const genre of genresFor(item)){
    const key=genre.toLocaleLowerCase('cs-CZ');
    genreCounts.set(key,(genreCounts.get(key)||0)+1);
    if(!genreLabels.has(key))genreLabels.set(key,genre);
  }
  const popularGenre=[...genreCounts].sort((a,b)=>b[1]-a[1] || ui.intl.collator.compare(displayGenre(genreLabels.get(a[0])),displayGenre(genreLabels.get(b[0]))))[0];
  const averageGenres=items=>items.length?items.reduce((sum,item)=>sum+genresFor(item).length,0)/items.length:null;
  $('#statMovies').textContent=ui.intl.number.format(movies.length);
  $('#statMovieTime').textContent=formatMinutes(filmTime);
  $('#statMovieYear').textContent=popularYear?String(popularYear[0]):'—';
  $('#statMovieYear').title=popularYear?t('yearTitles',{count:popularYear[1]}):t('yearMissing');
  $('#statMovieRating').textContent=average(movies);
  $('#statSeries').textContent=ui.intl.number.format(series.length);
  $('#statEpisodes').textContent=episodeCount?ui.intl.number.format(episodeCount):'—';
  $('#statSeasons').textContent=seasonValues.length?ui.intl.number.format(seasonCount):'—';
  $('#statSeriesRating').textContent=average(series);
  $('#statAverageEpisodes').textContent=decimal(averagePositive(series,'episodes'));
  const averageRuntime=averagePositive(movies,'duration');
  $('#statAverageMovieRuntime').textContent=averageRuntime===null?'—':formatMinutes(Math.round(averageRuntime));
  $('#statLongestMovie').textContent=longestMovie?formatMinutes(longestMovie.duration):'—';
  $('#statLongestMovieTitle').textContent=(longestMovie && displayTitle(longestMovie)) || '—';
  $('#statLongestSeries').textContent=longestSeries?ui.intl.number.format(longestSeries.episodes):'—';
  $('#statLongestSeriesTitle').textContent=(longestSeries && displayTitle(longestSeries)) || '—';
  $('#statPopularGenre').textContent=popularGenre?displayGenre(genreLabels.get(popularGenre[0])):'—';
  $('#statUniqueGenres').textContent=ui.intl.number.format(genreCounts.size);
  $('#statAverageMovieGenres').textContent=decimal(averageGenres(movies));
  $('#statAverageSeriesGenres').textContent=decimal(averageGenres(series));
  $('#tabAll').textContent=ui.intl.number.format(media.length);
  $('#tabMovies').textContent=ui.intl.number.format(movies.length);
  $('#tabSeries').textContent=ui.intl.number.format(series.length);
  renderGenreFilters(genresFor);
}
function renderGenreFilters(genresFor) {
  const count = new Map();
  media.forEach(m => genresFor(m).forEach(g => count.set(g, (count.get(g) || 0) + 1)));
  const genres = [...count.keys()].sort((a,b) => count.get(b)-count.get(a) || ui.intl.collator.compare(displayGenre(a),displayGenre(b)));
  const choices = genres.slice(0, 5);
  $('#genreChips').innerHTML = `<button class="chip active" data-chip="all" aria-pressed="true">${entity(t('allGenres'))}</button>`
      + choices.map(g => `<button class="chip" data-chip="${entity(g)}" aria-pressed="false">${entity(displayGenre(g))}</button>`).join('')
      + `<button class="chip" data-chip="90plus" aria-pressed="false">${entity(t('minimumCsfd',{rating:ui.intl.percent.format(.9)}))}</button>`;
  const genreSelect = $('#genreSelect');
  genreSelect.innerHTML = `<option value="all">${entity(t('allGenres'))}</option>`
    + genres.map(g=>`<option value="${entity(g)}">${entity(displayGenre(g))}</option>`).join('');
  genreSelect.value = state.genre === '90plus' ? 'all' : state.genre;
}
async function showDetails(id) {
  const item=media.find(m=>m.id===id); if (!item) return;
  pauseHero();
  if(detailRequest) detailRequest.abort();
  detailRequest=new AbortController();
  const requestId=++detailCounter;
  const movie=item.type==='movie';
  const title=displayTitle(item);
  const original=secondaryTitle(item,title);
  const storedRatings=Object.entries(item.ratings||{}).filter(([,rating])=>rating && Number.isFinite(rating.value)).sort((a,b)=>ratingProviderSort(a[0],b[0]));
  const initialRatings=storedRatings.length?`<div class="online-score-list">${storedRatings.map(([provider,rating])=>`<div class="${provider==='csfd'?'csfd':''}"><span>${entity(providerName(provider))}</span><strong>${entity(ratingPercent(rating))}</strong>${rating.sample?`<small>${entity(t('demoRatingShort'))}</small>`:''}</div>`).join('')}</div>`:`<p class="online-empty">${entity(t('noRatings'))}</p>`;
  const links=Object.entries(item.links || {}).map(([p,url]) => ({provider:p,url:safeUrl(url)})).filter(l=>l.url).map(l=>`<a class="btn ${l.provider==='csfd'?'btn-red':'btn-ghost'}" href="${entity(l.url)}" target="_blank" rel="noopener noreferrer">${entity(t('openProvider',{provider:providerName(l.provider)}))} ${icon('external')}</a>`).join('');
  const tmdbNotice = ui.language === 'en' ? '' : `<p lang="en">${entity(officialTmdbNotice)}</p>`;
  $('#detailContent').innerHTML=`<button class="modal-close" id="detailClose" aria-label="${entity(t('closeDetails'))}">${icon('close')}</button>
  <div class="modal-visual" id="detailVisual">${poster(item,title)}<div class="modal-headline"><div class="eyebrow"><span class="dot"></span> ${entity(typeLabel(item))} · ${item.year ?? '—'}</div><h2>${entity(title)}</h2>${original === null ? '' : `<p>${entity(original)}</p>`}</div></div>
  <div class="modal-content"><div class="modal-genres">${item.genres.map(g=>`<span>${entity(displayGenre(g))}</span>`).join('')}</div>
  <div class="online-details" id="onlineDetails"><section class="online-section"><h3 class="online-heading">${entity(t('ratings'))}</h3>${initialRatings}</section></div>
  <div class="subdetails"><div><span>${entity(t('year'))}</span><strong>${item.year ?? '—'}</strong></div><div><span>${entity(t(movie?'runtime':'seasons'))}</span><strong>${movie?formatMinutes(item.duration):numberOrDash(item.seasons)}</strong></div>${movie?'':`<div><span>${entity(t('episodes'))}</span><strong>${numberOrDash(item.episodes)}</strong></div>`}<div><span>${entity(t('status'))}</span><strong>${entity(statusLabel(item.status))}</strong></div></div>
  <div class="modal-actions">${links || `<span class="modal-note">${entity(t('noLinks'))}</span>`}</div>
  ${ratingFor(item,'tmdb')?`<details class="source-details"><summary>${entity(t('ratingSources'))}</summary><p>${entity(t('tmdbSource'))} ${entity(t('tmdbAttribution'))} <a href="https://www.themoviedb.org/" target="_blank" rel="noopener noreferrer">TMDB</a>.</p>${tmdbNotice}</details>`:''}
  </div>`;
  if(!$('#detailDialog').open)$('#detailDialog').showModal();
  $('#detailClose').addEventListener('click',()=>$('#detailDialog').close());
  try {
    const module = await import('./online-details.mjs?v=1.2');
    if(requestId!==detailCounter || detailRequest.signal.aborted)return;
    await module.renderOnlineDetails(item, $('#onlineDetails'), {
      displayTitle:title,
      signal:detailRequest.signal,
      isCurrent:()=>requestId===detailCounter && $('#detailDialog').open && !document.body.classList.contains('locked'),
      onRatings: ratings=>mergeRatings(item,ratings),
      onLocalTitle: (name,year) => media.find(m => m.title.localeCompare(name,'cs',{sensitivity:'base'})===0 && (year==null || m.year===year))
    });
  } catch(error) {
    if(requestId===detailCounter && !detailRequest.signal.aborted) {
      console.warn('Online details unavailable:',error);
      $('#onlineDetails').innerHTML=`<section class="online-section"><h3 class="online-heading">${entity(t('ratings'))}</h3>${initialRatings}</section><p class="online-unavailable">${entity(t('onlineFailed'))}</p>`;
    }
  }
}
function mergeRatings(item,ratings) {
  if(!item || !media.includes(item) || document.body.classList.contains('locked'))return false;
  let changed=false;
  for(const [provider,rating] of Object.entries(ratings || {})) {
    if(!/^[a-z0-9_-]{1,30}$/.test(provider) || !rating || !Number.isFinite(rating.value) || !Number.isFinite(rating.max) || rating.max<=0 || rating.value<0 || rating.value>rating.max)continue;
    const previous=item.ratings?.[provider];
    if(previous?.value===rating.value && previous?.max===rating.max)continue;
    item.ratings ||= {};
    item.ratings[provider]={value:rating.value,max:rating.max};
    changed=true;
  }
  if(changed)render();
  return changed;
}
async function hydrateRatingsFromCache(session,signal) {
  try {
    const module=await import('./online-details.mjs?v=1.2');
    if(signal.aborted || session!==ratingsSession)return;
    await module.hydrateCachedRatings(media,{signal,onRatings:(item,ratings)=>{
      if(!signal.aborted && session===ratingsSession)mergeRatings(item,ratings);
    }});
  } catch(error) {
    if(!signal.aborted)console.debug('Cached ratings unavailable:',error?.message||error);
  }
}
function toast(message) {
  const el=$('#toast'); el.textContent=message;el.classList.add('show');
  clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.classList.remove('show'),3200);
}
function setControlLabel(element,key) {
  const label = t(key);
  element.title = label;
  element.setAttribute('aria-label',label);
}
function updateThemeLabel() {
  const key = document.documentElement.dataset.theme === 'dark' ? 'lightTheme' : 'darkTheme';
  setControlLabel($('#themeToggle'),key);
  setControlLabel($('#lockThemeToggle'),key);
}
function updatePasswordLabel() {
  setControlLabel($('#passwordReveal'),$('#unlockPassword').type === 'password' ? 'showPassword' : 'hidePassword');
}
function setTheme(theme) {
  document.documentElement.dataset.theme=theme;
  $('#themeIcon').setAttribute('href',theme==='dark'?'#i-sun':'#i-moon');
  $('#lockThemeIcon').setAttribute('href',theme==='dark'?'#i-sun':'#i-moon');
  updateThemeLabel();
  document.querySelector('meta[name="theme-color"]').setAttribute('content',theme==='dark'?'#0b0c0f':'#f6f6f8');
  try{localStorage.setItem('cinelist-ui-theme',theme);}catch{}
}
function setLayout(layout) {
  state.layout=layout;
  $$('.layout-switch button').forEach(b=>{const on=b.id===(layout==='grid'?'gridBtn':'listBtn');b.classList.toggle('active',on);b.setAttribute('aria-pressed',String(on));});
  try{localStorage.setItem('cinelist-ui-layout',layout);}catch{}
  render();
}
function parseMediaPayload(data) {
  if (!data || data.format!=='cinelist-library' || data.version!==1 || !Array.isArray(data.media)) throw new Error('Unknown library format');
  const ids=new Set();
  return data.media.map((record,index)=>{
    if (!record || typeof record!=='object' || typeof record.title!=='string' || !['movie','series'].includes(record.type)) throw new Error(`Invalid title at position ${index+1}`);
    const id=String(record.id??`${index}`);
    if (ids.has(id)) throw new Error('Duplicate library ID');
    ids.add(id);
    const ratings={};
    for(const [key,r] of Object.entries(record.ratings || {})) {
      if (/^[a-z0-9_-]{1,30}$/.test(key) && r && Number.isFinite(r.value) && r.value>=0 && Number.isFinite(r.max) && r.max>0 && r.value<=r.max) {
        ratings[key]={value:r.value,max:r.max,sample:r.sample===true};
      }
    }
    const links={};
    for(const [key,url] of Object.entries(record.links || {})) {
      if (/^[a-z0-9_-]{1,30}$/.test(key) && safeUrl(url)) links[key]=safeUrl(url);
    }
    const intOrNull=(v)=>Number.isSafeInteger(v)&&v>=0?v:null;
    const externalIds={};
    if(/^tt\d{7,10}$/.test(record.externalIds?.imdb || ''))externalIds.imdb=record.externalIds.imdb;
    return {id,type:record.type,title:record.title,original:cleanOriginal(record.original),year:intOrNull(record.year),duration:intOrNull(record.duration),episodeRuntime:intOrNull(record.episodeRuntime),seasons:intOrNull(record.seasons),episodes:intOrNull(record.episodes),externalIds,status:['watchlist','download','watching','watched'].includes(record.status)?record.status:'watchlist',genres:Array.isArray(record.genres)?record.genres.slice(0,8).filter(v=>typeof v==='string'):[],art:allowedArts.has(record.art)?record.art:'generic',posterTitle:String(record.posterTitle||''),posterHeader:String(record.posterHeader||''),overview:String(record.overview||''),ratings,links};
  });
}

function parseDemoTitles(titles) {
  const localizedTitles = {};
  for (const language of demoTitleLanguages) {
    const value = titles?.[language];
    if (typeof value !== 'string') continue;
    const title = value.trim();
    if (title) localizedTitles[language] = title;
  }
  return localizedTitles;
}

function decodeBase64(input) {
  if(typeof input!=='string'||!/^([a-zA-Z0-9+/]{4})*([a-zA-Z0-9+/]{2}==|[a-zA-Z0-9+/]{3}=)?$/.test(input)) throw new Error('Invalid encryption data');
  return Uint8Array.from(atob(input),c=>c.charCodeAt(0));
}
function validateEnvelope(data) {
  if(!data||data.format!=='cinelist-encrypted'||data.version!==1||data.alg!=='AES-256-GCM'||data.kdf?.name!=='PBKDF2'||data.kdf?.hash!=='SHA-256'||!Number.isInteger(data.kdf?.iterations)||data.kdf.iterations<100000||data.kdf.iterations>2000000) throw new Error('Unsupported encryption format');
  if(decodeBase64(data.kdf.salt).length!==16||decodeBase64(data.iv).length!==12||decodeBase64(data.ciphertext).length<17) throw new Error('Invalid encrypted data length');
  return data;
}
function restoreArchiveControls() {
  const input=$('#unlockPassword'), button=$('#unlockButton'), status=$('#unlockStatus');
  status.classList.remove('error');
  $('#retryWrap').hidden=true;
  if(!globalThis.isSecureContext || !globalThis.crypto?.subtle) {
    input.disabled=true;button.disabled=true;ui.setText(button,'unlock');
    ui.setText(status,'secureContext');
    status.classList.add('error');
  } else if(archiveState==='ready') {
    input.disabled=false;button.disabled=false;ui.setText(button,'unlock');
    ui.setText(status,'archiveReady');
  } else if(archiveState==='failed') {
    input.disabled=true;button.disabled=true;ui.setText(button,'unlock');
    ui.setText(status,'archiveFailed');
    status.classList.add('error');$('#retryWrap').hidden=false;
  } else {
    input.disabled=true;button.disabled=true;ui.setText(button,'archiveLoading');
    ui.setText(status,'archivePreparing');
  }
}
async function loadEnvelope() {
  archiveState='loading';
  restoreArchiveControls();
  try {
    const response=await fetch('./movies.enc.json',{cache:'no-store'});
    if(!response.ok) throw new Error(`HTTP ${response.status}`);
    const buf=await response.arrayBuffer();
    if(buf.byteLength>MAX_LIBRARY_BYTES) throw new Error('File exceeds the size limit');
    envelope=validateEnvelope(JSON.parse(new TextDecoder().decode(buf)));
    databaseLastModified=response.headers.get('Last-Modified');
    archiveState='ready';
    restoreArchiveControls();
    if(document.body.classList.contains('locked') && document.activeElement === document.body)$('#unlockPassword').focus();
  } catch(error) {
    console.error('Unable to load encrypted archive:',error);
    envelope=null;databaseLastModified=null;archiveState='failed';restoreArchiveControls();
  }
}
function cancelDemoLoad() {
  demoController?.abort();
  demoController=null;
  const button=$('#demoButton');
  button.disabled=false;ui.setText(button,'tryDemo');
}
function openLibrary(content,parsed,mode,intent) {
  if(intent!==libraryIntent)return false;
  if(mode==='private')cancelDemoLoad();
  media=parsed;activeLibraryMode=mode;libraryState='opened';
  $('#demoBadge').hidden=mode!=='demo';
  document.body.classList.remove('locked');
  $('#lockScreen').hidden=true;
  $('#detailContent').replaceChildren();
  updateMetrics();
  startArtwork();
  initHero();
  setUpdatedStamp(content,mode);
  render();
  ratingsController?.abort();
  ratingsController=new AbortController();
  const session=++ratingsSession;
  void hydrateRatingsFromCache(session,ratingsController.signal);
  setHeaderNav();
  $('#globalSearch').focus({preventScroll:true});
  return true;
}
async function loadDemo() {
  if(demoController || !document.body.classList.contains('locked'))return;
  const intent=++libraryIntent;
  libraryState='loading';
  restoreArchiveControls();
  demoController=new AbortController();
  const controller=demoController;
  const button=$('#demoButton'), status=$('#demoStatus');
  button.disabled=true;ui.setText(button,'demoLoading');
  status.classList.remove('error');ui.setText(status,'demoPreparing');
  try {
    const response=await fetch('./demo-movies.json',{cache:'no-store',signal:controller.signal});
    if(!response.ok)throw new Error(`HTTP ${response.status}`);
    const declaredSize=Number(response.headers.get('Content-Length'));
    if(Number.isFinite(declaredSize) && declaredSize>MAX_LIBRARY_BYTES)throw new Error('File exceeds the size limit');
    const buf=await response.arrayBuffer();
    if(buf.byteLength>MAX_LIBRARY_BYTES)throw new Error('File exceeds the size limit');
    const content=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(buf));
    const parsed=parseMediaPayload(content);
    if(controller.signal.aborted || intent!==libraryIntent)return;
    parsed.forEach((item,index) => {
      item.localizedTitles = parseDemoTitles(content.media[index].localizedTitles);
    });
    demoController=null;
    ui.setText(status);
    openLibrary(content,parsed,'demo',intent);
  } catch(error) {
    if(controller.signal.aborted || intent!==libraryIntent)return;
    console.error('Unable to load demo library:',error);
    libraryState='failed';
    ui.setText(status,'demoFailed');
    status.classList.add('error');
  } finally {
    if(demoController===controller)cancelDemoLoad();
  }
}
async function unlock(event) {
  event.preventDefault();
  if(!envelope || !globalThis.crypto?.subtle) return;
  const input=$('#unlockPassword');
  const password=input.value;
  input.value='';
  const status=$('#unlockStatus');
  const button=$('#unlockButton');
  if(!password) {
    ui.setText(status,'passwordRequired');
    status.classList.add('error');
    input.focus();
    return;
  }
  const intent=++libraryIntent;
  libraryState='loading';
  cancelDemoLoad();
  ui.setText($('#demoStatus'));$('#demoStatus').classList.remove('error');
  button.disabled=true;input.disabled=true;ui.setText(button,'decrypting');
  status.classList.remove('error');ui.setText(status,'checkingPassword');
  try {
    const material=await globalThis.crypto.subtle.importKey('raw',new TextEncoder().encode(password),'PBKDF2',false,['deriveKey']);
    const key=await globalThis.crypto.subtle.deriveKey({name:'PBKDF2',salt:decodeBase64(envelope.kdf.salt),iterations:envelope.kdf.iterations,hash:'SHA-256'},material,{name:'AES-GCM',length:256},false,['decrypt']);
    const plaintext=await globalThis.crypto.subtle.decrypt({name:'AES-GCM',iv:decodeBase64(envelope.iv),tagLength:128},key,decodeBase64(envelope.ciphertext));
    const content=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(plaintext));
    const parsed=parseMediaPayload(content);
    if(!openLibrary(content,parsed,'private',intent))return;
    ui.setText(button,'unlock');input.disabled=false;button.disabled=false;
  } catch(error) {
    if(intent!==libraryIntent)return;
    console.error('Decryption or data format error:',error.name);
    libraryState='failed';
    ui.setText(status,'unlockFailed');
    status.classList.add('error');
    input.disabled=false;button.disabled=false;ui.setText(button,'unlock');input.focus();
  }
}
function lockLibrary() {
  libraryIntent++;
  libraryState='locked';activeLibraryMode=null;
  cancelDemoLoad();
  pauseHero();
  resetArtwork();
  ratingsController?.abort();ratingsController=null;ratingsSession++;
  if($('#galleryDialog')?.open)$('#galleryDialog').close();
  if(detailRequest)detailRequest.abort();
  detailRequest=null;detailCounter++;
  if($('#detailDialog').open) $('#detailDialog').close();
  document.body.classList.add('locked');
  media=[];
  $('#catalogue').replaceChildren();
  $('#detailContent').replaceChildren();
  heroQueue=[];heroPosition=0;heroElapsed=0;
  $('#heroFeaturePoster').replaceChildren();
  databaseStamp=null;
  renderUpdatedStamp();
  $('#demoBadge').hidden=true;
  resetFilters();
  $('#lockScreen').hidden=false;
  $('#unlockPassword').value='';$('#unlockPassword').type='password';updatePasswordLabel();
  ui.setText($('#demoStatus'));$('#demoStatus').classList.remove('error');
  restoreArchiveControls();
  if(!$('#unlockPassword').disabled)$('#unlockPassword').focus();else $('#demoButton').focus();
}
function applyQuery(value,source) { state.query=value;if(source!=='desktop')$('#globalSearch').value=value;if(source!=='mobile')$('#mobileSearch').value=value;render(); }
function bindEvents() {
  $('#globalSearch').addEventListener('input',e=>applyQuery(e.target.value,'desktop'));
  $('#mobileSearch').addEventListener('input',e=>applyQuery(e.target.value,'mobile'));
  $('#themeToggle').addEventListener('click',()=>setTheme(document.documentElement.dataset.theme==='dark'?'light':'dark'));
  $('#lockThemeToggle').addEventListener('click',()=>setTheme(document.documentElement.dataset.theme==='dark'?'light':'dark'));
  $$('.tab').forEach(b=>b.addEventListener('click',()=>setType(b.dataset.type)));
  $('#genreChips').addEventListener('click', e => {const b=e.target.closest('button[data-chip]'); if(!b)return;state.genre=b.dataset.chip;$('#genreSelect').value=state.genre==='90plus'?'all':state.genre;render();});
  $('#genreSelect').addEventListener('change', e => {state.genre=e.target.value;render();});
  $('#sortSelect').addEventListener('change',e=>{state.sort=e.target.value;render();});
  $('#statusFilter').addEventListener('change',e=>{state.status=e.target.value;render();});
  $('#gridBtn').addEventListener('click',()=>setLayout('grid'));
  $('#listBtn').addEventListener('click',()=>setLayout('list'));
  $$('[data-nav-type]').forEach(l=>l.addEventListener('click',()=>{setType(l.dataset.navType);setHeaderNav();}));
  $('.desktop-nav a[href="#top"]').addEventListener('click',()=>{requestAnimationFrame(setHeaderNav);});
  let scrolling=false;window.addEventListener('scroll',()=>{if(!scrolling){scrolling=true;requestAnimationFrame(()=>{scrolling=false;setHeaderNav();});}},{passive:true});
  $$('[data-mobile-type]').forEach(b=>b.addEventListener('click',()=>{setType(b.dataset.mobileType);$('#knihovna').scrollIntoView({behavior:'smooth'});}));
  $('#mobileFind').addEventListener('click',()=>{$('#knihovna').scrollIntoView({behavior:'smooth'});$('#mobileSearch').focus({preventScroll:true});});
  $('#heroPrev').addEventListener('click',()=>moveHero(-1));
  $('#heroNext').addEventListener('click',()=>moveHero(1));
  $('.hero-carousel').addEventListener('mouseenter',()=>{heroHover=true;pauseHero();});
  $('.hero-carousel').addEventListener('mouseleave',()=>{heroHover=false;resumeHero();});
  document.addEventListener('visibilitychange',()=>{if(document.hidden)pauseHero();else resumeHero();});
  $('#heroFeature').addEventListener('click',()=>{$('#heroFeature').dataset.id&&showDetails($('#heroFeature').dataset.id);});
  $('#heroFeature').addEventListener('keydown',event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();$('#heroFeature').click();}});
  $('#lockLibraryBtn').addEventListener('click',lockLibrary);
  $('#unlockForm').addEventListener('submit',unlock);
  $('#demoButton').addEventListener('click',loadDemo);
  $('#retryLoad').addEventListener('click',loadEnvelope);
  $('#passwordReveal').addEventListener('click',()=>{const input=$('#unlockPassword');input.type=input.type==='password'?'text':'password';updatePasswordLabel();});
  $('#detailDialog').addEventListener('click',e=>{if(e.target===$('#detailDialog'))$('#detailDialog').close();});
  $('#detailDialog').addEventListener('close',()=>{if(detailRequest) detailRequest.abort();detailRequest=null;detailCounter++;if($('#galleryDialog').open)$('#galleryDialog').close();resumeHero();});
  // Let CSS illustrated posters remain visible until online artwork is loaded.
  document.addEventListener('load',e=>{if(e.target.matches?.('img.poster-live'))e.target.classList.add('ready');},true);
  document.addEventListener('error',e=>{if(e.target.matches?.('img.poster-live'))e.target.remove();},true);
  window.addEventListener('pagehide',()=>{if(!document.body.classList.contains('locked'))lockLibrary();});
}

ui.init(() => {
  updateThemeLabel();
  updatePasswordLabel();
  renderUpdatedStamp();
  if (!document.body.classList.contains('locked')) {
    updateMetrics();
    renderHero();
    render();
  }
});
bindEvents();
try{setTheme(localStorage.getItem('cinelist-ui-theme')==='light'?'light':'dark');}catch{setTheme('dark');}
try{setLayout(localStorage.getItem('cinelist-ui-layout')==='list'?'list':'grid');}catch{setLayout('grid');}
if (!globalThis.isSecureContext || !globalThis.crypto?.subtle) restoreArchiveControls();
else loadEnvelope();

if ('serviceWorker' in navigator && globalThis.isSecureContext) {
  navigator.serviceWorker.register('./sw.js',{scope:'./'}).catch(e=>console.debug('Image cache unavailable:',e?.message));
}
