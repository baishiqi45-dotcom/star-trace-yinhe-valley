const CACHE_NAME = 'star-trace-yinhe-v4-vr-2';
const CORE_ASSETS = [
  './',
  './index.html',
  './app.css',
  './sky.js',
  './vr.js',
  './app.js',
  './assets/pano_blue.jpg',
  './assets/pano_night.jpg',
  './assets/pano_day.jpg',
  './assets/mascot_4frames.jpg',
  './assets/blue_v3_01.jpg',
  './assets/night_v3_02.jpg',
  './assets/trail_v3_04.jpg',
  './assets/trails_122813.jpg'
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE_NAME).then((c) => c.addAll(CORE_ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  e.respondWith(
    caches.match(e.request, { ignoreSearch: true }).then((cached) => cached || fetch(e.request).then((res) => {
      if (res && res.status === 200) {
        const clone = res.clone();
        caches.open(CACHE_NAME).then((c) => c.put(e.request, clone));
      }
      return res;
    }).catch(() => cached))
  );
});
