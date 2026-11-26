import { ui, t, messages } from './admin-messages.mjs';
import { genreLabel } from './genres.mjs';
import { initLibrary } from './admin-library.mjs';

const token = document.querySelector('meta[name="admin-token"]').content;
const get = id => document.getElementById(id);
const drop = get('drop');
const importReview = get('importReview');
const defaultStatus = get('importDefaultStatus');
const urls = get('urls');
const invalidLines = get('invalidLines');
const previousValidationPage = get('previousValidationPage');
const nextValidationPage = get('nextValidationPage');
const validationPageSize = 50;
// Match Python's str.splitlines() so issue numbers and selection offsets agree.
const lineBreak = /\r\n|[\n\r\v\f\x1c-\x1e\u0085\u2028\u2029]/g;
let mode = 'txt';
let validationTimer;
let validationRequest;
let validationResult;
let validationError;
let validationPage = 0;
let submitting = false;
let pendingImport;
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
  get('error').hidden = true;
  if (mode === value) return;
  mode = value;
  for (const tab of ['txt', 'csv']) {
    const selected = tab === mode;
    const button = get(tab + 'Tab');
    button.classList.toggle('selected', selected);
    button.setAttribute('aria-selected', String(selected));
    button.tabIndex = selected ? 0 : -1;
    get(tab + 'Panel').hidden = !selected;
  }
  scheduleValidation();
}

function renderInput() {
  const file = get('file').files[0];
  get('fileName').textContent = file?.name ?? t('clickCsv');
  get('showInvalidLines').hidden = mode !== 'txt' || !validationResult?.issues.length;
  get('retryValidation').hidden = mode !== 'txt' || !validationError;
  let hint;
  if (mode === 'csv') {
    hint = file?.name ?? t('noFile');
  } else if (validationResult) {
    hint = t('validUrls', validationResult);
  } else {
    hint = t(validationError ?? 'validatingUrls');
  }
  const inputHint = get('inputHint');
  if (inputHint.textContent !== hint) inputHint.textContent = hint;
}

function scheduleValidation(delay = 250) {
  clearTimeout(validationTimer);
  validationRequest?.abort();
  validationRequest = undefined;
  validationResult = undefined;
  validationError = undefined;
  if (invalidLines.open) invalidLines.close();

  if (mode === 'txt') {
    const content = urls.value;
    if (content) {
      validationTimer = setTimeout(() => validateText(content), delay);
    } else {
      validationResult = { valid: 0, total: 0, issues: [] };
    }
  }
  renderInput();
}

async function validateText(content) {
  const request = new AbortController();
  validationRequest = request;
  try {
    const result = await postImport('/api/import/validate', { content }, request.signal);
    if (!request.signal.aborted) validationResult = result;
  } catch (error) {
    if (!request.signal.aborted) {
      validationError = ['fileTooLarge', 'invalidImport'].includes(error.message) ? 'validationTooLarge' : 'validationFailed';
    }
  }
  if (request.signal.aborted) return;
  validationRequest = undefined;
  renderInput();
}

function selectInvalidLine(line, text) {
  let start = 0;
  let currentLine = 1;
  for (const separator of urls.value.matchAll(lineBreak)) {
    if (currentLine === line) break;
    start = separator.index + separator[0].length;
    currentLine++;
  }
  invalidLines.close();
  urls.focus();
  urls.setSelectionRange(start, start + text.length);
  const precedingRows = urls.value.slice(0, start).split('\n').length - 1;
  const lineHeight = parseFloat(getComputedStyle(urls).lineHeight);
  urls.scrollTop = (precedingRows + 0.5) * lineHeight - urls.clientHeight / 2;
  urls.scrollLeft = 0;
}

