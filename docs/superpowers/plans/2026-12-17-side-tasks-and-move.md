# Side Tasks and Move To Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add side tasks (checkable steps under a task) and "Move to" another list, both from the task's edit sheet.

**Architecture:** Side tasks live inside their task's IndexedDB record as `sides: [{ id, text, done }]`, so rollovers, moves, Add back, delete-undo and backups carry them for free. Moving re-dates the task in place with the target list's current period. Pure logic goes in a new `js/tasks.js` (unit-tested in Node); `js/app.js` wires it to the UI.

**Tech Stack:** Plain ES modules, HTML, CSS; IndexedDB; service worker; `node:test`.

**Spec:** `docs/superpowers/specs/2026-12-17-side-tasks-and-move-design.md`

## Global Constraints

- No framework, no build step, no new dependencies. Works offline: every new file goes in `ASSETS` in `sw.js`.
- `sw.js` `VERSION` becomes `'v4'` (once, in Task 3).
- Tap targets at least 44 px; colours only from the existing CSS variables.
- Side-task text: trimmed, 1–500 characters. At most 100 side tasks per task (`MAX_SIDES = 100`).
- Exact copy: section labels "Side tasks" and "Move to"; field placeholder "Add a side task…"; move buttons "Daily", "Weekly", "Monthly"; toast "Moved to today" / "Moved to this week" / "Moved to this month" with action "Undo"; remove button label `Remove side task “<text>”`.
- The "X of Y done" header counts main tasks only.
- Tasks already past get no side-task editing and no Move to.
- Older records and backups without `sides` keep working; backup format stays version 1.
- Commits: run with `$env:TZ = 'UTC'` in the same command; author is the repo-local `Ly-Owmasa` noreply identity.

## Review Focus

1. Pressing Enter in "Add a side task…" adds the side task and keeps the sheet open; it must not submit the wording form or close the sheet. (Task 3, browser check C)
2. Many side tasks, or a 200-character one, at 360 px: no horizontal overflow; the sheet scrolls and Save stays reachable. (Task 5, check 4)
3. Checking off a main task that has side tasks flips only the main task, and its strike-through doesn't spread to its side tasks. (Task 3, browser check B)
4. A task moved late at night follows its new period at midnight. For example, at 23:59:30 on 31 Dec 2026, Daily → Weekly stays in Weekly after midnight, while Daily → Monthly goes to Past. (Task 4, browser check B)
5. Deleting a task that has side tasks, then pressing Undo, restores the side tasks. Add back brings only the unfinished ones. (Task 3, browser check D)

---

### Task 1: Side-task and move logic

**Files:**
- Create: `js/tasks.js`
- Create: `tests/tasks.test.js`
- Modify: `tests/run-timezones.mjs` (add `tests/tasks.test.js` to the files it runs)

**Interfaces:**
- Consumes: `LISTS`, `periodFor(list, now)`, `splitTasks(tasks, now)` from `js/periods.js`.
- Produces (all pure, never mutate their input, never read the clock):
  - `MAX_SIDES = 100`
  - `sidesOf(task) -> Array<{id: string, text: string, done: boolean}>` (`[]` when `task.sides` is missing)
  - `withSideAdded(task, id, text) -> task`: appends `{ id, text: text.trim().slice(0, 500), done: false }`. Returns the **same object** if the trimmed text is empty or there are already `MAX_SIDES` side tasks.
  - `withSideToggled(task, sideId) -> task`
  - `withSideRemoved(task, sideId) -> task`
  - `movedTask(task, list, now, order) -> task`: `{ ...task, list, periodStart, periodEnd, order }`, with the dates from `periodFor(list, now)`.
  - `unfinishedSides(task, makeId) -> Array<{id, text, done: false}>`: copies of the not-done side tasks, each with a fresh `makeId()` id, in their original order.
  - `moveTargets(list) -> string[]`: `LISTS` without `list`, in `LISTS` order.

