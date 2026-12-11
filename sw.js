// SAWADA service worker: lets the app open offline and load fast.
// Pages: network first (so updates show up), falling back to the saved copy offline.
// App files: served from the saved copy, refreshed in the background.
const VERSION = 'sawada-v31';
const SHELL = [
  './', './index.html', './styles.css?v=31', './app.js?v=31', './cloud.js?v=31', './firebase-config.js?v=31',
  './minipdf.js?v=31', './vendor/jszip.min.js', './manifest.webmanifest',
  './assets/sawada-logo.png?v=2', './assets/favicon.png?v=2', './assets/icon-192.png', './assets/icon-512.png', './assets/apple-touch-icon.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k !== VERSION && k.startsWith('sawada-')).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // the page itself: try the network, use the saved copy when offline
  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).then((res) => {
      const copy = res.clone();
      caches.open(VERSION).then((c) => c.put('./index.html', copy));
      return res;
    }).catch(() => caches.match('./index.html').then((r) => r || caches.match('./'))));
    return;
  }

  const sameOrigin = url.origin === self.location.origin;
  // Firebase code files and Google Fonts never change at a given address: keep them once loaded
  const keepable = /^https:\/\/www\.gstatic\.com\/firebasejs\//.test(req.url) || /^https:\/\/fonts\.(googleapis|gstatic)\.com\//.test(req.url);
  if (!sameOrigin && !keepable) return; // sign-in, database, Gemini: always live

  e.respondWith(caches.open(VERSION).then(async (c) => {
    const hit = await c.match(req);
    const live = fetch(req).then((res) => { if (res && (res.ok || res.type === 'opaque')) c.put(req, res.clone()); return res; }).catch(() => hit);
    return hit || live;
  }));
});
