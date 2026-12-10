const CACHE_NAME = 'star-trace-yinhe-v5-finals-2';
const NETWORK_TIMEOUT_MS = 2500;

const APP_SHELL_ASSETS = [
  './',
  './index.html',
  './app.css',
  './sky.js',
  './vr.js',
  './agent.js',
  './app.js'
];

const STATIC_MEDIA_ASSETS = [
  './assets/pano_blue.jpg',
  './assets/pano_night.jpg',
  './assets/pano_day.jpg',
  './assets/mascot_4frames.jpg',
  './assets/blue_v3_01.jpg',
  './assets/night_v3_02.jpg',
  './assets/trail_v3_04.jpg',
  './assets/trails_122813.jpg',
  './assets/v5_homestay.jpg',
  './assets/v5_study.jpg',
  './assets/v5_drama.jpg',
  './assets/v5_merch_board.jpg'
];

const CORE_ASSETS = [...APP_SHELL_ASSETS, ...STATIC_MEDIA_ASSETS];

function isAppShellRequest(request, url) {
  if (request.mode === 'navigate') return true;
  const p = url.pathname || '';
  if (p.endsWith('/')) return true;
  return /\/(?:index\.html|app\.js|app\.css|agent\.js|vr\.js|sky\.js)$/i.test(p)
    || /\.(?:html|js|css)$/i.test(p);
}

function isStaticAssetRequest(url) {
  const p = url.pathname || '';
  return /\/assets\/.+\.(?:jpg|jpeg|png|webp|svg|avif)$/i.test(p)
    || /\.(?:jpg|jpeg|png|webp|gif|svg|woff2?)$/i.test(p);
}

async function matchCached(cache, request, isNavigate) {
  const direct = await cache.match(request, { ignoreSearch: true });
  if (direct) return direct;
  if (isNavigate) {
    return (await cache.match('./index.html', { ignoreSearch: true }))
      || (await cache.match('./', { ignoreSearch: true }))
      || null;
  }
  return null;
}

async function networkFirstWithTimeout(request, isNavigate) {
  const cache = await caches.open(CACHE_NAME);
  const cachedPromise = matchCached(cache, request, isNavigate);
  let timerId = null;

  const netPromise = fetch(request, { cache: 'no-cache' }).then((res) => {
    if (res && res.status === 200 && res.type !== 'opaque') {
      const storeKey = isNavigate ? './index.html' : request;
      cache.put(storeKey, res.clone()).catch(() => {});
    }
    return res;
  });
  // Suppress unhandled rejection if timeout fallback wins and network later fails
  netPromise.catch(() => {});

  const timeoutFallback = new Promise((resolve) => {
    timerId = setTimeout(async () => {
      timerId = null;
      const hit = await cachedPromise;
      if (hit) resolve(hit);
      // Cold-start safety: if cache has no hit yet, keep waiting for netPromise
    }, NETWORK_TIMEOUT_MS);
  });

  try {
    return await Promise.race([
      netPromise.catch(async () => {
        const hit = await cachedPromise;
        if (hit) return hit;
        throw new Error('Offline and uncached');
      }),
      timeoutFallback
    ]);
  } catch (_) {
    const hit = await cachedPromise;
    if (hit) return hit;
    return new Response('Offline', { status: 503, statusText: 'Service Unavailable' });
  } finally {
    if (timerId !== null) clearTimeout(timerId);
  }
}

async function cacheFirst(request) {
  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(request, { ignoreSearch: true });
  if (cached) return cached;
  try {
    const res = await fetch(request);
    if (res && res.status === 200 && res.type !== 'opaque') {
      cache.put(request, res.clone()).catch(() => {});
    }
    return res;
  } catch (_) {
    return new Response('', { status: 504, statusText: 'Asset Unavailable Offline' });
  }
}

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      // Fetch app shell with no-cache so V4.2 HTTP cache never leaks into V5 finals precache
      await Promise.all(
        APP_SHELL_ASSETS.map((url) =>
          cache.add(new Request(url, { cache: 'no-cache' }))
        )
      );
      await cache.addAll(STATIC_MEDIA_ASSETS);
    }).then(() => self.skipWaiting())
  );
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
  const url = new URL(e.request.url);
  if (url.origin !== self.location.origin) return;

  if (isAppShellRequest(e.request, url)) {
    e.respondWith(networkFirstWithTimeout(e.request, e.request.mode === 'navigate'));
    return;
  }

  if (isStaticAssetRequest(url)) {
    e.respondWith(cacheFirst(e.request));
    return;
  }

  e.respondWith(networkFirstWithTimeout(e.request, false));
});