function renderValidationPage() {
  const issues = validationResult.issues;
  const lines = urls.value.split(lineBreak);
  const start = validationPage * validationPageSize;
  const fragment = document.createDocumentFragment();
  for (const { line, reason } of issues.slice(start, start + validationPageSize)) {
    const row = document.createElement('li');
    const number = document.createElement('strong');
    const source = document.createElement('code');
    const explanation = document.createElement('span');
    const select = document.createElement('button');
    number.textContent = t('validationLine', { line });
    source.textContent = lines[line - 1];
    explanation.textContent = t(reason);
    select.type = 'button';
    select.className = 'secondary';
    select.textContent = t('selectLine');
    select.setAttribute('aria-label', t('selectLineNumber', { line }));
    select.addEventListener('click', () => selectInvalidLine(line, source.textContent));
    row.append(number, source, explanation, select);
    fragment.append(row);
  }
  const list = get('validationIssues');
  list.replaceChildren(fragment);
  list.scrollTop = 0;
  const pages = Math.ceil(issues.length / validationPageSize);
  get('validationPagination').hidden = pages < 2;
  get('validationPage').textContent = t('pageOf', { page: validationPage + 1, total: pages });
  previousValidationPage.disabled = validationPage === 0;
  nextValidationPage.disabled = validationPage + 1 >= pages;
}

function changeValidationPage(step, button, otherButton) {
  validationPage += step;
  renderValidationPage();
  if (button.disabled) otherButton.focus();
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
  const blocked = submitting || status.status === 'running';
  get('submit').disabled = blocked;
  get('startReviewedImport').disabled = blocked;
  get('cancelImportReview').disabled = submitting;
  get('importReviewSettings').disabled = submitting;
}

function postImport(path, input, signal) {
  return api(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
    signal
  });
}

function showImportError(error, target = 'error') {
  const key = error.message === 'notFound' ? 'importRestartRequired' : error.message;
  ui.setText(get(target), Object.hasOwn(messages, key) ? key : 'operationFailed');
  get(target).hidden = false;
}

function renderImportReview(items) {
  const statusLabels = new Map(Array.from(defaultStatus.options, option => [option.value, t(option.dataset.i18n)]));
  const fragment = document.createDocumentFragment();
  let existingCount = 0;
  for (const { id, url, existing } of items) {
    const row = document.createElement('li');
    row.className = 'import-review-row';
    const reference = `ČSFD #${id.slice('csfd-'.length)}`;
    const link = /^https:\/\/www\.csfd\.cz\/film\/[0-9]+(?:-[a-z0-9-]+)?\/prehled\/$/i.test(url) ? new URL(url) : null;
    const slug = link ? link.pathname.split('/')[2].replace(/^\d+-?/, '').replace(/-+/g, ' ').trim() : '';
    const title = existing?.title || (slug ? slug[0].toUpperCase() + slug.slice(1) : reference);
    const info = document.createElement('div');
    const titleElement = document.createElement(link ? 'a' : 'span');
    titleElement.className = 'import-review-title';
    titleElement.textContent = title;
    if (link) {
      titleElement.href = link.href;
      titleElement.target = '_blank';
      titleElement.rel = 'noopener noreferrer';
    }
    info.append(titleElement);
    if (title !== reference) {
      const idLabel = document.createElement('span');
      idLabel.className = 'import-review-id';
      idLabel.textContent = reference;
      info.append(idLabel);
    }
    const state = document.createElement('span');
    state.className = 'import-review-state';
    if (existing) {
      state.textContent = existing.status ? t('importCurrentStatus', { status: statusLabels.get(existing.status) }) : t('importInLibrary');
      existingCount++;
    } else {
      state.classList.add('import-review-new');
      state.textContent = t('importNewTitle');
    }
    info.append(state);

    const select = document.createElement('select');
    select.className = 'library-input';
    select.dataset.recordId = id;
    select.setAttribute('aria-label', t('importStatusFor', { title: title === reference ? title : `${title} (${reference})` }));
    select.add(new Option(t('importUseDefault'), ''));
    for (const [value, label] of statusLabels) {
      select.add(new Option(label, value));
    }
    if (existing) {
      select.dataset.savedStatus = existing.status ?? '';
      select.value = select.dataset.savedStatus;
    }
    row.append(info, select);
    fragment.append(row);
  }

  get('importReviewForm').reset();
  get('importExistingHint').hidden = !existingCount;
  if (existingCount) defaultStatus.setAttribute('aria-describedby', 'importExistingHint');
  else defaultStatus.removeAttribute('aria-describedby');
  get('importReviewCount').textContent = t('importReviewCount', { count: items.length });
  get('importReviewList').replaceChildren(fragment);
}

