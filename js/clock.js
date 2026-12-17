// The app's clock. Normally the real time.
//
// For testing rollovers, open the app with ?clock=2026-12-31T23:59:50
// (local time). The clock then starts at that moment and runs at normal
// speed, and the app uses a separate test database so test tasks never
// mix with real ones.

const param = new URLSearchParams(location.search).get('clock');
let offset = 0;

if (param) {
  const m = param.match(/^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2}))?)?$/);
  if (m) {
    const [, y, mo, d, h = '0', mi = '0', s = '0'] = m;
    const start = new Date(+y, +mo - 1, +d, +h, +mi, +s); // local, not UTC
    offset = start.getTime() - Date.now();
  }
}

export const isFakeClock = Boolean(param) && offset !== 0;

export function now() {
  return new Date(Date.now() + offset);
}
