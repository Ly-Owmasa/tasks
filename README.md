# Tasks

A small offline task app for your phone: Daily, Weekly and Monthly lists,
with a Past tab for what each day, week and month left behind. Plain HTML,
CSS and JavaScript, with no framework and no build step.

## How it behaves

- **Add**: type a task and press enter. **Tap** a task to check it off.
- **Edit or delete**: tap the `···` on a task, or long-press it. After a
  delete, tap **Undo** in the bar that appears.
- **Side tasks**: in that same sheet, type a step under **Side tasks** and
  press enter. Side tasks sit under their task, each with its own check,
  and are saved as soon as you add, check or remove them (× removes one).
  Checking them all doesn't check off the main task. They go wherever
  their task goes, and **Add back** brings back only the unfinished ones.
- **Move to**: the sheet also offers the two other lists. Moving keeps the
  task's wording, check and side tasks, and gives it that list's current
  day, week or month, so a daily task moved to Weekly stays until Sunday
  night. Tap **Undo** to move it back.
- **Daily** tasks move to Past at midnight local time, done or not.
- **Weekly** tasks stay (checked ones too) until Sunday night ends.
  Weeks run Monday to Sunday.
- **Monthly** tasks stay until the last day of the month ends.
- **Past** groups tasks by day, week and month, newest first. It shows
  which were done, and **Add back** copies an unfinished one into the
  current day, week or month.

Each task is saved with the local dates of its period (`periodStart` and
`periodEnd`, as `YYYY-MM-DD`), never a UTC date. Whether a task is past is
worked out from those dates every time the app draws the list. So it's
right even if the app was closed for days. It checks again when the app
is reopened or comes back to the foreground, at midnight while it's open,
and every 30 seconds in case the phone slept through the midnight timer.

## Your data

Tasks are stored on the phone in IndexedDB, and the app asks the browser
for persistent storage. The **⋮** menu shows whether that was granted. It
usually is once the app is installed. Uninstalling the app or clearing
Chrome's data for the site deletes the tasks, so use **⋮ → Export backup**
now and then. **Import backup** can either add a backup's tasks to the ones
on the phone, or replace them all.

## Files

```
index.html             the page
styles.css             look and layout
manifest.webmanifest   makes it installable
sw.js                  offline cache
js/app.js              screens and interactions
js/periods.js          day/week/month logic (no clock access, testable)
js/db.js               IndexedDB storage
js/backup.js           export and import
js/tasks.js            side tasks and moving between lists (testable)
js/clock.js            real clock, or a fake one for testing
fonts/                 Figtree, bundled (SIL Open Font License, see OFL.txt)
icons/                 app icons
tests/                 rollover tests (Node)
```

## Testing

Unit tests for the day, week, month and year rollovers, run in nine time
zones (including DST changes and a zone where DST skips midnight):

```
node tests/run-timezones.mjs
```

To watch a rollover in the real app, open it with a fake clock, in local
time:

```
http://localhost:8137/?clock=2026-12-31T23:59:50
```

The clock starts at that moment and runs at normal speed. The page shows a
yellow "Test clock" badge and uses a separate test database, so test tasks
never mix with your real ones.

To run it locally: `python -m http.server 8137`, then open
http://localhost:8137.

## Updating the app

After changing any file, raise `VERSION` in `sw.js` (for example `v3` to
`v4`) and upload the changed files. Phones fetch the new version in the
background, and the app shows "A new version is ready · Reload".

## Hosting on GitHub Pages

1. Sign in at github.com (a free account is fine).
2. Create a new repository, for example `tasks`. It must be **Public** for
   free GitHub Pages. Only the app's code is public. Your tasks never leave
   your phone.
3. On the new repository's page, click **uploading an existing file**. Drag
   in `index.html`, `styles.css`, `sw.js`, `manifest.webmanifest`,
   `README.md` and the folders `js`, `fonts`, `icons` and `tests`, then click
   **Commit changes**.
4. Go to **Settings → Pages**. Under *Build and deployment*, choose
   **Deploy from a branch**, branch **main**, folder **/ (root)**, then
   click **Save**.
5. After a minute or two the page shows the address, for example
   `https://YOUR-USERNAME.github.io/tasks/`.

## Installing on Android

1. Open that address in **Chrome** on the phone.
2. Tap Chrome's **⋮** menu, then **Add to Home screen**, then **Install**.
   Chrome may also offer an install banner. You can use that instead.
3. Open **Tasks** from the home screen. It runs full screen and works with
   no connection. Try it in airplane mode.
4. In the app, tap **⋮** and check that the storage line says it's
   persistent.
