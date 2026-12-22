// LiftLog service worker: makes the app work offline and delivers updates reliably.
//
// >>> WHEN YOU UPLOAD AN UPDATE: raise VERSION below (e.g. '1.0.0' -> '1.0.1'). <<<
// Only a changed sw.js tells the phone that new files exist.
// Your training data is NOT stored here and is never deleted by an update.

const VERSION = '1.2.0';
const CACHE = `liftlog-${VERSION}`;

// Every file of the app. If you add a file, add it here too.
const FILES = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/app.css',
  './js/app.js',
  './js/art.js',
  './js/art-data.js',
  './js/backup.js',
  './js/calc.js',
  './js/charts.js',
  './js/constants.js',
  './js/db.js',
  './js/editor.js',
  './js/exercises-data.js',
  './js/gestures.js',
  './js/interval.js',
  './js/nav.js',
  './js/page-layer.js',
  './js/picker.js',
  './js/pwa.js',
  './js/screens-exercises.js',
  './js/screens-home.js',
  './js/screens-routines.js',
  './js/screens-settings.js',
  './js/screens-stats.js',
  './js/store.js',
  './js/timer.js',
  './js/ui.js',
  './js/util.js',
  './js/workout.js',
  './art/thumbs.webp',
  './art/pack-01.json',
  './art/pack-02.json',
  './art/pack-03.json',
  './art/pack-04.json',
  './art/pack-05.json',
  './art/pack-06.json',
  './art/pack-07.json',
  './art/pack-08.json',
  './art/pack-09.json',
  './art/pack-10.json',
  './icons/apple-touch-icon.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
];

// Download all files of this version. `cache: 'reload'` skips the browser's HTTP cache,
// so we really get the newly uploaded files.
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(FILES.map((url) => new Request(url, { cache: 'reload' })))),
  );
  // No skipWaiting here: the app shows an "Update" banner and the user decides when to switch.
});

// Remove caches of old versions.
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('liftlog-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// Cache first: the app starts instantly and works offline.
self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (req.mode === 'navigate') {
    event.respondWith(
      caches.match('./index.html', { cacheName: CACHE }).then((res) => res || fetch(req)),
    );
    return;
  }
  event.respondWith(
    caches.match(req, { cacheName: CACHE, ignoreSearch: true }).then((res) => res || fetch(req)),
  );
});

self.addEventListener('message', (event) => {
  const msg = event.data || {};
  if (msg.type === 'SKIP_WAITING') self.skipWaiting();
  if (msg.type === 'GET_VERSION' && event.ports[0]) event.ports[0].postMessage({ version: VERSION });
});
