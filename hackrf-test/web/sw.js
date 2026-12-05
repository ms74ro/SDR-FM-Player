// Service worker: păstrează aplicația în cache ca să pornească și fără internet.
const CACHE = 'sdr-hackrf-aaa542707027';
const ASSETS = [
  './',
  './airspy.js',
  './audio-worklet.js',
  './dab-worker.js',
  './dsp-worker.js',
  './hackrf.js',
  './i18n.js',
  './icons/icon128.png',
  './icons/icon16.png',
  './icons/icon192.png',
  './icons/icon32.png',
  './icons/icon48.png',
  './icons/icon512.png',
  './icons/maskable512.png',
  './index.html',
  './LICENSE',
  './LICENSES/GPL-2.0.txt',
  './LICENTA.md',
  './manifest.webmanifest',
  './player.css',
  './player.js',
  './rtlsdr.js',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// Rețea întâi (versiunea cea mai nouă), cache doar când nu există conexiune.
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(
    fetch(e.request, { cache: 'no-cache' })
      .then((res) => {
        if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); }
        return res;
      })
      .catch(() => caches.match(e.request, { ignoreSearch: true }))
  );
});