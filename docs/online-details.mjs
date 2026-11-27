import { cachedJSON, cachedJSONOnly } from './api-cache.mjs?v=1.2';
import { ui, t, providerName, ratingPercent } from './site-messages.mjs?v=1.2';
/**
 * CINELIST online-only detail enhancement.
 * Loaded dynamically only after the user opens a title. No API key or server.
 * StreamX is an independent, keyless community service. Its availability and
 * third-party metadata are not guaranteed, so local data always remains usable.
 */
const ENDPOINTS = ['https://api.streamx.qzz.io', 'https://streamx-api.pages.dev'];
const imdbByTitle = new Map();
const exactMetadataCache = new Map();
const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const imdbPattern = /^tt\d{7,10}$/;
const text = value => typeof value === 'string' ? value.trim() : '';
const normalize = value => text(value).normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'');
const asList = value => Array.isArray(value) ? value : value ? [value] : [];
const firstText = (...values) => values.map(text).find(Boolean) || '';
const ratingNumber = value => {
  if(typeof value==='number' && Number.isFinite(value))return value;
  if(typeof value==='string' && /^\d+(?:\.\d+)?$/.test(value.trim()))return Number(value);
  return null;
};
const imgOrNull = value => {
  if(typeof value !== 'string')return null;
  try {
    const url=new URL(value);
    const host=url.hostname.toLowerCase();
    if(url.protocol!=='https:' || !(
      host==='api.streamx.qzz.io' || host==='streamx-api.pages.dev' ||
      host==='images.metahub.space' || host==='image.tmdb.org' ||
      host==='static.tvmaze.com' || host==='upload.wikimedia.org' ||
      host==='commons.wikimedia.org' || host==='v3-cinemeta.strem.io' ||
      host.endsWith('.strem.io') || host.endsWith('.metahub.space') ||
      host.endsWith('.media-amazon.com') || host.endsWith('.wikimedia.org')
    )) return null;
    return url.href;
  } catch { return null; }
};
const yearOf = value => {
  const match = String(value ?? '').match(/(?:18|19|20)\d{2}/);
  return match ? Number(match[0]) : null;
};
const imageFrom = (field) => {
  if(typeof field === 'string')return imgOrNull(field);
  if(field && typeof field==='object')return imgOrNull(field.large || field.original || field.medium || field.small);
  return null;
};
const RATING_ORDER = ['csfd','imdb','metacritic','rt','rt_audience'];
const ratingRank = provider => {
  const index=RATING_ORDER.indexOf(provider);
  return index<0 ? RATING_ORDER.length : index;
};
const compareProviders = (a,b) => ratingRank(a)-ratingRank(b) || ui.intl.collator.compare(a,b);
const validRating = (value,max) => {
  const number=ratingNumber(value);
  return number!==null && number>=0 && number<=max ? {value:number,max} : null;
};
function ratingsFrom(meta,scores) {
  const ratings={};
  const add=(provider,value,max)=>{const rating=validRating(value,max);if(rating)ratings[provider]=rating;};
  add('imdb',scores?.imdb?.rating ?? meta?.imdbRating,10);
  add('metacritic',scores?.metacritic?.critics?.score,100);
  add('rt',scores?.rottenTomatoes?.critics?.score,100);
  add('rt_audience',scores?.rottenTomatoes?.audience?.score,100);
  return ratings;
}

async function fetchJSON(url,signal) { return cachedJSON(url,signal); }
async function streamx(path, signal) {
  let last;
  for(const base of ENDPOINTS) {
    if(signal?.aborted)throw new DOMException('Canceled','AbortError');
    try { return await fetchJSON(`${base}${path}`,signal); }
    catch(error){ last=error; if(signal?.aborted)throw error; }
  }
  throw last || new Error('Provider unavailable');
}

