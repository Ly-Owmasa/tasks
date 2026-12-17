import {
  periodFor, localDateString, nextMidnight, isPast, splitTasks, groupPast, periodTitle,
} from './periods.js';
import { openTaskDB } from './db.js';
import { now, isFakeClock } from './clock.js';
import { makeBackup, parseBackup, backupFileName } from './backup.js';
import {
  sidesOf, withSideAdded, withSideToggled, withSideRemoved, unfinishedSides,
  movedTask, moveTargets,
} from './tasks.js';

// A fake clock (?clock=...) gets its own database, so tests never touch real tasks.
const DB_NAME = isFakeClock ? 'tasks-test-clock' : 'tasks';
const PAST_PAGE = 20;
const TABS = ['daily', 'weekly', 'monthly', 'past'];

const LABELS = {
  daily: { name: 'Daily', eyebrow: 'Today', placeholder: 'Add a task for today', empty: 'Nothing planned for today.', addedTo: 'today', tag: 'Day' },
  weekly: { name: 'Weekly', eyebrow: 'This week', placeholder: 'Add a task for this week', empty: 'Nothing planned for this week.', addedTo: 'this week', tag: 'Week' },
  monthly: { name: 'Monthly', eyebrow: 'This month', placeholder: 'Add a task for this month', empty: 'Nothing planned for this month.', addedTo: 'this month', tag: 'Month' },
};

const ICONS = {
  check: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5.5 12.5l4.2 4.2 8.8-9.4"/></svg>',
  more: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="1.7"/><circle cx="12" cy="12" r="1.7"/><circle cx="19" cy="12" r="1.7"/></svg>',
  close: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7L7 17"/></svg>',
};

const $ = (sel) => document.querySelector(sel);
const els = {
  eyebrow: $('#eyebrow'),
  title: $('#title'),
  summary: $('#summary'),
  testClock: $('#test-clock'),
  view: $('#view'),
  composer: $('#composer'),
  input: $('#new-task'),
  addBtn: $('#add-btn'),
  tabs: [...document.querySelectorAll('[data-tab]')],
  toast: $('#toast'),
  toastText: $('#toast-text'),
  toastAction: $('#toast-action'),
  editSheet: $('#edit-sheet'),
  editForm: $('#edit-form'),
  editText: $('#edit-text'),
  sideSection: $('#side-section'),
  sheetSides: $('#sheet-sides'),
  sideForm: $('#side-form'),
  sideText: $('#side-text'),
  moveSection: $('#move-section'),
  moveButtons: $('#move-buttons'),
  menuSheet: $('#menu-sheet'),
  storageStatus: $('#storage-status'),
  installBtn: $('#install-btn'),
  importFile: $('#import-file'),
  importSheet: $('#import-sheet'),
  importSummary: $('#import-summary'),
};

const state = {
  db: null,
  tasks: new Map(),
  tab: 'daily',
  today: '',
  pastShown: PAST_PAGE,
  editing: null,
  pendingImport: null,
  installPrompt: null,
  storage: 'checking',
  lastOrder: 0,
};

// ---------- Helpers ----------

function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value == null || value === false) continue;
    if (key === 'class') el.className = value;
    else if (key === 'text') el.textContent = value;
    else if (key === 'dataset') Object.assign(el.dataset, value);
    else el.setAttribute(key, value === true ? '' : value);
  }
  el.append(...children.flat().filter((c) => c != null));
  return el;
}

function icon(name) {
  const t = document.createElement('template');
  t.innerHTML = ICONS[name];
  return t.content.firstChild;
}

