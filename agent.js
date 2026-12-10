(() => {
  'use strict';

  // Default isolated cloud proxy on vodex.studio (zero secret in repo; auto-adopts server champion model)
  const DEFAULT_DIRECT_MINIMAX_URL = 'https://api.minimax.cn/v1/chat/completions';
  const DEFAULT_PROXY_URL = 'https://vodex.studio/api/star-trace/chat';
  const DEFAULT_TTS_PROXY_URL = 'https://vodex.studio/api/star-trace/tts';
  const DEFAULT_ASR_PROXY_URL = 'https://vodex.studio/api/star-trace/asr';
  const DEFAULT_PROXY_HEALTH_URL = 'https://vodex.studio/api/star-trace/health';
  const DEFAULT_CDN_BASE = 'https://vodex.studio/star-trace-assets';
  const DEFAULT_MINIMAX_URL = DEFAULT_PROXY_URL;
  const DEFAULT_MINIMAX_MODEL = 'MiniMax-M2.7-highspeed';

  const LIVE_TIMEOUT_MS = 9500;
  const TTS_TIMEOUT_MS = 5000;
  const ASR_TIMEOUT_MS = 5500;
  const VOICE_INPUT_MAX_MS = 12000;
  const HEALTH_TIMEOUT_MS = 1800;
  const PROXY_HEALTH_TTL_MS = 30000;
  const MAX_HISTORY_MESSAGES = 40; // 20 full turns verbatim; earlier turns compressed into rolling ledger

  const STORAGE_KEY_API = 'st_minimax_api_key_v1';
  const STORAGE_KEY_URL = 'st_minimax_api_url_v1';
  const STORAGE_KEY_TTS_URL = 'st_minimax_tts_url_v1';
  const STORAGE_KEY_ASR_URL = 'st_minimax_asr_url_v1';
  const STORAGE_KEY_MODEL = 'st_minimax_model_v1';

  // 44-byte valid silent PCM WAV for synchronous iOS Safari / WeChat audio gesture unlock
  const SILENT_WAV_DATA_URI = 'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';

  // Gentle, semantics-preserving filters preventing forbidden compound & exposed engineering/pitch jargon in UI
  const FORBIDDEN_COMPOUND_RE = /\u6000\u67d4\s*\u6587\u65c5/g;
  const JARGON_CLEANERS = [
    [/minimax(?:-[a-z0-9.\-_]+)?/gi, '云端智能'],
    [/\bapi\b/gi, ''],
    [/\bagent\b/gi, '星空伙伴'],
    [/\btool(?:steps|s)?\b/gi, ''],
    [/端侧星历|演示端侧|端侧/g, '离线'],
    [/零广告?投流|免费获客/g, '口碑传播'],
    [/7\s*[:：]\s*3\s*(?:(?:代销)?分润)?/g, '前台联营'],
    [/晴雨\s*B\s*计划|阴雨\s*B\s*计划|B\s*计划/gi, '全景星空体验'],
    [/\bcanvas\b/gi, '暗房']
  ];

  // 14 core embodied 360° VR & service actions (+ backward-compatible aliases)
  const ACTIONS = Object.freeze([
    'none',
    'panoramic_orbit',
    'focus_landmark',
    'cinematic_tour',
    'blackout_star',
    'aim_star',
    'show_daylight',
    'show_bluehour',
    'night_vision_on',
    'night_vision_off',
    'toggle_night_vision',
    'weather_plan',
    'open_dome_star',
    'open_film_capture',
    'open_film',
    'open_station_merch',
    'open_station_homestay',
    'open_station_study',
    'open_station_drama'
  ]);
  const ALLOWED_ACTIONS = new Set(ACTIONS);

  // 4 physical architectural highlights on the 791m wooden deck
  const LANDMARKS = Object.freeze({
    mascot: {
      id: 'mascot',
      vrId: 'star_trace',
      name: '珠光《星迹》雕塑',
      shortName: '1.2m《星迹》雕塑',
      cue: '已转向 1.2m《星迹》雕塑',
      desc: '左前木台上立着 1.2 米高的珠光雾白《星迹》雕塑，香槟金折棱配 2200K 内透暖光，观星时随总控一键熄灭。'
    },
    curtain: {
      id: 'curtain',
      vrId: 'canopy',
      name: '悬垂晶石星幕',
      shortName: '左廊悬垂晶石星幕',
      cue: '已仰望左廊晶石星幕',
      desc: '左廊上方挂着水滴晶石星幕与仙后座光带，蓝调时刻点亮温柔层次，深度观星时随木楼总控彻底归零零出光。'
    },
    stairs: {
      id: 'stairs',
      vrId: 'stairwell',
      name: '敞开楼梯井与 130m 石阶',
      shortName: '右侧留空安全楼梯',
      cue: '已转向右侧留空楼梯井',
      desc: '右侧楼梯井 100% 留空不挡通行，确保夜间上下安全，向下无缝衔接 8 支免拉线太阳能星芒投影柱与 130 米石阶。'
    },
    polaris_sight: {
      id: 'polaris_sight',
      vrId: 'polaris_ring',
      name: '北极星准星稳拍位',
      shortName: '北极星准星稳拍位',
      cue: '已转向北极星准星位',
      desc: '西侧栏杆装有直径 22 厘米的极简北极星准星环，既能一眼校准正北找星，又能稳稳托住 35mm 透卡和手机长曝。'
    }
  });
  const VALID_LANDMARK_IDS = new Set(Object.keys(LANDMARKS));

  // Normalize aliases if cloud LLM emits app.js legacy landmark IDs
  function normalizeLandmarkId(raw) {
    const s = String(raw || '').trim().toLowerCase();
    if (!s) return '';
    if (VALID_LANDMARK_IDS.has(s)) return s;
    const aliasMap = {
      star_trace: 'mascot',
      sculpture: 'mascot',
      canopy: 'curtain',
      star_curtain: 'curtain',
      stairwell: 'stairs',
      stair: 'stairs',
      polaris_ring: 'polaris_sight',
      polaris_ring_sight: 'polaris_sight'
    };
    return aliasMap[s] || '';
  }

  // Expressive pre-rendered studio voice clips (used ONLY for welcome, 3 story episodes, 3 stage preset chips, and offline fallback!)
  const VOICE_CLIPS = Object.freeze({
    welcome: './assets/voice/welcome.mp3',
    blackout_star: './assets/voice/blackout_star.mp3',
    orbit_tour: './assets/voice/orbit_tour.mp3',
    daylight_deck: './assets/voice/daylight_deck.mp3',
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

  // Complete 12-bright-star concise poetic, science & kids knowledge base synchronized with sky.js
  const STAR_PROFILES = Object.freeze({
    sirius: {
      aliases: ['天狼星', '天狼', 'sirius', '大犬座'],
      whyBright: '离地球仅8.6光年且本身光度是太阳25倍，所以成全天最亮恒星',
      visitor: '全天最亮的蓝白主星，距地球仅8.6光年，如碎钻落山谷。',
      kids: '它是夜空最亮的蓝白小明星，星光只跑了8.6年就飞到小梁前啦！'
    },
    arcturus: {
      aliases: ['大角星', '大角', 'arcturus', '牧夫座'],
      whyBright: '体积庞大且距地球仅36.7光年，发出耀眼的橙金色光芒',
      visitor: '橙金色巨星，距地球36.7光年，顺北斗斗柄延伸一眼可见。',
      kids: '顺着北斗勺柄滑下去，就能遇见暖橙色的大角星，光跑了36.7年！'
    },
    vega: {
      aliases: ['织女星', '织女', 'vega', '天琴座'],
      whyBright: '离地球只有25光年，光度约太阳40倍，清透蓝白格外显眼',
      visitor: '银河西岸蓝白主星，距地球25光年，25年前的星光正落进眼里。',
      kids: '织女星就像挂在银河边的小蓝灯，它的光跑了整整25年才来到小梁前！'
    },
    capella: {
      aliases: ['五车二', 'capella', '御夫座'],
      whyBright: '由一对巨星领衔的四合星系统，合起来光度超太阳百倍，距地42.9光年',
      visitor: '东北山脊金黄主星，距地球42.9光年，是明亮的四合星系统。',
      kids: '五车二是东北方金黄色的四胞胎星星，星光跑了42.9年才来看你！'
    },
    rigel: {
      aliases: ['参宿七', 'rigel', '猎户左足'],
      whyBright: '本身是太阳数万倍亮度的炽热蓝超巨星，即使860光年外依然夺目',
      visitor: '猎户左足蓝白超巨星，星光跨越860年抵达怀柔山谷。',
      kids: '踩在猎户脚下的超级炽热蓝星，星光穿越了860年才飞来山谷！'
    },
    procyon: {
      aliases: ['南河三', 'procyon', '小犬座', '冬季大三角'],
      whyBright: '距地球仅11.5光年，是非常亲近的亮邻星，领衔冬季大三角',
      visitor: '距地球仅11.5光年，与天狼星、参宿四共组冬季大三角。',
      kids: '南河三离地球只有11.5光年，是冬夜里和天狼星牵手的好邻居！'
    },
    betelgeuse: {
      aliases: ['参宿四', '猎户座', '猎户', 'betelgeuse', '红超巨星'],
      whyBright: '体积极其庞大的红超巨星，约550光年外肉眼就能看出暖红色',
      visitor: '猎户肩头微红的超巨星，550年前出发的暖光清晰可见。',
      kids: '猎户肩膀上红彤彤的大橘子星星，它的光跑了550年才到眼前！'
    },
    altair: {
      aliases: ['牛郎星', '牛郎', '河鼓二', 'altair', '天鹰座'],
      whyBright: '距地球仅16.7光年且自转极快，光度约太阳10倍',
      visitor: '又称河鼓二，隔银河望织女，距地球仅16.7光年。',
      kids: '牛郎星挑着扁担在银河边散步，离我们只有16.7光年哦！'
    },
    aldebaran: {
      aliases: ['毕宿五', 'aldebaran', '金牛座'],
      whyBright: '膨胀的橙红巨星，距地球65光年，像金牛座闪烁的琥珀眼眸',
      visitor: '金牛座琥珀之眼，距地球65光年，顺猎户腰带往右上可见。',
      kids: '顺着猎户腰带往右上指，那颗琥珀色大亮星就是金牛眼毕宿五！'
    },
    deneb: {
      aliases: ['天津四', 'deneb', '天鹅座'],
      whyBright: '极其巨大的超巨星，光度超太阳数万倍，虽远在2600光年外仍耀眼',
      visitor: '天鹅尾羽极亮超巨星，星光已穿越约2600年抵达燕山。',
      kids: '银河上的大天鹅尾巴，它的光早在春秋战国时候就出发啦！'
    },
    regulus: {
      aliases: ['轩辕十四', '轩辕', 'regulus', '狮子座'],
      whyBright: '高速自转的炽热蓝白主星系统，距地球79光年，领航春夜东方',
      visitor: '黄道上的蓝白主星，距地球79光年，春夜领航东方天穹。',
      kids: '大狮子胸口闪亮的小心脏，星光走了79年才来小梁前打招呼！'
    },
    polaris: {
      aliases: ['北极星', '勾陈一', 'polaris', '小熊座'],
      whyBright: '本身是明亮的造父变星，且正指地球北极方向，仰角稳守40.88°',
      visitor: '仰角稳守40.88°，贴近西栏杆准星一眼校准正北，距地447光年。',
      kids: '夜空最守信的指南针，面北抬四拳就能找到，星光走了447年！'
    }
  });

  const VALID_STAR_IDS = new Set(Object.keys(STAR_PROFILES));

  let proxyHealthCache = null;
  let proxyHealthInflight = null;

  function sanitizeText(str) {
    if (typeof str !== 'string') return '';
    let out = str
      .replace(FORBIDDEN_COMPOUND_RE, '怀柔星空体验')
      .replace(/\s*\[(?:动作|状态|星体|地标|话题):[^\]]*\]/g, '');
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

  function absorbHashConfig() {
    try {
      if (typeof location === 'undefined' || !hasStorage()) return;
      const h = location.hash || '';
      if (!h.includes('mmkey=') && !h.includes('mmurl=') && !h.includes('mmmodel=') && !h.includes('mmtts=') && !h.includes('mmasr=')) return;
      const p = new URLSearchParams(h.replace(/^#/, ''));
      const k = (p.get('mmkey') || '').trim();
      const u = (p.get('mmurl') || '').trim();
      const t = (p.get('mmtts') || '').trim();
      const a = (p.get('mmasr') || '').trim();
      const m = (p.get('mmmodel') || '').trim();
      if (k) localStorage.setItem(STORAGE_KEY_API, k);
      if (u) localStorage.setItem(STORAGE_KEY_URL, u);
      if (t) localStorage.setItem(STORAGE_KEY_TTS_URL, t);
      if (a) localStorage.setItem(STORAGE_KEY_ASR_URL, a);
      if (m) localStorage.setItem(STORAGE_KEY_MODEL, m);
      p.delete('mmkey');
      p.delete('mmurl');
      p.delete('mmtts');
      p.delete('mmasr');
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
          asrUrl: DEFAULT_ASR_PROXY_URL,
          model: DEFAULT_MINIMAX_MODEL,
          hasCustomModel: false
        };
      }
      const storedModel = (localStorage.getItem(STORAGE_KEY_MODEL) || '').trim();
      return {
        apiKey: (localStorage.getItem(STORAGE_KEY_API) || '').trim(),
        apiUrl: (localStorage.getItem(STORAGE_KEY_URL) || DEFAULT_MINIMAX_URL).trim(),
        ttsUrl: (localStorage.getItem(STORAGE_KEY_TTS_URL) || DEFAULT_TTS_PROXY_URL).trim(),
        asrUrl: (localStorage.getItem(STORAGE_KEY_ASR_URL) || DEFAULT_ASR_PROXY_URL).trim(),
        model: storedModel || DEFAULT_MINIMAX_MODEL,
        hasCustomModel: Boolean(storedModel)
      };
    } catch (_) {
      return {
        apiKey: '',
        apiUrl: DEFAULT_MINIMAX_URL,
        ttsUrl: DEFAULT_TTS_PROXY_URL,
        asrUrl: DEFAULT_ASR_PROXY_URL,
        model: DEFAULT_MINIMAX_MODEL,
        hasCustomModel: false
      };
    }
  }

  function saveConfig({ apiKey, apiUrl, ttsUrl, asrUrl, model } = {}) {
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
        if (asrUrl !== undefined) {
          const cleanA = String(asrUrl).trim();
          if (cleanA) localStorage.setItem(STORAGE_KEY_ASR_URL, cleanA);
          else localStorage.removeItem(STORAGE_KEY_ASR_URL);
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
    const rawAsrUrl = (rawCfg && rawCfg.asrUrl !== undefined ? String(rawCfg.asrUrl).trim() : base.asrUrl) || '';
    const explicitModel = rawCfg && rawCfg.model !== undefined ? String(rawCfg.model).trim() : (base.hasCustomModel ? base.model : '');

    const usesDefaultProxy = !apiKey && rawUrl === DEFAULT_PROXY_URL;
    const chatUrl = apiKey && rawUrl === DEFAULT_PROXY_URL ? DEFAULT_DIRECT_MINIMAX_URL : rawUrl;
    const ttsUrl = rawTtsUrl || DEFAULT_TTS_PROXY_URL;
    const usesDefaultTtsProxy = ttsUrl === DEFAULT_TTS_PROXY_URL;
    const asrUrl = rawAsrUrl || DEFAULT_ASR_PROXY_URL;
    const usesDefaultAsrProxy = asrUrl === DEFAULT_ASR_PROXY_URL;

    const model = explicitModel
      || (usesDefaultProxy && proxyHealthCache && proxyHealthCache.model ? proxyHealthCache.model : DEFAULT_MINIMAX_MODEL);

    return { apiKey, chatUrl, ttsUrl, asrUrl, model, explicitModel, usesDefaultProxy, usesDefaultTtsProxy, usesDefaultAsrProxy };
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
      const offline = { ok: false, chatReady: false, ttsReady: false, asrReady: false, latencyMs: 0, model: DEFAULT_MINIMAX_MODEL, checkedAt: now };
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
          proxyHealthCache = { ok: false, chatReady: false, ttsReady: false, asrReady: false, latencyMs, model: DEFAULT_MINIMAX_MODEL, checkedAt: Date.now() };
          return proxyHealthCache;
        }
        const data = await resp.json().catch(() => null);
        proxyHealthCache = {
          ok: Boolean(data && data.ok),
          chatReady: Boolean(data && data.chatReady),
          ttsReady: Boolean(data && data.ttsReady),
          asrReady: Boolean(data && data.asrReady),
          model: (data && data.model) || DEFAULT_MINIMAX_MODEL,
          ttsModel: (data && data.ttsModel) || '',
          voiceId: (data && data.voiceId) || '',
          latencyMs,
          checkedAt: Date.now()
        };
        return proxyHealthCache;
      } catch (_) {
        const latencyMs = Math.max(1, Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0));
        proxyHealthCache = { ok: false, chatReady: false, ttsReady: false, asrReady: false, latencyMs, model: DEFAULT_MINIMAX_MODEL, checkedAt: Date.now() };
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

    const rawRecentLm = t.recentLandmark && typeof t.recentLandmark === 'object'
      ? (t.recentLandmark.id || t.recentLandmark.landmarkId || '')
      : t.recentLandmark;
    const recentLandmarkId = normalizeLandmarkId(rawRecentLm);
    const recentLandmark = recentLandmarkId ? LANDMARKS[recentLandmarkId] : null;
    const activeSheet = typeof t.activeSheet === 'string' && t.activeSheet.trim() ? t.activeSheet.trim() : 'vr';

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
      recentLandmarkId,
      recentLandmark,
      activeSheet,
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

  function pickNextVisibleStar(tel, excludeId) {
    const visible = tel.allStars.filter((s) => typeof s.alt === 'number' && s.alt > 10).sort((a, b) => a.mag - b.mag);
    if (visible.length <= 1) return tel.topStars[0];
    const curId = excludeId || tel.selectedStarId;
    const idx = visible.findIndex((s) => s.id === curId);
    return visible[(idx + 1 + visible.length) % visible.length];
  }

  function detectMentionedStarId(text) {
    const ql = String(text || '')
      .replace(/北极星准[星拍]位?/g, '')
      .toLowerCase();
    if (!ql) return '';
    for (const [id, profile] of Object.entries(STAR_PROFILES)) {
      if (profile.aliases.some((kw) => ql.includes(kw.toLowerCase()))) return id;
    }
    return '';
  }

  function inferTopicFromTextOrAction(action, text) {
    if (action === 'panoramic_orbit' || action === 'focus_landmark') return 'landmark';
    if (action === 'open_station_merch') return 'merch';
    if (action === 'open_station_homestay') return 'homestay';
    if (action === 'open_station_study') return 'study';
    if (action === 'open_station_drama') return 'drama';
    if (action === 'weather_plan') return 'weather';
    if (action === 'cinematic_tour' || action === 'blackout_star' || action === 'aim_star' || action === 'open_dome_star') return 'star';
    const q = String(text || '');
    if (/(雕塑|星幕|楼梯|准星)/.test(q)) return 'landmark';
    if (/(透卡|星盘|礼盒|好物|文创)/.test(q)) return 'merch';
    if (/(民宿|THK-791|小院|房卡)/i.test(q)) return 'homestay';
    if (/(研学|亲子|教具|旅行社)/.test(q)) return 'study';
    if (/(微短剧|微剧|故事|剧场)/.test(q)) return 'drama';
    if (/(产权|归镇村|不拿地|不垫资)/.test(q)) return 'ownership';
    if (/(时序拓扑|Vodex|团队)/i.test(q)) return 'team';
    if (detectMentionedStarId(q)) return 'star';
    return 'general';
  }

  // Dual-layer memory: scan ALL turns for rolling ledger + keep latest 40 messages (20 full turns) verbatim
  function buildEarlyMemoryLedger(overflowItems, tel) {
    if (!overflowItems.length) return '';
    const stars = [];
    const seenStars = new Set();
    const landmarks = [];
    const seenLm = new Set();
    const prefs = [];
    const seenPrefs = new Set();
    const earlyQuestions = [];

    const addPref = (tag) => {
      if (!seenPrefs.has(tag)) { seenPrefs.add(tag); prefs.push(tag); }
    };

    for (const item of overflowItems) {
      const metaStar = item.actionMeta && VALID_STAR_IDS.has(item.actionMeta.starId) ? item.actionMeta.starId : '';
      const hitStar = metaStar || detectMentionedStarId(item.text);
      if (hitStar && !seenStars.has(hitStar)) {
        seenStars.add(hitStar);
        const s = resolveStar(tel, hitStar);
        stars.push(`${s.name}(${s.ly}光年)`);
      }

      const metaLm = item.actionMeta ? normalizeLandmarkId(item.actionMeta.landmarkId) : '';
      if (metaLm && LANDMARKS[metaLm] && !seenLm.has(metaLm)) {
        seenLm.add(metaLm);
        landmarks.push(LANDMARKS[metaLm].shortName);
      }

      if (item.role === 'user') {
        if (/(小朋友|小孩|孩子|娃|\d+\s*岁|亲子)/.test(item.text)) addPref('亲子/带娃');
        if (/(民宿老板|开民宿|民宿合作|小院)/.test(item.text)) addPref('民宿合作关注');
        if (/(评委|路演|决赛|质疑|商业模式|赚钱)/.test(item.text)) addPref('评委/商业视角');
        if (/(研学|学校|老师|机构)/.test(item.text)) addPref('研学教育');
        if (/(摄影|拍照|长曝|底片|透卡)/.test(item.text)) addPref('观星摄影');

        const compactQ = sanitizeText(item.text).replace(/[？?！!。，,\s]+/g, '').slice(0, 14);
        if (compactQ.length >= 4 && earlyQuestions.length < 4 && !earlyQuestions.includes(compactQ)) {
          earlyQuestions.push(compactQ);
        }
      }
    }

    const parts = [];
    if (stars.length) parts.push(`看过星:${stars.slice(0, 5).join('、')}`);
    if (landmarks.length) parts.push(`逛过:${landmarks.slice(0, 4).join('、')}`);
    if (prefs.length) parts.push(`偏好:${prefs.slice(0, 3).join('/')}`);
    if (earlyQuestions.length) parts.push(`早期聊过:${earlyQuestions.join('；')}`);
    return parts.join('｜').slice(0, 240);
  }

  function extractHistoryContext(history, currentUserText, tel) {
    const rawAll = Array.isArray(history) ? history : [];
    const curTrim = String(currentUserText || '').trim();
    const allCleaned = [];

    for (let i = 0; i < rawAll.length; i++) {
      const m = rawAll[i];
      if (!m || (m.role !== 'user' && m.role !== 'assistant')) continue;
      const txt = typeof m.text === 'string' ? m.text.trim() : (typeof m.content === 'string' ? m.content.trim() : '');
      if (!txt) continue;
      allCleaned.push({ role: m.role, text: txt, actionMeta: m.actionMeta && typeof m.actionMeta === 'object' ? m.actionMeta : null });
    }

    // Dedupe trailing current user turn if caller pushed before ask()
    if (allCleaned.length && allCleaned[allCleaned.length - 1].role === 'user' && curTrim && allCleaned[allCleaned.length - 1].text === curTrim) {
      allCleaned.pop();
    }

    // Extract session-wide first/last anchors across ALL history (even 50 turns deep!)
    let firstStarId = '';
    let lastStarId = '';
    let lastLandmarkId = '';
    let lastTopic = 'general';
    let lastAssistantText = '';
    let totalUserTurns = 0;

    for (const item of allCleaned) {
      if (item.role === 'user') totalUserTurns++;
      if (item.role === 'assistant') lastAssistantText = item.text;
      const metaStar = item.actionMeta && VALID_STAR_IDS.has(item.actionMeta.starId) ? item.actionMeta.starId : '';
      const textStar = detectMentionedStarId(item.text);
      const starHit = metaStar || textStar;
      if (starHit) {
        if (!firstStarId) firstStarId = starHit;
        lastStarId = starHit;
      }
      const metaLm = item.actionMeta ? normalizeLandmarkId(item.actionMeta.landmarkId) : '';
      if (metaLm) lastLandmarkId = metaLm;

      const metaTopic = item.actionMeta && item.actionMeta.topic ? item.actionMeta.topic : '';
      const inferred = metaTopic || inferTopicFromTextOrAction(item.actionMeta ? item.actionMeta.action : '', item.text);
      if (inferred && inferred !== 'general') lastTopic = inferred;
    }

    // Split into Layer 2 (early overflow ledger) + Layer 1 (latest 40 messages verbatim)
    const overflowCount = Math.max(0, allCleaned.length - MAX_HISTORY_MESSAGES);
    const overflowItems = overflowCount > 0 ? allCleaned.slice(0, overflowCount) : [];
    const recentSlice = overflowCount > 0 ? allCleaned.slice(overflowCount) : allCleaned.slice();

    while (recentSlice.length && recentSlice[0].role === 'assistant') {
      overflowItems.push(recentSlice.shift());
    }

    const alternating = [];
    for (const item of recentSlice) {
      const prev = alternating[alternating.length - 1];
      if (prev && prev.role === item.role) {
        prev.text = `${prev.text}\n${item.text}`.slice(-280);
        if (item.actionMeta) prev.actionMeta = item.actionMeta;
      } else {
        alternating.push({ ...item });
      }
    }

    const earlySummary = buildEarlyMemoryLedger(overflowItems, tel);

    return {
      messages: alternating,
      earlySummary,
      overflowCount: overflowItems.length,
      turnNumber: totalUserTurns + 1,
      firstStarId,
      lastStarId,
      lastLandmarkId,
      lastTopic,
      lastAssistantText,
      firstStar: firstStarId ? resolveStar(tel, firstStarId) : null,
      lastStar: lastStarId ? resolveStar(tel, lastStarId) : null
    };
  }

  function step(id, icon, tool, label, detail, delayMs) {
    return { id, icon, tool, label, detail, status: 'done', delayMs };
  }

  // Minimalist single-line golden cue (<= 18 chars after symbol, zero engineering jargon)
  function buildStatusCue(action, tel, star, landmarkId, intentHint) {
    const m = tel.moon;
    const s = star || tel.topStars[0];
    const lm = landmarkId && LANDMARKS[landmarkId] ? LANDMARKS[landmarkId] : null;
    if (action === 'focus_landmark' && lm) return `✦ ${lm.cue}`;
    const bodyMap = {
      panoramic_orbit: '360° 环游 791m 观星台',
      cinematic_tour: `已熄灭木楼灯光 · 锁定${s.name}`,
      blackout_star: `已熄灯暗场 · 锁定${s.name}`,
      aim_star: intentHint === 'kids_story' ? `星空小故事 · 锁定${s.name}` : `镜头已锁定 · ${s.name}`,
      open_dome_star: `已展开天穹星盘 · ${s.name}`,
      weather_plan: `已切全景银河 · 锁定${s.name}`,
      open_film_capture: '已取景 · 冲印35mm底片',
      open_film: '已打开35mm星光暗房',
      show_daylight: lm ? '已切 16:00 晴光 · 聚焦雕塑' : '已切换 16:00 午后晴光',
      show_bluehour: '已恢复 18:35 蓝调星幕',
      night_vision_on: '已开启暗夜红光护眼',
      night_vision_off: '已关闭暗夜红光护眼',
      toggle_night_vision: '已切换暗夜红光护眼',
      open_station_merch: '已打开星光驿站 · 星空好物',
      open_station_homestay: '已打开星光驿站 · 民宿礼遇',
      open_station_study: '已打开星光驿站 · 亲子观星',
      open_station_drama: '已打开星光驿站 · 星空故事'
    };
    if (bodyMap[action]) return `✦ ${bodyMap[action]}`;
    if (intentHint === 'identity') return '✦ 791m 银河谷 · 小星伴游';
    if (intentHint === 'star_recall' || intentHint === 'star_followup') return `✦ ${s.name} · ${s.ly}光年`;
    if (intentHint === 'merch_qa') return '✦ 35mm 光学透卡 · 星空好物';
    if (intentHint === 'homestay_qa') return '✦ 汤河口民宿联名礼遇';
    if (intentHint === 'study_qa') return '✦ 北纬41° 亲子研学教具包';
    if (intentHint === 'drama_qa') return '✦ 《星迹》星空微短剧';
    if (intentHint === 'ownership') return '✦ 791m 木楼产权与轻落地';
    if (intentHint === 'travel_tips') return '✦ 怀柔汤河口山谷贴士';
    if (intentHint === 'pitch_qa') return '✦ 轻资产落地与商业逻辑';
    if (intentHint === 'team_tech') return '✦ 关于小星与山谷团队';
    if (intentHint === 'differentiation') return '✦ 791m 真暗夜观星特色';
    return `✦ ${m.phaseName} ${m.illum}% · 暗夜${m.grade}`;
  }

  function buildToolSteps(action, tel, star, landmarkId, intentHint) {
    const m = tel.moon;
    const s = star || tel.topStars[0];
    const lm = landmarkId && LANDMARKS[landmarkId] ? LANDMARKS[landmarkId] : null;
    const az = Math.round(s.az);
    const alt = Math.round(s.alt);

    switch (action) {
      case 'panoramic_orbit':
        return [step('orbit', '✦', '全景', '360° 电影缓摇环游', '随时触屏可接管视角', 0)];
      case 'focus_landmark':
        return [step('landmark', '✦', '地标', lm ? lm.cue : '镜头已聚焦地标', lm ? lm.name : '791m 木台实景', 0)];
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
        return [step('lighting', '✦', '光影', '切换 16:00 午后晴光', lm ? `聚焦${lm.shortName}` : '透卡白昼借景出片', 0)];
      case 'show_bluehour':
        return [step('lighting', '✦', '光影', '恢复 18:35 蓝调星幕', '左廊微光 · 右梯留空', 0)];
      case 'night_vision_on':
        return [step('nv_on', '✦', '护眼', '开启暗夜红光护眼', '保护肉眼暗适应', 0)];
      case 'night_vision_off':
        return [step('nv_off', '✦', '护眼', '关闭暗夜红光护眼', '恢复原色星穹', 0)];
      case 'toggle_night_vision':
        return [step('nv', '✦', '护眼', '切换暗夜红光护眼', '保护肉眼暗适应', 0)];
      case 'open_station_merch':
        return [step('station', '✦', '驿站', '打开星空好物', '透卡 · 星盘 · 礼盒', 0)];
      case 'open_station_homestay':
        return [step('station', '✦', '驿站', '打开民宿礼遇', tel.homestayUnlocked ? `${tel.homestayCode || 'THK-791'} 已生效` : '输入 THK-791 解锁金印', 0)];
      case 'open_station_study':
        return [step('station', '✦', '驿站', '打开亲子观星', '3步认星任务卡', 0)];
      case 'open_station_drama':
        return [step('station', '✦', '驿站', '打开星空故事', '3集精选语音试读', 0)];
      default:
        return [step('sky', '✦', '星况', buildStatusCue('none', tel, s, '', intentHint).replace(/^✦\s*/, ''), `${s.dir} ${az}° · ${s.name}`, 0)];
    }
  }

  function moodForAction(action, isKids) {
    if (['cinematic_tour', 'blackout_star', 'weather_plan', 'open_film_capture', 'panoramic_orbit', 'focus_landmark'].includes(action)) {
      return 'casting';
    }
    if (isKids || ['open_station_study', 'open_station_drama', 'open_station_homestay'].includes(action)) {
      return 'happy';
    }
    if (['night_vision_on', 'night_vision_off', 'toggle_night_vision', 'show_bluehour', 'show_daylight'].includes(action)) {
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
    topic,
    mood,
    reply,
    action = 'none',
    starId = '',
    landmarkId = '',
    voiceClip = '',
    statusCue,
    actionLabel,
    followups = [],
    tel,
    isKids = false,
    maxReplyChars = 108
  }) {
    const cleanAction = ALLOWED_ACTIONS.has(action) ? action : 'none';
    const needsStar = ['cinematic_tour', 'blackout_star', 'aim_star', 'open_dome_star', 'weather_plan', 'open_film_capture', 'open_film'].includes(cleanAction);
    const resolvedStar = resolveStar(tel, starId || tel.selectedStarId);
    const finalStarId = needsStar ? resolvedStar.id : (VALID_STAR_IDS.has(starId) ? starId : '');
    const cleanLm = normalizeLandmarkId(landmarkId);
    const finalLandmarkId = cleanAction === 'focus_landmark' ? (cleanLm || 'mascot') : cleanLm;
    const lmObj = finalLandmarkId ? LANDMARKS[finalLandmarkId] : null;
    const finalReply = clipConcise(reply, maxReplyChars);
    const computedCue = sanitizeText(statusCue || buildStatusCue(cleanAction, tel, resolvedStar, finalLandmarkId, intent));
    const finalCue = computedCue.startsWith('✦') ? computedCue : `✦ ${computedCue}`;
    const finalLabel = sanitizeText(actionLabel !== undefined ? actionLabel : finalCue.replace(/^✦\s*/, ''));
    const finalSteps = buildToolSteps(cleanAction, tel, resolvedStar, finalLandmarkId, intent);
    const validClip = voiceClip && VOICE_CLIPS[voiceClip] ? voiceClip : '';
    const finalTopic = topic || inferTopicFromTextOrAction(cleanAction, finalReply);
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
      landmarkId: finalLandmarkId,
      voiceClip: validClip,
      statusCue: finalCue,
      actionLabel: finalLabel,
      actionMeta: {
        action: cleanAction,
        starId: finalStarId || (VALID_STAR_IDS.has(starId) ? starId : ''),
        starName: finalStarId ? resolvedStar.name : (VALID_STAR_IDS.has(starId) ? resolveStar(tel, starId).name : ''),
        starDir: finalStarId ? resolvedStar.dir : (VALID_STAR_IDS.has(starId) ? resolveStar(tel, starId).dir : ''),
        starAlt: finalStarId ? Math.round(resolvedStar.alt) : (VALID_STAR_IDS.has(starId) ? Math.round(resolveStar(tel, starId).alt) : null),
        starAz: finalStarId ? Math.round(resolvedStar.az) : (VALID_STAR_IDS.has(starId) ? Math.round(resolveStar(tel, starId).az) : null),
        starLy: finalStarId ? resolvedStar.ly : (VALID_STAR_IDS.has(starId) ? resolveStar(tel, starId).ly : ''),
        landmarkId: finalLandmarkId,
        landmarkName: lmObj ? lmObj.name : '',
        statusCue: finalCue,
        topic: finalTopic
      },
      toolSteps: finalSteps,
      followups: cleanFollowups.length ? cleanFollowups : ['冲印此刻底片', '再找一颗亮星']
    };
  }

  // ==================== CONTEXT-AWARE ON-DEVICE SPATIAL PARTNER (0ms, 100% OFFLINE RELIABLE) ====================
  function runLocalAgent(rawInput, rawTelemetry, persona = 'visitor', historyOrMeta = [], maybeMeta = {}) {
    const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const history = Array.isArray(historyOrMeta) ? historyOrMeta : [];
    const meta = Array.isArray(historyOrMeta) ? (maybeMeta || {}) : (historyOrMeta || {});
    const tel = normalizeTelemetry(rawTelemetry);
    const ctx = extractHistoryContext(history, rawInput, tel);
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

    const wantsOpenPage = /(打开|展开|看看|去看|带我去|直达|进入|核销|领民宿礼遇|看星空好物|看星空微剧|打开亲子观星)/.test(q);
    const inActiveChat = ctx.messages.length > 0;

    // 0a. Cross-turn memory recall ("对了，刚才第 5 轮/最开始帮我锁的那颗亮星叫什么来着？")
    if (/(最开始|一开始|第一颗|第\s*\d+\s*轮|刚才.*哪颗|之前.*哪颗|记得.*哪颗|刚才.*亮星.*叫什么)/.test(q) && (ctx.firstStar || ctx.lastStar)) {
      const s = ctx.firstStar || ctx.lastStar;
      return finish({
        intent: 'star_recall',
        topic: 'star',
        mood: 'happy',
        starId: s.id,
        reply: `我记得清清楚楚！刚才帮你锁定的亮星是${s.name}（${s.constName}），距地球约${s.ly}光年，此刻就在${s.dir}仰角${Math.round(s.alt)}°。`,
        action: 'none',
        voiceClip: '',
        followups: ['冲印此刻底片', '再找一颗亮星']
      });
    }

    // 0b. Explicit 360° panoramic orbit ("环游观星台" / "带我 360 度环顾一圈观星台吧")
    if (/(环游观星台|环顾一圈|带我环顾|360度|360°|逛一圈|转一圈|看看四周|看看周围|环游木台)/.test(q)) {
      return finish({
        intent: 'panoramic_orbit',
        topic: 'landmark',
        mood: 'casting',
        reply: '好呀，我带你从木台中央慢慢环顾一周！左前方是珠光星迹雕塑和悬垂晶石星幕，右侧楼梯井留空保通行，抬眼就是整片燕山星海。',
        action: 'panoramic_orbit',
        voiceClip: 'orbit_tour',
        followups: ['看看星星雕塑', '熄灯看星']
      });
    }

    // 0c. Explicit daylight wood deck pill ("看白天木楼" -> 16:00 sunlight + mascot focus)
    if (/^(?:✦\s*)?(?:看白天木楼|白天木楼|看看白天木楼)$/.test(q) || (/(白天|下午|午后|晴光|16点)/.test(q) && /(木楼|观星台|长啥样|看看|切到|切换)/.test(q))) {
      return finish({
        intent: 'show_daylight',
        topic: 'landmark',
        mood: 'calm',
        landmarkId: 'mascot',
        reply: '已经切到午后四点的夏日晴光啦！你看左前方的珠光星迹雕塑在自然光里温润不突兀，白天拿透卡对准木楼，照样能拍出银河大片。',
        action: 'show_daylight',
        voiceClip: 'daylight_deck',
        followups: ['熄灯看星', '冲印此刻底片']
      });
    }

    // 0d. 4 Physical Architectural Landmarks focus_landmark
    if (/(星星雕塑|星迹雕塑|雕塑|雕像|珠光星|大星星|五角星在哪)/.test(q)) {
      return finish({
        intent: 'focus_landmark',
        topic: 'landmark',
        mood: 'casting',
        landmarkId: 'mascot',
        reply: LANDMARKS.mascot.desc,
        action: 'focus_landmark',
        voiceClip: '',
        followups: ['看晶石星幕', '熄灯看星']
      });
    }
    if (/(晶石星幕|悬垂星幕|看星幕|左廊|灯串|仙后座光带)/.test(q)) {
      return finish({
        intent: 'focus_landmark',
        topic: 'landmark',
        mood: 'casting',
        landmarkId: 'curtain',
        reply: LANDMARKS.curtain.desc,
        action: 'focus_landmark',
        voiceClip: '',
        followups: ['看留空楼梯', '熄灯看星']
      });
    }
    if (/(看.*楼梯|留空楼梯|安全楼梯|楼梯井在哪|看看石阶|右侧楼梯)/.test(q)) {
      return finish({
        intent: 'focus_landmark',
        topic: 'landmark',
        mood: 'casting',
        landmarkId: 'stairs',
        reply: LANDMARKS.stairs.desc,
        action: 'focus_landmark',
        voiceClip: '',
        followups: ['看北极星准星', '熄灯看星']
      });
    }
    if (/(北极星准星|准星环|稳拍位|西侧栏杆|怎么架手机)/.test(q)) {
      return finish({
        intent: 'focus_landmark',
        topic: 'landmark',
        mood: 'casting',
        landmarkId: 'polaris_sight',
        reply: LANDMARKS.polaris_sight.desc,
        action: 'focus_landmark',
        voiceClip: '',
        followups: ['熄灯看星', '冲印此刻底片']
      });
    }

    // 0d-2. Bidirectional VR hotspot context follow-up ("这个怎么设计的？" after tapping a 360° landmark!)
    const activeLmId = tel.recentLandmarkId || ctx.lastLandmarkId;
    if (activeLmId && LANDMARKS[activeLmId] && /(?:这个|刚才点|刚看|这处|这个地方).*(怎么设计|是什么|介绍|作用|为什么|亮点|干嘛|讲讲)/.test(q)) {
      const lm = LANDMARKS[activeLmId];
      return finish({
        intent: 'focus_landmark',
        topic: 'landmark',
        mood: 'guide',
        landmarkId: lm.id,
        reply: `你刚才看的是${lm.shortName}！${lm.desc}`,
        action: 'none',
        voiceClip: '',
        statusCue: `✦ ${lm.shortName}`,
        followups: ['环游观星台', '熄灯看星']
      });
    }

    // 0e. Explicit idempotent DarkSky Night Vision OFF / ON (ZERO accidental inversion!)
    if (/(关掉|关闭|退出|取消|不要|别开|恢复原色).*(红光|护眼|夜视)|(?:红光|护眼|夜视).*(关掉|关闭|关了|退出|取消)/.test(q)) {
      return finish({
        intent: 'night_vision_off',
        topic: 'star',
        mood: 'calm',
        reply: '好，已经把暗夜红光护眼模式关掉啦，现在恢复原色星穹视野。',
        action: 'night_vision_off',
        voiceClip: '',
        followups: ['熄灯看星', '环游观星台']
      });
    }
    if (/(打开|开启|切到|切换|启动|开一下).*(红光|护眼|夜视|darksky)|(?:红光|护眼|夜视|darksky).*(打开|开启|开一下|打开吧|模式)|^(?:暗夜红光|红光护眼|红光)$/i.test(q)) {
      return finish({
        intent: 'night_vision_on',
        topic: 'star',
        mood: 'calm',
        reply: '已开启暗夜红光护眼！柔和红光不破坏肉眼暗适应，看清亮星方位后就能放心息屏用真眼看银河。',
        action: 'night_vision_on',
        voiceClip: '',
        followups: ['关闭暗夜红光', '打开天穹星盘']
      });
    }

    // 0f. Strong pronoun follow-up + optional 8-year-old kids tone ("它离我们有多远？给 8 岁小孩怎么讲？")
    if (/(?:它|这颗|那颗).*(多远|距离|光年|为什么.*亮|怎么找|多高|什么颜色|在哪|故事|小孩|小朋友|\d+\s*岁)|^(?:它多远|离我们多远|为什么这么亮|怎么找它)/.test(q)) {
      const s = ctx.lastStar || resolveStar(tel, tel.selectedStarId);
      const profile = STAR_PROFILES[s.id] || STAR_PROFILES.vega;
      const wantsKids = /(小朋友|小孩|孩子|\d+\s*岁|童趣)/.test(q);
      const reply = wantsKids
        ? `${s.name}离地球约${s.ly}光年！给小朋友可以这样讲：${profile.kids}`
        : `${s.name}距地球约${s.ly}光年（视星等${s.mag.toFixed(2)}），${profile.whyBright}，面向${s.dir}抬手约${Math.max(1, Math.round(s.alt / 10))}拳高即可找到。`;
      return finish({
        intent: 'star_followup',
        topic: 'star',
        mood: wantsKids ? 'happy' : 'guide',
        starId: s.id,
        reply,
        action: 'none',
        voiceClip: '',
        followups: ['冲印此刻底片', '再找一颗亮星']
      });
    }

    // 0g. Kid-friendly re-explanation of previous star / topic ("换成给 8 岁小朋友听的话再讲一遍")
    if ((/(小朋友|小孩|孩子|\d+\s*岁|通俗|简单|童趣)/.test(q) && /(再讲|重讲|讲一遍|说一遍|解释|听得懂|换.*话|换.*口吻|怎么讲)/.test(q)) || /^(?:再讲一遍|换个说法)$/.test(q)) {
      const s = ctx.lastStar || top;
      const profile = STAR_PROFILES[s.id] || STAR_PROFILES.capella;
      return finish({
        intent: 'star_followup',
        topic: 'star',
        mood: 'happy',
        starId: s.id,
        reply: `给小朋友讲版来啦！${s.name}就在${s.dir}方天空，${profile.kids}`,
        action: 'none',
        voiceClip: '',
        followups: ['再找一颗亮星', '打开亲子观星']
      });
    }

    // 0h. Open-domain Huairou Tanghekou travel / clothing / food advice ("穿羽绒服够吗？有啥好吃的？")
    if (/(羽绒服|穿什么|冷不冷|保暖|好吃|美食|吃饭|虹鳟鱼|农家菜|交通|自驾|怎么去|停车)/.test(q)) {
      return finish({
        intent: 'travel_tips',
        topic: 'general',
        mood: 'happy',
        reply: '冬夜小梁前791米山顶比市区低5到8度、山风也更透亮，厚羽绒服配帽子手套和暖宝宝最稳妥；山脚汤河口镇有热乎的怀柔虹鳟鱼和柴锅炖，吃饱再上山看星最舒服！',
        action: 'none',
        voiceClip: '',
        followups: ['熄灯看星', '领民宿礼遇']
      });
    }

    // 0i. Judge skepticism on student team / monetization / landing ("评委质疑大学生项目怎么赚钱落地")
    if (/(大学生|质疑|怎么帮我答|评委问|怎么赚钱落地|靠什么活)/.test(q)) {
      return finish({
        intent: 'pitch_qa',
        topic: 'merch',
        mood: 'guide',
        reply: '可以这样稳稳回应：我们不拿地不垫资盖楼，木楼产权100%归镇村；先用高复购的35mm透卡与41°星盘切入汤河口民宿入住礼与亲子研学教具包，小步试产滚动回本，再按点位轻采购微更新，3天可复制。',
        action: 'none',
        voiceClip: '',
        followups: ['看星空好物', '领民宿礼遇']
      });
    }

    // 0j. Clear identity check & friendly voice compliment ("你好呀，你到底是谁？怎么声音挺好听的")
    if (/(?:你是谁|到底是谁|你叫什么|介绍一下你自己|自我介绍)/.test(q)) {
      const praised = /(好听|可爱|聪明|厉害)/.test(q);
      return finish({
        intent: 'identity',
        topic: 'general',
        mood: 'happy',
        reply: praised
          ? '哈哈谢谢夸奖！我是小星，守在怀柔汤河口镇小梁前791米银河谷观星台的珠光五角星伙伴，清风把嗓子吹得亮亮的～想先环顾木台，还是熄灯看今晚最亮的星？'
          : '你好呀！我是小星，守在怀柔汤河口镇小梁前791米银河谷观星台的珠光五角星伙伴，能带你360°逛木台、一键熄灯找真星、聊星空故事。',
        action: 'none',
        voiceClip: !praised && ctx.messages.length === 0 ? 'welcome' : '',
        followups: ['熄灯看星', '环游观星台']
      });
    }

    // 1. Flagship "熄灯看星" experience
    if (/^(?:✦\s*)?(?:熄灯看星|带我熄灯看星|开始看星)$/.test(q) || /(导演秀|15秒|王炸|演示秀|一键演示|带我体验|全场演示|完整体验|cinematic|tour|炫一下|秀一下|高潮秀)/i.test(q)) {
      const reply = isKids
        ? `啪哒，791米木楼熄灯啦！今晚是${moon.phaseName}，抬头看${top.dir}方，${top.ly}光年外的${top.name}正眨着眼睛等你呢！`
        : `木楼灯光已为你全灭。今夜${moon.phaseName}照度${moon.illum}%，暗夜${moon.grade}，抬头看${top.dir}方，${top.ly}光年外的${top.name}正落在眼前。`;
      return finish({
        intent: 'cinematic_tour',
        topic: 'star',
        mood: 'casting',
        reply,
        action: 'cinematic_tour',
        starId: top.id,
        voiceClip: 'blackout_star',
        followups: ['冲印此刻底片', '再找一颗亮星']
      });
    }

    // 2. Rotate to next visible bright star
    if (/(再找一颗|换一颗|下一颗|还有哪颗|再看一颗)/.test(q)) {
      const next = pickNextVisibleStar(tel, ctx.lastStarId || tel.selectedStarId);
      const profile = STAR_PROFILES[next.id] || STAR_PROFILES.capella;
      const reply = isKids
        ? `再带你认识${next.dir}方的${next.name}！${profile.kids}`
        : `目光转向${next.dir}（仰角${Math.round(next.alt)}°）的${next.name}。${profile.visitor}`;
      return finish({
        intent: `next_star_${next.id}`,
        topic: 'star',
        mood: 'guide',
        reply,
        action: 'aim_star',
        starId: next.id,
        voiceClip: '',
        followups: ['冲印此刻底片', '再找一颗亮星']
      });
    }

    // 3. Kids Story pill ("亲子听故事")
    if (/^(?:✦\s*)?(?:亲子听故事|听个星空故事|讲个星空故事)$/.test(q)) {
      const capella = tel.allStars.find((x) => x.id === 'capella');
      const target = capella && capella.alt > 6 ? capella : top;
      const profile = STAR_PROFILES[target.id] || STAR_PROFILES.capella;
      return finish({
        intent: 'kids_story',
        topic: 'star',
        mood: 'happy',
        reply: `抬头看${target.dir}方的${target.name}！${profile.kids}`,
        action: 'aim_star',
        starId: target.id,
        voiceClip: 'kids_story',
        statusCue: `✦ 星空小故事 · 锁定${target.name}`,
        followups: ['再找一颗亮星', '打开亲子观星']
      });
    }

    // 4. Merch + Daylight/Cloudy combo
    if (/透卡/.test(q) && /(怎么卖|多少钱|价格|买|白天|阴天|阴雨)/.test(q) && !/民宿/.test(q)) {
      return finish({
        intent: 'merch_qa',
        topic: 'merch',
        mood: 'guide',
        reply: '35mm光学透卡定价¥28–38（三层白墨稿已就绪），白天或阴天举起对准木楼轮廓，照样能借景拍出银河拱桥大片！',
        action: wantsOpenPage ? 'open_station_merch' : 'none',
        voiceClip: wantsOpenPage ? 'merch_guide' : '',
        followups: ['看星空好物', '领民宿礼遇']
      });
    }

    // 5. Cloudy / Rainy / All-Weather Experience
    if (/(阴天|下雨|阴雨|雾霾|多云|天气不好|看不到星|没银河|没星星|b计划|晴雨)/i.test(q)) {
      const reply = isKids
        ? '下雨天冷也不怕！已为你切到360°全景银河，举起35mm透卡和41°星盘，在屋里照样认星星！'
        : '阴雨或深冬也能观星：举35mm透卡照常借景出片，已为你切到360°全景银河，室内随时认星。';
      return finish({
        intent: 'weather_plan',
        topic: 'weather',
        mood: 'casting',
        reply,
        action: 'weather_plan',
        starId: top.id,
        voiceClip: 'weather_rain',
        followups: ['冲印此刻底片', '打开亲子观星']
      });
    }

    // 6. All 12 Bright Stars Individual Lookup + Real-Time Altitude Honesty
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
            topic: 'star',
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
          topic: 'star',
          reply,
          action: act,
          starId: s.id,
          voiceClip: '',
          followups: ['冲印此刻底片', '再找一颗亮星']
        });
      }
    }

    // 7. Winter / Off-Season Cold Weather
    if (/(冬天|冬季|太冷|淡季|寒冷)/.test(q)) {
      const reply = isKids
        ? `冬天山里冷也不怕！已为你切到360°全景银河，在暖和屋里也能转星盘认${top.name}！`
        : '深冬同样能玩：室外可用35mm透卡借景，室内打开360°全景银河与41°星盘照常观星认位。';
      return finish({
        intent: 'weather_plan',
        topic: 'weather',
        mood: 'casting',
        reply,
        action: 'weather_plan',
        starId: top.id,
        voiceClip: 'weather_rain',
        followups: ['冲印此刻底片', '打开亲子观星']
      });
    }

    // 8. 35mm Film Capture & Develop
    if (/(冲印|底片|拍照|照片|明信片|出片|留念|存图|打卡照)/.test(q)) {
      const targetStar = resolveStar(tel, ctx.lastStarId || tel.selectedStarId);
      const hsNote = tel.homestayUnlocked ? '与民宿金印' : '';
      const reply = isKids
        ? `咔嚓！已把${targetStar.name}的星光装进35mm暗房啦，洗好后长按就能存进手机相册！`
        : `已采下此刻观星视角，写入${targetStar.name}实时星历${hsNote}，正在暗房洗出你的35mm纪念底片。`;
      return finish({
        intent: 'open_film_capture',
        topic: 'star',
        mood: 'casting',
        reply,
        action: 'open_film_capture',
        starId: targetStar.id,
        voiceClip: '',
        followups: ['领民宿礼遇', '再找一颗亮星']
      });
    }

    // 9. IP Micro-Drama / Star Stories
    if (/(微短剧|微剧|短剧|小剧场|剧场|叙事|动画|视频|抖音|小红书|种草|星空故事|故事|\bip\b)/i.test(q)) {
      const isBiz = /(引流|获客|抖音|小红书|种草|vodex|怎么)/i.test(q);
      const shouldOpen = wantsOpenPage || (!isBiz && !inActiveChat);
      const reply = isBiz
        ? '北电团队以自研Vodex周更30–60秒星空微短剧，短视频挂同一枚码，直导山谷打卡与星空好物。'
        : '已为你打开《星迹》星空故事馆，30–60秒微短剧记录791米山谷四季星光，点开即可听小星试读。';
      return finish({
        intent: shouldOpen ? 'open_station_drama' : 'drama_qa',
        topic: 'drama',
        mood: 'happy',
        reply,
        action: shouldOpen ? 'open_station_drama' : 'none',
        voiceClip: '',
        followups: shouldOpen ? ['熄灯看星', '看星空好物'] : ['看星空微剧', '熄灯看星']
      });
    }

    // 10. Homestay Privilege / Co-Branding / THK-791
    if (/(民宿|小院|住客|过夜|联名|礼遇|福利|优惠券|房卡|核销|thk|7:3|分润|代销|获客|老板.*合作|合作这个)/i.test(q)) {
      const isBiz = /(7:3|分润|代销|获客|联动|合作|模式|老板)/i.test(q);
      const shouldOpen = wantsOpenPage || (!isBiz && !inActiveChat);
      let reply;
      if (isBiz) {
        reply = '汤河口民宿可低价批采35mm透卡作入住礼或前台联营，住客凭房卡码THK-791解锁联名金印底片，帮小院留过夜客。';
      } else if (tel.homestayUnlocked) {
        reply = `民宿联名码${tel.homestayCode || 'THK-791'}已生效！冲印35mm底片将自动盖上汤河口民宿专属金印。`;
      } else {
        reply = '已为你打开民宿礼遇，输入体验码THK-791核销，即可解锁35mm民宿金印底片与前台透卡礼。';
      }
      return finish({
        intent: shouldOpen ? 'open_station_homestay' : 'homestay_qa',
        topic: 'homestay',
        mood: 'happy',
        reply,
        action: shouldOpen ? 'open_station_homestay' : 'none',
        voiceClip: shouldOpen && !isBiz ? 'homestay_gift' : '',
        followups: shouldOpen ? ['冲印此刻底片', '看星空好物'] : ['领民宿礼遇', '冲印此刻底片']
      });
    }

    // 11. Youth & Family Astronomy Study
    if (/(研学|科普|小孩|孩子|小朋友|亲子|学校|机构|教具|课程|带娃|旅行社|资质|营地)/.test(q)) {
      const isPricingBiz = /(定价|多少钱|旅行社|资质|怎么卖|收费)/.test(q);
      const shouldOpen = wantsOpenPage || (!isPricingBiz && !inActiveChat);
      const reply = isKids && !isPricingBiz
        ? '欢迎加入791米星空小分队！3步认星任务卡已展开，晴夜看真银河、阴天也能在全景里闯关认星哦！'
        : '我们不做旅行社，专供¥98–168标准研学教具包（41°星盘+透卡+任务卡），赋能机构与村民全年开课。';
      return finish({
        intent: shouldOpen ? 'open_station_study' : 'study_qa',
        topic: 'study',
        mood: 'happy',
        reply,
        action: shouldOpen ? 'open_station_study' : 'none',
        voiceClip: shouldOpen && !isPricingBiz ? 'kids_story' : '',
        followups: shouldOpen ? ['阴雨怎么玩', '找找北极星'] : ['打开亲子观星', '阴雨怎么玩']
      });
    }

    // 12. Merch / Pricing / Starlight Goods
    if (/(好物|手信|买|文创|价格|多少钱|几块|透卡|礼盒|摆件|毛利|成本|赚钱|变现|商业模式|盈利|营收|怎么卖|三件套|印刷|定价)/.test(q)) {
      const shouldOpen = wantsOpenPage || !inActiveChat;
      return finish({
        intent: shouldOpen ? 'open_station_merch' : 'merch_qa',
        topic: 'merch',
        mood: 'guide',
        reply: shouldOpen
          ? '星空好物三档清晰：35mm透卡¥28–38、41°星盘¥58–68、珠光礼盒¥128–168，已为你打开展柜。'
          : '星空好物三档清晰：35mm透卡¥28–38、41°星盘¥58–68、珠光礼盒¥128–168，每件都印同一枚入口码。',
        action: shouldOpen ? 'open_station_merch' : 'none',
        voiceClip: shouldOpen ? 'merch_guide' : '',
        followups: shouldOpen ? ['领民宿礼遇', '冲印此刻底片'] : ['看星空好物', '领民宿礼遇']
      });
    }

    // 13. Open 40.88° Digital Sky Dome
    if (/(打开星盘|看星盘|天穹星盘|星图|认星盘|红光星盘|实操认星|头顶有什么星|现在有哪些星|怎么认星)/.test(q)) {
      const reply = isKids
        ? `北纬40.88°星盘展开啦！头顶正亮着${top.name}和${second.name}，指尖滑一滑就能转着认星哦！`
        : `已展开北纬40.88°星盘并高亮${top.name}，此刻高空还可见${second.name}，指尖轻转即可对星认位。`;
      return finish({
        intent: 'open_dome_star',
        topic: 'star',
        mood: 'guide',
        reply,
        action: 'open_dome_star',
        starId: top.id,
        voiceClip: '',
        followups: ['开启暗夜红光', '冲印此刻底片']
      });
    }

    // 14. Ownership / Light-Asset 3-Step Rollout
    if (/(产权|归属|木楼归谁|木楼.*归谁|归谁|租|花.*钱盖|盖吗|建|落地|谁出钱|融资|预算|施工|改造|微更新|镇村|村集体|安全|导视|太阳能|130|复制|推广|怎么落)/.test(q)) {
      return finish({
        intent: 'ownership',
        topic: 'ownership',
        mood: 'guide',
        reply: '791m木楼与山地产权100%归镇村，我们不拿地、不拆建、不垫资大盖：文创联名先行，再轻采购微更新，一码3天可复制。',
        action: 'none',
        voiceClip: '',
        followups: ['看星空好物', '熄灯看星']
      });
    }

    // 15. Team / Beijing Shixu Tuopu / Vodex
    if (/(时序拓扑|公司|vodex|团队|白子烨|你们是谁|agent|技术|原理|断网|离线|没信号|minimax|大模型|\bai\b|架构|怎么做的)/i.test(q)) {
      return finish({
        intent: 'team_tech',
        topic: 'team',
        mood: 'guide',
        reply: '怀柔影都北京时序拓扑（北电团队）打造，结合自研Vodex制片与云端×离线双保障，山区断网同样丝滑控灯认星。',
        action: 'none',
        voiceClip: '',
        followups: ['熄灯看星', '环游观星台']
      });
    }

    // 16. Core Differentiation
    if (/(差异|竞品|优势|为什么选|凭什么|核心壁垒|独特亮点|最大创新)/.test(q)) {
      return finish({
        intent: 'differentiation',
        topic: 'general',
        mood: 'guide',
        reply: '我们不堆刺眼霓虹，而是用木楼一键全灭守护真暗夜，配35mm透卡与一码星空伙伴，把打卡变成过夜体验。',
        action: 'none',
        voiceClip: '',
        followups: ['熄灯看星', '环游观星台']
      });
    }

    // 17. Daylight / Blue Hour
    if (/(白天|午后|日照|晴光|16点|下午)/.test(q)) {
      return finish({
        intent: 'show_daylight',
        topic: 'star',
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
        topic: 'star',
        mood: 'calm',
        reply: '已恢复18:35蓝调星幕：左廊晶石星幕与1.2米《星迹》柔和点亮，右侧楼梯100%留空保通行。',
        action: 'show_bluehour',
        voiceClip: '',
        followups: ['熄灯看星', '看星星雕塑']
      });
    }

    // 18. Tonight Sky / Blackout / Lunar Phase / Brightest Star
    if (/(今夜|今晚|明晚|全灭|熄灯|关灯|灭灯|银河|看星|看什么|最亮|适合观星|月相|抬头|暗夜|观星条件|星况)/.test(q)) {
      const reply = isKids
        ? `木楼已熄灯！今晚${moon.phaseName}照度只有${moon.illum}%，${top.dir}方最闪的是${top.name}，它的星光跑了${top.ly}年才来找你哦！`
        : `已为你熄灯进入暗夜。今日实算${moon.phaseName}、照度${moon.illum}%，暗夜${moon.grade}，此刻${top.dir}方最亮的是${top.name}（仰角${Math.round(top.alt)}°）。`;
      return finish({
        intent: 'blackout_star',
        topic: 'star',
        mood: 'casting',
        reply,
        action: 'blackout_star',
        starId: top.id,
        voiceClip: 'tonight_sky',
        followups: ['冲印此刻底片', '再找一颗亮星']
      });
    }

    // 19. Friendly casual banter / compliment fallback
    if (/(好听|可爱|真棒|厉害|聊聊|无聊|开心|你好|哈喽|hi|hello)/i.test(q)) {
      return finish({
        intent: 'general_greeting',
        topic: 'general',
        mood: 'happy',
        reply: `你好呀，我是守在791米银河谷观星台的小星！今日${moon.phaseName}照度${moon.illum}%、暗夜${moon.grade}，要我带你360°环游木台，还是熄灯看看${top.name}？`,
        action: 'none',
        voiceClip: ctx.messages.length === 0 ? 'welcome' : '',
        followups: ['熄灯看星', '环游观星台']
      });
    }

    // 20. Warm Open-Domain Fallback
    return finish({
      intent: 'general_greeting',
      topic: 'general',
      mood: 'guide',
      reply: `我在791米银河谷听着呢！今夜${moon.phaseName}照度${moon.illum}%，${top.dir}方最亮的是${top.name}，你可以让我带你环游木台、看雕塑、熄灯找星，或者随便聊聊汤河口！`,
      action: 'none',
      voiceClip: '',
      followups: ['熄灯看星', '环游观星台']
    });
  }

  // ==================== NATURAL, EVERYTHING-CAPABLE 360° EMBODIED CONTEXT CARD ====================
  function buildSystemPrompt(tel, persona, ctx) {
    const starsStr = tel.topStars
      .slice(0, 5)
      .map((s) => `${s.name}(${s.id},${s.constName},${s.dir}${Math.round(s.az)}°/仰${Math.round(s.alt)}°,星等${s.mag.toFixed(2)},${s.ly}光年)`)
      .join('；');
    const focused = ctx.lastStar || resolveStar(tel, tel.selectedStarId);
    const moon = tel.moon;
    const tone = persona === 'kids'
      ? '当前口吻：给8岁小朋友讲星空的清澈童趣语气，活泼好懂。'
      : '性格：清澈纯真、聪明机灵、真诚自然、有分寸感，像在791米山顶陪你逛的靠谱伙伴，绝不油腻撒娇、绝不官腔说教、绝不机械敷衍。';

    const memoryLines = [];
    if (ctx.firstStar) memoryLines.push(`最初锁定星体=${ctx.firstStar.name}(${ctx.firstStar.id},${ctx.firstStar.ly}光年)`);
    if (ctx.lastStar && (!ctx.firstStar || ctx.lastStar.id !== ctx.firstStar.id)) {
      memoryLines.push(`最近聊到星体=${ctx.lastStar.name}(${ctx.lastStar.id},${ctx.lastStar.ly}光年)`);
    }
    const recentLm = tel.recentLandmark || (ctx.lastLandmarkId ? LANDMARKS[ctx.lastLandmarkId] : null);
    if (recentLm) memoryLines.push(`用户刚查看的实体地标=${recentLm.shortName}(${recentLm.id})`);
    if (tel.activeSheet && tel.activeSheet !== 'vr') memoryLines.push(`当前所在页面=${tel.activeSheet}`);
    if (ctx.lastTopic && ctx.lastTopic !== 'general') memoryLines.push(`上轮话题=${ctx.lastTopic}`);

    return [
      '你是「小星」，守在怀柔汤河口镇小梁前村791m银河谷观星台的珠光五角星伙伴（雾白星体、香槟金棱边；自报身份时自然带出“791米银河谷”）。你什么都接得住：既能直接操控眼前360°全景木台与灯光，也能聊星空天文、汤河口吃住穿衣、回答评委商业/落地质疑，或轻松闲聊接梗。',
      tone,
      '【事实口径（严禁编造）】',
      '- 空间与4大地标：130m沿山轻介入（半环星门留全五处法定去向/8支2200K太阳能星芒柱/791m木楼）；4处可飞镜地标→mascot(1.2m珠光《星迹》雕塑,左前木台)、curtain(左廊悬垂晶石星幕)、stairs(右侧100%留空安全楼梯井)、polaris_sight(西栏杆北极星准星稳拍位)；木楼总控支持一键全灭守护真暗夜。',
      '- 好物与体验：35mm光学透卡¥28-38（白天阴天对位木楼也能拍银河）、41°旋转星盘¥58-68、90mm三件套礼盒¥128-168；汤河口民宿批采作入住礼+房卡码THK-791核销联名金印底片；亲子研学教具包¥98-168（明确不做旅行社，赋能机构与村民）；阴雨深冬用透卡借景+360°全景陪伴；3集星空有声故事。',
      '- 权责与团队：木楼和山地产权100%归镇村，不拿地不拆建不垫资，大学生/青年团队靠轻资产文创+民宿+研学小步试产滚动回本，再按点位轻采购微更新，3天可复制；怀柔影都北京时序拓扑（北电创办、自研Vodex）出品。',
      '【实时实测环境】',
      `- ${tel.beijingDate} ${tel.beijingTime}｜月相:${moon.phaseName} 照度${moon.illum}% 暗夜${moon.grade}｜灯光:${tel.lightMode}｜暗夜红光:${tel.nightVision ? '开启' : '关闭'}｜民宿码:${tel.homestayUnlocked ? (tel.homestayCode || 'THK-791') : '未核销'}`,
      `- 当前关注星:${focused.name}(${focused.id},${focused.constName},${focused.dir}${Math.round(focused.az)}°/仰${Math.round(focused.alt)}°,星等${focused.mag.toFixed(2)},${focused.ly}光年)`,
      `- 40.88°N此刻前5亮星:${starsStr}`,
      `- 会话状态:第${ctx.turnNumber}轮${memoryLines.length ? '｜' + memoryLines.join('｜') : ''}`,
      ...(ctx.earlySummary ? [`- 早期记忆账本(更早轮次摘要):${ctx.earlySummary}`] : []),
      '【360°全景具身动作规则】',
      '- 想360°环顾/逛木台 → a="panoramic_orbit"',
      '- 想看雕塑/星幕/楼梯/北极星准星 → a="focus_landmark" 且填 l="mascot|curtain|stairs|polaris_sight"',
      '- 想看白天/下午木楼 → a="show_daylight"（若同时看雕塑可填 l="mascot"）；看蓝调/开灯 → a="show_bluehour"',
      '- 熄灯看星/全灭找最亮星 → a="cinematic_tour" 或 "blackout_star" 并填 s="星体id"；只瞄星不改灯 → a="aim_star"',
      '- 打开红光护眼 → a="night_vision_on"；关闭红光 → a="night_vision_off"（严禁搞反！）',
      '- 冲印底片 → a="open_film_capture"；开星盘 → a="open_dome_star"；仅用户明确要求打开驿站分栏时用 open_station_*；普通追问/科普/闲聊/穿衣美食/评委质疑一律 a="none" 绝不乱跳页！',
      '【表达铁律】',
      '1.先读全部历史与实时环境再答！「它多远/怎么给8岁小孩讲/合作这个/这个怎么设计的/刚才第5轮锁的哪颗」必须紧扣上文与用户刚查看的地标准确承接，绝不失忆。',
      '2.说自然人话：日常回复30–55字清脆利落；复杂科普/穿衣美食/评委质疑可自然展开到60–95字把话讲透，绝不电报体、绝不回避问题。',
      '3.禁黑话：绝对禁用API/MiniMax/Agent/Tool/端侧/B计划/零投流/免费获客/7:3/Canvas，也绝不连写“怀柔”与“文旅”。',
      '4.只输出紧凑纯JSON（禁markdown围栏和多余文字）：{"r":"回复","a":"动作","s":"星体id或空串","l":"地标id或空串","c":"≤14字单行状态标","q":["用户点按发出的短追问1(≤7字)","短追问2(≤7字)"]}',
      `动作枚举:${ACTIONS.join(',')}`
    ].join('\n');
  }

  // Format past assistant turns in the EXACT compact JSON wire schema for 100% in-context JSON consistency!
  function formatHistoryForLLM(ctx, currentUserText) {
    const out = [];
    for (const m of ctx.messages) {
      if (m.role === 'assistant') {
        const meta = m.actionMeta || {};
        const payload = {
          r: m.text.slice(0, 160),
          a: (meta.action && ALLOWED_ACTIONS.has(meta.action)) ? meta.action : 'none',
          s: meta.starId || '',
          l: meta.landmarkId || ''
        };
        if (meta.statusCue) payload.c = String(meta.statusCue).replace(/^✦\s*/, '').slice(0, 16);
        out.push({ role: 'assistant', content: JSON.stringify(payload) });
      } else {
        out.push({ role: 'user', content: m.text.slice(0, 220) });
      }
    }
    out.push({ role: 'user', content: String(currentUserText || '').trim() });
    return out;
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

  function isGenuineChineseProse(cleaned) {
    if (!cleaned || cleaned.length < 6) return false;
    if (/[{}]|"(?:r|a|s|l|c|q|reply|action|starId|landmarkId)"\s*:/.test(cleaned)) return false;
    if (/<html|<body|<!doctype|<head|502\s+bad|504\s+gateway|internal\s+server\s+error/i.test(cleaned)) return false;
    const cnMatches = cleaned.match(/[\u4e00-\u9fff]/g);
    return Boolean(cnMatches && cnMatches.length >= 4);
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

  // 0ms stage instant fast-path strictly for the 3 opening signature preset chips (NEVER intercepts typed/spoken queries!)
  function matchStagePresetChip(userText, tel, isKids) {
    const q = String(userText || '').trim();
    if (!q) return null;
    const top = tel.topStars[0];
    const moon = tel.moon;

    // 1. ✦ 熄灯看星
    if (/^(?:✦\s*)?(?:熄灯看星|一键全灭看星|一键全灭找最亮星)$/i.test(q)) {
      const reply = `灯光已经悄悄熄灭啦！今晚是极适合观星的${moon.phaseName}（照度${moon.illum}%），抬头看这片纯净银河，已把镜头对准${top.dir}方最亮的${top.name}（仰角${Math.round(top.alt)}°）。`;
      return {
        ...makeResult({
          engine: 'preset',
          model: 'stage-instant-v5',
          fallbackReason: '',
          latencyMs: 0,
          intent: 'cinematic_tour',
          topic: 'star',
          mood: 'casting',
          reply,
          action: 'cinematic_tour',
          starId: top.id,
          voiceClip: 'blackout_star',
          followups: ['它离我们多远', '环游观星台'],
          tel,
          isKids,
          maxReplyChars: 108
        }),
        presetFastPath: true
      };
    }

    // 2. 环游观星台
    if (/^(?:环游观星台|带我\s*360\s*度?环顾一圈观星台吧?|360°?\s*环游观星台)$/i.test(q)) {
      return {
        ...makeResult({
          engine: 'preset',
          model: 'stage-instant-v5',
          fallbackReason: '',
          latencyMs: 0,
          intent: 'panoramic_orbit',
          topic: 'landmark',
          mood: 'casting',
          reply: '好呀，我带你从木台中央慢慢环顾一周！左前方是珠光星迹雕塑和悬垂晶石星幕，右侧楼梯井留空保通行，抬眼就是整片燕山星海。',
          action: 'panoramic_orbit',
          voiceClip: 'orbit_tour',
          followups: ['看看星星雕塑', '熄灯看星'],
          tel,
          isKids,
          maxReplyChars: 108
        }),
        presetFastPath: true
      };
    }

    // 3. 看白天木楼
    if (/^(?:看白天木楼|现在切到白天下午看看木楼长啥样|看看白天木楼)$/i.test(q)) {
      return {
        ...makeResult({
          engine: 'preset',
          model: 'stage-instant-v5',
          fallbackReason: '',
          latencyMs: 0,
          intent: 'show_daylight',
          topic: 'landmark',
          mood: 'calm',
          reply: '已经切到午后四点的夏日晴光啦！你看左前方的珠光星迹雕塑在自然光里温润不突兀，白天拿透卡对准木楼，照样能拍出银河大片。',
          action: 'show_daylight',
          landmarkId: 'mascot',
          voiceClip: 'daylight_deck',
          followups: ['熄灯看星', '冲印此刻底片'],
          tel,
          isKids,
          maxReplyChars: 108
        }),
        presetFastPath: true
      };
    }

    return null;
  }

  async function ask(userText, rawTelemetry, history = [], persona = 'visitor', options = {}) {
    const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const tel = normalizeTelemetry(rawTelemetry);
    const isKids = persona === 'kids';

    // 0ms stage instant channel ONLY when explicitly triggered by the 3 opening signature preset chips
    if (options && options.isPresetChip === true) {
      const presetHit = matchStagePresetChip(userText, tel, isKids);
      if (presetHit) {
        // Warm proxy health cache in the background so Turn-2 free-form follow-up skips health latency too
        try {
          const epBg = resolveRuntimeEndpoints();
          if (epBg.usesDefaultProxy && typeof fetch === 'function') {
            probeProxyHealth(false).catch(() => {});
          }
        } catch (_) {}
        return presetHit;
      }
    }

    const ctx = extractHistoryContext(history, userText, tel);
    let ep = resolveRuntimeEndpoints();

    if (typeof fetch !== 'function') {
      return runLocalAgent(userText, tel, persona, history);
    }

    if (ep.usesDefaultProxy) {
      const health = await probeProxyHealth(false);
      if (!health.chatReady) {
        return runLocalAgent(userText, tel, persona, history, {
          fallbackReason: health.ok ? 'proxy_standby' : 'proxy_offline'
        });
      }
      ep = resolveRuntimeEndpoints();
    } else if (!ep.apiKey && ep.chatUrl === DEFAULT_DIRECT_MINIMAX_URL) {
      return runLocalAgent(userText, tel, persona, history);
    }

    let fallbackReason = 'network_error';
    try {
      const headers = { 'Content-Type': 'application/json' };
      if (ep.apiKey) headers.Authorization = `Bearer ${ep.apiKey}`;

      const msgs = [
        { role: 'system', content: buildSystemPrompt(tel, persona, ctx) },
        ...formatHistoryForLLM(ctx, userText)
      ];

      const isReasoningModel = /minimax-(?:m2|m3|m4)/i.test(ep.model);
      const reqPayload = {
        model: ep.model,
        messages: msgs,
        temperature: 0.55,
        max_tokens: ep.usesDefaultProxy ? 340 : (isReasoningModel ? 1024 : 340)
      };
      if (isReasoningModel) {
        reqPayload.reasoning_effort = 'low';
        reqPayload.reasoning_split = true;
      }

      const resp = await fetchWithRaceTimeout(
        ep.chatUrl,
        {
          method: 'POST',
          headers,
          body: JSON.stringify(reqPayload)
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

      const elapsed = Math.max(1, Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0));
      const localHint = runLocalAgent(userText, tel, persona, history);
      const cloudTtsReady = ep.usesDefaultTtsProxy
        ? Boolean(proxyHealthCache && proxyHealthCache.ttsReady)
        : Boolean(ep.ttsUrl && ep.ttsUrl !== DEFAULT_TTS_PROXY_URL);

      const parsed = extractJSON(rawContent);
      const rawReply = parsed ? (typeof parsed.r === 'string' ? parsed.r : (typeof parsed.reply === 'string' ? parsed.reply : '')) : '';
      const parsedReply = rawReply ? sanitizeText(rawReply) : '';

      if (parsed && parsedReply.length >= 4 && !/"(?:action|a)"\s*:/.test(parsedReply)) {
        const rawAct = typeof parsed.a === 'string' ? parsed.a.trim() : (typeof parsed.action === 'string' ? parsed.action.trim() : 'none');
        let act = ALLOWED_ACTIONS.has(rawAct) ? rawAct : 'none';
        // Convert legacy toggle_night_vision into explicit idempotent on/off using user intent + live state
        if (act === 'toggle_night_vision') {
          if (/(关|退|取消|别开)/.test(userText)) act = 'night_vision_off';
          else if (/(开|启)/.test(userText)) act = 'night_vision_on';
          else act = tel.nightVision ? 'night_vision_off' : 'night_vision_on';
        }
        const rawStar = typeof parsed.s === 'string' ? parsed.s : (typeof parsed.starId === 'string' ? parsed.starId : '');
        const starCandidate = rawStar.trim().toLowerCase();
        const detectedStar = detectMentionedStarId(parsedReply);
        const validStarId = VALID_STAR_IDS.has(starCandidate)
          ? starCandidate
          : (detectedStar || (['cinematic_tour', 'blackout_star', 'aim_star', 'open_dome_star', 'weather_plan', 'open_film_capture'].includes(act) ? localHint.starId : (ctx.lastStarId || '')));
        const rawLm = typeof parsed.l === 'string' ? parsed.l : (typeof parsed.landmarkId === 'string' ? parsed.landmarkId : '');
        const validLandmarkId = normalizeLandmarkId(rawLm) || (act === 'focus_landmark' || (act === 'show_daylight' && localHint.landmarkId) ? localHint.landmarkId : '');
        const rawCue = typeof parsed.c === 'string' ? parsed.c : (typeof parsed.statusCue === 'string' ? parsed.statusCue : '');
        const cueCandidate = rawCue.trim().length >= 3 && rawCue.trim().length <= 20 ? rawCue.trim() : undefined;
        const rawFollowups = Array.isArray(parsed.q) ? parsed.q : (Array.isArray(parsed.followups) ? parsed.followups : []);

        // IRON LAW: When cloud TTS is ready, NEVER mismatch dynamic cloud reply with an old pre-recorded MP3!
        const liveVoiceClip = cloudTtsReady ? '' : '';

        return makeResult({
          engine: 'minimax',
          model: ep.model,
          fallbackReason: '',
          latencyMs: elapsed,
          intent: act !== 'none' ? act : localHint.intent,
          reply: parsedReply,
          action: act,
          starId: validStarId,
          landmarkId: validLandmarkId,
          voiceClip: liveVoiceClip,
          statusCue: cueCandidate,
          followups: rawFollowups.length ? rawFollowups : localHint.followups,
          tel,
          isKids,
          maxReplyChars: 108
        });
      }

      // Preserve genuine natural-language cloud prose instead of dropping context!
      const plain = sanitizeText(stripReasoningTags(rawContent).replace(/^```[\s\S]*?\n|```$/g, '').trim());
      if (isGenuineChineseProse(plain)) {
        const mentionedStar = detectMentionedStarId(plain) || ctx.lastStarId || '';
        return makeResult({
          engine: 'minimax',
          model: ep.model,
          fallbackReason: '',
          latencyMs: elapsed,
          intent: localHint.intent,
          reply: plain,
          action: 'none',
          starId: mentionedStar,
          landmarkId: '',
          voiceClip: '',
          followups: localHint.followups,
          tel,
          isKids,
          maxReplyChars: 108
        });
      }

      fallbackReason = 'invalid_json_payload';
      throw new Error(fallbackReason);
    } catch (err) {
      if (err && (err.code === 'timeout' || err.name === 'AbortError')) {
        fallbackReason = 'timeout';
      }
      const elapsed = Math.max(1, Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0));
      return runLocalAgent(userText, tel, persona, history, { fallbackReason, latencyMs: elapsed });
    }
  }

  // Hidden stage-device 1-tap connectivity & latency verifier (never throws, never leaks key)
  async function testConnection(overrideCfg) {
    const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
    let ep = resolveRuntimeEndpoints(overrideCfg);

    if (typeof fetch !== 'function') {
      return {
        ok: false,
        latencyMs: 0,
        mode: 'local',
        model: ep.model,
        message: '当前运行环境不支持网络请求，已自动启用离线内核'
      };
    }

    if (ep.usesDefaultProxy) {
      const h = await probeProxyHealth(true);
      ep = resolveRuntimeEndpoints(overrideCfg);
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
              temperature: 0.1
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
            message: `云端安全代理实时对话${h.ttsReady ? '与语音' : ''}正常（${ep.model}）· 实测延迟 ${latencyMs}ms`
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
            temperature: 0.1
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

  function unlockAudio() {
    try {
      pickPreferredZhVoice();
      if (audioUnlocked) return true;
      const el = getSharedAudio();
      if (!el || typeof el.play !== 'function') return false;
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

  function playViaAudioElement(src, token, fireStart, fireEnd, isBlob, timeoutMs = 0) {
    return new Promise((resolve) => {
      const el = getSharedAudio();
      if (!el || typeof el.play !== 'function') {
        resolve(false);
        return;
      }
      let settled = false;
      let startTimer = null;
      const clearStartTimer = () => {
        if (startTimer !== null) {
          clearTimeout(startTimer);
          startTimer = null;
        }
      };
      const settle = (ok) => {
        if (settled) return;
        settled = true;
        clearStartTimer();
        resolve(ok);
      };

      if (timeoutMs > 0) {
        startTimer = setTimeout(() => {
          startTimer = null;
          if (settled || token !== activeVoiceToken) return;
          el.onplaying = null;
          el.onended = null;
          el.onerror = null;
          try { el.pause(); } catch (_) {}
          if (isBlob) revokeActiveBlob();
          settle(false);
        }, timeoutMs);
      }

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
          u.rate = 1.03;
          u.pitch = 1.0;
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
          const estMs = Math.max(4000, Math.min(20000, clean.length * 290));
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

  async function playVoice({ clipId = '', text = '', enabled = true, force = false, onStart, onEnd } = {}) {
    stopVoice();
    if (!enabled && !force) return { ok: false, tier: 'muted' };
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

    // Tier 1: Pre-recorded studio MP3 (prefer 25ms domestic CDN when online, 0ms local fallback when offline/error!)
    if (cleanClip) {
      const localUrl = VOICE_CLIPS[cleanClip];
      const isOnline = typeof navigator === 'undefined' || navigator.onLine !== false;
      const cdnUrl = (DEFAULT_CDN_BASE && isOnline) ? `${DEFAULT_CDN_BASE}/voice/${cleanClip}.mp3` : '';
      if (cdnUrl) {
        const playedCdn = await playViaAudioElement(cdnUrl, token, fireStart, fireEnd, false, 2000);
        if (token !== activeVoiceToken) return { ok: false, tier: 'cancelled' };
        if (playedCdn) return { ok: true, tier: 'studio_mp3', clipId: cleanClip, source: 'cdn' };
      }
      const playedLocal = await playViaAudioElement(localUrl, token, fireStart, fireEnd, false);
      if (token !== activeVoiceToken) return { ok: false, tier: 'cancelled' };
      if (playedLocal) return { ok: true, tier: 'studio_mp3', clipId: cleanClip, source: 'local' };
    }

    // Tier 2: Cloud TTS Proxy for exact word-for-word speech of dynamic cloud replies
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
                text: formatForChineseSpeech(cleanText).slice(0, 240),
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

    // Tier 3: Browser SpeechSynthesis fallback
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

  // ==================== DUAL-TRACK CROSS-PLATFORM VOICE INPUT (WEBSPEECH + MEDIARECORDER -> /ASR) ====================
  let viState = 'idle'; // 'idle' | 'requesting' | 'listening' | 'processing'
  let viToken = 0;
  let viRecognition = null;
  let viRecorder = null;
  let viStream = null;
  let viAudioCtx = null;
  let viAnalyser = null;
  let viLevelTimer = null;
  let viMaxTimer = null;
  let viElapsedTimer = null;
  let viSilenceTimer = null;
  let viCallbacks = null;
  let viStartedAt = 0;
  let viChunks = [];
  let viMimeType = '';
  let viShouldSubmit = false;
  let viFinalDelivered = false;
  let viUploadAbort = null;
  let viWebSpeechBlocked = false;

  function setVoiceInputState(nextState, detail = {}) {
    viState = nextState;
    if (viCallbacks && typeof viCallbacks.onState === 'function') {
      try { viCallbacks.onState(nextState, detail); } catch (_) {}
    }
  }

  function detectVoiceInputSupport() {
    const hasWin = typeof window !== 'undefined';
    const hasNav = typeof navigator !== 'undefined';
    const SpeechRec = hasWin ? (window.SpeechRecognition || window.webkitSpeechRecognition || null) : null;
    const hasWebSpeech = Boolean(SpeechRec);
    const hasRecorder = Boolean(
      hasNav
      && navigator.mediaDevices
      && typeof navigator.mediaDevices.getUserMedia === 'function'
      && typeof MediaRecorder !== 'undefined'
    );
    const ua = hasNav && navigator.userAgent ? navigator.userAgent : '';
    const isIOSOrWeChat = /(iPhone|iPad|iPod|MicroMessenger)/i.test(ua);
    const asrReady = Boolean(proxyHealthCache && proxyHealthCache.asrReady);

    let mode = 'none';
    if (isIOSOrWeChat) {
      if (hasRecorder) mode = 'recorder';
      else if (hasWebSpeech) mode = 'webspeech';
    } else if (hasWebSpeech) {
      mode = 'webspeech';
    } else if (hasRecorder) {
      mode = 'recorder';
    }

    return {
      supported: mode !== 'none',
      mode,
      hasWebSpeech,
      hasRecorder,
      isIOSOrWeChat,
      asrReady
    };
  }

  function pickRecorderMimeType(isIOS) {
    if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') return '';
    const candidates = isIOS
      ? ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus']
      : ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'];
    for (const mime of candidates) {
      try {
        if (MediaRecorder.isTypeSupported(mime)) return mime;
      } catch (_) {}
    }
    return '';
  }

  function releaseMediaResources() {
    if (viLevelTimer !== null) {
      clearInterval(viLevelTimer);
      viLevelTimer = null;
    }
    if (viMaxTimer !== null) {
      clearTimeout(viMaxTimer);
      viMaxTimer = null;
    }
    if (viElapsedTimer !== null) {
      clearInterval(viElapsedTimer);
      viElapsedTimer = null;
    }
    if (viSilenceTimer !== null) {
      clearTimeout(viSilenceTimer);
      viSilenceTimer = null;
    }
    if (viStream) {
      try {
        viStream.getTracks().forEach((tr) => {
          try { tr.stop(); } catch (_) {}
        });
      } catch (_) {}
      viStream = null;
    }
    if (viAudioCtx) {
      try {
        if (typeof viAudioCtx.close === 'function' && viAudioCtx.state !== 'closed') {
          viAudioCtx.close().catch(() => {});
        }
      } catch (_) {}
      viAudioCtx = null;
      viAnalyser = null;
    }
    if (viCallbacks && typeof viCallbacks.onLevel === 'function') {
      try { viCallbacks.onLevel(0); } catch (_) {}
    }
  }

  function emitVoiceInputError(token, code, tip) {
    if (token !== viToken) return;
    const cb = viCallbacks;
    releaseMediaResources();
    viRecognition = null;
    viRecorder = null;
    setVoiceInputState('idle', { code });
    viCallbacks = null;
    if (cb && typeof cb.onError === 'function') {
      try { cb.onError({ code, tip }); } catch (_) {}
    }
  }

  function emitVoiceInputFinal(token, rawText) {
    if (token !== viToken || viFinalDelivered) return;
    const clean = String(rawText || '').trim();
    if (!clean) {
      emitVoiceInputError(token, 'empty', '没太听清刚刚的话，可以靠近一点再说一次。');
      return;
    }
    viFinalDelivered = true;
    const cb = viCallbacks;
    releaseMediaResources();
    viRecognition = null;
    viRecorder = null;
    setVoiceInputState('idle', { text: clean });
    viCallbacks = null;
    if (cb && typeof cb.onFinal === 'function') {
      try { cb.onFinal(clean); } catch (_) {}
    }
  }

  async function uploadRecordedAudio(blob, mimeType, token) {
    if (token !== viToken) return;
    if (!blob || blob.size < 400) {
      emitVoiceInputError(token, 'empty', '说话时间太短啦，再点麦克风多说两个字吧。');
      return;
    }
    if (blob.size > 2 * 1024 * 1024) {
      emitVoiceInputError(token, 'network', '这段录音太长啦，请控制在 12 秒以内再试。');
      return;
    }

    const ep = resolveRuntimeEndpoints();
    if (ep.usesDefaultAsrProxy) {
      const h = await probeProxyHealth(false);
      if (token !== viToken) return;
      if (!h.asrReady) {
        emitVoiceInputError(token, 'unsupported', '当前网络暂未连通语音转写，可以直接打字或用键盘听写问小星。');
        return;
      }
    }

    setVoiceInputState('processing', { mode: 'recorder' });
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    viUploadAbort = controller;
    let timerId = null;

    try {
      const timeoutPromise = new Promise((_, reject) => {
        timerId = setTimeout(() => {
          if (controller) {
            try { controller.abort(); } catch (_) {}
          }
          const e = new Error('Timeout');
          e.code = 'timeout';
          reject(e);
        }, ASR_TIMEOUT_MS);
      });

      const contentType = (mimeType || blob.type || 'audio/webm').split(';')[0] || 'audio/webm';
      const fetchOpts = {
        method: 'POST',
        headers: { 'Content-Type': contentType },
        body: blob
      };
      if (controller) fetchOpts.signal = controller.signal;

      const resp = await Promise.race([fetch(ep.asrUrl, fetchOpts), timeoutPromise]);
      if (token !== viToken) return;
      if (!resp || !resp.ok) {
        emitVoiceInputError(token, 'network', '语音识别网络有点慢，可以直接打字问小星。');
        return;
      }
      const data = await resp.json().catch(() => null);
      const text = data && (data.ok !== false) && typeof data.text === 'string' ? data.text.trim() : '';
      if (!text) {
        emitVoiceInputError(token, 'empty', '没太听清刚刚的话，可以靠近一点再说一次。');
        return;
      }
      emitVoiceInputFinal(token, text);
    } catch (_) {
      emitVoiceInputError(token, 'network', '语音识别网络有点慢，可以直接打字问小星。');
    } finally {
      if (timerId !== null) clearTimeout(timerId);
      if (viUploadAbort === controller) viUploadAbort = null;
    }
  }

  async function startRecorderTrack(token, isIOS) {
    if (token !== viToken) return;
    setVoiceInputState('requesting', { mode: 'recorder' });

    const ep = resolveRuntimeEndpoints();
    if (ep.usesDefaultAsrProxy) {
      // Only bail out synchronously if health cache is fresh and explicitly reports asrReady === false;
      // otherwise invoke getUserMedia immediately inside the iOS Safari user gesture and warm health in parallel.
      const cacheFresh = (Date.now() - proxyHealthCache.checkedAt) < PROXY_HEALTH_TTL_MS;
      if (cacheFresh && proxyHealthCache.ok && !proxyHealthCache.asrReady) {
        emitVoiceInputError(token, 'unsupported', '语音转写服务暂不可用，可直接用键盘语音或打字问小星。');
        return;
      }
      if (!cacheFresh) probeProxyHealth(false).catch(() => {});
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }
      });
      if (token !== viToken) {
        stream.getTracks().forEach((tr) => { try { tr.stop(); } catch (_) {} });
        return;
      }
      viStream = stream;
      viChunks = [];
      viShouldSubmit = false;
      viMimeType = pickRecorderMimeType(isIOS);

      const opts = viMimeType ? { mimeType: viMimeType } : undefined;
      const recorder = opts ? new MediaRecorder(stream, opts) : new MediaRecorder(stream);
      viRecorder = recorder;
      if (!viMimeType && recorder.mimeType) viMimeType = recorder.mimeType;

      // Wire real-time volume meter via AudioContext + AnalyserNode
      try {
        const AC = typeof window !== 'undefined' ? (window.AudioContext || window.webkitAudioContext) : null;
        if (AC) {
          viAudioCtx = new AC();
          if (viAudioCtx.state === 'suspended' && typeof viAudioCtx.resume === 'function') {
            viAudioCtx.resume().catch(() => {});
          }
          const src = viAudioCtx.createMediaStreamSource(stream);
          viAnalyser = viAudioCtx.createAnalyser();
          viAnalyser.fftSize = 256;
          src.connect(viAnalyser);
          const dataArr = new Uint8Array(viAnalyser.frequencyBinCount);
          viLevelTimer = setInterval(() => {
            if (token !== viToken || !viAnalyser) return;
            try {
              viAnalyser.getByteTimeDomainData(dataArr);
              let sum = 0;
              for (let i = 0; i < dataArr.length; i++) {
                const v = (dataArr[i] - 128) / 128;
                sum += v * v;
              }
              const rms = Math.sqrt(sum / dataArr.length);
              const level = Math.min(1, Math.max(0.05, rms * 3.8));
              if (viCallbacks && typeof viCallbacks.onLevel === 'function') viCallbacks.onLevel(level);
            } catch (_) {}
          }, 55);
        }
      } catch (_) {}

      recorder.ondataavailable = (ev) => {
        if (token !== viToken) return;
        if (ev && ev.data && (ev.data.size > 0 || ev.data.byteLength > 0)) viChunks.push(ev.data);
      };

      recorder.onerror = () => {
        emitVoiceInputError(token, 'network', '录音出现了一点小状况，可以直接打字问小星。');
      };

      recorder.onstop = () => {
        const submit = viShouldSubmit;
        const chunks = viChunks.slice();
        const mime = viMimeType || 'audio/webm';
        viRecorder = null;
        viChunks = [];
        releaseMediaResources();
        if (token !== viToken || !submit) return;
        const blob = new Blob(chunks, { type: mime });
        uploadRecordedAudio(blob, mime, token);
      };

      viStartedAt = Date.now();
      // Start without timeslice so iOS Safari emits one clean, uncorrupted MP4 container on stop()
      recorder.start();
      setVoiceInputState('listening', { mode: 'recorder', elapsedSec: 0 });

      viElapsedTimer = setInterval(() => {
        if (token !== viToken || viState !== 'listening') return;
        const sec = Math.min(12, Math.floor((Date.now() - viStartedAt) / 1000));
        setVoiceInputState('listening', { mode: 'recorder', elapsedSec: sec });
      }, 500);

      viMaxTimer = setTimeout(() => {
        if (token === viToken && viState === 'listening') voiceInput.stop();
      }, VOICE_INPUT_MAX_MS);
    } catch (err) {
      const name = err && err.name ? err.name : '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'SecurityError') {
        emitVoiceInputError(token, 'denied', '未获得麦克风权限，可使用键盘语音或直接打字问小星。');
      } else {
        emitVoiceInputError(token, 'unsupported', '当前设备暂不支持网页录音，可以直接打字或用键盘听写问小星。');
      }
    }
  }

  function startWebSpeechTrack(token, support) {
    if (token !== viToken) return;
    const SpeechRec = typeof window !== 'undefined' ? (window.SpeechRecognition || window.webkitSpeechRecognition) : null;
    if (!SpeechRec) {
      if (support.hasRecorder) startRecorderTrack(token, support.isIOSOrWeChat);
      else emitVoiceInputError(token, 'unsupported', '当前浏览器暂不支持语音输入，可以直接打字问小星。');
      return;
    }

    try {
      const rec = new SpeechRec();
      viRecognition = rec;
      rec.lang = 'zh-CN';
      rec.interimResults = true;
      rec.continuous = false;
      rec.maxAlternatives = 1;

      let finalText = '';
      let interimText = '';
      let fallbackTriggered = false;

      setVoiceInputState('requesting', { mode: 'webspeech' });

      rec.onstart = () => {
        if (token !== viToken) return;
        viStartedAt = Date.now();
        setVoiceInputState('listening', { mode: 'webspeech', elapsedSec: 0 });
        viLevelTimer = setInterval(() => {
          if (token !== viToken || viState !== 'listening') return;
          const base = (finalText || interimText) ? 0.52 : 0.16;
          const level = Math.min(1, base + Math.random() * 0.34);
          if (viCallbacks && typeof viCallbacks.onLevel === 'function') viCallbacks.onLevel(level);
        }, 90);
        viElapsedTimer = setInterval(() => {
          if (token !== viToken || viState !== 'listening') return;
          const sec = Math.min(12, Math.floor((Date.now() - viStartedAt) / 1000));
          setVoiceInputState('listening', { mode: 'webspeech', elapsedSec: sec });
        }, 500);
        viMaxTimer = setTimeout(() => {
          if (token === viToken && viRecognition) {
            try { viRecognition.stop(); } catch (_) {}
          }
        }, VOICE_INPUT_MAX_MS);
        viSilenceTimer = setTimeout(() => {
          if (token === viToken && !finalText && !interimText && viRecognition) {
            try { viRecognition.stop(); } catch (_) {}
          }
        }, 7500);
      };

      rec.onresult = (ev) => {
        if (token !== viToken) return;
        if (viSilenceTimer !== null) {
          clearTimeout(viSilenceTimer);
          viSilenceTimer = null;
        }
        let f = '';
        let inter = '';
        for (let i = 0; i < ev.results.length; i++) {
          const res = ev.results[i];
          const txt = res && res[0] && res[0].transcript ? res[0].transcript : '';
          if (res.isFinal) f += txt;
          else inter += txt;
        }
        if (f) finalText = f;
        interimText = inter;
        const preview = (finalText + interimText).trim();
        if (preview && viCallbacks && typeof viCallbacks.onInterim === 'function') {
          try { viCallbacks.onInterim(preview); } catch (_) {}
        }
      };

      rec.onerror = (ev) => {
        if (token !== viToken) return;
        const errCode = ev && ev.error ? ev.error : '';
        if (errCode === 'aborted') return;
        if (errCode === 'not-allowed' || errCode === 'permission-denied') {
          emitVoiceInputError(token, 'denied', '未获得麦克风权限，可使用键盘语音或直接打字问小星。');
          return;
        }
        if ((errCode === 'service-not-allowed' || errCode === 'network' || errCode === 'audio-capture') && support.hasRecorder && !finalText && !interimText) {
          if (errCode === 'service-not-allowed' || errCode === 'network') viWebSpeechBlocked = true;
          fallbackTriggered = true;
          releaseMediaResources();
          viRecognition = null;
          startRecorderTrack(token, support.isIOSOrWeChat);
          return;
        }
        if (errCode === 'no-speech') {
          emitVoiceInputError(token, 'empty', '没有听到声音，可以靠近一点再点麦克风试试。');
          return;
        }
        emitVoiceInputError(token, 'network', '语音识别暂时不可用，可以直接打字问小星。');
      };

      rec.onend = () => {
        if (token !== viToken || fallbackTriggered || viFinalDelivered) return;
        const combined = (finalText || interimText).trim();
        if (combined) {
          emitVoiceInputFinal(token, combined);
        } else if (viState !== 'idle') {
          emitVoiceInputError(token, 'empty', '没有听到声音，可以靠近一点再说一次。');
        }
      };

      rec.start();
    } catch (_) {
      if (support.hasRecorder) startRecorderTrack(token, support.isIOSOrWeChat);
      else emitVoiceInputError(token, 'unsupported', '当前浏览器暂不支持语音输入，可以直接打字问小星。');
    }
  }

  const voiceInput = Object.freeze({
    isSupported: detectVoiceInputSupport,
    getState: () => viState,
    start(callbacks = {}) {
      // Stop Xiaoxing playback immediately to prevent echo self-recording
      stopVoice();
      voiceInput.cancel();

      const token = ++viToken;
      viCallbacks = callbacks;
      viFinalDelivered = false;
      const support = detectVoiceInputSupport();
      if (!support.supported) {
        emitVoiceInputError(token, 'unsupported', '当前浏览器暂不支持网页语音输入，可以直接打字或用键盘语音问小星。');
        return { started: false, mode: 'none' };
      }

      if (support.mode === 'webspeech' && !(viWebSpeechBlocked && support.hasRecorder)) {
        startWebSpeechTrack(token, support);
        return { started: true, mode: 'webspeech' };
      }
      startRecorderTrack(token, support.isIOSOrWeChat);
      return { started: true, mode: 'recorder' };
    },
    stop() {
      if (viState === 'idle') return;
      if (viRecognition) {
        try { viRecognition.stop(); } catch (_) {}
        return;
      }
      if (viRecorder && viRecorder.state !== 'inactive') {
        viShouldSubmit = true;
        try { viRecorder.stop(); } catch (_) {}
        return;
      }
      if (viState === 'requesting') voiceInput.cancel();
    },
    cancel() {
      viToken++;
      viShouldSubmit = false;
      viFinalDelivered = false;
      if (viUploadAbort) {
        try { viUploadAbort.abort(); } catch (_) {}
        viUploadAbort = null;
      }
      if (viRecognition) {
        try { viRecognition.abort(); } catch (_) {}
        viRecognition = null;
      }
      if (viRecorder) {
        try {
          if (viRecorder.state !== 'inactive') viRecorder.stop();
        } catch (_) {}
        viRecorder = null;
      }
      viChunks = [];
      releaseMediaResources();
      if (viState !== 'idle') setVoiceInputState('idle', { cancelled: true });
      viCallbacks = null;
    }
  });

  absorbHashConfig();

  try {
    if (typeof window !== 'undefined' && typeof location !== 'undefined' && /^https?:$/i.test(location.protocol) && typeof fetch === 'function') {
      const initEp = resolveRuntimeEndpoints();
      if (initEp.usesDefaultProxy) {
        setTimeout(() => { probeProxyHealth(false).catch(() => {}); }, 950);
      }
    }
  } catch (_) {}

  const api = Object.freeze({
    ACTIONS,
    LANDMARKS,
    DRAMAS,
    VOICE_CLIPS,
    STAR_PROFILES,
    DEFAULT_DIRECT_MINIMAX_URL,
    DEFAULT_PROXY_URL,
    DEFAULT_TTS_PROXY_URL,
    DEFAULT_ASR_PROXY_URL,
    DEFAULT_PROXY_HEALTH_URL,
    DEFAULT_CDN_BASE,
    DEFAULT_MINIMAX_URL,
    DEFAULT_MINIMAX_MODEL,
    LIVE_TIMEOUT_MS,
    TTS_TIMEOUT_MS,
    ASR_TIMEOUT_MS,
    VOICE_INPUT_MAX_MS,
    PROXY_HEALTH_TTL_MS,
    MAX_HISTORY_MESSAGES,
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
    voiceInput,
    extractJSON,
    stripReasoningTags,
    formatForChineseSpeech,
    extractHistoryContext,
    normalizeLandmarkId,
    buildStatusCue,
    buildToolSteps
  });

  globalThis.StarTraceAgent = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})();