function validateMatch(item,candidate) {
  if(!candidate || !imdbPattern.test(candidate.id || ''))return -1;
  const y=yearOf(candidate.year || candidate.releaseInfo || candidate.released);
  if(item.year && y && Math.abs(item.year-y)>1)return -1;
  const title=normalize(candidate.name || candidate.title);
  const aliases=[item.original,item.title].filter(Boolean).map(normalize);
  const nameScore=aliases.some(a=>a===title)?5:aliases.some(a=>a.length>=4 && title && (a.includes(title)||title.includes(a)))?3:0;
  if(!nameScore)return -1;
  return nameScore+(y && item.year && Math.abs(item.year-y)===0?3:0);
}
async function findImdb(item, signal) {
  const cacheKey=String(item.id || `${item.type}:${item.original || item.title}`);
  if(imdbByTitle.has(cacheKey))return imdbByTitle.get(cacheKey);
  const remember=id=>{if(id)imdbByTitle.set(cacheKey,id);return id;};
  const externalId=item.externalIds?.imdb;
  if(imdbPattern.test(externalId || ''))return remember(externalId);
  const direct=(item.links?.imdb || '').match(/\/title\/(tt\d{7,10})/);
  if(direct)return remember(direct[1]);
  const queries=[...new Set([item.original,item.title].map(text).filter(Boolean))];
  for(const term of queries) {
    let results=await streamx(`/search?q=${encodeURIComponent(term)}&type=${item.type}`,signal).catch(()=>null);
    if(!Array.isArray(results?.metas)||!results.metas.length){
      // Independent keyless fallback: official Stremio Cinemeta metadata addon.
      results=await fetchJSON(`https://v3-cinemeta.strem.io/catalog/${item.type}/top/search=${encodeURIComponent(term)}.json`,signal).catch(()=>null);
    }
    const choices=Array.isArray(results?.metas)?results.metas:[];
    const ranked=choices.map(candidate=>({candidate,score:validateMatch(item,candidate)})).filter(v=>v.score>=5).sort((a,b)=>b.score-a.score);
    if(ranked.length && (ranked.length===1 || ranked[0].score>ranked[1].score))return remember(ranked[0].candidate.id);
  }
  return null;
}

function fact(value) {
  if(value==null || value==='')return '—';
  if(Array.isArray(value))return ui.intl.list.format(value.map(x=>typeof x==='string'?x:x?.label || x?.name || '').filter(Boolean)) || '—';
  if(typeof value==='string')return value.trim() || '—';
  if(typeof value==='number')return ui.intl.number.format(value);
  if(typeof value==='object')return fact(value.name || value.label || value.value || value.rating);
  return '—';
}
const languageCodes = new Map(Object.entries({
  arabic:'ar', cantonese:'yue', chinese:'zh', czech:'cs', danish:'da', dutch:'nl',
  english:'en', finnish:'fi', french:'fr', german:'de', greek:'el', hebrew:'he',
  hindi:'hi', hungarian:'hu', icelandic:'is', italian:'it', japanese:'ja', korean:'ko',
  mandarin:'cmn', norwegian:'no', persian:'fa', polish:'pl', portuguese:'pt', russian:'ru',
  slovak:'sk', spanish:'es', swedish:'sv', thai:'th', turkish:'tr', ukrainian:'uk'
}));
const regionCodes = new Map(Object.entries({
  australia:'AU', austria:'AT', belgium:'BE', brazil:'BR', canada:'CA', china:'CN',
  czechia:'CZ', 'czech republic':'CZ', denmark:'DK', finland:'FI', france:'FR',
  germany:'DE', greece:'GR', 'hong kong':'HK', hungary:'HU', iceland:'IS',
  india:'IN', ireland:'IE', italy:'IT', japan:'JP', mexico:'MX', netherlands:'NL',
  'new zealand':'NZ', norway:'NO', poland:'PL', portugal:'PT', russia:'RU',
  slovakia:'SK', 'south korea':'KR', spain:'ES', sweden:'SE', switzerland:'CH',
  taiwan:'TW', turkey:'TR', ukraine:'UA', 'united kingdom':'GB', uk:'GB',
  'united states':'US', 'united states of america':'US', usa:'US'
}));
function localizedFact(value, aliases, getName) {
  const entries = typeof value === 'string' ? value.split(/\s*[,;|]\s*/) : asList(value);
  const labels = entries.map(entry => {
    const label = typeof entry === 'object'
      ? firstText(entry?.code, entry?.iso_639_1, entry?.iso_3166_1, entry?.name, entry?.label) : text(entry);
    return getName(aliases.get(label.toLowerCase()) ?? label) ?? label;
  }).filter(Boolean);
  return labels.length ? ui.intl.list.format(labels) : '—';
}
const languageName = code => /^[a-z]{2,3}(?:-[a-z]{4})?(?:-[a-z]{2}|-\d{3})?$/i.test(code)
  ? ui.intl.languageNames.of(code) : undefined;
const regionName = code => /^(?:[a-z]{2}|\d{3})$/i.test(code)
  ? ui.intl.regionNames.of(code.toUpperCase()) : undefined;
function localTime(value) {
  const str = text(value);
  if(!str)return '—';
  const match=str.match(/^(\d{4}-\d{2}-\d{2})/);
  if(match) {
    const date=new Date(`${match[1]}T12:00:00Z`);
    return Number.isNaN(date.getTime())?str:ui.intl.date.format(date);
  }
  return str;
}
function firstImage(...choices) { return choices.map(imageFrom).find(Boolean) || null; }
const tr = (key, values) => escapeHtml(t(key, values));
const sectionHeading = key => `<h3 class="online-heading">${tr(key)}</h3>`;
const empty = key => `<p class="online-empty">${tr(key)}</p>`;
const loading = () => `<div class="online-section-loading"><span class="spinner" aria-hidden="true"></span><span>${tr('loading')}</span></div>`;
const unavailable = () => `<p class="online-unavailable">${tr('unavailable')}</p>`;