function uid() {
  if (crypto.randomUUID) return crypto.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function persist(promise) {
  promise.catch((err) => {
    console.error(err);
    showToast('Couldn’t save that change. Please try again.');
  });
}

// ---------- Tasks ----------

/** A sort key that puts a task at the end of its list. */
function nextOrder() {
  const order = Math.max(now().getTime(), state.lastOrder + 1);
  state.lastOrder = order;
  return order;
}

function newTask(list, text) {
  const n = now();
  const period = periodFor(list, n);
  return {
    id: uid(),
    list,
    text,
    done: false,
    doneAt: null,
    createdAt: n.getTime(),
    order: nextOrder(),
    periodStart: period.start, // local dates of the task's day, week or month
    periodEnd: period.end,
  };
}

function saveTask(updated) {
  state.tasks.set(updated.id, updated);
  render();
  persist(state.db.put(updated));
}

function addTask(text) {
  const task = newTask(state.tab, text);
  state.tasks.set(task.id, task);
  render();
  els.view.querySelector(`[data-id="${task.id}"]`)?.scrollIntoView({ block: 'nearest' });
  persist(state.db.put(task));
}

function toggleTask(id) {
  const task = state.tasks.get(id);
  if (!task || isPast(task, now())) return render();
  const updated = { ...task, done: !task.done, doneAt: task.done ? null : now().getTime() };
  state.tasks.set(id, updated);
  // Update the row in place so the check animates.
  const row = els.view.querySelector(`[data-id="${id}"]`);
  if (row) {
    row.classList.toggle('is-done', updated.done);
    row.querySelector('.task-main').setAttribute('aria-checked', String(updated.done));
    renderHeader();
  } else {
    render();
  }
  persist(state.db.put(updated));
}

function editTask(id, text) {
  const task = state.tasks.get(id);
  if (!task || task.text === text) return;
  const updated = { ...task, text };
  state.tasks.set(id, updated);
  render();
  persist(state.db.put(updated));
}

function deleteTask(id) {
  const task = state.tasks.get(id);
  if (!task) return;
  state.tasks.delete(id);
  render();
  persist(state.db.remove(id));
  showToast('Task deleted', 'Undo', () => {
    state.tasks.set(task.id, task);
    render();
    persist(state.db.put(task));
  });
}

/** Move a task to another list's current period; `text` is the sheet's wording. */
function moveTask(id, list, text) {
  const task = state.tasks.get(id);
  if (!task || isPast(task, now())) return render();
  const before = {
    list: task.list, periodStart: task.periodStart, periodEnd: task.periodEnd, order: task.order,
  };
  saveTask(movedTask({ ...task, text: text || task.text }, list, now(), nextOrder()));
  showToast(`Moved to ${LABELS[list].addedTo}`, 'Undo', () => {
    const current = state.tasks.get(id);
    if (current) saveTask({ ...current, ...before });
  });
}

// ---------- Side tasks ----------

function addSide(id, text) {
  const task = state.tasks.get(id);
  if (!task || isPast(task, now())) return;
  const updated = withSideAdded(task, uid(), text);
  if (updated === task) return;
  saveTask(updated);
  refreshSheet(id);
}

function toggleSide(id, sideId) {
  const task = state.tasks.get(id);
  if (!task || isPast(task, now())) return render();
  const updated = withSideToggled(task, sideId);
  state.tasks.set(id, updated);
  // Update the row in place so the check animates.
  const done = sidesOf(updated).find((s) => s.id === sideId)?.done ?? false;
  const item = els.view.querySelector(`[data-id="${id}"] [data-side-id="${sideId}"]`);
  if (item) {
    item.classList.toggle('is-done', done);
    item.querySelector('.side-main').setAttribute('aria-checked', String(done));
  } else {
    render();
  }
  refreshSheet(id);
  persist(state.db.put(updated));
}

function removeSide(id, sideId) {
  const task = state.tasks.get(id);
  if (!task || isPast(task, now())) return;
  saveTask(withSideRemoved(task, sideId));
  refreshSheet(id);
}

function addBack(id) {
  const past = state.tasks.get(id);
  if (!past || past.done) return;
  const task = { ...newTask(past.list, past.text), carriedFrom: past.id };
  const sides = unfinishedSides(past, uid);
  if (sides.length) task.sides = sides;
  const marked = { ...past, carriedTo: task.id };
  state.tasks.set(task.id, task);
  state.tasks.set(past.id, marked);
  render();
  persist(state.db.putMany([task, marked]));
  showToast(`Added to ${LABELS[past.list].addedTo}`, 'Undo', () => {
    state.tasks.delete(task.id);
    state.tasks.set(past.id, past);
    render();
    persist(Promise.all([state.db.remove(task.id), state.db.put(past)]));
  });
}

// ---------- Rendering ----------

function render() {
  const n = now();
  state.today = localDateString(n);
  els.tabs.forEach((btn) => {
    const selected = btn.dataset.tab === state.tab;
    btn.setAttribute('aria-selected', String(selected));
    btn.tabIndex = selected ? 0 : -1;
  });
  els.composer.hidden = state.tab === 'past';
  renderHeader();
  const { current, past } = splitTasks([...state.tasks.values()], n);
  if (state.tab === 'past') renderPast(past, n);
  else renderList(state.tab, current[state.tab]);
}

function renderHeader() {
  const n = now();
  if (state.tab === 'past') {
    els.eyebrow.textContent = 'Earlier';
    els.title.textContent = 'Past';
    els.summary.textContent = 'What got done, and what didn’t.';
    return;
  }
  const list = state.tab;
  const period = periodFor(list, n);
  const tasks = [...state.tasks.values()].filter((t) => t.list === list && !isPast(t, n));
  const done = tasks.filter((t) => t.done).length;
  els.eyebrow.textContent = LABELS[list].eyebrow;
  els.title.textContent = periodTitle(list, period.start, period.end, n);
  els.summary.textContent = tasks.length ? `${done} of ${tasks.length} done` : '';
  els.input.placeholder = LABELS[list].placeholder;
}

function renderList(list, tasks) {
  if (!tasks.length) {
    els.view.replaceChildren(h('div', { class: 'empty' },
      h('strong', { text: LABELS[list].empty }),
      'Type a task below and press enter.'));
    return;
  }
  els.view.replaceChildren(h('ul', { class: 'tasks' }, tasks.map(taskRow)));
}

function taskRow(task) {
  const sides = sidesOf(task);
  return h('li', { class: `task${task.done ? ' is-done' : ''}`, dataset: { id: task.id } },
    h('div', { class: 'task-row' },
      h('button', {
        type: 'button',
        class: 'task-main',
        role: 'checkbox',
        'aria-checked': String(task.done),
        dataset: { action: 'toggle' },
      },
      h('span', { class: 'check' }, icon('check')),
      h('span', { class: 'task-text', text: task.text })),
      h('button', {
        type: 'button',
        class: 'task-more',
        'aria-label': `Edit or delete “${task.text}”`,
        dataset: { action: 'edit' },
      }, icon('more'))),
    sides.length ? h('ul', { class: 'sides' }, sides.map((s) => sideRow(s, 'toggle-side'))) : null);
}

/** A checkable side task; `action` is data-action in the list, data-sheet-action in the sheet. */
function sideRow(side, action, removable = false) {
  return h('li', { class: `side${side.done ? ' is-done' : ''}`, dataset: { sideId: side.id } },
    h('button', {
      type: 'button',
      class: 'side-main',
      role: 'checkbox',
      'aria-checked': String(side.done),
      dataset: removable ? { sheetAction: action } : { action },
    },
    h('span', { class: 'side-check' }, icon('check')),
    h('span', { class: 'side-text', text: side.text })),
    removable ? h('button', {
      type: 'button',
      class: 'side-remove',
      'aria-label': `Remove side task “${side.text}”`,
      dataset: { sheetAction: 'remove-side' },
    }, icon('close')) : null);
}

function renderPast(past, n) {
  const groups = groupPast(past);
  if (!groups.length) {
    els.view.replaceChildren(h('div', { class: 'empty' },
      h('strong', { text: 'Nothing here yet.' }),
      'Tasks move here when their day, week or month ends.'));
    return;
  }
  const sections = groups.slice(0, state.pastShown).map((group) => {
    const done = group.tasks.filter((t) => t.done).length;
    const headingId = `past-${group.key.replace(/[^\w-]/g, '-')}`;
    return h('section', { class: 'past-group', 'aria-labelledby': headingId },
      h('div', { class: 'past-head' },
        h('div', {},
          h('p', { class: 'eyebrow', text: LABELS[group.list].tag }),
          h('h2', { id: headingId, text: periodTitle(group.list, group.periodStart, group.periodEnd, n) })),
        h('p', { class: 'past-count', text: `${done} of ${group.tasks.length} done` })),
      h('ul', { class: 'past-tasks' }, group.tasks.map(pastRow)));
  });
  if (groups.length > state.pastShown) {
    sections.push(h('button', { type: 'button', class: 'btn btn-quiet more-past', dataset: { action: 'more-past' }, text: 'Show earlier' }));
  }
  els.view.replaceChildren(...sections);
}

function pastRow(task) {
  const addedBack = task.carriedTo && state.tasks.has(task.carriedTo);
  let action = null;
  if (!task.done) {
    action = addedBack
      ? h('span', { class: 'added', text: 'Added back' })
      : h('button', {
        type: 'button',
        class: 'add-back',
        dataset: { action: 'add-back' },
        'aria-label': `Add “${task.text}” back to ${LABELS[task.list].addedTo}`,
        text: 'Add back',
      });
  }
  const sides = sidesOf(task);
  return h('li', { class: `past-task ${task.done ? 'is-done' : 'is-open'}`, dataset: { id: task.id } },
    h('div', { class: 'past-row' },
      h('span', { class: 'status' }, task.done ? icon('check') : null),
      h('span', { class: 'past-text' },
        task.text,
        h('span', { class: 'visually-hidden', text: task.done ? ' (done)' : ' (not done)' })),
      action),
    sides.length ? h('ul', { class: 'past-sides' }, sides.map((s) => h('li', { class: `past-side${s.done ? ' is-done' : ''}` },
      h('span', { class: 'status status-small' }, s.done ? icon('check') : null),
      h('span', { class: 'past-side-text' },
        s.text,
        h('span', { class: 'visually-hidden', text: s.done ? ' (done)' : ' (not done)' }))))) : null);
}

// ---------- Day changes ----------

let midnightTimer;

/** Re-render if the local date changed; keep a timer aimed at the next midnight. */
function checkDay() {
  if (state.db && localDateString(now()) !== state.today) render();
  clearTimeout(midnightTimer);
  const n = now();
  midnightTimer = setTimeout(checkDay, nextMidnight(n) - n + 250);
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') checkDay();
});
window.addEventListener('focus', checkDay);
window.addEventListener('pageshow', checkDay);
// Timers can sleep with the phone; this catches up within half a minute.
setInterval(checkDay, 30_000);

