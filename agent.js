(() => {
  'use strict';

  // Default isolated cloud proxy on vodex.studio (zero secret in repo; auto-activates once server key is set)
  const DEFAULT_DIRECT_MINIMAX_URL = 'https://api.minimax.cn/v1/chat/completions';
  const DEFAULT_PROXY_URL = 'https://vodex.studio/api/star-trace/chat';
  const DEFAULT_TTS_PROXY_URL = 'https://vodex.studio/api/star-trace/tts';
  const DEFAULT_PROXY_HEALTH_URL = 'https://vodex.studio/api/star-trace/health';
  const DEFAULT_MINIMAX_URL = DEFAULT_PROXY_URL;
  const DEFAULT_MINIMAX_MODEL = 'MiniMax-M4';
  const LIVE_TIMEOUT_MS = 4800;
  const TTS_TIMEOUT_MS = 3500;
  const HEALTH_TIMEOUT_MS = 1800;
  const PROXY_HEALTH_TTL_MS = 60000;

  let proxyHealthCache = null;
  let proxyHealthInflight = null;

  const STORAGE_KEY_API = 'st_minimax_api_key_v1';
  const STORAGE_KEY_URL = 'st_minimax_api_url_v1';
  const STORAGE_KEY_TTS_URL = 'st_minimax_tts_url_v1';
  const STORAGE_KEY_MODEL = 'st_minimax_model_v1';

  // 44-byte valid silent PCM WAV for synchronous iOS Safari / WeChat audio gesture unlock
  const SILENT_WAV_DATA_URI = 'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';

  // Hard safety filters preventing forbidden compound & exposed engineering/pitch jargon in user-facing UI
  const FORBIDDEN_COMPOUND_RE = /\u6000\u67d4\s*\u6587\u65c5/g;
  const JARGON_CLEANERS = [
    [/minimax(?:-[a-z0-9.]+)?/gi, '云端智能'],
    [/\bapi\b/gi, ''],
    [/\bagent\b/gi, '星空伙伴'],
    [/\btool(?:steps|s)?\b/gi, ''],
    [/端侧星历|演示端侧|端侧/g, '离线'],
    [/零广告?投流|免费获客/g, '口碑相传'],
    [/7\s*[:：]\s*3\s*(?:(?:代销)?分润)?/g, '前台联营'],
    [/晴雨\s*B\s*计划|阴雨\s*B\s*计划|B\s*计划/gi, '全景星空体验'],
    [/\bcanvas\b/gi, '暗房']
  ];

  const ACTIONS = Object.freeze([
    'none',
    'cinematic_tour',
    'blackout_star',
    'aim_star',
    'open_dome_star',
    'weather_plan',
    'open_film_capture',
    'open_film',
    'show_daylight',
    'show_bluehour',
    'toggle_night_vision',
    'open_station_merch',
    'open_station_homestay',
    'open_station_study',
    'open_station_drama'
  ]);
  const ALLOWED_ACTIONS = new Set(ACTIONS);

  // Expressive pre-rendered VoxCPM2 voice clips (Tier 1: 0ms, 100% offline & WeChat-safe)
  const VOICE_CLIPS = Object.freeze({
    welcome: './assets/voice/welcome.mp3',
    blackout_star: './assets/voice/blackout_star.mp3',
    tonight_sky: './assets/voice/tonight_sky.mp3',
    kids_story: './assets/voice/kids_story.mp3',
    weather_rain: './assets/voice/weather_rain.mp3',
    homestay_gift: './assets/voice/homestay_gift.mp3',
    merch_guide: './assets/voice/merch_guide.mp3',
    drama_ep01: './assets/voice/drama_ep01.mp3',
    drama_ep02: './assets/voice/drama_ep02.mp3',
    drama_ep03: './assets/voice/drama_ep03.mp3'
  });

  const DRAMAS = Object.freeze([
    {
      id: 'ep01',
      voiceClip: 'drama_ep01',
      ep: 'EP 01 · 45s',
      title: '42.9 光年外的五车二',
      tag: '冬夜星光',
      script: '「你看东北山脊上方那颗金黄色的星，它叫五车二。它出发的时候，你还没有出生；走了整整 42.9 年，刚好今晚落进小梁前 791 米的木栏杆上，和你打了个照面。」'
    },
    {
      id: 'ep02',
      voiceClip: 'drama_ep02',
      ep: 'EP 02 · 50s',
      title: '小梁前熄灭的最后一盏灯',
      tag: '暗夜礼仪',
      script: '「山谷里最温柔的仪式，不是点亮一万盏霓虹，而是为你按下『一键全灭』。当最后一点 2200K 暖光轻轻退场，整条燕山银河就会从头顶倾泻下来。」'
    },
    {
      id: 'ep03',
      voiceClip: 'drama_ep03',
      ep: 'EP 03 · 40s',
      title: '冬天里不迷路的北极星',
      tag: '亲子认星',
      script: '「小朋友，把 41 度星盘转到今晚的时间，面向正北抬起四个拳头的高度——那颗一动不动守在木台西侧的亮星就是北极星，整座山谷的星轨都在围着它轻轻旋转。」'
    }
  ]);

  // Complete 12-bright-star concise poetic & kids knowledge base synchronized with sky.js
  const STAR_PROFILES = Object.freeze({
    sirius: {
      aliases: ['天狼星', '天狼', 'sirius', '大犬座'],
      visitor: '全天最亮的蓝白主星，8.6光年外如碎钻落山谷。',
      kids: '全天最亮的蓝白小明星，星光只跑了8.6年就到啦！'
    },
    arcturus: {
      aliases: ['大角星', '大角', 'arcturus', '牧夫座'],
      visitor: '橙金色暖星，顺北斗斗柄弧线延伸一眼可见。',
      kids: '顺着北斗勺柄滑下去，就能遇见暖橙色的大角星！'
    },
    vega: {
      aliases: ['织女星', '织女', 'vega', '天琴座'],
      visitor: '银河西岸蓝白主星，25年前出发的光正落进眼里。',
      kids: '穿着蓝白裙子的织女星，它的光跑了25年才到山谷！'
    },
    capella: {
      aliases: ['五车二', 'capella', '御夫座'],
      visitor: '东北山脊上的金黄主星，42.9光年外的星光正亮。',
      kids: '东北方金黄色的五车二，星光跑了42.9年才来和你打招呼！'
    },
    rigel: {
      aliases: ['参宿七', 'rigel', '猎户左足'],
      visitor: '猎户左足蓝白超巨星，跨越860年抵达怀柔山谷。',
      kids: '踩在猎户脚下的炽热蓝星，星光穿越了860年而来！'
    },
    procyon: {
      aliases: ['南河三', 'procyon', '小犬座', '冬季大三角'],
      visitor: '距地球仅11.5光年，与天狼星共组冬季大三角。',
      kids: '离地球只有11.5光年的好邻居，领衔冬季大三角！'
    },
    betelgeuse: {
      aliases: ['参宿四', '猎户座', '猎户', 'betelgeuse', '红超巨星'],
      visitor: '猎户肩头微红的超巨星，550年前的暖光清晰可见。',
      kids: '猎户肩膀上红彤彤的大橘子，星光跑了550年才到！'
    },
    altair: {
      aliases: ['牛郎星', '牛郎', '河鼓二', 'altair', '天鹰座'],
      visitor: '又称河鼓二，隔银河望织女，距地球16.7光年。',
      kids: '挑着扁担在银河边散步，离我们只有16.7光年哦！'
    },
    aldebaran: {
      aliases: ['毕宿五', 'aldebaran', '金牛座'],
      visitor: '金牛座琥珀之眼，顺猎户腰带向右上方即可遇见。',
      kids: '顺着猎户腰带往右上指，眨眼的琥珀星就是毕宿五！'
    },
    deneb: {
      aliases: ['天津四', 'deneb', '天鹅座'],
      visitor: '天鹅尾羽极亮超巨星，星光已跋涉约2600年。',
      kids: '银河上的大天鹅尾巴，它的光在春秋战国就出发啦！'
    },
    regulus: {
      aliases: ['轩辕十四', '轩辕', 'regulus', '狮子座'],
      visitor: '黄道上的蓝白主星，距地球79光年，春夜领航东方。',
      kids: '大狮子胸口闪亮的小心脏，星光走了79年来看你！'
    },
    polaris: {
      aliases: ['北极星', '勾陈一', 'polaris', '小熊座'],
      visitor: '仰角稳守40.88°，贴近西栏杆准星一眼校准正北。',
      kids: '夜空最守信的指南针，面北抬四拳就能稳稳找到它！'
    }
  });

  const VALID_STAR_IDS = new Set(Object.keys(STAR_PROFILES));

  function sanitizeText(str) {
    if (typeof str !== 'string') return '';
    let out = str.replace(FORBIDDEN_COMPOUND_RE, '怀柔星空体验');
    for (const [re, rep] of JARGON_CLEANERS) {
      out = out.replace(re, rep);
    }
    return out.replace(/\s{2,}/g, ' ').trim();
  }

  function clipConcise(str, maxChars) {
    const clean = sanitizeText(str);
    if (clean.length <= maxChars) return clean;
    const cut = clean.slice(0, maxChars);
    const lastStop = Math.max(cut.lastIndexOf('。'), cut.lastIndexOf('！'), cut.lastIndexOf('？'));
    if (lastStop >= Math.floor(maxChars * 0.55)) return cut.slice(0, lastStop + 1);
    return cut.replace(/[，、；：,\s]+$/, '') + '。';
  }

  function hasStorage() {
    try {
      return typeof localStorage !== 'undefined' && localStorage !== null;
    } catch (_) {
      return false;
    }
  }

  // Safely absorb private stage-device hash config (#mmkey=...&mmurl=...&mmtts=...) without ever sending it to servers
  function absorbHashConfig() {
    try {
      if (typeof location === 'undefined' || !hasStorage()) return;
      const h = location.hash || '';
      if (!h.includes('mmkey=') && !h.includes('mmurl=') && !h.includes('mmmodel=') && !h.includes('mmtts=')) return;
      const p = new URLSearchParams(h.replace(/^#/, ''));
      const k = (p.get('mmkey') || '').trim();
      const u = (p.get('mmurl') || '').trim();
      const t = (p.get('mmtts') || '').trim();
      const m = (p.get('mmmodel') || '').trim();
      if (k) localStorage.setItem(STORAGE_KEY_API, k);
      if (u) localStorage.setItem(STORAGE_KEY_URL, u);
      if (t) localStorage.setItem(STORAGE_KEY_TTS_URL, t);
      if (m) localStorage.setItem(STORAGE_KEY_MODEL, m);
      p.delete('mmkey');
      p.delete('mmurl');
      p.delete('mmtts');
      p.delete('mmmodel');
      const rest = p.toString();
      if (typeof history !== 'undefined' && history.replaceState) {
        history.replaceState(null, '', location.pathname + location.search + (rest ? '#' + rest : ''));
      }
    } catch (_) {}
  }

  function getConfig() {
    try {
      if (!hasStorage()) {
        return {
          apiKey: '',
          apiUrl: DEFAULT_MINIMAX_URL,
          ttsUrl: DEFAULT_TTS_PROXY_URL,
          model: DEFAULT_MINIMAX_MODEL
        };
      }
      return {
        apiKey: (localStorage.getItem(STORAGE_KEY_API) || '').trim(),
        apiUrl: (localStorage.getItem(STORAGE_KEY_URL) || DEFAULT_MINIMAX_URL).trim(),
        ttsUrl: (localStorage.getItem(STORAGE_KEY_TTS_URL) || DEFAULT_TTS_PROXY_URL).trim(),
        model: (localStorage.getItem(STORAGE_KEY_MODEL) || DEFAULT_MINIMAX_MODEL).trim()
      };
    } catch (_) {
      return {
        apiKey: '',
        apiUrl: DEFAULT_MINIMAX_URL,
        ttsUrl: DEFAULT_TTS_PROXY_URL,
        model: DEFAULT_MINIMAX_MODEL
      };
    }
  }

  function saveConfig({ apiKey, apiUrl, ttsUrl, model } = {}) {
    proxyHealthCache = null;
    try {
      if (hasStorage()) {
        if (apiKey !== undefined) {
          const clean = String(apiKey).trim();
          if (clean) localStorage.setItem(STORAGE_KEY_API, clean);
          else localStorage.removeItem(STORAGE_KEY_API);
        }
        if (apiUrl !== undefined) {
          const cleanU = String(apiUrl).trim();
          if (cleanU) localStorage.setItem(STORAGE_KEY_URL, cleanU);
          else localStorage.removeItem(STORAGE_KEY_URL);
        }
        if (ttsUrl !== undefined) {
          const cleanT = String(ttsUrl).trim();
          if (cleanT) localStorage.setItem(STORAGE_KEY_TTS_URL, cleanT);
          else localStorage.removeItem(STORAGE_KEY_TTS_URL);
        }
        if (model !== undefined) {
          const cleanM = String(model).trim();
          if (cleanM) localStorage.setItem(STORAGE_KEY_MODEL, cleanM);
          else localStorage.removeItem(STORAGE_KEY_MODEL);
        }
      }
    } catch (_) {}
    return getConfig();
  }

  function resolveRuntimeEndpoints(rawCfg) {
    const base = getConfig();
    const apiKey = rawCfg && rawCfg.apiKey !== undefined ? String(rawCfg.apiKey).trim() : base.apiKey;
    const rawUrl = (rawCfg && rawCfg.apiUrl !== undefined ? String(rawCfg.apiUrl).trim() : base.apiUrl) || DEFAULT_PROXY_URL;
    const rawTtsUrl = (rawCfg && rawCfg.ttsUrl !== undefined ? String(rawCfg.ttsUrl).trim() : base.ttsUrl) || '';
    const model = (rawCfg && rawCfg.model !== undefined ? String(rawCfg.model).trim() : base.model) || DEFAULT_MINIMAX_MODEL;

    // If stage operator pastes a local MiniMax key without changing default proxy URL, route direct to MiniMax
    const usesDefaultProxy = !apiKey && rawUrl === DEFAULT_PROXY_URL;
    const chatUrl = apiKey && rawUrl === DEFAULT_PROXY_URL ? DEFAULT_DIRECT_MINIMAX_URL : rawUrl;
    const ttsUrl = rawTtsUrl || DEFAULT_TTS_PROXY_URL;
    const usesDefaultTtsProxy = ttsUrl === DEFAULT_TTS_PROXY_URL;

    return { apiKey, chatUrl, ttsUrl, model, usesDefaultProxy, usesDefaultTtsProxy };
  }

  function hasLiveLLM(overrideCfg) {
    const ep = resolveRuntimeEndpoints(overrideCfg);
    if (ep.apiKey) return true;
    if (ep.usesDefaultProxy) {
      return Boolean(proxyHealthCache && proxyHealthCache.chatReady);
    }
    return Boolean(ep.chatUrl) && ep.chatUrl !== DEFAULT_DIRECT_MINIMAX_URL;
  }

  async function probeProxyHealth(forceRefresh = false) {
    const now = Date.now();
    if (!forceRefresh && proxyHealthCache && (now - proxyHealthCache.checkedAt) < PROXY_HEALTH_TTL_MS) {
      return proxyHealthCache;
    }
    if (!forceRefresh && proxyHealthInflight) {
      return proxyHealthInflight;
    }
    if (typeof fetch !== 'function' || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
      const offline = { ok: false, chatReady: false, ttsReady: false, latencyMs: 0, model: DEFAULT_MINIMAX_MODEL, checkedAt: now };
      proxyHealthCache = offline;
      return offline;
    }

    const t0 = typeof performance !== 'undefined' ? performance.now() : now;
    const req = (async () => {
      try {
        const resp = await fetchWithRaceTimeout(
          DEFAULT_PROXY_HEALTH_URL,
          { method: 'GET', cache: 'no-store' },
          HEALTH_TIMEOUT_MS
        );
        const latencyMs = Math.max(1, Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0));
        if (!resp || !resp.ok) {
          proxyHealthCache = { ok: false, chatReady: false, ttsReady: false, latencyMs, model: DEFAULT_MINIMAX_MODEL, checkedAt: Date.now() };
          return proxyHealthCache;
        }
        const data = await resp.json().catch(() => null);
        proxyHealthCache = {
          ok: Boolean(data && data.ok),
          chatReady: Boolean(data && data.chatReady),
          ttsReady: Boolean(data && data.ttsReady),
          model: (data && data.model) || DEFAULT_MINIMAX_MODEL,
          ttsModel: (data && data.ttsModel) || '',
          latencyMs,
          checkedAt: Date.now()
        };
        return proxyHealthCache;
      } catch (_) {
        const latencyMs = Math.max(1, Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0));
        proxyHealthCache = { ok: false, chatReady: false, ttsReady: false, latencyMs, model: DEFAULT_MINIMAX_MODEL, checkedAt: Date.now() };
        return proxyHealthCache;
      } finally {
        proxyHealthInflight = null;
      }
    })();

    proxyHealthInflight = req;
    return req;
  }

  function directionFromAz(az) {
    const se = globalThis.StarEngine;
    if (se && typeof se.direction === 'function') return se.direction(az);
    const wrapped = ((Number(az) % 360) + 360) % 360;
    return ['正北', '东北', '正东', '东南', '正南', '西南', '正西', '西北'][Math.round(wrapped / 45) % 8];
  }

  function normalizeTelemetry(raw) {
    const t = raw && typeof raw === 'object' ? raw : {};
    const se = globalThis.StarEngine;
    let allStars = Array.isArray(t.allStars) ? t.allStars.map((s) => ({
      ...s,
      dir: s.dir || directionFromAz(s.az)
    })) : [];

    if (!allStars.length && se && typeof se.sky === 'function') {
      const dt = se.at('2026-12-11', '20:00');
      allStars = se.sky(dt).map((s) => ({ ...s, dir: se.direction(s.az) }));
    }

    let top5 = allStars
      .filter((s) => typeof s.alt === 'number' && s.alt > 12)
      .sort((a, b) => a.mag - b.mag)
      .slice(0, 5);

    if (!top5.length && Array.isArray(t.topStars) && t.topStars.length) {
      top5 = t.topStars.slice(0, 5).map((s) => ({ ...s, dir: s.dir || directionFromAz(s.az) }));
    }
    if (!top5.length) {
      top5 = [{
        id: 'capella', name: '五车二', en: 'Capella', constName: '御夫座',
        dir: '东北', az: 61.6, alt: 45.6, mag: 0.08, ly: 42.9
      }];
    }

    let moon = t.moon;
    if (!moon && se && typeof se.moonInfo === 'function') {
      moon = se.moonInfo(new Date());
    }
    moon = moon || { phaseName: '蛾眉月', illum: 5, age: 2.1, grade: '极佳', tip: '月光干扰极低，若晴朗非常适合银河与深空观测' };

    const sh = se && typeof se.shanghai === 'function' ? se.shanghai(new Date()) : { date: '2026-12-11', time: '20:00' };
    const lightMode = t.blackout
      ? '已全灭（暗夜观星）'
      : typeof t.minutes === 'number'
        ? (t.minutes < 1035 ? '午后晴光' : t.minutes < 1165 ? '蓝调星幕' : '游览微光')
        : '蓝调星幕';

    return {
      beijingDate: t.beijingDate || sh.date,
      beijingTime: t.beijingTime || sh.time,
      moon,
      topStars: top5,
      allStars: allStars.length ? allStars : top5,
      blackout: Boolean(t.blackout),
      nightVision: Boolean(t.nightVision),
      homestayUnlocked: Boolean(t.homestayUnlocked),
      homestayCode: String(t.homestayCode || (t.homestayUnlocked ? 'THK-791' : '')).trim(),
      selectedStarId: t.selectedStarId || top5[0].id,
      lightMode
    };
  }

  function resolveStar(tel, preferredId) {
    const id = preferredId && VALID_STAR_IDS.has(preferredId) ? preferredId : '';
    if (id) {
      const hit = tel.allStars.find((s) => s.id === id);
      if (hit) return hit;
    }
    return tel.topStars[0] || tel.allStars[0] || {
      id: 'capella', name: '五车二', en: 'Capella', constName: '御夫座',
      dir: '东北', az: 61.6, alt: 45.6, mag: 0.08, ly: 42.9
    };
  }

  function pickNextVisibleStar(tel) {
    const visible = tel.allStars.filter((s) => typeof s.alt === 'number' && s.alt > 10).sort((a, b) => a.mag - b.mag);
    if (visible.length <= 1) return tel.topStars[0];
    const idx = visible.findIndex((s) => s.id === tel.selectedStarId);
    return visible[(idx + 1 + visible.length) % visible.length];
  }

  function step(id, icon, tool, label, detail, delayMs) {
    return { id, icon, tool, label, detail, status: 'done', delayMs };
  }

  // Minimalist single-line golden cue (<= 18 chars after leading symbol, zero engineering jargon)
  function buildStatusCue(action, tel, star, intentHint) {
    const m = tel.moon;
    const s = star || tel.topStars[0];
    const bodyMap = {
      cinematic_tour: `已熄灭木楼灯光 · 锁定${s.name}`,
      blackout_star: `已熄灯暗场 · 锁定${s.name}`,
      aim_star: intentHint === 'kids_story' ? `星空小故事 · 锁定${s.name}` : `镜头已锁定 · ${s.name}`,
      open_dome_star: `已展开天穹星盘 · ${s.name}`,
      weather_plan: `已切全景银河 · 锁定${s.name}`,
      open_film_capture: `已取景 · 冲印35mm底片`,
      open_film: `已打开35mm星光暗房`,
      show_daylight: `已切换 16:00 午后晴光`,
      show_bluehour: `已恢复 18:35 蓝调星幕`,
      toggle_night_vision: `已开启暗夜红光护眼`,
      open_station_merch: `已打开星光驿站 · 星空好物`,
      open_station_homestay: `已打开星光驿站 · 民宿礼遇`,
      open_station_study: `已打开星光驿站 · 亲子观星`,
      open_station_drama: `已打开星光驿站 · 星空故事`
    };
    if (bodyMap[action]) return `✦ ${bodyMap[action]}`;
    if (intentHint === 'ownership') return '✦ 791m 木楼轻介入说明';
    if (intentHint === 'team_tech') return '✦ 关于小星与山谷团队';
    if (intentHint === 'differentiation') return '✦ 791m 真暗夜观星特色';
    return `✦ ${m.phaseName} ${m.illum}% · 暗夜${m.grade}`;
  }

  // Compact internal steps (plain natural Chinese only, zero code identifiers or jargon)
  function buildToolSteps(action, tel, star, intentHint) {
    const m = tel.moon;
    const s = star || tel.topStars[0];
    const az = Math.round(s.az);
    const alt = Math.round(s.alt);

    switch (action) {
      case 'cinematic_tour':
        return [
          step('ephemeris', '✦', '星历', `今夜${m.phaseName} ${m.illum}%`, `暗夜${m.grade}`, 0),
          step('blackout', '✦', '控灯', '木楼灯光已全灭', '进入真暗夜', 260),
          step('camera_lock', '✦', '镜头', `锁定${s.name}`, `${s.dir} ${az}° · 仰角 ${alt}°`, 520)
        ];
      case 'blackout_star':
        return [
          step('blackout', '✦', '控灯', '木楼灯光已全灭', `今夜${m.phaseName} ${m.illum}%`, 0),
          step('camera_lock', '✦', '镜头', `锁定${s.name}`, `${s.dir} ${az}° · 仰角 ${alt}°`, 280)
        ];
      case 'aim_star':
        return [step('camera_lock', '✦', '镜头', `锁定${s.name}`, `${s.dir} ${az}° · 仰角 ${alt}°`, 0)];
      case 'open_dome_star':
        return [step('dome_open', '✦', '星盘', `展开星盘 · ${s.name}`, `${s.dir} ${az}° · 仰角 ${alt}°`, 0)];
      case 'weather_plan':
        return [step('night_sim', '✦', '全景', `切换全景银河 · ${s.name}`, '阴雨深冬照常观星', 0)];
      case 'open_film_capture':
      case 'open_film':
        return [step('develop', '✦', '暗房', `冲印35mm底片 · ${s.name}`, tel.homestayUnlocked ? `含民宿金印 ${tel.homestayCode || 'THK-791'}` : '长按即可保存相册', 0)];
      case 'show_daylight':
        return [step('lighting', '✦', '光影', '切换 16:00 午后晴光', '透卡白昼借景出片', 0)];
      case 'show_bluehour':
        return [step('lighting', '✦', '光影', '恢复 18:35 蓝调星幕', '左廊微光 · 右梯留空', 0)];
      case 'toggle_night_vision':
        return [step('nv', '✦', '护眼', '开启暗夜红光护眼', '保护肉眼暗适应', 0)];
      case 'open_station_merch':
        return [step('station', '✦', '驿站', '打开星空好物', '透卡 · 星盘 · 礼盒', 0)];
      case 'open_station_homestay':
        return [step('station', '✦', '驿站', '打开民宿礼遇', tel.homestayUnlocked ? `${tel.homestayCode || 'THK-791'} 已生效` : '输入 THK-791 解锁金印', 0)];
      case 'open_station_study':
        return [step('station', '✦', '驿站', '打开亲子观星', '3步认星任务卡', 0)];
      case 'open_station_drama':
        return [step('station', '✦', '驿站', '打开星空故事', '3集精选语音试读', 0)];
      default:
        return [step('sky', '✦', '星况', buildStatusCue('none', tel, s, intentHint).replace(/^✦\s*/, ''), `${s.dir} ${az}° · ${s.name}`, 0)];
    }
  }

  function moodForAction(action, isKids) {
    if (action === 'cinematic_tour' || action === 'blackout_star' || action === 'weather_plan' || action === 'open_film_capture') {
      return 'casting';
    }
    if (isKids || action === 'open_station_study' || action === 'open_station_drama' || action === 'open_station_homestay') {
      return 'happy';
    }
    if (action === 'toggle_night_vision' || action === 'show_bluehour' || action === 'show_daylight') {
      return 'calm';
    }
    return 'guide';
  }

  function makeResult({
    engine = 'local',
    model = 'on-device-v5',
    fallbackReason = '',
    latencyMs = 0,
    intent = 'general',
    mood,
    reply,
    action = 'none',
    starId = '',
    voiceClip = '',
    statusCue,
    actionLabel,
    followups = [],
    tel,
    isKids = false,
    maxReplyChars = 56
  }) {
    const cleanAction = ALLOWED_ACTIONS.has(action) ? action : 'none';
    const needsStar = ['cinematic_tour', 'blackout_star', 'aim_star', 'open_dome_star', 'weather_plan', 'open_film_capture', 'open_film'].includes(cleanAction);
    const resolvedStar = resolveStar(tel, starId || tel.selectedStarId);
    const finalStarId = needsStar ? resolvedStar.id : (VALID_STAR_IDS.has(starId) ? starId : '');
    const finalReply = clipConcise(reply, maxReplyChars);
    const computedCue = sanitizeText(statusCue || buildStatusCue(cleanAction, tel, resolvedStar, intent));
    const finalCue = computedCue.startsWith('✦') ? computedCue : `✦ ${computedCue}`;
    const finalLabel = sanitizeText(actionLabel !== undefined ? actionLabel : finalCue.replace(/^✦\s*/, ''));
    const finalSteps = buildToolSteps(cleanAction, tel, resolvedStar, intent);
    const validClip = voiceClip && VOICE_CLIPS[voiceClip] ? voiceClip : '';
    const cleanFollowups = (Array.isArray(followups) ? followups : [])
      .map((f) => sanitizeText(String(f || '')).replace(/[？?！!。]+$/, ''))
      .filter((f) => f && f.length <= 7)
      .slice(0, 2);

    return {
      engine,
      model,
      fallbackReason,
      latencyMs,
      intent,
      mood: mood || moodForAction(cleanAction, isKids),
      reply: finalReply,
      action: cleanAction,
      starId: finalStarId,
      voiceClip: validClip,
      statusCue: finalCue,
      actionLabel: finalLabel,
      toolSteps: finalSteps,
      followups: cleanFollowups.length ? cleanFollowups : ['冲印此刻底片', '再找一颗亮星']
    };
  }

  // ==================== ON-DEVICE EMBODIED SPATIAL PARTNER (0ms, 100% OFFLINE RELIABLE) ====================
  function runLocalAgent(rawInput, rawTelemetry, persona = 'visitor', meta = {}) {
    const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const tel = normalizeTelemetry(rawTelemetry);
    const q = (rawInput || '').trim();
    const ql = q.toLowerCase();
    const top = tel.topStars[0];
    const second = tel.topStars[1] || top;
    const moon = tel.moon;
    const isKids = persona === 'kids';
    const baseMeta = {
      engine: 'local',
      model: 'on-device-v5',
      fallbackReason: meta.fallbackReason || '',
      tel,
      isKids
    };
    const finish = (payload) => {
      const elapsed = Math.max(0, Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0));
      return makeResult({ ...baseMeta, latencyMs: meta.latencyMs != null ? meta.latencyMs : elapsed, ...payload });
    };

    // 1. Flagship "熄灯看星" experience (blue hour -> blackout -> smooth lock on brightest visible star)
    if (/^(?:✦\s*)?(?:熄灯看星|带我熄灯看星|开始看星)$/.test(q) || /(导演秀|15秒|王炸|演示秀|一键演示|带我体验|全场演示|完整体验|cinematic|tour|炫一下|秀一下|高潮秀)/i.test(q)) {
      const reply = isKids
        ? `啪哒，791米木楼熄灯啦！今晚是${moon.phaseName}，抬头看${top.dir}方，${top.ly}光年外的${top.name}正眨着眼睛等你呢！`
        : `木楼灯光已为你全灭。今夜${moon.phaseName}照度${moon.illum}%，暗夜${moon.grade}，抬头看${top.dir}方，${top.ly}光年外的${top.name}正落在眼前。`;
      return finish({
        intent: 'cinematic_tour',
        mood: 'casting',
        reply,
        action: 'cinematic_tour',
        starId: top.id,
        voiceClip: 'blackout_star',
        followups: ['冲印此刻底片', '再找一颗亮星']
      });
    }

    // 2. Rotate to the next visible bright star ("再找一颗亮星" / "换一颗星")
    if (/(再找一颗|换一颗|下一颗|还有哪颗|再看一颗)/.test(q)) {
      const next = pickNextVisibleStar(tel);
      const profile = STAR_PROFILES[next.id] || STAR_PROFILES.capella;
      const reply = isKids
        ? `再带你认识${next.dir}方的${next.name}！${profile.kids}`
        : `目光转向${next.dir}（仰角${Math.round(next.alt)}°）的${next.name}。${profile.visitor}`;
      return finish({
        intent: `next_star_${next.id}`,
        mood: 'guide',
        reply,
        action: 'aim_star',
        starId: next.id,
        voiceClip: '',
        followups: ['冲印此刻底片', '再找一颗亮星']
      });
    }

    // 3. Kids Story pill ("亲子听故事") — aligned with Capella 42.9ly studio voice & stays in chat!
    if (/^(?:✦\s*)?(?:亲子听故事|听个星空故事|讲个星空故事)$/.test(q)) {
      const capella = tel.allStars.find((x) => x.id === 'capella');
      const target = capella && capella.alt > 6 ? capella : top;
      const profile = STAR_PROFILES[target.id] || STAR_PROFILES.capella;
      const reply = `抬头看${target.dir}方的${target.name}！${profile.kids}`;
      return finish({
        intent: 'kids_story',
        mood: 'happy',
        reply,
        action: 'aim_star',
        starId: target.id,
        voiceClip: 'kids_story',
        statusCue: `✦ 星空小故事 · 锁定${target.name}`,
        followups: ['再找一颗亮星', '打开亲子观星']
      });
    }

    // 4. Cloudy / Rainy / All-Weather Experience (checked before star lookup)
    if (/(阴天|下雨|阴雨|雾霾|多云|天气不好|看不到星|没银河|没星星|b计划|晴雨)/i.test(q)) {
      const reply = isKids
        ? `下雨天冷也不怕！已为你切到360°全景银河，举起35mm透卡和41°星盘，在屋里照样认星星！`
        : `阴雨或深冬也能观星：举35mm透卡照常借景出片，已为你切到360°全景银河，室内随时认星。`;
      return finish({
        intent: 'weather_plan',
        mood: 'casting',
        reply,
        action: 'weather_plan',
        starId: top.id,
        voiceClip: 'weather_rain',
        followups: ['冲印此刻底片', '打开亲子观星']
      });
    }

    // 5. All 12 Bright Stars Individual Lookup + Real-Time Altitude Honesty
    for (const [starId, profile] of Object.entries(STAR_PROFILES)) {
      if (profile.aliases.some((kw) => ql.includes(kw.toLowerCase()))) {
        const s = tel.allStars.find((x) => x.id === starId) || top;
        const story = isKids ? profile.kids : profile.visitor;
        const wantDome = /(星盘|星图|盘上|罗盘)/.test(q);
        const wantAimOnly = /(别关灯|不关灯|不熄灯|只瞄|仅瞄|只看位置)/.test(q);

        if (s.alt <= 6) {
          const reply = isKids
            ? `${s.name}这会儿正躲在地平线下睡觉呢，先带你看看${top.dir}方最亮的${top.name}吧！`
            : `此刻${s.name}暂在地平线下（${Math.round(s.alt)}°），先为你锁定高悬${top.dir}方的${top.name}。`;
          return finish({
            intent: `star_${starId}_below_horizon`,
            reply,
            action: wantDome ? 'open_dome_star' : 'blackout_star',
            starId: top.id,
            voiceClip: '',
            statusCue: wantDome ? `✦ 已展开星盘 · 高亮${top.name}` : `✦ ${s.name}在地平线下 · 锁${top.name}`,
            followups: ['打开天穹星盘', '找找北极星']
          });
        }

        const act = wantDome ? 'open_dome_star' : (wantAimOnly ? 'aim_star' : 'blackout_star');
        const fists = Math.max(1, Math.round(s.alt / 10));
        const reply = isKids
          ? `找到${s.dir}方的${s.name}啦（约${fists}拳高）！${story}`
          : `已锁定${s.dir}${Math.round(s.az)}°、仰角${Math.round(s.alt)}°的${s.name}。${story}`;
        return finish({
          intent: `star_${starId}`,
          reply,
          action: act,
          starId: s.id,
          voiceClip: '',
          followups: ['冲印此刻底片', '再找一颗亮星']
        });
      }
    }

    // 6. Winter / Off-Season Cold Weather (after star lookup so "冬天看天狼星" still locks Sirius)
    if (/(冬天|冬季|太冷|淡季|寒冷)/.test(q)) {
      const reply = isKids
        ? `冬天山里冷也不怕！已为你切到360°全景银河，在暖和屋里也能转星盘认${top.name}！`
        : `深冬同样能玩：室外可用35mm透卡借景，室内打开360°全景银河与41°星盘照常观星认位。`;
      return finish({
        intent: 'weather_plan',
        mood: 'casting',
        reply,
        action: 'weather_plan',
        starId: top.id,
        voiceClip: 'weather_rain',
        followups: ['冲印此刻底片', '打开亲子观星']
      });
    }

    // 7. 35mm Film Capture & Develop
    if (/(冲印|底片|拍照|照片|明信片|出片|留念|存图|打卡照)/.test(q)) {
      const targetStar = resolveStar(tel, tel.selectedStarId);
      const hsNote = tel.homestayUnlocked ? '与民宿金印' : '';
      const reply = isKids
        ? `咔嚓！已把${targetStar.name}的星光装进35mm暗房啦，洗好后长按就能存进手机相册！`
        : `已采下此刻观星视角，写入${targetStar.name}实时星历${hsNote}，正在暗房洗出你的35mm纪念底片。`;
      return finish({
        intent: 'open_film_capture',
        mood: 'casting',
        reply,
        action: 'open_film_capture',
        starId: targetStar.id,
        voiceClip: '',
        followups: ['领民宿礼遇', '再找一颗亮星']
      });
    }

    // 8. IP Micro-Drama / Star Stories (checked BEFORE Homestay so "IP微短剧怎么引流获客" hits Drama!)
    if (/(微短剧|微剧|短剧|小剧场|剧场|叙事|动画|视频|抖音|小红书|种草|星空故事|故事|\bip\b)/i.test(q)) {
      const isBiz = /(引流|获客|抖音|小红书|种草|vodex|怎么)/i.test(q);
      const reply = isBiz
        ? '北电团队以自研Vodex周更30–60秒星空微短剧，短视频挂同一枚码，直导山谷打卡与星空好物。'
        : '已为你打开《星迹》星空故事馆，30–60秒微短剧记录791米山谷四季星光，点开即可听小星试读。';
      return finish({
        intent: 'open_station_drama',
        mood: 'happy',
        reply,
        action: 'open_station_drama',
        voiceClip: '',
        followups: ['熄灯看星', '看星空好物']
      });
    }

    // 9. Homestay Privilege / THK-791 (checked BEFORE Merch so "住汤河口民宿怎么领透卡" hits Homestay!)
    if (/(民宿|小院|住客|过夜|联名|礼遇|福利|优惠券|房卡|核销|thk|7:3|分润|代销|获客)/i.test(q)) {
      const isBiz = /(7:3|分润|代销|获客|联动|合作|模式)/i.test(q);
      let reply;
      if (isBiz) {
        reply = '汤河口合作民宿以透卡作入住礼并前台联营，既帮小院补齐夜间观星体验留住过夜客，又精准触达住客。';
      } else if (tel.homestayUnlocked) {
        reply = `民宿联名码${tel.homestayCode || 'THK-791'}已生效！冲印35mm底片将自动盖上汤河口民宿专属金印。`;
      } else {
        reply = '已为你打开民宿礼遇，输入体验码THK-791核销，即可解锁35mm民宿金印底片与前台透卡礼。';
      }
      return finish({
        intent: 'open_station_homestay',
        mood: 'happy',
        reply,
        action: 'open_station_homestay',
        voiceClip: isBiz ? '' : 'homestay_gift',
        followups: ['冲印此刻底片', '看星空好物']
      });
    }

    // 10. Youth & Family Astronomy Study (checked BEFORE Merch so "亲子研学教具包怎么定价" hits Study!)
    if (/(研学|科普|小孩|孩子|小朋友|亲子|学校|机构|教具|课程|带娃|旅行社|资质|营地)/.test(q)) {
      const isPricingBiz = /(定价|多少钱|旅行社|资质|怎么卖|收费)/.test(q);
      const reply = isKids && !isPricingBiz
        ? '欢迎加入791米星空小分队！3步认星任务卡已展开，晴夜看真银河、阴天也能在全景里闯关认星哦！'
        : '我们不做旅行社，专供¥98–168标准研学教具包（41°星盘+透卡+任务卡），赋能机构与村民全年开课。';
      return finish({
        intent: 'open_station_study',
        mood: 'happy',
        reply,
        action: 'open_station_study',
        voiceClip: isPricingBiz ? '' : 'kids_story',
        followups: ['阴雨怎么玩', '找找北极星']
      });
    }

    // 11. Merch / Pricing / Starlight Goods (checked BEFORE dome so "旋转星盘多少钱" goes to Merch!)
    if (/(好物|手信|买|文创|价格|多少钱|几块|透卡|礼盒|摆件|毛利|成本|赚钱|变现|商业模式|盈利|营收|怎么卖|三件套|印刷|定价)/.test(q)) {
      return finish({
        intent: 'open_station_merch',
        mood: 'guide',
        reply: '星空好物三档清晰：35mm透卡¥28–38、41°星盘¥58–68、珠光礼盒¥128–168，已为你打开展柜。',
        action: 'open_station_merch',
        voiceClip: 'merch_guide',
        followups: ['领民宿礼遇', '冲印此刻底片']
      });
    }

    // 12. Open 40.88° Digital Sky Dome
    if (/(打开星盘|看星盘|天穹星盘|星图|认星盘|红光星盘|实操认星|头顶有什么星|现在有哪些星|怎么认星)/.test(q)) {
      const reply = isKids
        ? `北纬40.88°星盘展开啦！头顶正亮着${top.name}和${second.name}，指尖滑一滑就能转着认星哦！`
        : `已展开北纬40.88°星盘并高亮${top.name}，此刻高空还可见${second.name}，指尖轻转即可对星认位。`;
      return finish({
        intent: 'open_dome_star',
        mood: 'guide',
        reply,
        action: 'open_dome_star',
        starId: top.id,
        voiceClip: '',
        followups: ['开启暗夜红光', '冲印此刻底片']
      });
    }

    // 13. Ownership / Light-Asset 3-Step Rollout / Space Micro-Intervention
    if (/(产权|归属|木楼归谁|租|建|落地|谁出钱|融资|预算|施工|改造|微更新|镇村|村集体|安全|楼梯|导视|石阶|太阳能|130|复制|推广|怎么落)/.test(q)) {
      return finish({
        intent: 'ownership',
        mood: 'guide',
        reply: '791m木楼与山地产权100%归镇村，不拿地不垫资：文创联名先行，再轻采购微更新，一码3天可复制。',
        action: 'none',
        voiceClip: '',
        followups: ['看星空好物', '熄灯看星']
      });
    }

    // 14. Team / Beijing Shixu Tuopu / Vodex / Dual-Core Offline Resilience (zero MiniMax/API/Agent leak!)
    if (/(时序拓扑|公司|vodex|团队|白子烨|你们是谁|agent|技术|原理|断网|离线|没信号|minimax|大模型|\bai\b|架构|怎么做的)/i.test(q)) {
      return finish({
        intent: 'team_tech',
        mood: 'guide',
        reply: '怀柔影都北京时序拓扑（北电团队）打造，结合自研Vodex制片与云端×离线双保障，山区断网同样丝滑控灯认星。',
        action: 'none',
        voiceClip: '',
        followups: ['熄灯看星', '看星空微剧']
      });
    }

    // 15. Core Differentiation
    if (/(差异|竞品|优势|为什么选|凭什么|核心壁垒|独特亮点|最大创新)/.test(q)) {
      return finish({
        intent: 'differentiation',
        mood: 'guide',
        reply: '我们不堆刺眼霓虹，而是用木楼一键全灭守护真暗夜，配35mm透卡与一码星空伙伴，把打卡变成过夜体验。',
        action: 'none',
        voiceClip: '',
        followups: ['熄灯看星', '领民宿礼遇']
      });
    }

    // 16. Daylight / Blue Hour / DarkSky Red Night Vision
    if (/(白天|午后|日照|晴光|16点|下午)/.test(q)) {
      return finish({
        intent: 'show_daylight',
        mood: 'calm',
        reply: '已切至16:00午后晴光。白天举起35mm光学透卡对准木楼轮廓，依然能拍出银河拱桥的电影感。',
        action: 'show_daylight',
        voiceClip: '',
        followups: ['看蓝调星幕', '熄灯看星']
      });
    }
    if (/(蓝调|黄昏|开灯|恢复灯光|亮灯|18点|微光)/.test(q)) {
      return finish({
        intent: 'show_bluehour',
        mood: 'calm',
        reply: '已恢复18:35蓝调星幕：左廊晶石星幕与1.2米《星迹》柔和点亮，右侧楼梯100%留空保通行。',
        action: 'show_bluehour',
        voiceClip: '',
        followups: ['熄灯看星', '看星空好物']
      });
    }
    if (/(红光|护眼|darksky|暗适应|夜视)/i.test(q)) {
      return finish({
        intent: 'toggle_night_vision',
        mood: 'calm',
        reply: '已开启暗夜红光护眼。柔和红光不破坏肉眼暗适应，看清亮星方位后即可放心息屏看真银河。',
        action: 'toggle_night_vision',
        voiceClip: '',
        followups: ['打开天穹星盘', '熄灯看星']
      });
    }

    // 17. Tonight Sky / Blackout / Lunar Phase / Brightest Star ("今夜看什么")
    if (/(今夜|今晚|明晚|全灭|熄灯|关灯|灭灯|银河|看星|看什么|最亮|适合观星|月相|抬头|暗夜|观星条件|星况)/.test(q)) {
      const reply = isKids
        ? `木楼已熄灯！今晚${moon.phaseName}照度只有${moon.illum}%，${top.dir}方最闪的是${top.name}，它的星光跑了${top.ly}年才来找你哦！`
        : `已为你熄灯进入暗夜。今日实算${moon.phaseName}、照度${moon.illum}%，暗夜${moon.grade}，此刻${top.dir}方最亮的是${top.name}（仰角${Math.round(top.alt)}°）。`;
      return finish({
        intent: 'blackout_star',
        mood: 'casting',
        reply,
        action: 'blackout_star',
        starId: top.id,
        voiceClip: 'tonight_sky',
        followups: ['冲印此刻底片', '再找一颗亮星']
      });
    }

    // 18. Broad differentiation fallback
    if (/(为什么|特别|亮点|创新|壁垒|小梁前|汤河口)/.test(q)) {
      return finish({
        intent: 'differentiation',
        mood: 'guide',
        reply: '我们不堆刺眼霓虹，而是用木楼一键全灭守护真暗夜，配35mm透卡与一码星空伙伴，把打卡变成过夜体验。',
        action: 'none',
        voiceClip: '',
        followups: ['熄灯看星', '领民宿礼遇']
      });
    }

    // 19. Warm Minimalist Greeting Fallback
    const defaultReply = isKids
      ? `你好呀，我是住在791米木台的小星！今晚是${moon.phaseName}，要不要让我帮你关灯找${top.name}、听星空故事？`
      : `你好，我是驻守791米观星台的小星。今日${moon.phaseName}照度${moon.illum}%，暗夜${moon.grade}，要不要一起熄灯看看${top.name}？`;
    return finish({
      intent: 'general_greeting',
      mood: 'guide',
      reply: defaultReply,
      action: 'none',
      voiceClip: 'welcome',
      followups: ['熄灯看星', '打开天穹星盘']
    });
  }

  // ==================== LIVE CLOUD ENGINE (4.8s RACE TIMEOUT + ZERO-FAIL OFFLINE FALLBACK) ====================
  function buildSystemPrompt(tel, persona) {
    const starsStr = tel.topStars
      .slice(0, 5)
      .map((s, idx) => `${idx + 1}.${s.name}(id=${s.id}, ${s.constName}, ${s.dir}${Math.round(s.az)}°, 仰角${Math.round(s.alt)}°, ${s.ly}光年)`)
      .join('；');
    const moon = tel.moon;
    const tone = persona === 'kids'
      ? '用温柔活泼、小朋友秒懂的童趣口吻说话。'
      : '用温润、克制、像山谷星空伙伴般的自然中文说话。';

    return [
      '你是「小星（《星迹》）」，驻守在怀柔汤河口镇小梁前 791m 观星台的星空伙伴，由怀柔影都北京时序拓扑（北电团队，自研 Vodex）创造。',
      tone,
      '【此刻实测星况（必须严格采用，绝不编造）】',
      `- 北京时间：${tel.beijingDate} ${tel.beijingTime}；月相：${moon.phaseName}，照度 ${moon.illum}%，暗夜${moon.grade}`,
      `- 北纬 40.88° 此刻高空 Top 5 亮星：${starsStr}`,
      `- 观星台状态：灯光=${tel.lightMode}，暗夜红光=${tel.nightVision ? '开启' : '关闭'}，民宿码=${tel.homestayUnlocked ? `已核销(${tel.homestayCode || 'THK-791'})` : '未核销(THK-791)'}`,
      '【项目真实口径（遇到追问简练准确直答）】',
      '- 空间：130m 沿山轻介入（半环星门原位保留五向 / 8 支太阳能星芒柱 / 791m 右梯留空左廊星幕与一键全灭总控）。',
      '- 好物：35mm 透卡 ¥28-38、北纬 41° 旋转星盘 ¥58-68、珠光礼盒 ¥128-168；研学教具包 ¥98-168（不做旅行社）。',
      '- 权责：791m 木楼与山地产权 100% 归镇村，不拿地不垫资，轻资产推进，一码 3 天可复制；阴雨深冬用 35mm 透卡借景与 360° 全景银河照常体验。',
      '【极其严格的表达禁令】',
      '- reply 严控 25 到 45 字（1–2 句短句，绝不写小作文！）。',
      '- 严禁出现任何工程或营销黑话：禁用 API、MiniMax、Agent、Tool、端侧、B计划、零投流、免费获客、7:3、Canvas，也绝不可将“怀柔”与“文旅”连写。',
      '【纯 JSON 输出格式（禁止 markdown 代码块与多余文字）】',
      '{"reply":"25到45字温暖短句","action":"动作枚举之一","starId":"涉及找星填英文id如capella/vega/polaris等否则空串","statusCue":"可选，1行不超过16字的优雅中文提示，无代码名","followups":["最多2个短词，每词不超过7字"]}',
      `可用 action：${ACTIONS.join(', ')}。`
    ].join('\n');
  }

  function stripReasoningTags(text) {
    if (!text) return '';
    return String(text)
      .replace(/<think>[\s\S]*?<\/think>/gi, '')
      .replace(/<think>[\s\S]*$/gi, '')
      .replace(/<reasoning>[\s\S]*?<\/reasoning>/gi, '')
      .replace(/<reasoning>[\s\S]*$/gi, '')
      .trim();
  }

  function extractBalancedBrace(str) {
    const start = str.indexOf('{');
    if (start === -1) return '';
    let depth = 0;
    let inStr = false;
    let esc = false;
    for (let i = start; i < str.length; i++) {
      const ch = str[i];
      if (inStr) {
        if (esc) esc = false;
        else if (ch === '\\') esc = true;
        else if (ch === '"') inStr = false;
      } else {
        if (ch === '"') inStr = true;
        else if (ch === '{') depth++;
        else if (ch === '}') {
          depth--;
          if (depth === 0) return str.slice(start, i + 1);
        }
      }
    }
    return '';
  }

  function tryParseLenientJSON(candidate) {
    if (!candidate) return null;
    try {
      const parsed = JSON.parse(candidate);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed;
    } catch (_) {}
    try {
      const repaired = candidate
        .replace(/,\s*([}\]])/g, '$1')
        .replace(/\r?\n/g, '\\n');
      const parsed = JSON.parse(repaired);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed;
    } catch (_) {}
    return null;
  }

  function extractJSON(text) {
    const cleaned = stripReasoningTags(text);
    if (!cleaned) return null;

    const fence = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fence) {
      const fromFence = tryParseLenientJSON(fence[1].trim());
      if (fromFence) return fromFence;
    }

    const direct = tryParseLenientJSON(cleaned);
    if (direct) return direct;

    const balanced = extractBalancedBrace(cleaned);
    if (balanced) {
      const fromBrace = tryParseLenientJSON(balanced);
      if (fromBrace) return fromBrace;
    }

    return null;
  }

  async function fetchWithRaceTimeout(url, options, timeoutMs) {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    let timerId = null;

    const timeoutPromise = new Promise((_, reject) => {
      timerId = setTimeout(() => {
        if (controller) {
          try { controller.abort(); } catch (_) {}
        }
        const err = new Error('Timeout');
        err.code = 'timeout';
        reject(err);
      }, timeoutMs);
    });

    const fetchOpts = controller ? { ...options, signal: controller.signal } : options;
    try {
      return await Promise.race([fetch(url, fetchOpts), timeoutPromise]);
    } finally {
      if (timerId !== null) clearTimeout(timerId);
    }
  }

  async function ask(userText, rawTelemetry, history = [], persona = 'visitor') {
    const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const tel = normalizeTelemetry(rawTelemetry);
    const isKids = persona === 'kids';
    const ep = resolveRuntimeEndpoints();

    if (typeof fetch !== 'function') {
      return runLocalAgent(userText, tel, persona);
    }

    if (ep.usesDefaultProxy) {
      const health = await probeProxyHealth(false);
      if (!health.chatReady) {
        return runLocalAgent(userText, tel, persona, {
          fallbackReason: health.ok ? 'proxy_standby' : 'proxy_offline'
        });
      }
    } else if (!ep.apiKey && ep.chatUrl === DEFAULT_DIRECT_MINIMAX_URL) {
      return runLocalAgent(userText, tel, persona);
    }

    let fallbackReason = 'network_error';
    try {
      const headers = { 'Content-Type': 'application/json' };
      if (ep.apiKey) headers.Authorization = `Bearer ${ep.apiKey}`;

      const msgs = [{ role: 'system', content: buildSystemPrompt(tel, persona) }];
      (Array.isArray(history) ? history : []).slice(-4).forEach((m) => {
        if (m && (m.role === 'user' || m.role === 'assistant') && typeof m.text === 'string' && m.text.trim()) {
          msgs.push({ role: m.role, content: m.text.trim().slice(0, 140) });
        }
      });
      msgs.push({ role: 'user', content: String(userText || '').trim() });

      const resp = await fetchWithRaceTimeout(
        ep.chatUrl,
        {
          method: 'POST',
          headers,
          body: JSON.stringify({
            model: ep.model,
            messages: msgs,
            temperature: 0.6,
            max_tokens: 512,
            reasoning_effort: 'low'
          })
        },
        LIVE_TIMEOUT_MS
      );

      if (!resp || !resp.ok) {
        fallbackReason = `http_${resp ? resp.status : 0}`;
        throw new Error(fallbackReason);
      }

      let data;
      try {
        data = await resp.json();
      } catch (_) {
        fallbackReason = 'non_json_http_body';
        throw new Error(fallbackReason);
      }

      const rawContent = data && data.choices && data.choices[0] && data.choices[0].message
        ? (data.choices[0].message.content || '')
        : '';
      if (!rawContent) {
        fallbackReason = data && data.base_resp && data.base_resp.status_code
          ? `minimax_${data.base_resp.status_code}`
          : 'empty_content';
        throw new Error(fallbackReason);
      }

      const parsed = extractJSON(rawContent);
      const parsedReply = parsed && typeof parsed.reply === 'string' ? sanitizeText(parsed.reply) : '';
      if (!parsed || parsedReply.length < 4 || /"action"\s*:/.test(parsedReply)) {
        fallbackReason = 'invalid_json_payload';
        throw new Error(fallbackReason);
      }

      const elapsed = Math.max(1, Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0));
      const localHint = runLocalAgent(userText, tel, persona);
      const act = ALLOWED_ACTIONS.has(parsed.action) ? parsed.action : localHint.action;
      const starCandidate = typeof parsed.starId === 'string' ? parsed.starId.trim().toLowerCase() : '';
      const validStarId = VALID_STAR_IDS.has(starCandidate) ? starCandidate : localHint.starId;
      const cueCandidate = typeof parsed.statusCue === 'string' && parsed.statusCue.trim().length >= 3 && parsed.statusCue.trim().length <= 20
        ? parsed.statusCue.trim()
        : undefined;

      // Keep studio MP3 clip for flagship actions when live cloud TTS isn't active
      const cloudTtsReady = ep.usesDefaultTtsProxy
        ? Boolean(proxyHealthCache && proxyHealthCache.ttsReady)
        : Boolean(ep.ttsUrl && ep.ttsUrl !== DEFAULT_TTS_PROXY_URL);
      const liveVoiceClip = !cloudTtsReady && (act === 'cinematic_tour' || act === 'weather_plan' || act === 'open_station_merch')
        ? localHint.voiceClip
        : '';

      return makeResult({
        engine: 'minimax',
        model: ep.model,
        fallbackReason: '',
        latencyMs: elapsed,
        intent: act !== 'none' ? act : localHint.intent,
        reply: parsedReply,
        action: act,
        starId: validStarId,
        voiceClip: liveVoiceClip,
        statusCue: cueCandidate,
        followups: Array.isArray(parsed.followups) && parsed.followups.length ? parsed.followups : localHint.followups,
        tel,
        isKids,
        maxReplyChars: 55
      });
    } catch (err) {
      if (err && (err.code === 'timeout' || err.name === 'AbortError')) {
        fallbackReason = 'timeout';
      }
      const elapsed = Math.max(1, Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0));
      return runLocalAgent(userText, tel, persona, { fallbackReason, latencyMs: elapsed });
    }
  }

  // Hidden stage-device 1-tap connectivity & latency verifier (never throws, never leaks key)
  async function testConnection(overrideCfg) {
    const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const ep = resolveRuntimeEndpoints(overrideCfg);

    if (typeof fetch !== 'function') {
      return {
        ok: false,
        latencyMs: 0,
        mode: 'local',
        model: ep.model,
        message: '当前运行环境不支持网络请求，已自动启用离线内核'
      };
    }

    // Default vodex.studio isolated proxy path: probe /health cleanly (zero 503 red error when standby)
    if (ep.usesDefaultProxy) {
      const h = await probeProxyHealth(true);
      if (!h.ok) {
        return {
          ok: false,
          latencyMs: h.latencyMs,
          mode: 'local_fallback',
          model: ep.model,
          message: `代理暂未连通（${h.latencyMs}ms），当前自动就绪 0ms 离线内核`
        };
      }
      if (!h.chatReady) {
        return {
          ok: true,
          latencyMs: h.latencyMs,
          mode: 'proxy_standby',
          model: h.model,
          message: `云端安全代理已连通（${h.latencyMs}ms · 服务端待填密钥），当前 0ms 离线内核零报错兜底`
        };
      }
      // Server key is live — run a minimal chat ping!
      try {
        const resp = await fetchWithRaceTimeout(
          ep.chatUrl,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              model: ep.model,
              messages: [{ role: 'user', content: '请仅回复OK' }],
              max_tokens: 16,
              temperature: 0.1,
              reasoning_effort: 'low'
            })
          },
          LIVE_TIMEOUT_MS
        );
        const latencyMs = Math.max(1, Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0));
        if (resp && resp.ok) {
          return {
            ok: true,
            latencyMs,
            mode: 'proxy_live',
            model: ep.model,
            message: `云端安全代理实时对话${h.ttsReady ? '与语音' : ''}正常 · 实测延迟 ${latencyMs}ms`
          };
        }
        return {
          ok: false,
          latencyMs,
          status: resp ? resp.status : 0,
          mode: 'local_fallback',
          model: ep.model,
          message: `代理返回 HTTP ${resp ? resp.status : 0}（${latencyMs}ms），现场将无感切离线 0ms 内核`
        };
      } catch (_) {
        const latencyMs = Math.max(1, Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0));
        return {
          ok: false,
          latencyMs,
          mode: 'local_fallback',
          model: ep.model,
          message: `代理测速超时（${latencyMs}ms），现场将无感切离线 0ms 内核`
        };
      }
    }

    if (!ep.apiKey && ep.chatUrl === DEFAULT_DIRECT_MINIMAX_URL) {
      return {
        ok: false,
        latencyMs: 0,
        mode: 'local',
        model: 'on-device-v5',
        message: '未填写密钥，当前已就绪 0ms 离线星空内核（现场 100% 稳定）'
      };
    }

    try {
      const headers = { 'Content-Type': 'application/json' };
      if (ep.apiKey) headers.Authorization = `Bearer ${ep.apiKey}`;
      const resp = await fetchWithRaceTimeout(
        ep.chatUrl,
        {
          method: 'POST',
          headers,
          body: JSON.stringify({
            model: ep.model,
            messages: [{ role: 'user', content: '请仅回复OK' }],
            max_tokens: 16,
            temperature: 0.1,
            reasoning_effort: 'low'
          })
        },
        LIVE_TIMEOUT_MS
      );
      const latencyMs = Math.max(1, Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0));
      if (!resp || !resp.ok) {
        return {
          ok: false,
          latencyMs,
          status: resp ? resp.status : 0,
          mode: 'local_fallback',
          model: ep.model,
          message: `接口返回 HTTP ${resp ? resp.status : 0}（${latencyMs}ms），演示时将自动无感切离线 0ms 内核`
        };
      }
      const data = await resp.json().catch(() => null);
      const hasChoice = Boolean(data && data.choices && data.choices[0] && data.choices[0].message);
      if (!hasChoice) {
        const code = data && data.base_resp && data.base_resp.status_code ? `状态码 ${data.base_resp.status_code}` : '返回结构异常';
        return {
          ok: false,
          latencyMs,
          mode: 'local_fallback',
          model: ep.model,
          message: `鉴权或模型配置需检查（${code} · ${latencyMs}ms），现场会自动切离线兜底`
        };
      }
      return {
        ok: true,
        latencyMs,
        mode: 'minimax',
        model: ep.model,
        message: `${ep.model} 实时连通正常 · 实测延迟 ${latencyMs}ms（双保障已就绪）`
      };
    } catch (err) {
      const latencyMs = Math.max(1, Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0));
      const isTimeout = Boolean(err && (err.code === 'timeout' || err.name === 'AbortError'));
      return {
        ok: false,
        latencyMs,
        mode: 'local_fallback',
        model: ep.model,
        message: isTimeout
          ? `请求超过 ${LIVE_TIMEOUT_MS / 1000}s 超时，演示时将无感切离线 0ms 内核`
          : `网络暂不可达（${latencyMs}ms），演示时将自动无感切离线 0ms 内核`
      };
    }
  }

  // ==================== 3-TIER EXPRESSIVE VOICE ENGINE (STUDIO MP3 -> CLOUD TTS -> BROWSER SPEECH) ====================
  let sharedAudioEl = null;
  let audioUnlocked = false;
  let activeBlobUrl = '';
  let activeOnEnd = null;
  let activeVoiceToken = 0;
  let speechWatchdog = null;
  let cachedZhVoice = null;
  let speakTimer = null;
  let activeUtterance = null;

  function getSharedAudio() {
    if (sharedAudioEl) return sharedAudioEl;
    try {
      if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
        const el = document.createElement('audio');
        el.preload = 'auto';
        el.playsInline = true;
        el.setAttribute('playsinline', '');
        el.setAttribute('webkit-playsinline', '');
        sharedAudioEl = el;
      } else if (typeof Audio !== 'undefined') {
        sharedAudioEl = new Audio();
      }
    } catch (_) {}
    return sharedAudioEl;
  }

  function revokeActiveBlob() {
    if (!activeBlobUrl) return;
    try {
      if (typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
        URL.revokeObjectURL(activeBlobUrl);
      }
    } catch (_) {}
    activeBlobUrl = '';
  }

  function flushActiveOnEnd() {
    if (speechWatchdog !== null) {
      clearTimeout(speechWatchdog);
      speechWatchdog = null;
    }
    const fn = activeOnEnd;
    activeOnEnd = null;
    if (typeof fn === 'function') {
      try { fn(); } catch (_) {}
    }
  }

  function pickPreferredZhVoice() {
    try {
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
      const voices = window.speechSynthesis.getVoices() || [];
      if (!voices.length) return cachedZhVoice;
      const zh = voices.filter((v) => /zh[-_]?(cn|hans|sg)?/i.test(v.lang || '') || /chinese|中文|普通话/i.test(v.name || ''));
      if (!zh.length) return null;
      const priority = [/tingting/i, /xiaoxiao/i, /meijia/i, /sinji/i, /yaoyao/i, /huihui/i, /google.*普通话/i, /zh[-_]?cn/i];
      for (const re of priority) {
        const match = zh.find((v) => re.test(`${v.name} ${v.lang}`));
        if (match) {
          cachedZhVoice = match;
          return match;
        }
      }
      cachedZhVoice = zh[0];
      return cachedZhVoice;
    } catch (_) {
      return null;
    }
  }

  try {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      pickPreferredZhVoice();
      if (typeof window.speechSynthesis.addEventListener === 'function') {
        window.speechSynthesis.addEventListener('voiceschanged', pickPreferredZhVoice);
      } else if ('onvoiceschanged' in window.speechSynthesis) {
        window.speechSynthesis.onvoiceschanged = pickPreferredZhVoice;
      }
    }
    // WeChat built-in browser automatic audio bridge unlock
    if (typeof document !== 'undefined' && document.addEventListener) {
      document.addEventListener('WeixinJSBridgeReady', () => {
        try { unlockAudio(); } catch (_) {}
      }, false);
    }
  } catch (_) {}

  function formatForChineseSpeech(text) {
    return sanitizeText(String(text || ''))
      .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}✨⚡✦◎◈›✕✓]/gu, '')
      .replace(/40\.88°\s*N/gi, '北纬40.88度')
      .replace(/116\.53°\s*E/gi, '东经116.53度')
      .replace(/(\d+(?:\.\d+)?)\s*mm/gi, '$1毫米')
      .replace(/(\d+(?:\.\d+)?)\s*m(?![a-z])/gi, '$1米')
      .replace(/(\d+)\s*K\b/g, '$1开尔文')
      .replace(/¥\s*(\d+)\s*[–\-~]\s*(\d+)/g, '$1到$2元')
      .replace(/¥\s*(\d+)/g, '$1元')
      .replace(/THK-791/gi, 'T H K 7 9 1')
      .replace(/°/g, '度')
      .replace(/\s*[·•|]\s*/g, '，')
      .replace(/\s*\/\s*/g, '、')
      .replace(/\s{2,}/g, ' ')
      .trim();
  }

  // Must be called synchronously inside a user tap/click handler on iOS Safari & WeChat!
  function unlockAudio() {
    try {
      pickPreferredZhVoice();
      if (audioUnlocked) return true;
      const el = getSharedAudio();
      if (!el || typeof el.play !== 'function') return false;
      // Do not disturb active real playback
      if (!el.paused && el.src && el.src !== SILENT_WAV_DATA_URI) {
        audioUnlocked = true;
        return true;
      }
      el.muted = true;
      el.src = SILENT_WAV_DATA_URI;
      const p = el.play();
      if (p && typeof p.then === 'function') {
        p.then(() => {
          try {
            if (el.src === SILENT_WAV_DATA_URI) {
              el.pause();
              el.currentTime = 0;
            }
            el.muted = false;
            audioUnlocked = true;
          } catch (_) {}
        }).catch(() => {
          try { el.muted = false; } catch (_) {}
        });
      } else {
        el.muted = false;
        audioUnlocked = true;
      }
      return true;
    } catch (_) {
      return false;
    }
  }

  function stopVoice() {
    activeVoiceToken++;
    if (speakTimer !== null) {
      clearTimeout(speakTimer);
      speakTimer = null;
    }
    try {
      if (sharedAudioEl) {
        sharedAudioEl.onplaying = null;
        sharedAudioEl.onended = null;
        sharedAudioEl.onerror = null;
        if (!sharedAudioEl.paused) sharedAudioEl.pause();
        try { sharedAudioEl.currentTime = 0; } catch (_) {}
      }
    } catch (_) {}
    revokeActiveBlob();
    try {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        const synth = window.speechSynthesis;
        if (synth.speaking || synth.pending) synth.cancel();
      }
    } catch (_) {}
    activeUtterance = null;
    flushActiveOnEnd();
  }

  function playViaAudioElement(src, token, fireStart, fireEnd, isBlob) {
    return new Promise((resolve) => {
      const el = getSharedAudio();
      if (!el || typeof el.play !== 'function') {
        resolve(false);
        return;
      }
      let settled = false;
      const settle = (ok) => {
        if (settled) return;
        settled = true;
        resolve(ok);
      };

      el.onplaying = () => {
        if (token !== activeVoiceToken) return;
        audioUnlocked = true;
        fireStart();
        settle(true);
      };
      el.onended = () => {
        if (token !== activeVoiceToken) return;
        if (isBlob) revokeActiveBlob();
        fireEnd();
      };
      el.onerror = () => {
        if (token !== activeVoiceToken) return;
        el.onplaying = null;
        el.onended = null;
        el.onerror = null;
        if (isBlob) revokeActiveBlob();
        settle(false);
      };

      try {
        el.muted = false;
        el.src = src;
        try { el.currentTime = 0; } catch (_) {}
        const playPromise = el.play();
        if (playPromise && typeof playPromise.then === 'function') {
          playPromise.then(() => {
            if (token !== activeVoiceToken) {
              try { el.pause(); } catch (_) {}
              settle(false);
              return;
            }
            audioUnlocked = true;
            fireStart();
            settle(true);
          }).catch(() => {
            el.onplaying = null;
            el.onended = null;
            el.onerror = null;
            if (isBlob) revokeActiveBlob();
            settle(false);
          });
        } else {
          fireStart();
          settle(true);
        }
      } catch (_) {
        if (isBlob) revokeActiveBlob();
        settle(false);
      }
    });
  }

  function speakBrowserFallback(text, token, fireStart, fireEnd) {
    try {
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
        fireEnd();
        return false;
      }
      const clean = formatForChineseSpeech(text);
      if (!clean) {
        fireEnd();
        return false;
      }
      const synth = window.speechSynthesis;
      try {
        if (synth.speaking || synth.pending) synth.cancel();
        if (synth.paused) synth.resume();
      } catch (_) {}

      speakTimer = setTimeout(() => {
        speakTimer = null;
        if (token !== activeVoiceToken) return;
        try {
          if (synth.paused) synth.resume();
          const u = new SpeechSynthesisUtterance(clean);
          const voice = pickPreferredZhVoice();
          if (voice) u.voice = voice;
          u.lang = (voice && voice.lang) || 'zh-CN';
          u.rate = 1.04;
          u.pitch = 1.08;
          u.onstart = () => {
            if (token !== activeVoiceToken) return;
            fireStart();
          };
          u.onend = () => {
            if (activeUtterance === u) activeUtterance = null;
            if (token !== activeVoiceToken) return;
            fireEnd();
          };
          u.onerror = () => {
            if (activeUtterance === u) activeUtterance = null;
            if (token !== activeVoiceToken) return;
            fireEnd();
          };
          activeUtterance = u;
          fireStart();
          synth.speak(u);
          // Safety watchdog so speaking wave animation can never hang if WebView skips onend
          const estMs = Math.max(4000, Math.min(18000, clean.length * 290));
          speechWatchdog = setTimeout(() => {
            if (token === activeVoiceToken) fireEnd();
          }, estMs);
        } catch (_) {
          fireEnd();
        }
      }, 45);
      return true;
    } catch (_) {
      fireEnd();
      return false;
    }
  }

  async function playVoice({ clipId = '', text = '', enabled = true, onStart, onEnd } = {}) {
    stopVoice();
    if (!enabled) return { ok: false, tier: 'muted' };
    const cleanClip = clipId && VOICE_CLIPS[clipId] ? clipId : '';
    const cleanText = String(text || '').trim();
    if (!cleanClip && !cleanText) return { ok: false, tier: 'empty' };

    const token = activeVoiceToken;
    let started = false;
    let ended = false;
    const fireStart = () => {
      if (started || ended || token !== activeVoiceToken) return;
      started = true;
      if (typeof onStart === 'function') {
        try { onStart(); } catch (_) {}
      }
    };
    const fireEnd = () => {
      if (ended) return;
      ended = true;
      if (speechWatchdog !== null) {
        clearTimeout(speechWatchdog);
        speechWatchdog = null;
      }
      if (activeOnEnd === fireEnd) activeOnEnd = null;
      if (typeof onEnd === 'function') {
        try { onEnd(); } catch (_) {}
      }
    };
    activeOnEnd = fireEnd;

    // Tier 1: Pre-recorded VoxCPM2 expressive studio MP3 (0ms, offline & WeChat-safe)
    if (cleanClip) {
      const played = await playViaAudioElement(VOICE_CLIPS[cleanClip], token, fireStart, fireEnd, false);
      if (token !== activeVoiceToken) return { ok: false, tier: 'cancelled' };
      if (played) return { ok: true, tier: 'studio_mp3', clipId: cleanClip };
    }

    // Tier 2: Cloud TTS Proxy for free-form dynamic replies (3.5s race timeout; gated by /health when using default proxy)
    const ep = resolveRuntimeEndpoints();
    if (ep.ttsUrl && cleanText && typeof fetch === 'function') {
      let allowTts = true;
      if (ep.usesDefaultTtsProxy) {
        const health = await probeProxyHealth(false);
        if (token !== activeVoiceToken) return { ok: false, tier: 'cancelled' };
        allowTts = Boolean(health && health.ttsReady);
      }
      if (allowTts) {
        try {
          const headers = { 'Content-Type': 'application/json' };
          if (ep.apiKey && !ep.usesDefaultTtsProxy) headers.Authorization = `Bearer ${ep.apiKey}`;
          const resp = await fetchWithRaceTimeout(
            ep.ttsUrl,
            {
              method: 'POST',
              headers,
              body: JSON.stringify({
                text: formatForChineseSpeech(cleanText).slice(0, 200),
                voice: 'xiaoxing',
                format: 'mp3'
              })
            },
            TTS_TIMEOUT_MS
          );
          if (token !== activeVoiceToken) return { ok: false, tier: 'cancelled' };
          if (resp && resp.ok && typeof resp.blob === 'function') {
            const blob = await resp.blob();
            if (token !== activeVoiceToken) return { ok: false, tier: 'cancelled' };
            if (blob && blob.size > 256 && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
              revokeActiveBlob();
              activeBlobUrl = URL.createObjectURL(blob);
              const played = await playViaAudioElement(activeBlobUrl, token, fireStart, fireEnd, true);
              if (token !== activeVoiceToken) return { ok: false, tier: 'cancelled' };
              if (played) return { ok: true, tier: 'cloud_tts' };
            }
          }
        } catch (_) {
          // Silent fallthrough to Tier 3 browser speech
        }
      }
    }

    // Tier 3: Browser SpeechSynthesis fallback for offline free-form queries
    if (token !== activeVoiceToken) return { ok: false, tier: 'cancelled' };
    if (cleanText) {
      const ok = speakBrowserFallback(cleanText, token, fireStart, fireEnd);
      return { ok, tier: ok ? 'browser_tts' : 'none' };
    }

    fireEnd();
    return { ok: false, tier: 'none' };
  }

  function speak(text, enabled, hooks = {}) {
    if (!enabled || !text) {
      stopVoice();
      return;
    }
    playVoice({ clipId: '', text, enabled: true, onStart: hooks.onStart, onEnd: hooks.onEnd });
  }

  absorbHashConfig();

  // Quietly warm-probe vodex.studio /health on browser boot so first interaction has 0ms standby latency
  try {
    if (typeof window !== 'undefined' && typeof location !== 'undefined' && /^https?:$/i.test(location.protocol) && typeof fetch === 'function') {
      const initEp = resolveRuntimeEndpoints();
      if (initEp.usesDefaultProxy) {
        setTimeout(() => { probeProxyHealth(false).catch(() => {}); }, 180);
      }
    }
  } catch (_) {}

  const api = Object.freeze({
    ACTIONS,
    DRAMAS,
    VOICE_CLIPS,
    STAR_PROFILES,
    DEFAULT_DIRECT_MINIMAX_URL,
    DEFAULT_PROXY_URL,
    DEFAULT_TTS_PROXY_URL,
    DEFAULT_PROXY_HEALTH_URL,
    DEFAULT_MINIMAX_URL,
    DEFAULT_MINIMAX_MODEL,
    LIVE_TIMEOUT_MS,
    TTS_TIMEOUT_MS,
    PROXY_HEALTH_TTL_MS,
    getConfig,
    saveConfig,
    hasLiveLLM,
    probeProxyHealth,
    ask,
    runLocalAgent,
    testConnection,
    unlockAudio,
    playVoice,
    stopVoice,
    speak,
    extractJSON,
    stripReasoningTags,
    formatForChineseSpeech,
    buildStatusCue,
    buildToolSteps
  });

  globalThis.StarTraceAgent = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})();
