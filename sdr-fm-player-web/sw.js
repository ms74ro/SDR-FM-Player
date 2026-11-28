// Service worker: păstrează aplicația în cache ca să pornească și fără internet.
const CACHE = 'sdr-fm-a15228d122a6';
const ASSETS = [
  './',
  './airspy.js',
  './audio-worklet.js',
  './dsp-worker.js',
  './icons/icon128.png',
  './icons/icon16.png',
  './icons/icon192.png',
  './icons/icon32.png',
  './icons/icon48.png',
  './icons/icon512.png',
  './icons/maskable512.png',
  './index.html',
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

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then((hit) => hit || fetch(e.request)));
});