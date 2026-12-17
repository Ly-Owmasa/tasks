// Side tasks and moving between lists. Pure functions: every `now` is a fake
// clock reading. Run in many time zones with: node tests/run-timezones.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_SIDES, sidesOf, withSideAdded, withSideToggled, withSideRemoved,
  movedTask, unfinishedSides, moveTargets,
} from '../js/tasks.js';
import { splitTasks } from '../js/periods.js';

const tz = process.env.TZ || Intl.DateTimeFormat().resolvedOptions().timeZone;

/** Local wall-clock time (month is 1-12). */
const at = (y, mo, d, h = 0, mi = 0) => new Date(y, mo - 1, d, h, mi);

const base = (extra = {}) => ({
  id: 't1', list: 'daily', text: 'Paint the hallway', done: false, doneAt: null,
  createdAt: 1, order: 1, periodStart: '2026-12-17', periodEnd: '2026-12-17', ...extra,
});
const side = (id, text, done = false) => ({ id, text, done });

test(`[${tz}] sidesOf treats a task without side tasks as having none`, () => {
  assert.deepEqual(sidesOf({}), []);
  assert.deepEqual(sidesOf(base({ sides: [side('s1', 'A')] })), [side('s1', 'A')]);
});

test(`[${tz}] withSideAdded appends a trimmed, unchecked side task without mutating`, () => {
  const task = base();
  const next = withSideAdded(task, 's1', '  Buy paint ');
  assert.deepEqual(next.sides, [{ id: 's1', text: 'Buy paint', done: false }]);
  assert.equal('sides' in task, false);
  assert.equal(next.text, task.text);
});

test(`[${tz}] withSideAdded ignores blank text`, () => {
  const task = base();
  assert.equal(withSideAdded(task, 's1', '   '), task);
});

test(`[${tz}] withSideAdded stops at MAX_SIDES`, () => {
  assert.equal(MAX_SIDES, 100);
  const full = base({ sides: Array.from({ length: 100 }, (_, i) => side(`s${i}`, `Side ${i}`)) });
  assert.equal(withSideAdded(full, 'extra', 'One more'), full);
});

test(`[${tz}] withSideAdded keeps at most 500 characters`, () => {
  const next = withSideAdded(base(), 's1', 'a'.repeat(600));
  assert.equal(next.sides[0].text.length, 500);
});

test(`[${tz}] withSideToggled flips only that side task`, () => {
  const task = base({ sides: [side('s1', 'A'), side('s2', 'B')] });
  const once = withSideToggled(task, 's2');
  assert.deepEqual(once.sides, [side('s1', 'A'), side('s2', 'B', true)]);
  assert.deepEqual(task.sides, [side('s1', 'A'), side('s2', 'B')]);
  const twice = withSideToggled(once, 's2');
  assert.deepEqual(twice.sides, [side('s1', 'A'), side('s2', 'B', false)]);
});

test(`[${tz}] withSideRemoved removes only that side task`, () => {
  const task = base({ sides: [side('s1', 'A'), side('s2', 'B')] });
  assert.deepEqual(withSideRemoved(task, 's1').sides, [side('s2', 'B')]);
  assert.equal(task.sides.length, 2);
});

test(`[${tz}] movedTask re-dates to the target list's current period and keeps the rest`, () => {
  const task = base({ done: true, doneAt: 5, sides: [side('s1', 'A')] });
  const n = at(2026, 12, 17, 9, 0);

  const weekly = movedTask(task, 'weekly', n, 99);
  assert.deepEqual(weekly, {
    ...task, list: 'weekly', periodStart: '2026-12-14', periodEnd: '2026-12-20', order: 99,
  });
  assert.equal(task.list, 'daily');

  const monthly = movedTask(task, 'monthly', n, 100);
  assert.equal(monthly.periodStart, '2026-12-01');
  assert.equal(monthly.periodEnd, '2026-12-31');
  assert.deepEqual(monthly.sides, task.sides);
});

test(`[${tz}] movedTask to daily uses today's date`, () => {
  const weeklyTask = base({ list: 'weekly', periodStart: '2026-12-28', periodEnd: '2027-01-03' });
  const daily = movedTask(weeklyTask, 'daily', at(2027, 1, 3, 23, 59), 7);
  assert.equal(daily.list, 'daily');
  assert.equal(daily.periodStart, '2027-01-03');
  assert.equal(daily.periodEnd, '2027-01-03');
});

test(`[${tz}] a task moved to weekly stays until Sunday night, then goes to Past with its side tasks`, () => {
  const task = base({ sides: [side('s1', 'A'), side('s2', 'B', true)] });
  const moved = movedTask(task, 'weekly', at(2026, 12, 17, 9, 0), 2);

  const friday = splitTasks([moved], at(2026, 12, 18, 23, 0));
  assert.deepEqual(friday.current.daily, []);
  assert.deepEqual(friday.current.weekly, [moved]);
  assert.deepEqual(friday.current.weekly[0].sides, task.sides);

  const monday = splitTasks([moved], at(2026, 12, 21, 0, 0));
  assert.deepEqual(monday.current.weekly, []);
  assert.deepEqual(monday.past, [moved]);
  assert.deepEqual(monday.past[0].sides, task.sides);
});

test(`[${tz}] unfinishedSides copies only open side tasks with fresh ids`, () => {
  const task = base({ sides: [side('s1', 'A'), side('s2', 'B', true), side('s3', 'C')] });
  let n = 0;
  const makeId = () => `n${(n += 1)}`;
  assert.deepEqual(unfinishedSides(task, makeId), [
    { id: 'n1', text: 'A', done: false },
    { id: 'n2', text: 'C', done: false },
  ]);
  assert.deepEqual(unfinishedSides(base(), makeId), []);
});

test(`[${tz}] moveTargets lists the other two lists in order`, () => {
  assert.deepEqual(moveTargets('daily'), ['weekly', 'monthly']);
  assert.deepEqual(moveTargets('weekly'), ['daily', 'monthly']);
  assert.deepEqual(moveTargets('monthly'), ['daily', 'weekly']);
});
