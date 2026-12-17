// Side tasks and moving a task to another list. Pure functions: they never
// read the clock and never change the task they're given.

import { LISTS, periodFor } from './periods.js';

export const MAX_SIDES = 100;
const MAX_TEXT = 500;

/** A task's side tasks; older tasks have none stored. */
export function sidesOf(task) {
  return Array.isArray(task.sides) ? task.sides : [];
}

export function withSideAdded(task, id, text) {
  const clean = String(text).trim().slice(0, MAX_TEXT);
  const sides = sidesOf(task);
  if (!clean || sides.length >= MAX_SIDES) return task;
  return { ...task, sides: [...sides, { id, text: clean, done: false }] };
}

export function withSideToggled(task, sideId) {
  return {
    ...task,
    sides: sidesOf(task).map((s) => (s.id === sideId ? { ...s, done: !s.done } : s)),
  };
}

export function withSideRemoved(task, sideId) {
  return { ...task, sides: sidesOf(task).filter((s) => s.id !== sideId) };
}

/** The same task, re-dated to `list`'s current period and placed by `order`. */
export function movedTask(task, list, now, order) {
  const period = periodFor(list, now);
  return { ...task, list, periodStart: period.start, periodEnd: period.end, order };
}

/** Fresh, unchecked copies of the side tasks that weren't done. */
export function unfinishedSides(task, makeId) {
  return sidesOf(task)
    .filter((s) => !s.done)
    .map((s) => ({ id: makeId(), text: s.text, done: false }));
}

/** The lists a task can be moved to. */
export function moveTargets(list) {
  return LISTS.filter((l) => l !== list);
}
