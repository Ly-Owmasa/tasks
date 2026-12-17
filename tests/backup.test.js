import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeBackup, parseBackup, backupFileName, BACKUP_FORMAT } from '../js/backup.js';

const now = new Date(2026, 11, 16, 21, 5);
const task = (id, extra = {}) => ({
  id, list: 'daily', text: `Task ${id}`, done: false, doneAt: null,
  createdAt: 1, order: 1, periodStart: '2026-12-16', periodEnd: '2026-12-16', ...extra,
});

test('backup round trip keeps every task', () => {
  const tasks = [
    task('a'),
    task('b', { done: true, doneAt: 5, list: 'weekly', periodStart: '2026-12-14', periodEnd: '2026-12-20' }),
    task('c', { carriedFrom: 'z', list: 'monthly', periodStart: '2026-12-01', periodEnd: '2026-12-31' }),
  ];
  const file = JSON.stringify(makeBackup(tasks, now));
  const parsed = parseBackup(file);
  assert.equal(parsed.skipped, 0);
  assert.equal(parsed.exportedAt, '2026-12-16 21:05');
  assert.deepEqual(parsed.tasks, tasks);
});

test('backup round trip keeps side tasks', () => {
  const tasks = [task('a', {
    sides: [{ id: 's1', text: 'Buy paint', done: false }, { id: 's2', text: 'Tape the edges', done: true }],
  })];
  const parsed = parseBackup(JSON.stringify(makeBackup(tasks, now)));
  assert.deepEqual(parsed.tasks, tasks);
});

test('cleans broken side tasks', () => {
  const raw = task('a', {
    sides: [
      null, 'x', { text: 'no id' }, { id: 'a', text: '   ' },
      { id: 'b', text: '  Keep  ', done: 'yes' }, { id: 'b', text: 'dup' },
      { id: 'c', text: 'C', done: true, extra: 1 },
    ],
  });
  const parsed = parseBackup(JSON.stringify({ format: BACKUP_FORMAT, version: 1, tasks: [raw] }));
  assert.deepEqual(parsed.tasks[0].sides, [
    { id: 'b', text: 'Keep', done: false },
    { id: 'c', text: 'C', done: true },
  ]);
});

test('caps side tasks at 100', () => {
  const sides = Array.from({ length: 150 }, (_, i) => ({ id: `s${i}`, text: `Side ${i}`, done: false }));
  const parsed = parseBackup(JSON.stringify(makeBackup([task('a', { sides })], now)));
  assert.equal(parsed.tasks[0].sides.length, 100);
  assert.equal(parsed.tasks[0].sides[99].id, 's99');
});

test('drops an empty or invalid sides field', () => {
  const file = JSON.stringify({
    format: BACKUP_FORMAT,
    version: 1,
    tasks: [
      task('a', { sides: 'nope' }),
      task('b', { sides: [{ id: 'a', text: '' }] }),
      task('c', { sides: [] }),
    ],
  });
  const parsed = parseBackup(file);
  assert.equal(parsed.tasks.length, 3);
  for (const t of parsed.tasks) assert.equal('sides' in t, false, t.id);
});

test('file name uses the local date', () => {
  assert.equal(backupFileName(new Date(2026, 11, 31, 23, 59)), 'tasks-backup-2026-12-31.json');
});

test('rejects files that are not backups', () => {
  assert.throws(() => parseBackup('not json'), /isn’t a backup/);
  assert.throws(() => parseBackup('{"tasks": []}'), /isn’t a backup/);
  assert.throws(() => parseBackup(JSON.stringify({ format: BACKUP_FORMAT, version: 99, tasks: [] })), /newer version/);
});

test('skips broken or duplicate tasks', () => {
  const file = JSON.stringify({
    format: BACKUP_FORMAT,
    version: 1,
    tasks: [
      task('ok'),
      task('ok'),
      task('x', { list: 'yearly' }),
      task('y', { periodEnd: '16/12/2026' }),
      task('z', { text: '   ' }),
      null,
    ],
  });
  const parsed = parseBackup(file);
  assert.deepEqual(parsed.tasks.map((t) => t.id), ['ok']);
  assert.equal(parsed.skipped, 5);
});
