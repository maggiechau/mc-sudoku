// Offline support. Bump VERSION whenever you deploy changes so phones pick them up.
const VERSION = 'v3';
const CACHE = `mc-sudoku-${VERSION}`;
const ASSETS = [
  './',
  'index.html',
  'css/theme.css',
  'css/app.css',
  'js/app.js',
  'js/solver.js',
  'js/cats.js',
  'puzzles.json',
  'manifest.webmanifest',
  'icons/icon.svg',
  'icons/icon-180.png',
  'icons/icon-192.png',
  'icons/icon-512.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    await c.addAll(ASSETS);
    // cat images are listed in cats/cats.json — cache them too, for offline play
    const list = await fetch('cats/cats.json').then((r) => r.json()).catch(() => []);
    const cats = list
      .map((cat) => (typeof cat === 'string' ? { src: cat } : cat))
      .filter((cat) => !cat.exclude)
      .map((cat) => cat.src);
    await c.addAll(['cats/cats.json', ...cats]);
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Network first (so updates show up when online), cache as fallback (offline).
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  e.respondWith(
    fetch(e.request)
      .then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(e.request, copy));
        return res;
      })
      .catch(() => caches.match(e.request, { ignoreSearch: true }))
  );
});