- [ ] **Step 1: Write the failing tests** in `tests/tasks.test.js`. They should follow `tests/periods.test.js`, using `new Date(y, m, d, h, min)` local times.
  - `sidesOf`: `sidesOf({})` deep-equals `[]`.
  - `withSideAdded`:
    - Adding `'  Buy paint '` with id `'s1'` gives `sides` = `[{id:'s1', text:'Buy paint', done:false}]`, and the input object still has no `sides`.
    - Adding `'   '` returns the same object (`===`).
    - Adding to a task with 100 side tasks returns the same object.
    - Adding 600 × `'a'` stores 500 characters.
  - `withSideToggled`: with sides s1 and s2, toggling s2 makes it `done: true` and leaves s1 unchanged. Toggling again makes it false.
  - `withSideRemoved`: removing s1 leaves only s2.
  - `movedTask`:
    - A daily task for `2026-12-17` with `done: true`, `doneAt: 5`, one side task and `order: 1`, moved at `new Date(2026, 11, 17, 9, 0)`:
      - to `'weekly'` with order 99 → `list: 'weekly'`, `periodStart: '2026-12-14'`, `periodEnd: '2026-12-20'`, `order: 99`. `id`, `text`, `done`, `doneAt` and `sides` are unchanged.
      - to `'monthly'` → `2026-12-01`..`2026-12-31`.
    - A weekly task moved to `'daily'` at `new Date(2027, 0, 3, 23, 59)` → `2027-01-03`..`2027-01-03`.
  - `movedTask` with `splitTasks`: the daily task moved to weekly on Thu 2026-12-17 is in `current.weekly` (side tasks included) on Fri 2026-12-18 23:00. On Mon 2026-12-21 00:00 it's in `past`, with its side tasks.
  - `unfinishedSides`: given sides `[s1 open 'A', s2 done 'B', s3 open 'C']` and a `makeId` counter that returns `'n1'`, `'n2'`, the result is `[{id:'n1', text:'A', done:false}, {id:'n2', text:'C', done:false}]`.
  - `moveTargets`:
    - `'daily'` → `['weekly','monthly']`
    - `'weekly'` → `['daily','monthly']`
    - `'monthly'` → `['daily','weekly']`

- [ ] **Step 2: Run it and check that it fails**
  Run: `node --test tests/tasks.test.js`
  Expected: FAIL with "Cannot find module" for `js/tasks.js`.

- [ ] **Step 3: Implement `js/tasks.js`** with the signatures above. It imports `LISTS` and `periodFor` from `./periods.js`.

- [ ] **Step 4: Run the tests in all time zones**
  Run: `node tests/run-timezones.mjs`
  Expected: every zone reports all tests passing, with 0 failures. The tasks tests should be included in each zone's count.

- [ ] **Step 5: Commit**
  Run: `$env:TZ='UTC'; git add js/tasks.js tests/tasks.test.js tests/run-timezones.mjs; git commit -m "Side-task and move logic"`

### Task 2: Backups keep side tasks

**Files:**
- Modify: `js/backup.js` (`cleanTask`)
- Test: `tests/backup.test.js`

**Interfaces:**
- Consumes: `MAX_SIDES` from `js/tasks.js`.
- Produces: `cleanTask(t)` outputs `sides` only when at least one valid side task remains. Each output side is `{ id, text, done }`.

- [ ] **Step 1: Write the failing tests** in `tests/backup.test.js`.
  - `backup round trip keeps side tasks`: a task with `sides: [{id:'s1', text:'Buy paint', done:false}, {id:'s2', text:'Tape the edges', done:true}]` round-trips through `makeBackup` → `JSON.stringify` → `parseBackup`, and the parsed tasks deep-equal the input.
  - `cleans broken side tasks`:
    - The input is `sides: [null, 'x', {text:'no id'}, {id:'a', text:'   '}, {id:'b', text:'  Keep  ', done:'yes'}, {id:'b', text:'dup'}, {id:'c', text:'C', done:true, extra:1}]`.
    - The output is `sides` = `[{id:'b', text:'Keep', done:false}, {id:'c', text:'C', done:true}]`.
  - `caps side tasks at 100`: 150 valid sides go in and 100 come out.
  - `drops an empty or invalid sides field`:
    - `sides: 'nope'` → the output has no `sides` key.
    - `sides: [{id:'a', text:''}]` → no `sides` key.
    - `sides: []` → no `sides` key.

