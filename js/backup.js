// Backup files: a JSON document with every task, current and past.

import { LISTS, localDateString } from './periods.js';
import { MAX_SIDES } from './tasks.js';

export const BACKUP_FORMAT = 'tasks-pwa-backup';
export const BACKUP_VERSION = 1;

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_TEXT = 500;

const pad = (n) => String(n).padStart(2, '0');

export function backupFileName(now) {
  return `tasks-backup-${localDateString(now)}.json`;
}

export function makeBackup(tasks, now) {
  const time = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: `${localDateString(now)} ${time}`, // local wall-clock time
    tasks: tasks.map(cleanTask).filter(Boolean),
  };
}

/** Keep only known fields with the right types; null if the task is unusable. */
export function cleanTask(t) {
  if (!t || typeof t !== 'object') return null;
  if (typeof t.id !== 'string' || !t.id) return null;
  if (!LISTS.includes(t.list)) return null;
  if (typeof t.text !== 'string' || !t.text.trim()) return null;
  if (!DATE_RE.test(t.periodStart) || !DATE_RE.test(t.periodEnd)) return null;
  if (t.periodStart > t.periodEnd) return null;
  const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
  const task = {
    id: t.id,
    list: t.list,
    text: t.text.trim().slice(0, MAX_TEXT),
    done: t.done === true,
    doneAt: t.done === true ? num(t.doneAt) : null,
    createdAt: num(t.createdAt) ?? 0,
    order: num(t.order) ?? num(t.createdAt) ?? 0,
    periodStart: t.periodStart,
    periodEnd: t.periodEnd,
  };
  if (typeof t.carriedFrom === 'string') task.carriedFrom = t.carriedFrom;
  if (typeof t.carriedTo === 'string') task.carriedTo = t.carriedTo;
  const sides = cleanSides(t.sides);
  if (sides.length) task.sides = sides;
  return task;
}

/** Valid side tasks only: an id, non-blank text, a done flag; no duplicates. */
function cleanSides(raw) {
  if (!Array.isArray(raw)) return [];
  const sides = [];
  const seen = new Set();
  for (const s of raw) {
    if (sides.length >= MAX_SIDES) break;
    if (!s || typeof s !== 'object') continue;
    if (typeof s.id !== 'string' || !s.id || seen.has(s.id)) continue;
    if (typeof s.text !== 'string' || !s.text.trim()) continue;
    seen.add(s.id);
    sides.push({ id: s.id, text: s.text.trim().slice(0, MAX_TEXT), done: s.done === true });
  }
  return sides;
}

/** Parse a backup file's text. Throws an Error with a readable message. */
export function parseBackup(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('That file isn’t a backup from this app.');
  }
  if (!data || data.format !== BACKUP_FORMAT || !Array.isArray(data.tasks)) {
    throw new Error('That file isn’t a backup from this app.');
  }
  if (typeof data.version !== 'number' || data.version > BACKUP_VERSION) {
    throw new Error('This backup was made by a newer version of the app.');
  }
  const tasks = [];
  const seen = new Set();
  let skipped = 0;
  for (const raw of data.tasks) {
    const task = cleanTask(raw);
    if (!task || seen.has(task.id)) {
      skipped += 1;
      continue;
    }
    seen.add(task.id);
    tasks.push(task);
  }
  return {
    tasks,
    skipped,
    exportedAt: typeof data.exportedAt === 'string' ? data.exportedAt : null,
  };
}
