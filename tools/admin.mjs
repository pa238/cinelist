import { ui, t, messages } from './admin-messages.mjs';
import { genreLabel } from './genres.mjs';

const token = document.querySelector('meta[name="admin-token"]').content;
const get = id => document.getElementById(id);
const drop = get('drop');
let mode = 'txt';
let submitting = false;
let statusRequest = 0;
let status = { status: 'idle', progress: 0, total: 0, events: [], summary: null };
let lastLog = '';

function updateThemeLabel() {
  const label = t(document.documentElement.dataset.theme === 'dark' ? 'lightTheme' : 'darkTheme');
  get('theme').title = label;
  get('theme').setAttribute('aria-label', label);
}

function setTheme(theme) {
  document.documentElement.dataset.theme = theme;
  get('theme').textContent = theme === 'dark' ? '☼' : '☾';
  updateThemeLabel();
  try { localStorage.setItem('cinelist-admin-theme', theme); } catch {}
}

function switchMode(value) {
  mode = value;
  for (const tab of ['txt', 'csv']) {
    const selected = tab === mode;
    get(tab + 'Tab').classList.toggle('selected', selected);
    get(tab + 'Tab').setAttribute('aria-selected', String(selected));
    get(tab + 'Panel').hidden = !selected;
  }
  get('error').hidden = true;
  renderInput();
}

function validUrl(value) {
  try {
    const url = new URL(value.trim().replace(/^[()[\]<>,;'"]+|[()[\]<>,;'"]+$/g, ''));
    return ['https:', 'http:'].includes(url.protocol)
      && ['www.csfd.cz', 'csfd.cz'].includes(url.hostname)
      && !url.username && !url.password && !url.port
      && /^\/film\/\d+(?:-[a-z0-9-]+)?(?:\/prehled\/?)?\/?$/i.test(url.pathname);
  } catch { return false; }
}

function renderInput() {
  const file = get('file').files[0];
  get('fileName').textContent = file?.name ?? t('clickCsv');
  if (mode === 'csv') {
    get('inputHint').textContent = file?.name ?? t('noFile');
    return;
  }
  const lines = get('urls').value.split(/\r?\n/).filter(line => line.trim());
  get('inputHint').textContent = t('validUrls', { valid: lines.filter(validUrl).length, total: lines.length });
}

function showError(key) {
  ui.setText(get('error'), key);
  get('error').hidden = false;
}

async function api(path, options = {}) {
  const response = await fetch(path, {
    cache: 'no-store',
    ...options,
    headers: { 'X-CINELIST-LOCAL-KEY': token, ...options.headers }
  });
  const data = await response.json();
  if (!response.ok) throw new Error(Object.hasOwn(messages, data.error) ? data.error : 'operationFailed');
  return data;
}

function setSubmitState() {
  get('submit').disabled = submitting || status.status === 'running';
}

async function submitImport() {
  if (submitting || status.status === 'running') return;
  get('error').hidden = true;
  let content = get('urls').value;
  const importMode = mode;
  const refresh = get('refresh').checked;
  const file = get('file').files[0];
  if (importMode === 'txt' && !content.trim()) return showError('urlsRequired');
  if (importMode === 'csv') {
    if (!file) return showError('csvRequired');
    if (!file.name.toLowerCase().endsWith('.csv')) return showError('csvOnly');
    if (file.size > 1_500_000) return showError('fileTooLarge');
  }

  submitting = true;
  statusRequest++;
  setSubmitState();
  try {
    if (importMode === 'csv') content = await file.text();
    await api('/api/import', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode: importMode, content, refresh })
    });
    status = { status: 'running', progress: 0, total: 0, events: [], summary: null };
    renderStatus();
  } catch (error) {
    showError(Object.hasOwn(messages, error.message) ? error.message : 'operationFailed');
  } finally {
    submitting = false;
    setSubmitState();
    void refreshStatus();
  }
}

function eventText({ code, values, index, total }) {
  const { genres, year, error, ...params } = values;
  return t(code, {
    ...params, index, total, year: year ? String(year) : '—',
    genres: genres?.length ? ui.intl.list.format(genres.map(genre => genreLabel(genre, ui.language))) : t('noGenres'),
    reason: error ? t(error.code, error.details) : ''
  });
}

function renderStatus() {
  setSubmitState();
  ui.setText(get('phase'), status.status);
  get('count').textContent = t('progressCount', { current: status.progress, total: status.total });
  get('fill').style.width = status.total ? `${Math.min(100, Math.round(status.progress / status.total * 100))}%` : '0%';

  const log = JSON.stringify(status.events);
  if (log !== lastLog) {
    lastLog = log;
    const events = get('events');
    const entries = status.events.map(event => {
      const line = document.createElement('div');
      line.textContent = eventText(event);
      return line;
    });
    if (!entries.length) {
      const placeholder = document.createElement('div');
      placeholder.className = 'placeholder';
      placeholder.textContent = t('noEvents');
      entries.push(placeholder);
    }
    events.replaceChildren(...entries);
    events.scrollTop = events.scrollHeight;
  }

  const summary = status.summary;
  get('result').hidden = !summary;
  if (summary) {
    get('result').textContent = `${t('eventDone', { ...summary, failed: summary.failed.length })}. ${t('reportHint')}`;
  }
}

async function refreshStatus() {
  if (submitting) return;
  const request = ++statusRequest;
  try {
    const next = await api('/api/status');
    if (request !== statusRequest) return;
    status = next;
    if (get('error').dataset.i18n === 'connectionFailed') get('error').hidden = true;
    renderStatus();
  } catch {
    if (request === statusRequest && get('error').hidden) showError('connectionFailed');
  }
}

function renderDataNotice() {
  const [before, after] = t('dataNotice', { path: '{path}' }).split('{path}');
  const code = document.createElement('code');
  code.textContent = 'private/movies.json';
  get('dataNotice').replaceChildren(before, code, after);
}

ui.init(() => {
  updateThemeLabel();
  renderInput();
  renderDataNotice();
  lastLog = '';
  renderStatus();
});
try { setTheme(localStorage.getItem('cinelist-admin-theme') === 'light' ? 'light' : 'dark'); }
catch { setTheme('dark'); }
renderInput();
renderDataNotice();

get('theme').addEventListener('click', () => setTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'));
get('txtTab').addEventListener('click', () => switchMode('txt'));
get('csvTab').addEventListener('click', () => switchMode('csv'));
get('urls').addEventListener('input', renderInput);
get('file').addEventListener('change', renderInput);
drop.addEventListener('dragover', event => { event.preventDefault(); drop.classList.add('dragover'); });
drop.addEventListener('dragleave', () => drop.classList.remove('dragover'));
drop.addEventListener('drop', event => {
  event.preventDefault();
  drop.classList.remove('dragover');
  const files = event.dataTransfer.files;
  if (!files[0]?.name.toLowerCase().endsWith('.csv')) return showError('csvOnly');
  get('file').files = files;
  renderInput();
});
get('submit').addEventListener('click', submitImport);
get('copy').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(document.querySelector('.publish code').textContent);
    ui.setText(get('copy'), 'copied');
  } catch {
    ui.setText(get('copy'), 'copyFailed');
  }
});
setInterval(refreshStatus, 1200);
void refreshStatus();