- [ ] **Step 2: Run them and check that they fail**
  Run: `node --test tests/backup.test.js`
  Expected: the 4 new tests FAIL, because `sides` is dropped. The old 4 tests still PASS.

- [ ] **Step 3: Implement side-task cleaning in `cleanTask`.** Trim the text and cut it to `MAX_TEXT`. `done` is true only for `=== true`. Drop duplicate side ids, keeping the first. Stop at `MAX_SIDES`.

- [ ] **Step 4: Run all tests in all time zones**
  Run: `node tests/run-timezones.mjs`. Expected: everything passes in every zone.

- [ ] **Step 5: Commit**
  Run: `$env:TZ='UTC'; git add js/backup.js tests/backup.test.js; git commit -m "Backups keep side tasks"`

### Task 3: Side tasks in the lists, Past and the edit sheet

**Files:**
- Modify: `index.html` (edit sheet)
- Modify: `js/app.js`
- Modify: `styles.css`
- Modify: `sw.js` (set `VERSION = 'v4'`; add `'./js/tasks.js'` to `ASSETS`)

**Interfaces:**
- Consumes: everything Task 1 produces.
- Produces, for Task 4:
  - **Markup:** `#edit-sheet` becomes `dialog > div.sheet-body`, holding, in order:
    - `h2#edit-title`
    - `form#edit-form`, containing only `input#edit-text`
    - `section#side-section`, containing `h3.sheet-label` "Side tasks", `ul#sheet-sides` and `form#side-form`, which contains `input#side-text.field.field-small` (placeholder "Add a side task…", `maxlength="500"`, `enterkeyhint="done"`, `autocapitalize="sentences"`)
    - the `.sheet-actions` row, where Save is `<button type="submit" form="edit-form">`
    - The dialog gets `tabindex="-1"`.
  - **app.js helpers:**
    - `saveTask(updated)`: set it in `state.tasks`, `render()`, then `persist(state.db.put(updated))`.
    - `nextOrder() -> number`: the order logic taken out of `newTask`, which then uses it.

- [ ] **Step 1: Restructure the edit-sheet markup** as described in Produces. Keep the existing Delete, Cancel and Save buttons and their ids.

- [ ] **Step 2: Render side tasks in the lists and in Past** (`taskRow`, `pastRow`).
  - **List row:** `li.task[data-id]` contains `div.task-row` (the existing `.task-main` and `.task-more` buttons). When there are side tasks, it also contains `ul.sides`. Each `li.side[data-side-id]` (with `.is-done` when done) contains `button.side-main[role=checkbox][aria-checked][data-action=toggle-side]`, which holds `span.side-check` (the check icon) and `span.side-text`.
  - **Past row:** `li.past-task` contains `div.past-row` (the existing status, text and action), then, when there are side tasks, `ul.past-sides` with read-only `li.past-side(.is-done)`. Each has a small status circle, its text, and visually hidden " (done)" or " (not done)".
  - **`toggleTask`:** its in-place update targets `row.querySelector('.task-main')`, not the first `[role=checkbox]`.
  - **CSS:**
    - `.task-row` takes over `.task`'s flex layout.
    - Side rows are at least 44 px tall. Their text starts directly under the main task's text, 58 px from the row's edge.
    - The side check is a 20 px circle. Side text is 16 px.
    - Done rules for the main task apply only through `.task.is-done > .task-row`, so side tasks don't inherit them.

