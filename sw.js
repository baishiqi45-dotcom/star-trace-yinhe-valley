const CACHE_NAME = 'star-trace-yinhe-v5-finals-9';
const NETWORK_TIMEOUT_MS = 2500;
let upgradeNavigated = false;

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
  './assets/pano_blue_lite.jpg',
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
  './assets/voice/orbit_tour.mp3',
  './assets/voice/daylight_deck.mp3',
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
      if (isNavigate) {
        cache.put('./index.html', res.clone()).catch(() => {});
        cache.put('./', res.clone()).catch(() => {});
      } else {
        cache.put(request, res.clone()).catch(() => {});
      }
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

async function warmSecondaryAssets() {
  try {
    const cache = await caches.open(CACHE_NAME);
    const queue = [...STATIC_MEDIA_ASSETS, ...VOICE_ASSETS];
    const concurrency = 2;
    let cursor = 0;
    async function worker() {
      while (cursor < queue.length) {
        const url = queue[cursor++];
        try {
          const hit = await cache.match(url, { ignoreSearch: true });
          if (hit) continue;
          await cache.add(new Request(url));
        } catch (_) {}
      }
    }
    await Promise.all(Array.from({ length: concurrency }, () => worker()));
  } catch (_) {}
}

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const existingKeys = await caches.keys();
    const isUpgrade = existingKeys.some((k) => k !== CACHE_NAME);
    const cache = await caches.open(CACHE_NAME);
    // Brand-new visitors reuse fresh HTTP cache (0 duplicate bytes); upgrades force-reload to purge stale assets
    const reqOpts = isUpgrade ? { cache: 'reload' } : undefined;
    await Promise.all(
      APP_SHELL_ASSETS.map((url) =>
        cache.add(reqOpts ? new Request(url, reqOpts) : new Request(url))
      )
    );
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    const oldKeys = keys.filter((k) => k !== CACHE_NAME);
    const isUpgrade = oldKeys.length > 0;
    await Promise.all(oldKeys.map((k) => caches.delete(k)));
    await self.clients.claim();

    if (isUpgrade && !upgradeNavigated) {
      upgradeNavigated = true;
      const winClients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      winClients.forEach((client) => {
        try {
          if (client && client.url && new URL(client.url).origin === self.location.origin) {
            client.postMessage({ type: 'SW_UPGRADED', cache: CACHE_NAME });
          }
        } catch (_) {}
      });
      // Schedule client.navigate right after activate's waitUntil settles so the SW is
      // already 'activated' and never deadlocks the queued navigation fetch.
      setTimeout(() => {
        self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((liveClients) => {
          liveClients.forEach((client) => {
            try {
              if (!client || !client.url || new URL(client.url).origin !== self.location.origin) return;
              if (typeof client.navigate === 'function') {
                Promise.resolve(client.navigate(client.url)).catch(() => {});
              }
            } catch (_) {}
          });
        }).catch(() => {});
      }, 0);
    }

    // Defer low-concurrency background pre-warming past the critical 5s first-paint window
    setTimeout(() => { warmSecondaryAssets(); }, 5500);
  })());
});

self.addEventListener('fetch', (e) => {
  // Never intercept POST/PUT/DELETE or cross-origin requests (e.g., vodex.studio /chat, /tts, /asr)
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
