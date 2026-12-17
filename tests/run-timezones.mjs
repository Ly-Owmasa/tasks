// Runs the unit tests once per time zone: DST zones on both hemispheres,
// a zone whose DST change skips midnight (Santiago), a half-hour zone,
// and the extremes of UTC-11 and UTC+14.
//   node tests/run-timezones.mjs

import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const zones = [
  'UTC',
  'America/New_York',
  'Europe/London',
  'Australia/Sydney',
  'Pacific/Auckland',
  'America/Santiago',
  'Asia/Kolkata',
  'Pacific/Kiritimati',
  'Pacific/Pago_Pago',
];

let failed = 0;
for (const zone of zones) {
  const run = spawnSync(process.execPath, ['--test', '--test-reporter=tap', join(here, 'periods.test.js'), join(here, 'backup.test.js'), join(here, 'tasks.test.js')], {
    env: { ...process.env, TZ: zone },
    encoding: 'utf8',
  });
  const pass = run.stdout.match(/^# pass (\d+)/m)?.[1] ?? '?';
  const fail = run.stdout.match(/^# fail (\d+)/m)?.[1] ?? '?';
  console.log(`${zone.padEnd(20)} pass ${pass}  fail ${fail}`);
  if (run.status !== 0) {
    failed += 1;
    console.log(run.stdout, run.stderr);
  }
}
console.log(failed ? `\n${failed} zone(s) failed` : '\nAll zones passed');
process.exit(failed ? 1 : 0);