const crewJobs = new Map(Object.entries({
  director: 'director', directing: 'director', writer: 'writer', writing: 'writer', screenplay: 'writer',
  producer: 'producer', production: 'producer', 'executive producer': 'executiveProducer',
  composer: 'composer', 'original music composer': 'composer', editor: 'editor', editing: 'editor',
  creator: 'creator', cinematography: 'cinematography', 'director of photography': 'cinematography',
  casting: 'casting', 'casting director': 'casting', 'production designer': 'productionDesign',
  'production design': 'productionDesign', 'costume designer': 'costumeDesign', 'costume design': 'costumeDesign',
  sound: 'sound', 'sound designer': 'sound', 'visual effects': 'visualEffects',
  'visual effects supervisor': 'visualEffects', stunts: 'stunts', 'stunt coordinator': 'stunts'
}));
function renderCardsPeople(people, crew = false) {
  if(!people.length)return empty(crew ? 'noCrew' : 'noCast');
  return `<div class="people-scroll">${people.slice(0,14).map(person=>{
    const name=text(person.name || person.person?.name || (typeof person==='string'?person:''));
    if(!name)return '';
    const pic=firstImage(person.image,person.person?.image?.medium,person.person?.image?.original);
    const role=text(person.character?.name || person.roleLabel || person.character || person.job || (person.role==='cast'?'':person.role));
    const job = crew ? crewJobs.get(text(person.job).toLowerCase()) ?? crewJobs.get(role.toLowerCase()) : null;
    return `<div class="person-card">${pic?`<img loading="lazy" src="${escapeHtml(pic)}" alt="${escapeHtml(name)}">`:'<span class="person-placeholder" aria-hidden="true"><svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="36" r="19"/><path d="M11 95c0-25 15-40 39-40s39 15 39 40"/></svg></span>'}<strong>${escapeHtml(name)}</strong>${role?`<small>${escapeHtml(job ? t(job) : role)}</small>`:''}</div>`;
  }).join('')}</div>`;
}
function recommendationName(meta) {
  const name=text(meta?.name || meta?.title);
  return name && !imdbPattern.test(name)?name:'';
}
function recommendationRelease(meta) {
  const value = meta.releaseInfo || meta.year || meta.released;
  return typeof value === 'number' ? String(value) : fact(value);
}
function renderRecs(metas) {
  const entries=asList(metas).filter(m=>imdbPattern.test(m.id || '')).slice(0,9);
  if(!entries.length)return empty('noRecommendations');
  return `<div class="recommendations-scroll">${entries.map(m=>{
    const name=recommendationName(m);
    const poster=firstImage(m.poster,m.images?.poster);
    return `<a class="recommendation-card${name?'':' recommendation-resolving'}" data-recommendation-id="${m.id}" href="https://www.imdb.com/title/${m.id}/" target="_blank" rel="noopener noreferrer" aria-label="${name ? tr('openOnImdb',{title:name}) : tr('recommendationLoading')}">${poster?`<img loading="lazy" src="${escapeHtml(poster)}" alt="${name ? tr('posterFor',{title:name}) : tr('recommendationPoster')}">`:'<div class="recommendation-placeholder" aria-hidden="true"><span class="spinner"></span></div>'}<strong>${name?escapeHtml(name):`<span class="text-placeholder">${tr('loading')}</span>`}</strong><small>${name?escapeHtml(recommendationRelease(m)):''}</small></a>`;
  }).join('')}</div>`;
}
/** A single poster in multiple sizes is one image, not a multi-poster gallery. */
function collectPictures(meta,poster,backdrop) {
  const output=[];
  const seen=new Set();
  const add=(label,field)=>{
    const url=imageFrom(field);
    if(url && !seen.has(url)){seen.add(url);output.push({name:label,url});}
  };
  add(t('poster'),poster);
  add(t('backdrop'),backdrop);
  add(t('logo'),meta.images?.logo || meta.logo);
  const alternatives=[
    [t('anotherPoster'),meta.images?.posters || meta.posters],
    [t('anotherBackdrop'),meta.images?.backdrops || meta.images?.backgrounds || meta.backdrops],
    [t('galleryImage'),meta.images?.gallery || meta.gallery]
  ];
  for(const [label,images] of alternatives) {
    if(Array.isArray(images)) for(const im of images.slice(0,30))add(label,im);
  }
  return output;
}
// Cinemeta exposes a raw, undocumented popularity index (e.g. 1.08).
// It is NOT a percentage or a calibrated score. Only display a metric
// when the upstream explicitly provides a percentage or a usable rank.
function popularityLabel(raw) {
  if (typeof raw === 'string') {
    const percent = raw.trim().match(/^(100|\d{1,2})(?:[.,](\d{1,2}))?\s*%$/);
    if(percent) return ui.intl.percent.format(Number([percent[1],percent[2]].filter(Boolean).join('.'))/100);
  }
  if (raw && typeof raw === 'object') {
    const percent = ratingNumber(raw.percent ?? raw.percentage);
    if(percent!==null && percent>=0 && percent<=100)
      return ui.intl.percent.format(percent/100);
    const rank = ratingNumber(raw.rank);
    if(Number.isSafeInteger(rank) && rank>=1)
      return t('popularityRank',{rank});
  }
  return '—';
}