- [ ] **Step 3: Wire up side-task actions in `js/app.js`.**
  - Add `addSide(id, text)`, `toggleSide(id, sideId)` and `removeSide(id, sideId)`. Each does nothing if the task is missing or past, saves with `saveTask`, and then calls `renderSheetSides()` if the sheet is open on that task.
  - `renderSheetSides()` fills `#sheet-sides`. Each `li` holds a check `button[role=checkbox][data-sheet-action=toggle-side]` containing the text, plus a × `button[data-sheet-action=remove-side]` with the aria-label `Remove side task “<text>”`. Both are at least 44 px.
  - Hook up the view's click delegation for `toggle-side` and `#sheet-sides` click delegation.
  - On `#side-form` submit: `preventDefault`, add the side task, clear the field and keep focus. Ignore blank text.
  - `openEdit`:
    - `#side-section.hidden = isPast(task, now())`.
    - Call `renderSheetSides()`.
    - After `showModal()`, focus the dialog itself (`els.editSheet.focus()`) instead of `#edit-text`, so the phone keyboard doesn't cover the sheet. This is my call; note it in the report.
  - `addBack`: the new task gets `sides: unfinishedSides(past, uid)` when that list isn't empty.

- [ ] **Step 4: Bump the service worker.** Set `VERSION = 'v4'` and add `'./js/tasks.js'` to `ASSETS`.

- [ ] **Step 5: Browser checks.** Use `http://localhost:8137/?clock=2026-12-17T09:00` at 412×915. Before each load, run in the page: `(await navigator.serviceWorker.getRegistrations()).forEach(r => r.unregister()); for (const k of await caches.keys()) await caches.delete(k);` then reload, so the new files are served.
  - **A:**
    - Add "Paint the hallway". Open its ⋯ and add "Buy paint", "Tape the edges" and "Wash brushes" with Enter.
    - Check off "Tape the edges" in the list.
    - Expected: three indented rows, the middle one checked; the header still says "0 of 1 done"; reloading keeps everything.
    - Check off the other two as well. Expected: the main task stays unchecked.
  - **B** (Review Focus 3): tap the main task.
    - Expected: the main `.task-main` has `aria-checked="true"` and the side tasks keep their states.
    - Expected: `getComputedStyle` on an open side task's `.side-text` has `text-decoration-line` `none`.
  - **C** (Review Focus 1):
    - Type "Rename" into `#edit-text`, then press Enter in `#side-text` with "Primer".
    - Expected: the sheet is still open, "Primer" is listed, and the task's wording in `state.tasks` is unchanged.
    - Cancel, then confirm the wording is still unchanged.
  - **D** (Review Focus 5):
    - Delete the task, then Undo. Expected: its side tasks are back with the same done states.
    - Reload with `?clock=2026-12-18T09:00`. In Past, the task shows its side tasks with done / not done. The past task's sheet hides `#side-section`.
    - Tap Add back. Expected: the new task has only the unfinished side tasks, none checked.
  - **E:** the console shows no errors.

- [ ] **Step 6: Commit**
  Run: `$env:TZ='UTC'; git add index.html js/app.js styles.css sw.js; git commit -m "Side tasks in lists, Past and the edit sheet"`

### Task 4: Move to another list

**Files:**
- Modify: `index.html` (add `section#move-section` after `#side-section`, containing `h3.sheet-label` "Move to" and `div#move-buttons.move-buttons`)
- Modify: `js/app.js`
- Modify: `styles.css` (`.move-buttons`: a row of two equal `.btn.btn-quiet` buttons)

**Interfaces:**
- Consumes: `movedTask`, `moveTargets` (Task 1); `saveTask`, `nextOrder`, and the sheet markup (Task 3).
- Produces: `moveTask(id, list, text)` in `js/app.js`.

- [ ] **Step 1: Add the markup and styles.**