// ---------- Toast ----------

let toastTimer;

function showToast(text, actionLabel, action) {
  clearTimeout(toastTimer);
  els.toastText.textContent = text;
  els.toastAction.textContent = actionLabel || '';
  els.toastAction.onclick = action ? () => { hideToast(); action(); } : null;
  els.toast.classList.add('show');
  toastTimer = setTimeout(hideToast, actionLabel ? 6000 : 3500);
}

function hideToast() {
  clearTimeout(toastTimer);
  els.toast.classList.remove('show');
  els.toastAction.onclick = null;
}

// ---------- Events: lists ----------

els.composer.addEventListener('submit', (event) => {
  event.preventDefault();
  checkDay();
  const text = els.input.value.trim();
  if (!text || state.tab === 'past') return;
  els.input.value = '';
  addTask(text);
});

// Keep the keyboard open when the add button is tapped.
els.addBtn.addEventListener('mousedown', (event) => event.preventDefault());

els.input.addEventListener('focus', () => document.body.classList.add('typing'));
els.input.addEventListener('blur', () => document.body.classList.remove('typing'));

els.view.addEventListener('click', (event) => {
  const target = event.target.closest('[data-action]');
  if (!target) return;
  checkDay();
  const id = target.closest('[data-id]')?.dataset.id;
  switch (target.dataset.action) {
    case 'toggle': toggleTask(id); break;
    case 'toggle-side': toggleSide(id, target.closest('[data-side-id]').dataset.sideId); break;
    case 'edit': openEdit(id); break;
    case 'add-back': addBack(id); break;
    case 'more-past':
      state.pastShown += PAST_PAGE;
      render();
      break;
    default:
  }
});