async function prepareImport() {
  if (submitting || status.status === 'running') return;
  get('error').hidden = true;
  let content = urls.value;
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
  setSubmitState();
  try {
    if (importMode === 'csv') content = await file.text();
    const input = { mode: importMode, content, refresh };
    const { items } = await postImport('/api/import/preview', input);
    renderImportReview(items);
    pendingImport = input;
  } catch (error) {
    showImportError(error);
    return;
  } finally {
    submitting = false;
    setSubmitState();
  }
  get('importReviewError').hidden = true;
  importReview.showModal();
  defaultStatus.focus();
}

async function submitImport(event) {
  event.preventDefault();
  if (!pendingImport || submitting || status.status === 'running') return;
  const fallback = defaultStatus.value;
  const overrides = {};
  const existingStatuses = {};
  for (const select of get('importReviewList').querySelectorAll('select')) {
    const { recordId, savedStatus } = select.dataset;
    if (savedStatus !== undefined) {
      const value = select.value || fallback;
      if (value !== savedStatus) existingStatuses[recordId] = value;
    } else if (select.value) {
      overrides[recordId] = select.value;
    }
  }
  const input = { ...pendingImport, defaultStatus: fallback, statusOverrides: overrides, existingStatuses };

  get('importReviewError').hidden = true;
  submitting = true;
  statusRequest++;
  setSubmitState();
  try {
    await postImport('/api/import', input);
    status = { status: 'running', progress: 0, total: 0, events: [], summary: null };
    renderStatus();
    importReview.close();
  } catch (error) {
    showImportError(error, 'importReviewError');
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
    const details = [`${t('eventDone', { ...summary, failed: summary.failed.length })}.`];
    if (summary.statusesUpdated) details.push(t('importStatusesUpdated', { count: summary.statusesUpdated }));
    details.push(t('reportHint'));
    get('result').textContent = details.join(' ');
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

function renderImporter() {
  renderInput();
  renderDataNotice();
  lastLog = '';
  renderStatus();
}

function initImporter() {
  get('txtTab').addEventListener('click', () => switchMode('txt'));
  get('csvTab').addEventListener('click', () => switchMode('csv'));
  get('txtTab').parentElement.addEventListener('keydown', event => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const otherTab = mode === 'txt' ? 'csv' : 'txt';
    const next = event.key === 'Home' ? 'txt' : event.key === 'End' ? 'csv' : otherTab;
    switchMode(next);
    get(next + 'Tab').focus();
  });
  urls.addEventListener('input', () => scheduleValidation());
  get('retryValidation').addEventListener('click', () => {
    get('inputHint').focus();
    scheduleValidation(0);
  });
  get('showInvalidLines').addEventListener('click', () => {
    validationPage = 0;
    renderValidationPage();
    invalidLines.showModal();
  });
  get('closeInvalidLines').addEventListener('click', () => invalidLines.close());
  previousValidationPage.addEventListener('click', () => changeValidationPage(-1, previousValidationPage, nextValidationPage));
  nextValidationPage.addEventListener('click', () => changeValidationPage(1, nextValidationPage, previousValidationPage));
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
  get('submit').addEventListener('click', prepareImport);
  get('importReviewForm').addEventListener('submit', submitImport);
  get('cancelImportReview').addEventListener('click', () => importReview.close());
  importReview.addEventListener('cancel', event => {
    if (submitting) event.preventDefault();
  });
  importReview.addEventListener('close', () => {
    pendingImport = null;
    get('importReviewList').replaceChildren();
    (get('submit').disabled ? get('progressTitle') : get('submit')).focus();
  });
  get('copy').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(document.querySelector('.publish code').textContent);
      ui.setText(get('copy'), 'copied');
    } catch {
      ui.setText(get('copy'), 'copyFailed');
    }
  });
  scheduleValidation();
  renderImporter();
  setInterval(refreshStatus, 1200);
  void refreshStatus();
  return renderImporter;
}

const isLibrary = location.pathname === '/library';
get(isLibrary ? 'libraryLink' : 'importLink').setAttribute('aria-current', 'page');
get(isLibrary ? 'libraryPage' : 'importPage').hidden = false;
if (isLibrary) document.querySelector('title').dataset.i18n = 'localLibraryPageTitle';

const renderPage = isLibrary ? initLibrary(api) : initImporter();
ui.init(() => {
  updateThemeLabel();
  renderPage();
});
try { setTheme(localStorage.getItem('cinelist-admin-theme') === 'light' ? 'light' : 'dark'); }
catch { setTheme('dark'); }
get('theme').addEventListener('click', () => setTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'));