- [ ] **Step 2: Implement it.**
  - **`openEdit`:**
    - `#move-section.hidden = isPast(task, now())`.
    - Fill `#move-buttons` with one `button.btn.btn-quiet[data-move=<list>]` per `moveTargets(task.list)`, labelled "Daily", "Weekly" or "Monthly".
  - **Clicking a move button:** read the trimmed `#edit-text` value, close the sheet, and call `moveTask(state.editing, list, text)`.
  - **`moveTask(id, list, text)`:**
    - If the task is missing or past, `render()` and return.
    - Remember `before = { list, periodStart, periodEnd, order }`.
    - Save `movedTask({ ...task, text: text || task.text }, list, now(), nextOrder())`.
    - Show the toast `Moved to ${LABELS[list].addedTo}` with action `Undo`. Undo re-reads the current record and saves `{ ...current, ...before }`.

- [ ] **Step 3: Browser checks** (same setup as Task 3, step 5).
  - **A:**
    - At `?clock=2026-12-17T09:00`, a daily task with one side task → ⋯. Expected: the sheet shows "Weekly" and "Monthly".
    - Tap Weekly. Expected: the toast reads "Moved to this week · Undo", the task has left Daily, and in Weekly it's at the bottom with its side task.
    - `state.tasks` shows `periodStart: '2026-12-14'` and `periodEnd: '2026-12-20'`.
    - Tap Undo. Expected: back in Daily for `2026-12-17`, with its side task.
    - On a weekly task, the sheet shows "Daily" and "Monthly". On a past task's sheet, `#move-section` is hidden.
  - **B** (Review Focus 4):
    - At `?clock=2026-12-31T23:59:30`, add daily tasks "W" and "M" and move them to Weekly and Monthly.
    - Wait for midnight without touching anything.
    - Expected: "W" is still in Weekly (Dec 28 – Jan 3); "M" is in Past under December 2026; Monthly shows January 2027 and is empty.
  - **C:** edit the wording to "Renamed", then tap Monthly. Expected: the moved task reads "Renamed".
  - **D:** the console shows no errors.

- [ ] **Step 4: Commit**
  Run: `$env:TZ='UTC'; git add index.html js/app.js styles.css; git commit -m "Move a task to another list"`

### Task 5: Release checks

**Files:**
- Modify: `README.md` (in "How it works", one short paragraph each on side tasks and Move to)

- [ ] **Step 1:** Add the README text.
- [ ] **Step 2:** Run `node tests/run-timezones.mjs`. Expected: 0 failures in all 9 zones.
- [ ] **Step 3: Backup round trip in the browser.** Export with the real handler, intercepting the download as in the first release. Then use Replace import with that file. Expected: the side tasks are identical before and after.
- [ ] **Step 4: Layout at 360×780** (Review Focus 2).
  - Give a task 8 side tasks, one of them 200 characters long, and open its sheet.
  - Expected: `document.documentElement.scrollWidth <= 360`; the sheet scrolls; Save can be scrolled into view and clicked.
  - Expected: every button in the sheet and every `.side-main` is at least 44 px tall.
  - Take screenshots of the list and of the sheet.
- [ ] **Step 5: Offline check.** Copy the site to `scratchpad/site/tasks/` and serve it on 8138. Expected: the service worker is `v4` and has cached 14 files, including `js/tasks.js`; with the server stopped, a reload shows the app.
- [ ] **Step 6: Commit**
  Run: `$env:TZ='UTC'; git add README.md; git commit -m "README: side tasks and Move to"`

### Task 6: Publish

- [ ] **Step 1:** Run `git switch main; git merge --ff-only feature/side-tasks-move`.
- [ ] **Step 2:** Run `git log main --format="%h %ad %cd" --date=raw` and check that every new commit ends in `+0000` on both dates.
- [ ] **Step 3:** Run `git push origin main feature/side-tasks-move`.
- [ ] **Step 4:** Wait for Pages. Then `https://ly-owmasa.github.io/tasks/sw.js` contains `VERSION = 'v4'`, and `js/tasks.js` returns 200.
- [ ] **Step 5:** Run `pwa-check.mjs` (headless Edge) against the live URL. Expected: the service worker is active, 14 files are cached, the offline reload works, and there are no console errors.