// Long-press a task (current or past) to edit or delete it.
els.view.addEventListener('contextmenu', (event) => {
  const row = event.target.closest('[data-id]');
  if (!row) return;
  event.preventDefault();
  openEdit(row.dataset.id);
});

function selectTab(tab) {
  if (!TABS.includes(tab)) return;
  state.tab = tab;
  state.pastShown = PAST_PAGE;
  render();
  els.view.scrollTop = 0;
}

els.tabs.forEach((btn) => btn.addEventListener('click', () => selectTab(btn.dataset.tab)));
$('.tabs').addEventListener('keydown', (event) => {
  const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
  if (!step) return;
  const next = TABS[(TABS.indexOf(state.tab) + step + TABS.length) % TABS.length];
  selectTab(next);
  els.tabs.find((b) => b.dataset.tab === next).focus();
});

// ---------- Edit sheet ----------

function openEdit(id) {
  const task = state.tasks.get(id);
  if (!task) return;
  state.editing = id;
  els.editText.value = task.text;
  els.sideText.value = '';
  const past = isPast(task, now());
  els.sideSection.hidden = past;
  els.moveSection.hidden = past;
  renderSheetSides();
  els.moveButtons.replaceChildren(...moveTargets(task.list).map((list) => h('button', {
    type: 'button',
    class: 'btn btn-quiet',
    dataset: { move: list },
    text: LABELS[list].name,
  })));
  els.editSheet.showModal();
  // Focus the sheet, not a field, so the phone keyboard doesn't cover it.
  els.editSheet.focus();
}

