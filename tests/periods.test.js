// Rollover tests. The period logic never reads the real clock, so every
// `now` below is a fake clock reading. Run in many time zones with:
//   node tests/run-timezones.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  localDateString, parseLocalDate, periodFor, isPast, nextMidnight,
  splitTasks, groupPast, periodTitle,
} from '../js/periods.js';

const tz = process.env.TZ || Intl.DateTimeFormat().resolvedOptions().timeZone;

/** Local wall-clock time (month is 1-12). */
const at = (y, mo, d, h = 0, mi = 0, s = 0, ms = 0) => new Date(y, mo - 1, d, h, mi, s, ms);

let seq = 0;
function makeTask(list, createdAt, extra = {}) {
  const p = periodFor(list, createdAt);
  seq += 1;
  return {
    id: `t${seq}`, list, text: `task ${seq}`, done: false,
    createdAt: +createdAt, order: +createdAt,
    periodStart: p.start, periodEnd: p.end, ...extra,
  };
}

const LAST_MS = [23, 59, 59, 999];

test(`[${tz}] task dates are local calendar dates, not UTC`, () => {
  const late = at(2026, 12, 16, 23, 30);
  const early = at(2026, 12, 17, 0, 30);
  assert.equal(localDateString(late), '2026-12-16');
  assert.equal(localDateString(early), '2026-12-17');
  assert.equal(periodFor('daily', late).start, '2026-12-16');
  assert.equal(periodFor('daily', early).start, '2026-12-17');
  // In any zone away from UTC, one of these differs from the UTC date:
  // proof that the UTC date would have been wrong there.
  const offsetMin = late.getTimezoneOffset();
  if (offsetMin < -30) assert.equal(early.toISOString().slice(0, 10), '2026-12-16');
  if (offsetMin > 30) assert.equal(late.toISOString().slice(0, 10), '2026-12-17');
});

test(`[${tz}] daily: done and open tasks move to Past at local midnight`, () => {
  const open = makeTask('daily', at(2026, 12, 16, 8));
  const done = makeTask('daily', at(2026, 12, 16, 23, 59), { done: true });
  for (const t of [open, done]) {
    assert.equal(t.periodStart, '2026-12-16');
    assert.equal(t.periodEnd, '2026-12-16');
    assert.equal(isPast(t, at(2026, 12, 16, ...LAST_MS)), false, 'still today at 23:59:59.999');
    assert.equal(isPast(t, at(2026, 12, 17, 0, 0, 0)), true, 'past at 00:00 the next day');
  }
});

test(`[${tz}] weekly: tasks stay Monday to Sunday night, checked or not`, () => {
  const done = makeTask('weekly', at(2026, 12, 16, 10), { done: true }); // Wednesday
  assert.deepEqual([done.periodStart, done.periodEnd], ['2026-12-14', '2026-12-20']);
  assert.equal(isPast(done, at(2026, 12, 14, 0, 0)), false, 'Monday');
  assert.equal(isPast(done, at(2026, 12, 20, ...LAST_MS)), false, 'Sunday 23:59:59.999');
  assert.equal(isPast(done, at(2026, 12, 21, 0, 0)), true, 'Monday 00:00');

  // Sunday belongs to the week that ends that night; Monday starts a new one.
  assert.deepEqual(periodFor('weekly', at(2026, 12, 20, 23, 59)), { start: '2026-12-14', end: '2026-12-20' });
  assert.deepEqual(periodFor('weekly', at(2026, 12, 21, 0, 0)), { start: '2026-12-21', end: '2026-12-27' });
});

test(`[${tz}] monthly: tasks stay until the last day of the month ends`, () => {
  const t = makeTask('monthly', at(2026, 12, 3, 9), { done: true });
  assert.deepEqual([t.periodStart, t.periodEnd], ['2026-12-01', '2026-12-31']);
  assert.equal(isPast(t, at(2026, 12, 31, ...LAST_MS)), false);
  assert.equal(isPast(t, at(2027, 1, 1, 0, 0)), true);

  assert.equal(periodFor('monthly', at(2027, 2, 10)).end, '2027-02-28');
  assert.equal(periodFor('monthly', at(2028, 2, 10)).end, '2028-02-29', 'leap year');
  assert.equal(periodFor('monthly', at(2026, 4, 30)).end, '2026-04-30');
  const nov = makeTask('monthly', at(2026, 11, 30, 23));
  assert.equal(isPast(nov, at(2026, 11, 30, ...LAST_MS)), false);
  assert.equal(isPast(nov, at(2026, 12, 1, 0, 0)), true);
});

test(`[${tz}] year rollover: 31 December to 1 January`, () => {
  const daily = makeTask('daily', at(2026, 12, 31, 20));
  const weekly = makeTask('weekly', at(2026, 12, 31, 20)); // Thursday
  const monthly = makeTask('monthly', at(2026, 12, 31, 20));
  const before = at(2026, 12, 31, ...LAST_MS);
  const after = at(2027, 1, 1, 0, 0);

  assert.deepEqual([weekly.periodStart, weekly.periodEnd], ['2026-12-28', '2027-01-03']);
  for (const t of [daily, weekly, monthly]) assert.equal(isPast(t, before), false);
  assert.equal(isPast(daily, after), true);
  assert.equal(isPast(monthly, after), true);
  assert.equal(isPast(weekly, after), false, 'the week runs into January');
  assert.equal(isPast(weekly, at(2027, 1, 3, ...LAST_MS)), false);
  assert.equal(isPast(weekly, at(2027, 1, 4, 0, 0)), true);

  assert.deepEqual(periodFor('daily', after), { start: '2027-01-01', end: '2027-01-01' });
  assert.deepEqual(periodFor('weekly', after), { start: '2026-12-28', end: '2027-01-03' });
  assert.deepEqual(periodFor('monthly', after), { start: '2027-01-01', end: '2027-01-31' });
});

