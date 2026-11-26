import { ui, t, messages } from './admin-messages.mjs';
import { genreLabel } from './genres.mjs';

const get = id => document.getElementById(id);
const typeLabels = { movie: 'typeMovie', series: 'typeSeries' };
const statusLabels = {
  watchlist: 'statusWatchlist', download: 'statusDownload', watching: 'statusWatching', watched: 'statusWatched'
};
const bulkLabels = { tag: 'addTag', status: 'changeStatus', delete: 'deleteSelection' };
const batchErrors = {
  libraryConflict: 'selectionConflict', entryMissing: 'selectionConflict',
  notFound: 'batchRestartRequired', unauthorized: 'batchReloadRequired'
};
const searchKey = value => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const errorKey = error => Object.hasOwn(messages, error.message) ? error.message : 'libraryConnection';
const staleRecord = key => key === 'libraryConflict' || key === 'entryMissing';
const reference = ({ id, revision }) => ({ id, revision });

export function initLibrary(api) {
  const search = get('librarySearch');
  const statusFilter = get('libraryStatus');
  const list = get('libraryList');
  const rowTemplate = get('libraryRow');
  const editDialog = get('editDialog');
  const deleteDialog = get('deleteDialog');
  const selectVisible = get('selectVisible');
  const bulkToolbar = get('bulkToolbar');
  const bulkDialog = get('bulkDialog');
  const bulkTag = get('bulkTag');
  const bulkStatus = get('bulkStatus');
  const confirmBulk = get('confirmBulk');
  const cancelBulk = get('cancelBulk');
  const name = get('editName');
  const tagInput = get('newTag');
  const selected = new Set();
  let items = new Map();
  let rows = [];
  let visibleRows = [];
  let editing;
  let deleting;
  let bulk;

  function showListMessage(key, retry = false) {
    ui.setText(get('libraryMessage'), key);
    get('libraryPlaceholder').hidden = !key;
    get('retryLibrary').hidden = !retry;
  }

  function filterRows() {
    const query = searchKey(search.value.trim());
    const status = statusFilter.value;
    visibleRows = rows.filter(row => {
      row.element.hidden = (status && row.status !== status) || !row.searchText.includes(query);
      return !row.element.hidden;
    });
    const shown = visibleRows.length;
    get('libraryCount').textContent = t('libraryCount', { shown, total: items.size });
    showListMessage(shown ? null : items.size ? 'noMatchingTitles' : 'noLibraryTitles');
    renderSelection();
  }

  function renderSelection() {
    const visibleCount = visibleRows.reduce((count, row) => count + Number(row.checkbox.checked), 0);
    selectVisible.disabled = !visibleRows.length;
    selectVisible.checked = visibleCount > 0 && visibleCount === visibleRows.length;
    selectVisible.indeterminate = visibleCount > 0 && !selectVisible.checked;
    bulkToolbar.hidden = !selected.size || search.disabled;
    const hidden = selected.size - visibleCount;
    get('selectionCount').textContent = t(hidden ? 'selectionCountFiltered' : 'selectionCount', { count: selected.size, hidden });
  }

  function toggleSelection(id, checked) {
    if (checked) selected.add(id);
    else selected.delete(id);
  }

  function focusSelection() {
    (selectVisible.disabled ? search : selectVisible).focus();
  }

  function renderList(focusId, action = 'edit') {
    const sorted = [...items.values()].sort((a, b) => ui.intl.collator.compare(a.title, b.title));
    const fragment = document.createDocumentFragment();
    rows = sorted.map(item => {
      const row = rowTemplate.content.firstElementChild.cloneNode(true);
      row.dataset.id = item.id;
      const checkbox = row.querySelector('.select-item');
      checkbox.checked = selected.has(item.id);
      checkbox.setAttribute('aria-label', t('selectNamedTitle', { title: item.title }));
      row.querySelector('.library-title').textContent = item.title;
      const type = row.querySelector('.library-type');
      type.textContent = Object.hasOwn(typeLabels, item.type) ? t(typeLabels[item.type]) : '';
      type.hidden = !type.textContent;
      const year = row.querySelector('.library-year');
      year.textContent = item.year ?? '';
      year.hidden = !year.textContent;

      const tags = row.querySelector('.library-tags');
      tags.setAttribute('aria-label', t('genreTags'));
      tags.hidden = !item.genres.length;
      const labels = item.genres.map(genre => genreLabel(genre, ui.language));
      for (const label of labels) {
        const tag = document.createElement('li');
        tag.textContent = label;
        tags.append(tag);
      }

      const status = row.querySelector('.library-state');
      status.dataset.status = item.status;
      status.textContent = t(statusLabels[item.status]);
      for (const action of ['edit', 'delete']) {
        const button = row.querySelector(`.${action}-item`);
        button.textContent = t(action);
        button.setAttribute('aria-label', t(`${action}NamedTitle`, { title: item.title }));
      }
      fragment.append(row);
      return {
        id: item.id, status: item.status, element: row, checkbox,
        searchText: searchKey([item.title, ...item.genres, ...labels].join(' '))
      };
    });
    list.replaceChildren(fragment);
    filterRows();
    if (focusId !== undefined) {
      const row = rows.find(row => row.id === focusId && !row.element.hidden)?.element;
      (row?.querySelector(`.${action}-item`) ?? search).focus();
    }
  }

  async function loadLibrary(focusId, action) {
    search.disabled = statusFilter.disabled = true;
    visibleRows = [];
    list.replaceChildren();
    get('libraryCount').textContent = '';
    renderSelection();
    showListMessage('libraryLoading');
    try {
      const { items: records } = await api('/api/library');
      const latest = new Map(records.map(item => [item.id, item]));
      for (const id of selected) {
        if (latest.get(id)?.revision !== items.get(id)?.revision) selected.delete(id);
      }
      items = latest;
      search.disabled = statusFilter.disabled = false;
      renderList(focusId, action);
    } catch (error) {
      showListMessage(errorKey(error), true);
      if (focusId !== undefined) get('retryLibrary').focus();
    }
  }

  function post(action, payload) {
    return api(`/api/library/${action}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
  }

  function showFeedback(key) {
    ui.setText(get('libraryFeedback'), key);
    get('libraryFeedback').hidden = !key;
  }

  function renderEditFeedback(key, error = false) {
    const feedback = get('saveFeedback');
    ui.setText(feedback, key);
    feedback.classList.toggle('error', error);
    get('retryEdit').hidden = !error || staleRecord(key);
    get('discardEdit').hidden = !error && get('titleError').hidden;
  }

  async function writeEdits(edit) {
    renderEditFeedback('savingEdits');
    while (Object.keys(edit.changes).length) {
      const changes = edit.changes;
      edit.changes = {};
      try {
        const { item } = await post('update', { ...reference(edit.item), changes });
        edit.item = item;
        items.set(item.id, item);
        edit.saved = true;
      } catch (error) {
        edit.changes = { ...changes, ...edit.changes };
        edit.error = errorKey(error);
        renderEditFeedback(edit.error, true);
        return;
      }
    }
    renderEditFeedback('editsSaved');
  }

  function saveEdits({ retry = false } = {}) {
    const edit = editing;
    if (!edit.request && (!edit.error || retry) && Object.keys(edit.changes).length) {
      edit.error = null;
      edit.request = writeEdits(edit).finally(() => { edit.request = null; });
    }
    return edit.request;
  }

  function queueEdit(field, value) {
    editing.changes[field] = value;
    void saveEdits();
  }

  function validateTitle() {
    const valid = Boolean(name.value.trim());
    name.setAttribute('aria-invalid', String(!valid));
    get('titleError').hidden = valid;
    get('discardEdit').hidden = valid && !editing.error;
    return valid;
  }

  function commitTitle() {
    clearTimeout(editing.titleTimer);
    if (!validateTitle()) return false;
    const title = name.value.trim();
    if (title !== editing.title) {
      editing.title = title;
      queueEdit('title', title);
    }
    return true;
  }

  function renderEditTags() {
    const tags = get('editTags');
    tags.replaceChildren(...editing.genres.map((genre, index) => {
      const tag = document.createElement('li');
      const text = document.createElement('span');
      text.textContent = genre;
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.index = index;
      button.textContent = '×';
      button.setAttribute('aria-label', t('removeTag', { tag: genre }));
      tag.append(text, button);
      return tag;
    }));
  }

  function setGenres(genres) {
    editing.genres = genres;
    renderEditTags();
    queueEdit('genres', genres);
  }

  function addTag() {
    const tag = tagInput.value.trim();
    if (tag && !editing.genres.includes(tag)) setGenres([...editing.genres, tag]);
    tagInput.value = '';
    tagInput.focus();
  }

  function openEdit(item) {
    editing = { item, title: item.title, genres: item.genres, changes: {} };
    name.value = item.title;
    name.removeAttribute('aria-invalid');
    get('titleError').hidden = true;
    get('editType').value = item.type;
    get('editStatus').value = item.status;
    tagInput.value = '';
    renderEditTags();
    renderEditFeedback(null);
    editDialog.showModal();
  }

  async function finishEditing() {
    if (!commitTitle()) return name.focus();
    await saveEdits();
    if (!editDialog.open) return;
    if (!editing.error) editDialog.close();
    else get('discardEdit').focus();
  }

  async function dismissEditing() {
    const edit = editing;
    clearTimeout(edit.titleTimer);
    await edit.request;
    if (editing === edit && editDialog.open) editDialog.close();
  }

  function openDelete(item) {
    deleting = { item, busy: false, error: null };
    get('confirmDelete').disabled = false;
    get('deleteError').hidden = true;
    get('deletePrompt').textContent = t('deletePrompt', { title: item.title });
    deleteDialog.showModal();
  }

  function showBulkFeedback(key, error = false) {
    const feedback = get('bulkFeedback');
    ui.setText(feedback, key);
    feedback.classList.toggle('error', error);
  }

  function openBulk(action) {
    if (!selected.size) return;
    const entries = [...selected].map(id => reference(items.get(id)));
    bulk = { action, entries, busy: false, error: null };
    showFeedback(null);
    showBulkFeedback(null);
    get('bulkHeading').textContent = t(bulkLabels[action]);
    get('bulkPrompt').textContent = t(action === 'delete' ? 'deleteSelectionPrompt' : 'selectionCount', { count: entries.length });
    get('bulkTagField').hidden = action !== 'tag';
    get('bulkStatusField').hidden = action !== 'status';
    bulkTag.value = bulkStatus.value = '';
    confirmBulk.disabled = false;
    confirmBulk.textContent = t(action === 'delete' ? 'delete' : 'apply');
    bulkDialog.showModal();
    if (action === 'tag') bulkTag.focus();
    if (action === 'status') bulkStatus.focus();
  }

  async function applyBulk(event) {
    event.preventDefault();
    if (bulk.busy || staleRecord(bulk.error)) return;
    const { action, entries } = bulk;
    const value = action === 'tag' ? bulkTag.value.trim() : bulkStatus.value;
    if (action !== 'delete' && !value) {
      showBulkFeedback(action === 'tag' ? 'genreTagRequired' : 'chooseStatus', true);
      (action === 'tag' ? bulkTag : bulkStatus).focus();
      return;
    }

    bulk.busy = confirmBulk.disabled = cancelBulk.disabled = true;
    bulkTag.disabled = bulkStatus.disabled = true;
    showBulkFeedback('savingEdits');
    try {
      const result = await post('batch', { action, entries, value });
      if (action === 'delete') {
        for (const { id } of entries) {
          items.delete(id);
          selected.delete(id);
        }
      } else {
        for (const item of result.items) items.set(item.id, item);
      }
      bulk.error = null;
      renderList();
      showFeedback(action === 'delete' ? 'selectionDeleted' : 'editsSaved');
      bulkDialog.close();
    } catch (error) {
      bulk.error = errorKey(error);
      showBulkFeedback(batchErrors[bulk.error] ?? bulk.error, true);
    } finally {
      bulk.busy = cancelBulk.disabled = bulkTag.disabled = bulkStatus.disabled = false;
      confirmBulk.disabled = staleRecord(bulk.error);
      if (bulkDialog.open) (confirmBulk.disabled ? cancelBulk : confirmBulk).focus();
    }
  }

  list.addEventListener('click', event => {
    const row = event.target.closest('.library-row');
    if (!row) return;
    const button = event.target.closest('button');
    if (!button) return;
    showFeedback(null);
    const item = items.get(row.dataset.id);
    if (button.classList.contains('edit-item')) openEdit(item);
    else if (button.classList.contains('delete-item')) openDelete(item);
  });
  list.addEventListener('change', event => {
    if (!event.target.matches('.select-item')) return;
    toggleSelection(event.target.closest('.library-row').dataset.id, event.target.checked);
    renderSelection();
  });
  selectVisible.addEventListener('change', () => {
    for (const row of visibleRows) {
      row.checkbox.checked = selectVisible.checked;
      toggleSelection(row.id, selectVisible.checked);
    }
    renderSelection();
  });
  get('clearSelection').addEventListener('click', () => {
    selected.clear();
    for (const { checkbox } of rows) checkbox.checked = false;
    renderSelection();
    focusSelection();
  });
  get('bulkActions').addEventListener('click', event => {
    const action = event.target.closest('button')?.dataset.bulkAction;
    if (Object.hasOwn(bulkLabels, action)) openBulk(action);
  });
  get('bulkForm').addEventListener('submit', applyBulk);
  cancelBulk.addEventListener('click', () => bulkDialog.close());
  bulkDialog.addEventListener('cancel', event => {
    if (bulk.busy) event.preventDefault();
  });
  bulkDialog.addEventListener('close', () => {
    const { error } = bulk;
    bulk = null;
    if (staleRecord(error)) void loadLibrary(null);
    else if (bulkToolbar.hidden) focusSelection();
  });
  search.addEventListener('input', filterRows);
  statusFilter.addEventListener('change', filterRows);
  get('retryLibrary').addEventListener('click', () => void loadLibrary(null));

  name.addEventListener('input', event => {
    clearTimeout(editing.titleTimer);
    if (!get('titleError').hidden) validateTitle();
    if (!event.isComposing) editing.titleTimer = setTimeout(commitTitle, 450);
  });
  get('editType').addEventListener('change', event => queueEdit('type', event.target.value));
  get('editStatus').addEventListener('change', event => queueEdit('status', event.target.value));
  get('addTag').addEventListener('click', addTag);
  tagInput.addEventListener('keydown', event => {
    if (event.key !== 'Enter' || event.isComposing) return;
    event.preventDefault();
    addTag();
  });
  get('editTags').addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button) return;
    const index = Number(button.dataset.index);
    setGenres(editing.genres.filter((_, position) => index !== position));
    const remaining = get('editTags').querySelectorAll('button');
    (remaining[index] ?? remaining[index - 1] ?? tagInput).focus();
  });
  get('retryEdit').addEventListener('click', () => void saveEdits({ retry: true }));
  get('closeEdit').addEventListener('click', dismissEditing);
  get('discardEdit').addEventListener('click', dismissEditing);
  get('editForm').addEventListener('submit', event => {
    event.preventDefault();
    void finishEditing();
  });
  editDialog.addEventListener('cancel', event => {
    event.preventDefault();
    void dismissEditing();
  });
  editDialog.addEventListener('close', () => {
    clearTimeout(editing.titleTimer);
    const { item, saved, error } = editing;
    editing = null;
    if (saved) showFeedback('editsSaved');
    if (staleRecord(error)) void loadLibrary(item.id);
    else renderList(item.id);
  });

  get('cancelDelete').addEventListener('click', () => deleteDialog.close());
  deleteDialog.addEventListener('cancel', event => {
    if (deleting.busy) event.preventDefault();
  });
  get('confirmDelete').addEventListener('click', async () => {
    const { item } = deleting;
    const confirm = get('confirmDelete');
    const cancel = get('cancelDelete');
    const error = get('deleteError');
    deleting.busy = confirm.disabled = cancel.disabled = true;
    error.hidden = true;
    try {
      await post('delete', reference(item));
      items.delete(item.id);
      selected.delete(item.id);
      showFeedback('titleDeleted');
      deleteDialog.close();
    } catch (failure) {
      deleting.error = errorKey(failure);
      ui.setText(error, deleting.error);
      error.hidden = false;
    } finally {
      deleting.busy = cancel.disabled = false;
      confirm.disabled = staleRecord(deleting.error);
      if (deleteDialog.open) (confirm.disabled ? cancel : confirm).focus();
    }
  });
  deleteDialog.addEventListener('close', () => {
    const { item, error } = deleting;
    deleting = null;
    if (staleRecord(error)) void loadLibrary(item.id, 'delete');
    else renderList(item.id, 'delete');
  });

  void loadLibrary();
  return () => {
    if (!search.disabled) renderList();
  };
}