function renderSheetSides() {
  const task = state.tasks.get(state.editing);
  const sides = task ? sidesOf(task) : [];
  els.sheetSides.replaceChildren(...sides.map((s) => sideRow(s, 'toggle-side', true)));
}

/** Redraw the sheet's side tasks if it's open on this task. */
function refreshSheet(id) {
  if (els.editSheet.open && state.editing === id) renderSheetSides();
}

els.sideForm.addEventListener('submit', (event) => {
  event.preventDefault();
  const text = els.sideText.value.trim();
  if (!text) return;
  addSide(state.editing, text);
  els.sideText.value = '';
  els.sideText.focus();
});

/** Keep a side task that was typed but not entered when Save or a move closes the sheet. */
function addPendingSide() {
  const text = els.sideText.value.trim();
  els.sideText.value = '';
  if (text) addSide(state.editing, text);
}

els.moveButtons.addEventListener('click', (event) => {
  const target = event.target.closest('[data-move]');
  if (!target) return;
  checkDay();
  const text = els.editText.value.trim();
  addPendingSide();
  els.editSheet.close();
  moveTask(state.editing, target.dataset.move, text);
});

els.sheetSides.addEventListener('click', (event) => {
  const target = event.target.closest('[data-sheet-action]');
  if (!target) return;
  checkDay();
  const sideId = target.closest('[data-side-id]').dataset.sideId;
  if (target.dataset.sheetAction === 'toggle-side') toggleSide(state.editing, sideId);
  else if (target.dataset.sheetAction === 'remove-side') removeSide(state.editing, sideId);
});

els.editForm.addEventListener('submit', (event) => {
  event.preventDefault();
  const text = els.editText.value.trim();
  if (!text) return els.editText.focus();
  addPendingSide();
  els.editSheet.close();
  editTask(state.editing, text);
});
$('#edit-cancel').addEventListener('click', () => els.editSheet.close());
$('#edit-delete').addEventListener('click', () => {
  els.editSheet.close();
  deleteTask(state.editing);
});

// Tapping the dimmed area closes a sheet (for browsers without closedby).
document.querySelectorAll('dialog.sheet').forEach((dialog) => {
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) dialog.close();
  });
});

// ---------- Menu: backup, storage, install ----------

$('#menu-btn').addEventListener('click', () => {
  renderStorageStatus();
  els.menuSheet.showModal();
});
$('#menu-close').addEventListener('click', () => els.menuSheet.close());