test(`[${tz}] app closed for days: Past is worked out from the saved dates`, () => {
  const tasks = [
    makeTask('daily', at(2026, 12, 10, 9)),
    makeTask('daily', at(2026, 12, 16, 9), { done: true }),
    makeTask('weekly', at(2026, 12, 8, 9)),
    makeTask('weekly', at(2026, 12, 15, 9)),
    makeTask('monthly', at(2026, 11, 20, 9)),
    makeTask('monthly', at(2026, 12, 2, 9)),
  ];
  const ids = (list) => list.map((t) => t.id);
  const [d10, d16, w8, w15, mNov, mDec] = tasks;

  let { current, past } = splitTasks(tasks, at(2026, 12, 16, 12));
  assert.deepEqual(ids(current.daily), [d16.id]);
  assert.deepEqual(ids(current.weekly), [w15.id]);
  assert.deepEqual(ids(current.monthly), [mDec.id]);
  assert.deepEqual(ids(past).sort(), [d10.id, w8.id, mNov.id].sort());

  // Reopened five weeks later: everything is past.
  ({ current, past } = splitTasks(tasks, at(2027, 1, 22, 7)));
  assert.equal(current.daily.length + current.weekly.length + current.monthly.length, 0);
  assert.equal(past.length, tasks.length);
});

test(`[${tz}] periods are right for every day of 2026 to 2028`, () => {
  for (let day = at(2026, 1, 1, 12); day.getFullYear() < 2029; day = new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1, 12)) {
    const y = day.getFullYear();
    const m = day.getMonth();
    const d = day.getDate();
    for (const now of [new Date(y, m, d, 0, 0, 0, 1), new Date(y, m, d, 12), new Date(y, m, d, ...LAST_MS)]) {
      const today = localDateString(now);
      assert.equal(today, localDateString(day));

      const daily = periodFor('daily', now);
      assert.deepEqual(daily, { start: today, end: today });

      const week = periodFor('weekly', now);
      const ws = parseLocalDate(week.start);
      const we = parseLocalDate(week.end);
      assert.equal(ws.getDay(), 1, `${today}: week starts on Monday`);
      assert.equal(we.getDay(), 0, `${today}: week ends on Sunday`);
      assert.ok(week.start <= today && today <= week.end, `${today} inside ${week.start}..${week.end}`);
      assert.equal(localDateString(new Date(ws.getFullYear(), ws.getMonth(), ws.getDate() + 6, 12)), week.end);

      const month = periodFor('monthly', now);
      assert.equal(month.start, `${today.slice(0, 7)}-01`);
      assert.equal(month.end.slice(0, 7), today.slice(0, 7));
      const me = parseLocalDate(month.end);
      assert.equal(new Date(me.getFullYear(), me.getMonth(), me.getDate() + 1, 12).getDate(), 1, `${month.end} is the last day`);
    }
  }
});

test(`[${tz}] the midnight timer targets the first instant of the next day, including DST days`, () => {
  for (let day = at(2026, 1, 1, 12); day.getFullYear() < 2029; day = new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1, 12)) {
    const y = day.getFullYear();
    const m = day.getMonth();
    const d = day.getDate();
    const tomorrow = localDateString(new Date(y, m, d + 1, 12));
    for (const now of [new Date(y, m, d, 0, 0, 0, 1), new Date(y, m, d, 12), new Date(y, m, d, ...LAST_MS)]) {
      const midnight = nextMidnight(now);
      assert.ok(midnight > now);
      assert.equal(localDateString(midnight), tomorrow, `${localDateString(now)} -> ${tomorrow}`);
      assert.equal(localDateString(new Date(midnight - 1)), localDateString(now), 'one ms earlier is still today');
      assert.ok(midnight - now <= 25 * 3600 * 1000, 'never more than 25 h away');
    }
  }
});

test(`[${tz}] Past groups: newest period first, labelled per list`, () => {
  const tasks = [
    makeTask('daily', at(2026, 12, 13, 9)),
    makeTask('weekly', at(2026, 12, 9, 9)), // week 7-13 Dec
    makeTask('daily', at(2026, 12, 15, 9)),
    makeTask('daily', at(2026, 12, 15, 10), { done: true }),
    makeTask('monthly', at(2026, 11, 2, 9)),
  ];
  const groups = groupPast(splitTasks(tasks, at(2026, 12, 16, 9)).past);
  assert.deepEqual(groups.map((g) => g.key), [
    'daily|2026-12-15', 'daily|2026-12-13', 'weekly|2026-12-07', 'monthly|2026-11-01',
  ]);
  assert.equal(groups[0].tasks.length, 2);
  assert.equal(groups[0].tasks.filter((t) => t.done).length, 1);

  const now = at(2026, 12, 16, 9);
  assert.match(periodTitle('daily', '2026-12-15', '2026-12-15', now, 'en-GB'), /^Tuesday,? 15 December$/);
  assert.match(periodTitle('weekly', '2026-12-07', '2026-12-13', now, 'en-GB'), /^7\s?–\s?13 December$/);
  assert.equal(periodTitle('monthly', '2026-11-01', '2026-11-30', now, 'en-GB'), 'November 2026');
  assert.match(periodTitle('daily', '2025-12-31', '2025-12-31', now, 'en-GB'), /2025/);
});
