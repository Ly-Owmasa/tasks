// Period logic. Every period date is a local calendar date written as
// "YYYY-MM-DD" (never a UTC date). A task belongs to the period it was
// created in and becomes "past" once today's local date is after the
// period's last day. Nothing here reads the real clock: callers pass `now`,
// which is what makes the rollovers testable with a fake clock.

export const LISTS = ['daily', 'weekly', 'monthly'];

const pad = (n, width = 2) => String(n).padStart(width, '0');

/** Local calendar date of `date` as "YYYY-MM-DD". */
export function localDateString(date) {
  return `${pad(date.getFullYear(), 4)}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** "YYYY-MM-DD" -> Date at local noon (noon keeps DST shifts away from the date). */
export function parseLocalDate(str) {
  const [y, m, d] = str.split('-').map(Number);
  return new Date(y, m - 1, d, 12);
}

/**
 * The period a task added to `list` at `now` belongs to.
 * Daily: that day. Weekly: Monday to Sunday. Monthly: 1st to last day.
 */
export function periodFor(list, now) {
  const y = now.getFullYear();
  const m = now.getMonth();
  const d = now.getDate();
  let start;
  let end;
  switch (list) {
    case 'daily':
      start = end = new Date(y, m, d, 12);
      break;
    case 'weekly': {
      const sinceMonday = (now.getDay() + 6) % 7; // Mon 0 ... Sun 6
      start = new Date(y, m, d - sinceMonday, 12);
      end = new Date(y, m, d - sinceMonday + 6, 12);
      break;
    }
    case 'monthly':
      start = new Date(y, m, 1, 12);
      end = new Date(y, m + 1, 0, 12); // day 0 of next month = last day of this one
      break;
    default:
      throw new Error(`Unknown list: ${list}`);
  }
  return { start: localDateString(start), end: localDateString(end) };
}

/** True once the local date at `now` is after the task's period. */
export function isPast(task, now) {
  return task.periodEnd < localDateString(now);
}

/**
 * The first instant of the next local day. Where a DST change skips
 * midnight, the Date constructor moves forward to the first valid time.
 */
export function nextMidnight(now) {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 0, 0);
}

const byOrder = (a, b) => (a.order ?? a.createdAt ?? 0) - (b.order ?? b.createdAt ?? 0);

/** Split tasks into the three current lists and the past. */
export function splitTasks(tasks, now) {
  const today = localDateString(now);
  const current = { daily: [], weekly: [], monthly: [] };
  const past = [];
  for (const task of tasks) {
    if (task.periodEnd < today) past.push(task);
    else current[task.list].push(task);
  }
  for (const list of LISTS) current[list].sort(byOrder);
  return { current, past };
}

/**
 * Group past tasks by list and period, most recent period first.
 * Periods that end on the same day show the shortest one first.
 */
export function groupPast(pastTasks) {
  const groups = new Map();
  for (const task of pastTasks) {
    const key = `${task.list}|${task.periodStart}`;
    if (!groups.has(key)) {
      groups.set(key, {
        key,
        list: task.list,
        periodStart: task.periodStart,
        periodEnd: task.periodEnd,
        tasks: [],
      });
    }
    groups.get(key).tasks.push(task);
  }
  const rank = { daily: 0, weekly: 1, monthly: 2 };
  return [...groups.values()]
    .map((g) => ({ ...g, tasks: g.tasks.sort(byOrder) }))
    .sort((a, b) =>
      a.periodEnd !== b.periodEnd
        ? (a.periodEnd < b.periodEnd ? 1 : -1)
        : rank[a.list] - rank[b.list]);
}

/**
 * Human title for a period, in the phone's language.
 * `now` decides whether the year needs showing.
 */
export function periodTitle(list, periodStart, periodEnd, now, locale) {
  const start = parseLocalDate(periodStart);
  const end = parseLocalDate(periodEnd);
  const otherYear = end.getFullYear() !== now.getFullYear() || start.getFullYear() !== now.getFullYear();
  const year = otherYear ? { year: 'numeric' } : {};
  if (list === 'daily') {
    return new Intl.DateTimeFormat(locale, { weekday: 'long', day: 'numeric', month: 'long', ...year }).format(start);
  }
  if (list === 'weekly') {
    return new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long', ...year }).formatRange(start, end);
  }
  return new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric' }).format(start);
}
