# Side tasks and "Move to" — design (approved 2026-12-17)

## Intent

Two additions to the edit sheet that opens from a task's ⋯ button (or a long-press):

- **Side tasks**: break a bigger task into smaller steps that can be checked off on their own.
- **Move to**: rescue a task that won't fit its current day, week or month by moving it to
  another list, instead of letting it drop into Past.

## Goals

- In the edit sheet: a "Side tasks" section listing the task's side tasks, each with a check
  circle and a × to remove it, plus an "Add a side task…" field (type, press enter).
- In the lists: side tasks sit indented under their task, each with its own smaller check circle
  that you tap to check off. Tap targets stay at least 44 px.
- Checking off every side task does **not** check off the main task.
- Side tasks are saved as soon as they're added, checked or removed. Save and Cancel apply only
  to the task's wording.
- Side tasks go wherever their task goes: into Past at the end of its period (shown done / not
  done, read-only), and when the task is moved.
- **Add back** from Past brings back the task with only its unfinished side tasks, unchecked.
- The "X of Y done" header still counts main tasks only.
- "Move to" shows the two lists the task isn't in (a Weekly task offers Daily and Monthly).
- Moving keeps the wording, check mark and side tasks, gives the task the new list's current
  period dates (and puts it at the end of that list), closes the sheet, and shows
  "Moved to today / this week / this month" with **Undo**.
- Backups export and import side tasks.

## Non-goals

- No editing a side task's wording (remove and re-add instead).
- No side tasks of side tasks.
- No reordering side tasks.
- Tasks already in Past get neither side-task editing nor Move to (they have Add back; the sheet
  still offers edit wording and Delete there as before).

## Anti-goals

- Losing side tasks at a rollover, a move, an Add back or a backup round trip.
- A cluttered list: side tasks must read as quieter than their main task.

## Constraints

- Plain HTML, CSS and JS, no build step; works offline; installed phone app updates through the
  service worker, so `VERSION` in `sw.js` must be bumped.
- Existing data and older backups (no side tasks) must keep working unchanged.
- Rollover logic stays driven by each task's local `periodStart` / `periodEnd` dates.

## Approaches

Side-task storage:

1. **Array inside the task record** (`sides: [{ id, text, done }]`). *Chosen.* One record, so
   side tasks roll over, move, back up and restore with their task automatically, and every
   change is one atomic write. No IndexedDB schema change.
2. Separate task records with a `parentId`. Reuses row code, but every rollover, move, Add back,
   delete-with-undo and import must keep children in sync, and Past/list splitting must filter
   them out. More ways to lose or orphan side tasks.

Moving:

1. **Re-date the task in place** (new `list`, `periodStart`, `periodEnd`, `order`). *Chosen.*
   It's the same task, so its id, check mark and side tasks stay; Undo restores just those four
   fields.
2. Copy to the new list and leave the original (like Add back). Leaves a stray copy that would
   later show up in Past as unfinished, which is not what "move" means.

These were my calls (the user described outcomes and handed over the how).

## Builder's calls

- In the sheet, × removes a side task immediately, without an undo toast (the toast can't be
  reached while the sheet is open; re-adding is quick).
- If the wording was changed in the sheet before tapping a Move button, the new wording is saved
  with the move.
- Undo after a move restores only the list, dates and order; side-task checks made in between stay.
- Backups stay format version 1: side tasks are an optional field, so old backups import fine.
  Each side task is validated (id, text trimmed to 1–500 chars, done flag); at most 100 per task.