function runtimeLabel(...candidates) {
  for(const value of candidates) {
    if(value==null || value==='')continue;
    const source = typeof value==='string' ? value.trim() : value;
    let minutes = null;
    if(typeof source==='number' && Number.isFinite(source)) minutes=source;
    else if(typeof source==='string') {
      if(/^\d{1,4}$/.test(source)) minutes=Number(source);
      const simple=source.match(/^(\d{1,4})\s*(?:min\.?|minutes?|minut(?:a|y)?)$/i);
      if(simple)minutes=Number(simple[1]);
      const clock=source.match(/^(?:(\d{1,3})\s*h(?:od(?:in(?:y|a))?)?\s*)?(?:(\d{1,3})\s*m(?:in(?:ut)?)?\s*)?$/i);
      if(clock && (clock[1]||clock[2]))minutes=Number(clock[1]||0)*60+Number(clock[2]||0);
      const iso=source.match(/^PT(?:(\d+)H)?(?:(\d+)M)?$/i);
      if(iso && (iso[1]||iso[2]))minutes=Number(iso[1]||0)*60+Number(iso[2]||0);
    }
    if(Number.isFinite(minutes) && minutes>0 && minutes<=3000) {
      return ui.duration(minutes);
    }
  }
  return '—';
}

// Wikidata P1657 returns item URLs rather than human-readable labels.
const MPA_CODES = {
  Q18665330:'G', Q18665334:'PG', Q18665339:'PG-13',
  Q18665344:'R', Q18665349:'NC-17', Q47274658:'X',
  Q29841070:'M', Q29841078:'GP', Q50321114:'M/PG'
};
function certificationLabel(...candidates) {
  for(const value of candidates) {
    if(value==null)continue;
    const raw = typeof value==='string' ? value :
      typeof value==='object' ? (value.label || value.name || value.value || value.id || '') : '';
    if(!raw || typeof raw!=='string')continue;
    const s=raw.trim();
    const qid=s.match(/^(?:https?:\/\/(?:www\.)?wikidata\.org\/(?:wiki|entity)\/)?(Q\d+)$/i);
    if(qid){if(MPA_CODES[qid[1].toUpperCase()])return MPA_CODES[qid[1].toUpperCase()];continue;}
    // Do not accidentally show raw Wikidata URLs or unrelated URLs.
    if(/^https?:\/\//i.test(s))continue;
    if(/^(?:G|PG|PG-13|R|NC-17|X|M|GP|M\/PG|TV-G|TV-PG|TV-14|TV-MA|TV-Y|TV-Y7|U|12A?|15|18|13\+|16\+|18\+)$/i.test(s))return s.toUpperCase();
  }
  return '—';
}
/** Native pointer drag on horizontally scrolling rows; touch swipe stays native. */
function initDragScrolling(root) {
  root.querySelectorAll('.people-scroll,.recommendations-scroll,.online-gallery').forEach(el=>{
    if(el.dataset.dragScrolling==='ready')return;
    el.dataset.dragScrolling='ready';
    let start=0,offset=0,pointer=null,dragged=false;
    el.addEventListener('pointerdown',e=>{
      if(e.pointerType!=='mouse'||e.button!==0)return;
      pointer=e.pointerId;start=e.clientX;offset=el.scrollLeft;dragged=false;
    });
    el.addEventListener('pointermove',e=>{
      if(pointer!==e.pointerId)return;
      const distance=e.clientX-start;
      if(!dragged && Math.abs(distance)>6){dragged=true;el.classList.add('dragging');el.setPointerCapture?.(pointer);}
      if(dragged)el.scrollLeft=offset-distance;
    });
    const finish=e=>{
      if(pointer!==e.pointerId)return;
      pointer=null;
      el.classList.remove('dragging');
      if(el.hasPointerCapture?.(e.pointerId))el.releasePointerCapture(e.pointerId);
    };
    el.addEventListener('pointerup',finish);
    el.addEventListener('pointercancel',finish);
    // Cancel a click following a drag but allow normal link and gallery clicks.
    el.addEventListener('click',e=>{
      if(dragged){e.preventDefault();e.stopImmediatePropagation();dragged=false;}
    },true);
  });
}
function initGallery(node, pictures) {
  const dialog=document.getElementById('galleryDialog');
  if(!dialog || !pictures.length)return;
  let current=0;
  const display=()=>{
    const picture=pictures[current];
    dialog.querySelector('#galleryImage').src=picture.url;
    dialog.querySelector('#galleryImage').alt=picture.name;
    dialog.querySelector('#galleryCaption').textContent=t('imagePosition',{image:picture.name,current:current+1,total:pictures.length});
    dialog.querySelector('#galleryPrev').disabled=pictures.length<2;
    dialog.querySelector('#galleryNext').disabled=pictures.length<2;
  };
  node.querySelectorAll('button[data-gallery-index]').forEach(button=>button.addEventListener('click',()=>{
    current=Number(button.dataset.galleryIndex)||0;
    display();
    if(!dialog.open)dialog.showModal();
  }));
  dialog.querySelector('#galleryClose').onclick=()=>dialog.close();
  dialog.querySelector('#galleryPrev').onclick=()=>{current=(current-1+pictures.length)%pictures.length;display();};
  dialog.querySelector('#galleryNext').onclick=()=>{current=(current+1)%pictures.length;display();};
  dialog.onclick=e=>{if(e.target===dialog)dialog.close();};
  dialog.onkeydown=e=>{if(e.key==='ArrowLeft'){e.preventDefault();dialog.querySelector('#galleryPrev').click();}if(e.key==='ArrowRight'){e.preventDefault();dialog.querySelector('#galleryNext').click();}};
}

/** Light-weight image lookup for the hero and lazy-loading card posters. */
export async function resolveArtwork(item, signal) {
  const imdb=await findImdb(item,signal);
  if(!imdb)return {poster:null,backdrop:null};
  let raw=await streamx(`/images/${item.type}/${imdb}`,signal).catch(()=>null);
  let images=raw?.images || raw?.artwork || raw?.data?.images || raw;
  let poster=firstImage(images?.poster,raw?.poster);
  let backdrop=firstImage(images?.background,images?.backdrop,raw?.background);
  if(!poster){
    raw=await streamx(`/meta/${item.type}/${imdb}`,signal).catch(()=>null);
    poster=firstImage(raw?.meta?.images?.poster,raw?.meta?.poster);
    backdrop ||= firstImage(raw?.meta?.images?.background,raw?.meta?.background);
  }
  return {poster,backdrop};
}

async function getTVMaze(item,signal) {
  const name=item.original || item.title;
  const url=`https://api.tvmaze.com/singlesearch/shows?q=${encodeURIComponent(name)}&embed=cast`;
  const raw=await fetchJSON(url,signal);
  const first=normalize(raw.name);
  if(first!==normalize(name) && first!==normalize(item.title))throw new Error('TVmaze match is ambiguous');
  const year=yearOf(raw.premiered);
  if(item.year && year && Math.abs(item.year-year)>1)throw new Error('TVmaze returned a different series');
  const parsed=new DOMParser().parseFromString(String(raw.summary || ''),'text/html');
  const synopsis=parsed.body.textContent;
  const meta={description:synopsis,releaseDate:raw.premiered,runtime:raw.averageRuntime,language:raw.language,
    country:raw.network?.country?.name || raw.webChannel?.country?.name,
    poster:raw.image?.original,background:null,popularity:null,
    cast:raw._embedded?.cast?.map(c=>({name:c.person?.name,image:c.person?.image?.medium,character:c.character?.name})) || []};
  return {meta,credits:{cast:meta.cast,crew:[]}};
}
function storedScores(item) {
  const entries=Object.entries(item.ratings||{}).filter(([,rating])=>rating && Number.isFinite(rating.value));
  entries.sort((a,b)=>compareProviders(a[0],b[0]));
  return new Map(entries.map(([provider,rating])=>[provider,{
    label:providerName(provider),
    value:ratingPercent(rating),
    sample:rating.sample===true
  }]));
}
function renderScores(target,scores,pending=false,failed=false) {
  const entries=[...scores].sort((a,b)=>compareProviders(a[0],b[0]));
  target.innerHTML=entries.length?`<div class="online-score-list">${entries.map(([provider,score])=>`<div class="${provider==='csfd'?'csfd':''}"><span>${escapeHtml(score.label)}</span><strong>${escapeHtml(score.value)}</strong>${score.sample?`<small>${tr('demoRatingShort')}</small>`:''}</div>`).join('')}</div>${pending?`<p class="online-pending-note">${tr('moreRatingsLoading')}</p>`:''}`:pending?loading():failed?unavailable():empty('noRatings');
}
function detailsFor(item,meta,scores) {
  const facts=meta.facts || {};
  const epCount=Array.isArray(meta.videos)?meta.videos.filter(v=>v && Number(v.season)>0).length:null;
  const details=[
    ['releaseDate',localTime(meta.released || meta.releaseDate || meta.premiered || facts.releaseDate || meta.releaseInfo)],
    ['runtime',runtimeLabel(meta.runtime,facts.runtimeMinutes,item.duration)],
    ['ageRating',certificationLabel(meta.certification,facts.certification,scores?.metacritic?.contentRating)],
    ['language',localizedFact(meta.language || facts.languages, languageCodes, languageName)],
    ['popularity',popularityLabel(meta.popularity)],
    ['country',localizedFact(facts.countries || meta.country, regionCodes, regionName)]
  ];
  if(item.type==='series')details.push(['seasons',fact(Array.isArray(meta.seasons)?meta.seasons.length:item.seasons)],['episodes',fact(epCount || item.episodes)]);
  return `<div class="online-facts">${details.map(([label,value])=>`<div><span>${tr(label)}</span><strong>${escapeHtml(value)}</strong></div>`).join('')}</div>`;
}
function galleryMarkup(pictures) {
  return pictures.length?`<div class="online-gallery">${pictures.map((pic,index)=>`<button class="gallery-thumb" type="button" data-gallery-index="${index}" aria-label="${tr('openImage',{image:pic.name})}"><img loading="lazy" alt="${escapeHtml(pic.name)}" src="${escapeHtml(pic.url)}"><span>${escapeHtml(pic.name)}</span></button>`).join('')}</div>`:empty('noImages');
}
function exactMetadata(type,id,signal) {
  const key=`${type}:${id}`;
  if(exactMetadataCache.has(key))return Promise.resolve(exactMetadataCache.get(key));
  return fetchJSON(`https://v3-cinemeta.strem.io/meta/${type}/${id}.json`,signal).then(raw=>{
    const meta=raw?.meta;
    if(!meta || !recommendationName(meta))throw new Error('Metadata has no usable title');
    exactMetadataCache.set(key,meta);
    return meta;
  });
}
async function resolveRecommendation(id,declaredType,signal) {
  const types=[declaredType,declaredType==='movie'?'series':'movie'];
  for(const type of types)try{return await exactMetadata(type,id,signal);}catch(error){if(signal?.aborted)throw error;}
  for(const type of types)try{
    const meta=(await streamx(`/meta/${type}/${id}`,signal))?.meta;
    if(meta && recommendationName(meta))return meta;
  }catch(error){if(signal?.aborted)throw error;}
  return null;
}
async function hydrateRecommendations(container,entries,declaredType,signal,isCurrent) {
  const unresolved=entries.filter(meta=>!recommendationName(meta));
  let cursor=0;
  const worker=async()=>{
    while(cursor<unresolved.length){
      const entry=unresolved[cursor++];
      const meta=await resolveRecommendation(entry.id,declaredType,signal).catch(()=>null);
      if(signal?.aborted || !isCurrent())return;
      const card=container.querySelector(`[data-recommendation-id="${entry.id}"]`);
      if(!card)continue;
      if(!meta){card.remove();continue;}
      const name=recommendationName(meta),poster=firstImage(meta.poster,meta.images?.poster);
      card.classList.remove('recommendation-resolving');
      card.setAttribute('aria-label',t('openOnImdb',{title:name}));
      card.innerHTML=`${poster?`<img loading="lazy" src="${escapeHtml(poster)}" alt="${tr('posterFor',{title:name})}">`:'<div class="recommendation-placeholder" aria-hidden="true">▶</div>'}<strong>${escapeHtml(name)}</strong><small>${escapeHtml(recommendationRelease(meta))}</small>`;
    }
  };
  await Promise.all(Array.from({length:Math.min(3,unresolved.length)},worker));
  if(isCurrent() && !container.querySelector('.recommendation-card'))container.innerHTML=empty('noRecommendations');
}
function patchVisual(meta,title) {
  const visual=document.querySelector('#detailVisual');
  if(!visual)return;
  const backdrop=firstImage(meta.images?.background,meta.background);
  const poster=firstImage(meta.images?.poster,meta.poster);
  if(backdrop && !visual.querySelector('.detail-backdrop'))visual.insertAdjacentHTML('afterbegin',`<img class="detail-backdrop" src="${escapeHtml(backdrop)}" alt="" aria-hidden="true">`);
  if(poster){const original=visual.querySelector('.poster');if(original)original.outerHTML=`<img class="detail-poster" src="${escapeHtml(poster)}" alt="${tr('posterFor',{title})}">`;}
}
function bindSectionAssets(node,pictures=[]) {
  initDragScrolling(node);
  if(pictures.length)initGallery(node,pictures);
  node.querySelectorAll('img').forEach(img=>img.addEventListener('error',()=>img.classList.add('image-failed'),{once:true}));
}
export async function renderOnlineDetails(item,node,{signal,isCurrent,onRatings,displayTitle=item.title}) {
  if(!node || signal?.aborted)return;
  const scores=storedScores(item);
  node.innerHTML=`
    <section class="online-section">${sectionHeading('ratings')}<div data-online="ratings"></div></section>
    <section class="online-section">${sectionHeading('overview')}<div data-online="overview">${loading()}</div></section>
    <section class="online-section">${sectionHeading('additionalInfo')}<div data-online="facts">${loading()}</div></section>
    <section class="online-section">${sectionHeading('cast')}<div data-online="cast">${loading()}</div></section>
    <section class="online-section">${sectionHeading('crew')}<div data-online="crew">${loading()}</div></section>
    <section class="online-section">${sectionHeading('gallery')}<div data-online="gallery">${loading()}</div></section>
    <section class="online-section">${sectionHeading('recommendations')}<div data-online="recommendations">${loading()}</div></section>`;
  const section=name=>node.querySelector(`[data-online="${name}"]`);
  renderScores(section('ratings'),scores,true);
  const storedOverview = item.overview
    ? `<p class="online-overview">${escapeHtml(item.overview)}</p>` : unavailable();
  const showStoredDetails = () => {
    section('overview').innerHTML = storedOverview;
    section('facts').innerHTML = detailsFor(item, {}, null);
    section('gallery').innerHTML = unavailable();
  };
  let imdb;
  try { imdb=await findImdb(item,signal); } catch { /* handled per section below */ }
  if(!isCurrent() || signal?.aborted)return;
  if(!imdb){
    renderScores(section('ratings'),scores,false,!scores.size);
    showStoredDetails();
    for(const name of ['cast','crew','recommendations'])section(name).innerHTML=unavailable();
    return;
  }
  const type=item.type;
  let bestMeta=null,latestScores=null,credits=null,scoresPending=true;
  const applyMeta=(meta,rich=false)=>{
    if(!meta || !isCurrent() || signal?.aborted)return;
    if(!bestMeta)bestMeta=meta;
    else if(rich){
      const useful=Object.fromEntries(Object.entries(meta).filter(([,value])=>value!=null && value!=='' && (!Array.isArray(value) || value.length)));
      bestMeta={...bestMeta,...useful,images:{...(bestMeta.images||{}),...(meta.images||{})},facts:{...(bestMeta.facts||{}),...(meta.facts||{})}};
    }
    const active=bestMeta;
    section('overview').innerHTML=`<p class="online-overview">${escapeHtml(firstText(active.description,active.wiki?.extract,item.overview) || t('noDescription'))}</p>`;
    section('facts').innerHTML=detailsFor(item,active,latestScores);
    const pictures=collectPictures(active,firstImage(active.images?.poster,active.poster),firstImage(active.images?.background,active.background));
    section('gallery').innerHTML=galleryMarkup(pictures);
    if(!credits){
      const cast=asList(active.cast).map(entry=>typeof entry==='object'?entry:{name:entry});
      const crew=asList(active.director).map(entry=>typeof entry==='object'?entry:{name:entry,role:'director'});
      if(cast.length)section('cast').innerHTML=renderCardsPeople(cast);
      if(crew.length)section('crew').innerHTML=renderCardsPeople(crew,true);
    }
    patchVisual(active,displayTitle);bindSectionAssets(node,pictures);
    const onlineImdb=ratingNumber(active.imdbRating);
    const emitted=validRating(onlineImdb,10);
    if(emitted){
      scores.set('imdb',{label:providerName('imdb'),value:ratingPercent(emitted)});
      onRatings?.({imdb:emitted});
      renderScores(section('ratings'),scores,scoresPending);
    }
  };
  const cinemetaPromise=fetchJSON(`https://v3-cinemeta.strem.io/meta/${type}/${imdb}.json`,signal);
  const metadataPromise=streamx(`/meta/${type}/${imdb}`,signal);
  const scoresPromise=streamx(`/scores/${type}/${imdb}`,signal);
  const creditsPromise=streamx(`/credits/${type}/${imdb}`,signal);
  const similarPromise=streamx(`/similar/${type}/${imdb}`,signal);
  cinemetaPromise.then(raw=>applyMeta(raw?.meta,false)).catch(()=>{});
  metadataPromise.then(raw=>applyMeta(raw?.meta,true)).catch(()=>{});
  scoresPromise.then(raw=>{
    if(!isCurrent() || signal?.aborted)return;
    scoresPending=false;
    latestScores=raw;
    const emitted=ratingsFrom(null,raw);
    for(const [key,rating] of Object.entries(emitted))scores.set(key,{label:providerName(key),value:ratingPercent(rating)});
    if(Object.keys(emitted).length)onRatings?.(emitted);
    renderScores(section('ratings'),scores,false,!scores.size);
    if(bestMeta)section('facts').innerHTML=detailsFor(item,bestMeta,latestScores);
  }).catch(()=>{
    scoresPending=false;
    if(isCurrent()&&!signal?.aborted)renderScores(section('ratings'),scores,false,!scores.size);
  });
  creditsPromise.then(raw=>{
    if(!isCurrent() || signal?.aborted)return;
    const cast=asList(raw?.cast),crew=asList(raw?.crew);
    if(cast.length || crew.length)credits=raw;
    if(cast.length)section('cast').innerHTML=renderCardsPeople(cast);
    if(crew.length)section('crew').innerHTML=renderCardsPeople(crew,true);
    bindSectionAssets(node);
  }).catch(()=>{});
  similarPromise.then(raw=>{
    if(!isCurrent() || signal?.aborted)return;
    const entries=asList(raw?.metas).filter(meta=>imdbPattern.test(meta.id || '')).slice(0,9);
    section('recommendations').innerHTML=renderRecs(entries);bindSectionAssets(node);
    void hydrateRecommendations(section('recommendations'),entries,type,signal,isCurrent);
  }).catch(()=>{if(isCurrent()&&!signal?.aborted)section('recommendations').innerHTML=unavailable();});
  const [cinemetaResult,metadataResult,creditsResult]=await Promise.allSettled([cinemetaPromise,metadataPromise,creditsPromise]);
  if(!isCurrent() || signal?.aborted)return;
  if(!bestMeta && item.type==='series'){
    const fallback=await getTVMaze(item,signal).catch(()=>null);
    if(fallback && isCurrent() && !signal?.aborted){applyMeta(fallback.meta,true);credits=fallback.credits;section('cast').innerHTML=renderCardsPeople(asList(credits.cast));section('crew').innerHTML=renderCardsPeople(asList(credits.crew),true);node.insertAdjacentHTML('beforeend',`<p class="online-credit">${tr('tvmazeAttribution')} <a href="https://www.tvmaze.com/api" target="_blank" rel="noopener noreferrer">TVmaze</a> (CC BY-SA)</p>`);}
  }
  if(!bestMeta)showStoredDetails();
  if(creditsResult.status==='rejected' && !section('cast').querySelector('.people-scroll'))section('cast').innerHTML=unavailable();
  if(creditsResult.status==='rejected' && !section('crew').querySelector('.people-scroll'))section('crew').innerHTML=unavailable();
  if(creditsResult.status==='fulfilled' && !section('cast').querySelector('.people-scroll'))section('cast').innerHTML=empty('noCast');
  if(creditsResult.status==='fulfilled' && !section('crew').querySelector('.people-scroll'))section('crew').innerHTML=empty('noCrew');
  void cinemetaResult;void metadataResult;
}

async function cachedImdbFor(item,signal) {
  const externalId=item.externalIds?.imdb;
  if(imdbPattern.test(externalId || ''))return externalId;
  const direct=(item.links?.imdb || '').match(/\/title\/(tt\d{7,10})/);
  if(direct)return direct[1];
  const queries=[...new Set([item.original,item.title].map(text).filter(Boolean))];
  for(const term of queries) {
    const path=`/search?q=${encodeURIComponent(term)}&type=${item.type}`;
    const urls=[...ENDPOINTS.map(base=>`${base}${path}`),`https://v3-cinemeta.strem.io/catalog/${item.type}/top/search=${encodeURIComponent(term)}.json`];
    for(const url of urls) {
      const raw=await cachedJSONOnly(url,{signal}).catch(error=>{if(signal?.aborted)throw error;return null;});
      const candidates=new Map();
      for(const candidate of asList(raw?.metas)){
        const score=validateMatch(item,candidate),previous=candidates.get(candidate.id);
        if(score>=5 && (!previous || previous.score<score))candidates.set(candidate.id,{candidate,score});
      }
      const ranked=[...candidates.values()].sort((a,b)=>b.score-a.score);
      if(ranked.length && (ranked.length===1 || ranked[0].score>ranked[1].score))return ranked[0].candidate.id;
    }
  }
  return null;
}

/** Restore only ratings whose search/metadata/score responses already exist in the public cache. */
export async function hydrateCachedRatings(items,{signal,onRatings}={}) {
  for(const item of items || []) {
    if(signal?.aborted)throw new DOMException('Request canceled','AbortError');
    const imdb=await cachedImdbFor(item,signal);
    if(!imdb)continue;
    const collected={};
    const merge=ratings=>Object.assign(collected,ratings);
    const metadataUrls=[
      `https://v3-cinemeta.strem.io/meta/${item.type}/${imdb}.json`,
      ...ENDPOINTS.map(base=>`${base}/meta/${item.type}/${imdb}`)
    ];
    for(const url of metadataUrls) {
      const raw=await cachedJSONOnly(url,{signal}).catch(error=>{if(signal?.aborted)throw error;return null;});
      merge(ratingsFrom(raw?.meta || raw,null));
    }
    for(const base of ENDPOINTS) {
      const raw=await cachedJSONOnly(`${base}/scores/${item.type}/${imdb}`,{signal}).catch(error=>{if(signal?.aborted)throw error;return null;});
      merge(ratingsFrom(null,raw));
    }
    if(signal?.aborted)throw new DOMException('Request canceled','AbortError');
    if(Object.keys(collected).length)onRatings?.(item,collected);
  }
}

