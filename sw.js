const CACHE_NAME = 'star-trace-yinhe-v5-finals-3';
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

const VOICE_ASSETS = [
  './assets/voice/welcome.mp3',
  './assets/voice/blackout_star.mp3',
  './assets/voice/tonight_sky.mp3',
  './assets/voice/kids_story.mp3',
  './assets/voice/weather_rain.mp3',
  './assets/voice/homestay_gift.mp3',
  './assets/voice/merch_guide.mp3',
  './assets/voice/drama_ep01.mp3',
  './assets/voice/drama_ep02.mp3',
  './assets/voice/drama_ep03.mp3'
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
  return /\/assets\/.+\.(?:jpg|jpeg|png|webp|svg|avif|mp3|wav|m4a|json)$/i.test(p)
    || /\.(?:jpg|jpeg|png|webp|gif|svg|woff2?|mp3|wav|m4a)$/i.test(p);
}

function isAudioRequest(url) {
  return /\.(?:mp3|wav|m4a)$/i.test(url.pathname || '');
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
  netPromise.catch(() => {});

  const timeoutFallback = new Promise((resolve) => {
    timerId = setTimeout(async () => {
      timerId = null;
      const hit = await cachedPromise;
      if (hit) resolve(hit);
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

// Serve iOS Safari Byte-Range requests cleanly out of cached full 200 audio responses
async function buildRangeResponse(fullResponse, rangeHeader) {
  try {
    const buf = await fullResponse.arrayBuffer();
    const total = buf.byteLength;
    const match = /^bytes=(\d*)-(\d*)$/i.exec((rangeHeader || '').trim());
    if (!match) return fullResponse;
    let start = match[1] ? Number(match[1]) : 0;
    let end = match[2] ? Number(match[2]) : total - 1;
    if (!match[1] && match[2]) {
      start = Math.max(0, total - Number(match[2]));
      end = total - 1;
    }
    start = Math.max(0, Math.min(start, total - 1));
    end = Math.max(start, Math.min(end, total - 1));
    const slice = buf.slice(start, end + 1);
    return new Response(slice, {
      status: 206,
      statusText: 'Partial Content',
      headers: {
        'Content-Type': fullResponse.headers.get('Content-Type') || 'audio/mpeg',
        'Content-Range': `bytes ${start}-${end}/${total}`,
        'Content-Length': String(slice.byteLength),
        'Accept-Ranges': 'bytes'
      }
    });
  } catch (_) {
    return fullResponse;
  }
}

async function cacheFirst(request, url) {
  const cache = await caches.open(CACHE_NAME);
  const rangeHeader = request.headers && typeof request.headers.get === 'function'
    ? request.headers.get('range')
    : null;
  const cacheKey = isAudioRequest(url) ? request.url : request;
  const cached = await cache.match(cacheKey, { ignoreSearch: true });
  if (cached) {
    return rangeHeader ? buildRangeResponse(cached, rangeHeader) : cached;
  }
  try {
    // For Range audio requests, fetch full 200 copy so we can safely cache it and slice 206 cleanly
    const netReq = rangeHeader && isAudioRequest(url) ? new Request(request.url, { method: 'GET' }) : request;
    const res = await fetch(netReq);
    if (res && res.status === 200 && res.type !== 'opaque') {
      cache.put(cacheKey, res.clone()).catch(() => {});
      return rangeHeader ? buildRangeResponse(res, rangeHeader) : res;
    }
    return res;
  } catch (_) {
    return new Response('', { status: 504, statusText: 'Asset Unavailable Offline' });
  }
}

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      await Promise.all(
        APP_SHELL_ASSETS.map((url) =>
          cache.add(new Request(url, { cache: 'no-cache' }))
        )
      );
      await cache.addAll(STATIC_MEDIA_ASSETS);
      // Warm-cache all 10 studio voice MP3 clips resiliently (never blocks install)
      await Promise.allSettled(
        VOICE_ASSETS.map((url) => cache.add(url).catch(() => {}))
      );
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
    e.respondWith(cacheFirst(e.request, url));
    return;
  }

  e.respondWith(networkFirstWithTimeout(e.request, false));
});