$('#export-btn').addEventListener('click', () => {
  const n = now();
  const backup = makeBackup([...state.tasks.values()], n);
  const blob = new Blob([JSON.stringify(backup, null, 1)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = h('a', { href: url, download: backupFileName(n) });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
  els.menuSheet.close();
  showToast(`Backup exported: ${backup.tasks.length} tasks`);
});

$('#import-btn').addEventListener('click', () => els.importFile.click());

els.importFile.addEventListener('change', async () => {
  const file = els.importFile.files[0];
  els.importFile.value = '';
  if (!file) return;
  els.menuSheet.close();
  try {
    const parsed = parseBackup(await file.text());
    state.pendingImport = parsed;
    const count = parsed.tasks.length;
    const from = parsed.exportedAt ? ` from ${parsed.exportedAt}` : '';
    const skipped = parsed.skipped ? ` ${parsed.skipped} damaged ${parsed.skipped === 1 ? 'entry was' : 'entries were'} skipped.` : '';
    els.importSummary.textContent = `This backup${from} has ${count} ${count === 1 ? 'task' : 'tasks'}.${skipped} `
      + '“Add to my tasks” keeps what’s on this phone and adds the backup’s tasks. '
      + '“Replace” leaves only the backup’s tasks.';
    els.importSheet.showModal();
  } catch (err) {
    showToast(err.message || 'That file couldn’t be read.');
  }
});

async function runImport(replace) {
  const parsed = state.pendingImport;
  state.pendingImport = null;
  els.importSheet.close();
  if (!parsed) return;
  try {
    if (replace) {
      await state.db.replaceAll(parsed.tasks);
      state.tasks = new Map(parsed.tasks.map((t) => [t.id, t]));
    } else {
      await state.db.putMany(parsed.tasks);
      parsed.tasks.forEach((t) => state.tasks.set(t.id, t));
    }
    state.lastOrder = Math.max(state.lastOrder, ...parsed.tasks.map((t) => t.order || 0));
    render();
    showToast(`Imported ${parsed.tasks.length} ${parsed.tasks.length === 1 ? 'task' : 'tasks'}`);
  } catch (err) {
    console.error(err);
    showToast('The import didn’t finish. Your tasks are unchanged.');
  }
}

$('#import-merge').addEventListener('click', () => runImport(false));
$('#import-replace').addEventListener('click', () => runImport(true));
$('#import-cancel').addEventListener('click', () => {
  state.pendingImport = null;
  els.importSheet.close();
});

async function requestPersistentStorage() {
  if (!navigator.storage?.persist) {
    state.storage = 'unsupported';
    return;
  }
  try {
    state.storage = (await navigator.storage.persisted()) || (await navigator.storage.persist())
      ? 'persistent'
      : 'best-effort';
  } catch {
    state.storage = 'best-effort';
  }
}

function renderStorageStatus() {
  const messages = {
    checking: 'Checking storage…',
    persistent: 'Storage is persistent: the phone won’t clear your tasks to free up space.',
    'best-effort': 'Storage isn’t persistent yet, so the phone could clear it if space runs very low. Installing the app usually fixes this. A backup keeps you safe either way.',
    unsupported: 'This browser can’t make storage persistent. Keep a backup to be safe.',
  };
  els.storageStatus.textContent = messages[state.storage];
}

window.addEventListener('beforeinstallprompt', (event) => {
  state.installPrompt = event;
  els.installBtn.hidden = false;
});
els.installBtn.addEventListener('click', async () => {
  const prompt = state.installPrompt;
  state.installPrompt = null;
  els.installBtn.hidden = true;
  els.menuSheet.close();
  try {
    await prompt?.prompt();
  } catch (err) {
    console.warn(err);
  }
});
window.addEventListener('appinstalled', () => {
  els.installBtn.hidden = true;
  requestPersistentStorage();
});

// ---------- Fake clock badge ----------

if (isFakeClock) {
  els.testClock.hidden = false;
  const fmt = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'medium' });
  const tick = () => { els.testClock.textContent = `Test clock · ${fmt.format(now())}`; };
  tick();
  setInterval(tick, 1000);
}

// ---------- Start ----------

const memoryDB = {
  getAll: async () => [],
  put: async () => {},
  putMany: async () => {},
  remove: async () => {},
  replaceAll: async () => {},
};

async function start() {
  try {
    state.db = await openTaskDB(DB_NAME);
    const tasks = await state.db.getAll();
    for (const task of tasks) {
      state.tasks.set(task.id, task);
      state.lastOrder = Math.max(state.lastOrder, task.order || 0);
    }
  } catch (err) {
    console.error(err);
    state.db = memoryDB;
    showToast('Storage isn’t available, so tasks won’t be saved.');
  }
  render();
  checkDay();
  await requestPersistentStorage();
  renderStorageStatus();
}

start();

if ('serviceWorker' in navigator) {
  const hadController = Boolean(navigator.serviceWorker.controller);
  navigator.serviceWorker.register('./sw.js').catch((err) => console.warn('Offline support unavailable:', err));
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (hadController) showToast('A new version is ready', 'Reload', () => location.reload());
  });
}

// Small hook for automated tests and debugging.
window.tasksApp = { state, now, render, checkDay };
