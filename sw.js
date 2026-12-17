// Offline support: every file the app needs is cached at install time and
// served from the cache first. After changing any app file, bump VERSION so
// phones pick up the new files.

const VERSION = 'v4';
const CACHE = `tasks-${VERSION}`;
const ASSETS = [
  'index.html',
  'styles.css',
  'manifest.webmanifest',
  'js/app.js',
  'js/periods.js',
  'js/db.js',
  'js/clock.js',
  'js/backup.js',
  'js/tasks.js',
  'fonts/figtree-latin.woff2',
  'fonts/figtree-latin-ext.woff2',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-maskable-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(ASSETS.map((url) => new Request(url, { cache: 'reload' })));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys
      .filter((key) => key.startsWith('tasks-') && key !== CACHE)
      .map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  const scopePath = new URL(self.registration.scope).pathname;
  const isAppPage = request.mode === 'navigate'
    && (url.pathname === scopePath || url.pathname === `${scopePath}index.html`);

  event.respondWith((async () => {
    const cached = isAppPage
      ? await caches.match('index.html')
      : await caches.match(request);
    return cached || fetch(request);
  })());
});
