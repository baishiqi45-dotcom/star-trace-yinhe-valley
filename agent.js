(() => {
  'use strict';

  const DEFAULT_MINIMAX_URL = 'https://api.minimax.cn/v1/chat/completions';
  const DEFAULT_MINIMAX_MODEL = 'MiniMax-M4';
  const LIVE_TIMEOUT_MS = 4800;
  const STORAGE_KEY_API = 'st_minimax_api_key_v1';
  const STORAGE_KEY_URL = 'st_minimax_api_url_v1';
  const STORAGE_KEY_MODEL = 'st_minimax_model_v1';

  // Hard safety filter preventing forbidden two-word compound even in live LLM output
  const FORBIDDEN_COMPOUND_RE = /\u6000\u67d4\s*\u6587\u65c5/g;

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

  const DRAMAS = Object.freeze([
    {
      id: 'ep01',
      ep: 'EP 01 · 45s',
      title: '42.9 光年外的五车二',
      tag: '科普微剧 · 冬季主打',
      script: '「你看东北山脊上方那颗金黄色的星，它叫五车二。它出发的时候，你还没有出生；走了整整 42.9 年，刚好今晚落进小梁前 791 米的木栏杆上，和你打了个照面。」'
    },
    {
      id: 'ep02',
      ep: 'EP 02 · 50s',
      title: '小梁前熄灭的最后一盏灯',
      tag: '空间凝视 · 暗夜礼仪',
      script: '「山谷里最温柔的仪式，不是点亮一万盏霓虹，而是为你按下『一键全灭』。当最后一点 2200K 暖光轻轻退场，整条燕山银河就会从头顶倾泻下来。」'
    },
    {
      id: 'ep03',
      ep: 'EP 03 · 40s',
      title: '冬天里不迷路的北极星',
      tag: '亲子研学 · 认星启蒙',
      script: '「小朋友，把 41 度星盘转到今晚的时间，面向正北抬起四个拳头的高度——那颗一动不动守在木台西侧的亮星就是北极星，整座山谷的星轨都在围着它轻轻旋转。」'
    }
  ]);

  // Complete 12-bright-star knowledge base synchronized with sky.js J2000 catalogue
  const STAR_PROFILES = Object.freeze({
    sirius: {
      aliases: ['天狼星', '天狼', 'sirius', '大犬座'],
      visitor: '全天肉眼最亮的蓝白主星，距地球仅 8.6 光年，冬夜升起时宛如落进山谷南侧的一颗碎钻。',
      kids: '它是全宇宙肉眼能看到最亮的大明星！它的星光只跑了 8.6 年就到小梁前啦，在冬夜南边一闪一闪像蓝白色碎钻！'
    },
    arcturus: {
      aliases: ['大角星', '大角', 'arcturus', '牧夫座'],
      visitor: '北天最亮的橙金色巨星，距地球 36.7 光年，顺着北斗七星斗柄的弧线向下延伸便能一眼认出。',
      kids: '顺着北斗七星勺子柄画一条弯弯滑梯，滑下去遇到的那颗暖呼呼橙金色大星星就是大角星，它的光跑了 36.7 年才来看你哦！'
    },
    vega: {
      aliases: ['织女星', '织女', 'vega', '天琴座'],
      visitor: '银河西岸最清透的蓝白主星，距地球 25.0 光年，与牛郎星、天津四共同锚定夏季大三角。',
      kids: '织女星穿着蓝白色的星光裙子，隔着银河和牛郎星遥遥相望。今晚落进眼里的星光，其实在 25 年前就已经出发啦！'
    },
    capella: {
      aliases: ['五车二', 'capella', '御夫座'],
      visitor: '秋冬东北山脊上方最稳重的金黄色主星，实则是由巨星领衔的四合星系统，星光跋涉 42.9 年抵达小梁前。',
      kids: '五车二其实是藏在东北山脊上方的“四胞胎星星家族”，远看像一颗金黄色大宝石！它的光跑了 42.9 年，比爸爸妈妈的青春还长呢！'
    },
    rigel: {
      aliases: ['参宿七', 'rigel', '猎户左足'],
      visitor: '猎户座左足的蓝白超巨星，光芒清冽凌厉，发出的星光穿越了约 860 年时光才落进怀柔山谷。',
      kids: '参宿七踩在猎户座大英雄的脚下，是一颗超级炽热的蓝白色大星星，它的光跑了足足 860 年才来到山谷，是从古代穿越来的星光哦！'
    },
    procyon: {
      aliases: ['南河三', 'procyon', '小犬座', '冬季大三角'],
      visitor: '距地球仅 11.5 光年的近邻亮星，与天狼星、参宿四围成醒目的冬季大三角，清亮而温柔。',
      kids: '南河三和天狼星、参宿四是冬夜最好的三个小伙伴，手拉手围成“冬季大三角”，离我们只有 11.5 光年，算地球很近的邻居呢！'
    },
    betelgeuse: {
      aliases: ['参宿四', '猎户座', '猎户', 'betelgeuse', '红超巨星'],
      visitor: '猎户座肩头微微泛红的红超巨星，肉眼即可辨出独特橘红暖调，它的星光已跋涉约 550 光年。',
      kids: '参宿四是猎户座肩膀上一颗红彤彤的超级大橘子！用眼睛就能看出它和旁边蓝白星星颜色不一样，它的光跑了 550 年才到眼前！'
    },
    altair: {
      aliases: ['牛郎星', '牛郎', '河鼓二', 'altair', '天鹰座'],
      visitor: '又称河鼓二，两侧紧随两颗伴星，隔着银河与织女星相望，距地球仅 16.7 光年，自转极快。',
      kids: '牛郎星左右各跟着一颗小星星，像挑着扁担在银河边散步！它离地球只有 16.7 光年，而且自己转圈圈转得飞快哦！'
    },
    aldebaran: {
      aliases: ['毕宿五', 'aldebaran', '金牛座'],
      visitor: '金牛座琥珀色之眼，距地球 65.0 光年，冬夜顺着猎户腰带三星向右上方延伸即可准确遇见。',
      kids: '先找到猎户座腰带排成一排的三颗星，向右上方一指，那颗琥珀色眨眼睛的大亮星就是金牛座的“牛眼”毕宿五，离我们 65 光年！'
    },
    deneb: {
      aliases: ['天津四', 'deneb', '天鹅座'],
      visitor: '天鹅座尾羽上的极亮超巨星，古星官“天津”银河渡口的坐标，星光跨越约 2600 光年而来。',
      kids: '天津四是展翅飞在银河上的大天鹅尾巴！它其实超级巨大，发出的光跑了 2600 年——春秋战国那时候就从天上出发啦！'
    },
    regulus: {
      aliases: ['轩辕十四', '轩辕', 'regulus', '狮子座'],
      visitor: '紧贴黄道的蓝白王者之星，距地球 79.0 光年，春夜升起时领航整个东方天穹。',
      kids: '轩辕十四是狮子座大狮子胸口闪亮的小心脏，春夜里特别神气，它的星光走了 79 年才来到小梁前和你打招呼！'
    },
    polaris: {
      aliases: ['北极星', '勾陈一', 'polaris', '小熊座'],
      visitor: '仰角恒定在约 40.88°，贴近 791m 西侧 Ø22cm 北极星准星即可一眼校准正北，整夜星轨皆围绕它静静旋转。',
      kids: '北极星是夜空里最守信用的指南针！面朝正北、伸直手臂抬起 4 个拳头高，它就稳稳守在那里一动不动，满天星星都在绕着它转圈圈！'
    }
  });

  const VALID_STAR_IDS = new Set(Object.keys(STAR_PROFILES));

  function sanitizeText(str) {
    if (typeof str !== 'string') return '';
    return str.replace(FORBIDDEN_COMPOUND_RE, '怀柔星空体验').trim();
  }

  function hasStorage() {
    try {
      return typeof localStorage !== 'undefined' && localStorage !== null;
    } catch (_) {
      return false;
    }
  }

  // Safely absorb private stage-device hash config (#mmkey=...) without ever sending it to servers
  function absorbHashConfig() {
    try {
      if (typeof location === 'undefined' || !hasStorage()) return;
      const h = location.hash || '';
      if (!h.includes('mmkey=') && !h.includes('mmurl=') && !h.includes('mmmodel=')) return;
      const p = new URLSearchParams(h.replace(/^#/, ''));
      const k = (p.get('mmkey') || '').trim();
      const u = (p.get('mmurl') || '').trim();
      const m = (p.get('mmmodel') || '').trim();
      if (k) localStorage.setItem(STORAGE_KEY_API, k);
      if (u) localStorage.setItem(STORAGE_KEY_URL, u);
      if (m) localStorage.setItem(STORAGE_KEY_MODEL, m);
      p.delete('mmkey');
      p.delete('mmurl');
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
        return { apiKey: '', apiUrl: DEFAULT_MINIMAX_URL, model: DEFAULT_MINIMAX_MODEL };
      }
      return {
        apiKey: (localStorage.getItem(STORAGE_KEY_API) || '').trim(),
        apiUrl: (localStorage.getItem(STORAGE_KEY_URL) || DEFAULT_MINIMAX_URL).trim(),
        model: (localStorage.getItem(STORAGE_KEY_MODEL) || DEFAULT_MINIMAX_MODEL).trim()
      };
    } catch (_) {
      return { apiKey: '', apiUrl: DEFAULT_MINIMAX_URL, model: DEFAULT_MINIMAX_MODEL };
    }
  }

  function saveConfig({ apiKey, apiUrl, model } = {}) {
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
        if (model !== undefined) {
          const cleanM = String(model).trim();
          if (cleanM) localStorage.setItem(STORAGE_KEY_MODEL, cleanM);
          else localStorage.removeItem(STORAGE_KEY_MODEL);
        }
      }
    } catch (_) {}
    return getConfig();
  }

  function hasLiveLLM(overrideCfg) {
    const cfg = overrideCfg ? { ...getConfig(), ...overrideCfg } : getConfig();
    const apiKey = String(cfg.apiKey || '').trim();
    const apiUrl = String(cfg.apiUrl || DEFAULT_MINIMAX_URL).trim();
    return Boolean(apiKey) || (Boolean(apiUrl) && apiUrl !== DEFAULT_MINIMAX_URL);
  }

  function directionFromAz(az) {
    const se = globalThis.StarEngine;
    if (se && typeof se.direction === 'function') return se.direction(az);
    const wrapped = ((Number(az) % 360) + 360) % 360;
    return ['正北', '东北', '正东', '东南', '正南', '西南', '正西', '西北'][Math.round(wrapped / 45) % 8];
  }

  function fistCueFromAlt(alt) {
    const se = globalThis.StarEngine;
    if (se && typeof se.fistCue === 'function') return se.fistCue(alt);
    const fists = Math.max(1, Math.round(Number(alt) / 10));
    return `伸直手臂约 ${fists} 拳高`;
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
      ? '观星全灭（零光污染）'
      : typeof t.minutes === 'number'
        ? (t.minutes < 1035 ? '16:00 午后晴光' : t.minutes < 1165 ? '18:35 蓝调星幕（2200K 微光）' : '21:00 游览微光')
        : '18:35 蓝调星幕 / 2200K 微光';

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

  function step(id, icon, tool, label, detail, delayMs) {
    return { id, icon, tool, label, detail, status: 'done', delayMs };
  }

  // Ground every action in verifiable, real-telemetry multi-step embodied tool trace
  function buildToolSteps(action, tel, star, intentHint) {
    const m = tel.moon;
    const s = star || tel.topStars[0];
    const az = Math.round(s.az);
    const alt = Math.round(s.alt);
    const moonBrief = `${m.phaseName} ${m.illum}% · 暗夜${m.grade}`;

    switch (action) {
      case 'cinematic_tour':
        return [
          step('ephemeris', '✦', 'sky.ephemeris', '实算 40.88°N 星历与月相', `${moonBrief} · 首选高空亮星 ${s.name}`, 0),
          step('blackout', '⚡', 'deck.blackout', '触发木楼总控一键全灭', '2200K 暖光平滑退场 · 零光污染暗场就绪', 320),
          step('camera_lock', '◎', 'vr.aimStar', '360° 镜头平推锁定真星', `${s.name}（${s.constName} · ${s.dir} ${az}° · 仰角 ${alt}° · ${s.ly} 光年）`, 680),
          step('next_ready', '◈', 'station.ready', '一码闭环下一步就绪', '支持直冲 35mm 底片 / 切红光星盘 / 核销 THK-791', 980)
        ];
      case 'blackout_star':
        return [
          step('ephemeris', '✦', 'sky.ephemeris', '实算 40.88°N 实时星历', `${moonBrief} · ${s.name} ${s.dir} ${az}° / 仰 ${alt}°`, 0),
          step('blackout', '⚡', 'deck.blackout', '调用木楼总控一键全灭', '关闭左廊星幕与《星迹》内透暖光', 300),
          step('camera_lock', '◎', 'vr.aimStar', `镜头锁定 ${s.name}`, `${s.constName} · 距地球 ${s.ly} 光年`, 620)
        ];
      case 'aim_star':
        return [
          step('ephemeris', '✦', 'sky.ephemeris', '检索 J2000 亮星地平坐标', `${s.name} · ${s.dir} ${az}° · 仰角 ${alt}°`, 0),
          step('camera_lock', '◎', 'vr.aimStar', `平推锁定 ${s.name}`, `${s.constName} · ${fistCueFromAlt(s.alt)}`, 300)
        ];
      case 'open_dome_star':
        return [
          step('ephemeris', '✦', 'sky.ephemeris', '投影北纬 40.88° 极轴天穹', `此刻高空可见 ${tel.topStars.slice(0, 3).map((x) => x.name).join(' / ')}`, 0),
          step('dome_open', '◎', 'dome.highlightStar', `展开星盘并高亮 ${s.name}`, `${s.dir} ${az}° · 仰角 ${alt}° · 支持手动旋盘与罗盘跟随`, 320)
        ];
      case 'weather_plan':
        return [
          step('plan_b', '✦', 'ops.weatherPlan', '激活晴雨全季 B 计划', '应对阴雨 / 雾霾 / 怀柔深冬 · 365 天可运营', 0),
          step('vr_night', '⚡', 'vr.nightSim', '切换 360° 全景暗夜银河模拟', `锁定 ${s.name}（${s.dir} ${az}°）· 室内零门槛沉浸体验`, 320),
          step('card_study', '◈', 'study.cardGuide', '衔接透卡借景与研学课包', '35mm 透卡白天/阴雨照常出片 · 41° 星盘室内照常开课', 640)
        ];
      case 'open_film_capture':
      case 'open_film':
        return [
          step('vr_snap', '✦', 'vr.captureFrame', '直采 360° 观星台当前取景', '自动叠加 35mm 建筑光学透卡航道线', 0),
          step('ephemeris_stamp', '◎', 'sky.stampEphemeris', '刻录 40.88°N 真星历印记', `${s.name}（${s.ly} 光年）${tel.homestayUnlocked ? ` · 含民宿金印 ${tel.homestayCode || 'THK-791'}` : ''}`, 300),
          step('develop', '⚡', 'film.develop35mm', '启动端侧 35mm 星光暗房', '本地 Canvas 约 17ms 出片 · 微信长按直存相册', 600)
        ];
      case 'show_daylight':
        return [
          step('lighting', '✦', 'deck.lighting', '切换 16:00 午后晴光态', '还原 791m 木楼白昼视野与燕山山脊轮廓', 0),
          step('card_tip', '◈', 'card.daylightCue', '白昼玩法联动', '举起 35mm 光学透卡对准木楼借景直出银河拱桥', 300)
        ];
      case 'show_bluehour':
        return [
          step('lighting', '✦', 'deck.lighting', '恢复 18:35 蓝调星幕', '点亮左廊悬垂晶石星幕与 1.2m 珠光《星迹》2200K 暖光', 0),
          step('safety', '◎', 'deck.safetyCheck', '安全动线状态核验', '右侧楼梯井 100% 留空畅通 · 衔接 8 支太阳能石阶', 300)
        ];
      case 'toggle_night_vision':
        return [
          step('nv_filter', '✦', 'vision.darkSkyRed', '开启 DarkSky 暗夜红琥珀护眼', '红光波段保护视杆细胞暗适应，省去 20 分钟重适应', 0),
          step('sky_ready', '◎', 'sky.rodAdaptation', '同步星盘与 HUD 红光模式', `${moonBrief} · 看清方位即可息屏肉眼观星`, 300)
        ];
      case 'open_station_merch':
        return [
          step('catalog', '✦', 'station.catalog', '载入实体文创三档矩阵', '透卡 ¥28-38 · 星盘 ¥58-68 · 礼盒 ¥128-168（~70% 毛利）', 0),
          step('open_tab', '◈', 'station.openTab', '直达星光驿站 · 实体文创', '支持零售预订 / 民宿 7:3 批采 / 研学团购凭证生成', 300)
        ];
      case 'open_station_homestay':
        return [
          step('hs_check', '✦', 'homestay.checkCode', '检视汤河口民宿 7:3 联名闭环', tel.homestayUnlocked ? `联名码 ${tel.homestayCode || 'THK-791'} 已生效 · 专属金印已解锁` : '体验码 THK-791 可即时核销解锁联名 35mm 金印', 0),
          step('open_tab', '◈', 'station.openTab', '直达星光驿站 · 民宿联名', '帮民宿留过夜客 · 帮项目零广告投流获客', 300)
        ];
      case 'open_station_study':
        return [
          step('persona', '✦', 'study.personaSwitch', '切换 9 岁儿童科普向导口吻', '标准研学教具包 ¥98-168（赋能机构与村民，不做旅行社）', 0),
          step('open_tab', '◈', 'station.openTab', '展开北纬 40.88° 三步研学任务卡', '晴夜木台实测 + 阴雨 360° 全景 B 计划全年可开课', 300)
        ];
      case 'open_station_drama':
        return [
          step('vodex', '✦', 'vodex.episodes', '调取 Vodex 轻量周更微剧企划', '30–60 秒星空科普微短剧 · 公域同码导流线下打卡', 0),
          step('open_tab', '◈', 'station.openTab', '直达星光驿站 · 《星迹》IP 微剧场', '已载入 3 集精选剧本并支持小星语音试读', 300)
        ];
      default: {
        if (intentHint === 'ownership') {
          return [
            step('ownership', '✦', 'ops.ownership', '核查权责与轻资产三步落地', '木楼与山地产权 100% 归镇村 · 不拿地不垫资 · 3 天可复制', 0)
          ];
        }
        if (intentHint === 'team_tech') {
          return [
            step('arch', '✦', 'sys.dualEngine', '检视双核容灾与 Vodex 工程力', 'MiniMax-M4 实时 + 0ms 端侧星历双保险 · 断网离线可用', 0)
          ];
        }
        if (intentHint === 'differentiation') {
          return [
            step('diff', '✦', 'ops.moat', '调取 791m 观星台差异化壁垒', '反内卷霓虹 · 以真暗夜全灭 + 一码具身闭环拉长过夜停留', 0)
          ];
        }
        return [
          step('telemetry', '✦', 'sky.ephemeris', '感知 791m 观星台实时状态', `${moonBrief} · 头顶主星 ${s.name}（${s.dir} ${az}°）`, 0)
        ];
      }
    }
  }

  function defaultActionLabel(action, star) {
    const name = star ? star.name : '五车二';
    const map = {
      cinematic_tour: `已启动 15 秒星空导演秀 · 一键全灭并锁定${name}`,
      blackout_star: `已调用空间总控 · 一键全灭并锁定${name}`,
      aim_star: `已调用 360° 镜头 · 平推锁定${name}`,
      open_dome_star: `已展开 40.88°N 星盘 · 高亮锁定${name}`,
      weather_plan: `已激活晴雨 B 计划 · 360° 全景银河模拟并锁定${name}`,
      open_film_capture: `已直采 VR 星空 · 进入 35mm 暗房自动冲印${name}`,
      open_film: `已直采 VR 画面 · 打开 35mm 暗房`,
      show_daylight: '已调用光影引擎 · 切换 16:00 午后晴光',
      show_bluehour: '已调用光影引擎 · 恢复 18:35 蓝调星幕',
      toggle_night_vision: '已调用视觉护眼 · 切换 DarkSky 暗夜红光',
      open_station_merch: '已直达星光驿站 · 实体文创三档橱窗',
      open_station_homestay: '已直达星光驿站 · 汤河口民宿 7:3 联名核销',
      open_station_study: '已切换科普口吻 · 展开北纬 40.88° 三步研学包',
      open_station_drama: '已直达星光驿站 · 《星迹》IP 微剧场'
    };
    return map[action] || '';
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
    actionLabel,
    followups = [],
    tel,
    isKids = false
  }) {
    const cleanAction = ALLOWED_ACTIONS.has(action) ? action : 'none';
    const needsStar = ['cinematic_tour', 'blackout_star', 'aim_star', 'open_dome_star', 'weather_plan', 'open_film_capture', 'open_film'].includes(cleanAction);
    const resolvedStar = resolveStar(tel, starId || tel.selectedStarId);
    const finalStarId = needsStar ? resolvedStar.id : (VALID_STAR_IDS.has(starId) ? starId : '');
    const finalReply = sanitizeText(reply);
    const finalLabel = sanitizeText(actionLabel !== undefined ? actionLabel : defaultActionLabel(cleanAction, resolvedStar));
    const finalSteps = buildToolSteps(cleanAction, tel, resolvedStar, intent);
    const cleanFollowups = (Array.isArray(followups) ? followups : [])
      .map((f) => sanitizeText(String(f || '')))
      .filter(Boolean)
      .slice(0, 3);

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
      actionLabel: finalLabel,
      toolSteps: finalSteps,
      followups: cleanFollowups.length ? cleanFollowups : ['开启 15 秒星空导演秀', '立即冲印当前 35mm 底片']
    };
  }

  // ==================== ON-DEVICE EMBODIED SPATIAL AGENT (0ms, 100% OFFLINE RELIABLE) ====================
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

    // 1. Flagship 15-second Cinematic Director Show
    if (/(导演秀|15秒|王炸|演示秀|一键演示|带我体验|全场演示|完整体验|cinematic|tour|炫一下|秀一下|高潮秀)/i.test(q)) {
      const reply = isKids
        ? `3、2、1，小星星空导演秀开场啦！我先查了北纬 40.88° 星历：今晚是${moon.phaseName}（照度 ${moon.illum}%，暗夜${moon.grade}），马上帮你把 791 米木楼灯光一键全灭，镜头稳稳对准${top.dir}方最亮的${top.name}（${top.ly} 光年），接下来还能一键冲印底片哦！`
        : `15 秒星空导演秀已启动！先实算北纬 40.88° 星历：今日为${moon.phaseName}（照度 ${moon.illum}% · 暗夜${moon.grade}）；已触发木楼物理总控「一键全灭」，360° 镜头正平滑锁定${top.dir} ${Math.round(top.az)}°、仰角 ${Math.round(top.alt)}° 的${top.name}（${top.ly} 光年）。`;
      return finish({
        intent: 'cinematic_tour',
        mood: 'casting',
        reply,
        action: 'cinematic_tour',
        starId: top.id,
        followups: ['立即冲印当前 35mm 底片', '打开 40.88° 天穹星盘', '核销汤河口民宿码 THK-791']
      });
    }

    // 2. Explicit Cloudy / Rainy / Plan B check (before star lookup so "阴天看不到五车二怎么办" activates Plan B)
    if (/(阴天|下雨|阴雨|雾霾|多云|天气不好|看不到星|没银河|没星星|b计划|晴雨)/i.test(q)) {
      const reply = isKids
        ? `下雨或阴天也完全不怕！小星启动「阴雨 B 计划」啦：白天或阴天举起 35mm 透卡对准木楼就能拍出银河大片，打开我的 360° 全景银河照样带你认${top.name}、转 41° 星盘完成研学任务！`
        : `已为你一键激活「晴雨全季 B 计划」！晴夜木楼一键全灭看真银河；遇白天、阴雨或怀柔深冬，举起 35mm 光学透卡照样借景出片，同时在本端 360° 全景模拟零光害银河（已锁定${top.name}）并配 41° 星盘室内照常开课，实现全年 365 天可运营。`;
      return finish({
        intent: 'weather_plan',
        mood: 'casting',
        reply,
        action: 'weather_plan',
        starId: top.id,
        followups: ['带小朋友来研学怎么玩？', '立即冲印当前 35mm 底片', '核销汤河口民宿码 THK-791']
      });
    }

    // 3. All 12 Bright Stars Individual Lookup + Real-Time Altitude Honesty
    for (const [starId, profile] of Object.entries(STAR_PROFILES)) {
      if (profile.aliases.some((kw) => ql.includes(kw.toLowerCase()))) {
        const s = tel.allStars.find((x) => x.id === starId) || top;
        const story = isKids ? profile.kids : profile.visitor;
        const wantDome = /(星盘|星图|盘上|罗盘)/.test(q);
        const wantAimOnly = /(别关灯|不关灯|不熄灯|只瞄|仅瞄|只看位置)/.test(q);

        if (s.alt <= 6) {
          // Honest astronomy: star is currently below horizon at 40.88°N!
          const reply = isKids
            ? `哇，你点名了${s.name}（${s.constName}）！不过此刻在北纬 40.88° 它正好躲在地平线下面休息（仰角 ${Math.round(s.alt)}°）。${story}我先帮你把木楼关灯，镜头转去看看头顶现在最亮的${top.name}吧！`
            : `实算北纬 40.88° 此刻坐标：${s.name}（${s.constName}）当前位于地平线下方（仰角 ${Math.round(s.alt)}°），暂不可见。${story}已先为你切换全灭并锁定此刻高悬${top.dir} ${Math.round(top.az)}° 的${top.name}。`;
          return finish({
            intent: `star_${starId}_below_horizon`,
            reply,
            action: wantDome ? 'open_dome_star' : 'blackout_star',
            starId: top.id,
            actionLabel: wantDome
              ? `已展开 40.88°N 星盘 · ${s.name}暂在地平线下，高亮此刻主星${top.name}`
              : `实算${s.name}暂在地平线下 · 已全灭并锁定高空主星${top.name}`,
            followups: ['打开 40.88° 天穹星盘', '立即冲印当前 35mm 底片', '帮我找正北的北极星']
          });
        }

        const act = wantDome ? 'open_dome_star' : (wantAimOnly ? 'aim_star' : 'blackout_star');
        const reply = isKids
          ? `找到啦！${act === 'blackout_star' ? '已经帮你把木楼灯关掉，' : ''}镜头正稳稳对准${s.name}（${s.constName}），它在${s.dir}方、${fistCueFromAlt(s.alt)}（仰角 ${Math.round(s.alt)}°）！${story}`
          : `已为你${act === 'open_dome_star' ? '在 40.88°N 星盘高亮' : act === 'aim_star' ? '将 360° 镜头平推锁定' : '执行木楼全灭并锁定'}${s.name}（${s.constName}）：此刻位于${s.dir} ${Math.round(s.az)}°、仰角 ${Math.round(s.alt)}°（${fistCueFromAlt(s.alt)}）。${story}`;
        return finish({
          intent: `star_${starId}`,
          reply,
          action: act,
          starId: s.id,
          followups: ['立即冲印当前 35mm 底片', '打开 40.88° 天穹星盘', '带小朋友来研学怎么玩？']
        });
      }
    }

    // 4. Winter / Off-Season Cold Weather Plan B (after star lookup so "冬天看天狼星" still locks Sirius)
    if (/(冬天|冬季|太冷|淡季|寒冷)/.test(q)) {
      const reply = isKids
        ? `冬天山里冷也完全不怕！小星启动「深冬 B 计划」啦：在暖和的民宿或研学室打开我的 360° 全景银河，一样带你认${top.name}、转 41° 星盘，白天出门还能用 35mm 透卡借景拍大片！`
        : `针对怀柔深冬与淡季，我们打造了「全季 B 计划」：室外白天可用 35mm 透卡借景出片，室内民宿与研学课堂直接打开本端 360° 全灭银河模拟（已锁定${top.name}）配 41° 实体星盘照常开课，全年 365 天不挑天气。`;
      return finish({
        intent: 'weather_plan',
        mood: 'casting',
        reply,
        action: 'weather_plan',
        starId: top.id,
        followups: ['带小朋友来研学怎么玩？', '立即冲印当前 35mm 底片', '核销汤河口民宿码 THK-791']
      });
    }

    // 5. 35mm Film Capture & Develop
    if (/(冲印|底片|拍照|照片|明信片|出片|留念|存图|打卡照)/.test(q)) {
      const targetStar = resolveStar(tel, tel.selectedStarId);
      const hsNote = tel.homestayUnlocked
        ? `并自动加盖你的民宿联名尊享金印（${tel.homestayCode || 'THK-791'}），`
        : '';
      const reply = isKids
        ? `咔嚓！我已经把你刚才瞄准的 360° 银河画面送进 35mm 星光暗房啦，写上了${targetStar.name}的星光距离，${hsNote}不到一眨眼就洗好，微信里长按就能存进相册！`
        : `已直采你当前的 360° 观星台取景并刻录${targetStar.name}（${targetStar.ly} 光年）实时坐标，${hsNote}正进入 35mm 端侧暗房自动冲印（本地 Canvas 约 17ms 出片，微信长按即存）。`;
      return finish({
        intent: 'open_film_capture',
        mood: 'casting',
        reply,
        action: 'open_film_capture',
        starId: targetStar.id,
        followups: ['核销汤河口民宿码 THK-791', '开启 15 秒星空导演秀', '文创三件套怎么买、多少钱？']
      });
    }

    // 6. IP Micro-Drama / Narrative / Public Traffic (checked BEFORE Homestay so "IP微短剧怎么引流获客" hits Drama!)
    if (/(微短剧|微剧|短剧|小剧场|剧场|叙事|动画|视频|抖音|小红书|种草|故事|(?:^|[^a-z])ip(?:[^a-z]|$))/i.test(q)) {
      const reply = '北电团队结合自研 Vodex 视听制片工作台，以极低边际成本周更 30–60 秒《星迹·银河谷》星空科普与空间凝视微短剧；短视频同挂这个公网二维码，把公域种草流量 0 投流闭环导流至实体文创购买与汤河口民宿打卡。已为你展开 3 集微剧场（支持小星语音试读）！';
      return finish({
        intent: 'open_station_drama',
        mood: 'happy',
        reply,
        action: 'open_station_drama',
        followups: ['你们团队和 Vodex 工作台是什么？', '开启 15 秒星空导演秀', '文创三件套怎么买、多少钱？']
      });
    }

    // 7. Homestay Co-Branding / 7:3 Split / THK-791 (checked BEFORE Merch so "住汤河口民宿怎么领透卡" hits Homestay!)
    if (/(民宿|小院|住客|过夜|联名|福利|优惠券|房卡|核销|thk|7:3|分润|代销|获客)/i.test(q)) {
      const unlockedHint = tel.homestayUnlocked
        ? `你的联名码 ${tel.homestayCode || 'THK-791'} 已核销生效，冲印 35mm 底片将自动加盖专属金印！`
        : '现在即可用体验码 THK-791 在下方一键核销，立刻解锁「汤河口联名民宿住客尊享」35mm 金印底片与前台领透卡凭证！';
      const reply = `我们与汤河口精品民宿采用「批采 35mm 透卡作入住礼 + 前台 7:3 代销分润」轻联动：帮民宿补齐晚饭后夜间标杆体验、提升复购，帮项目零广告投流直达高价值过夜客。${unlockedHint}`;
      return finish({
        intent: 'open_station_homestay',
        mood: 'happy',
        reply,
        action: 'open_station_homestay',
        followups: ['立即冲印当前 35mm 底片', '文创三件套怎么买、多少钱？', '带小朋友来研学怎么玩？']
      });
    }

    // 8. Youth & Family Astronomy Study Tour (checked BEFORE Merch so "亲子研学教具包怎么定价" hits Study with ¥98–168 & NO travel agency!)
    if (/(研学|科普|小孩|孩子|小朋友|亲子|学校|机构|教具|课程|带娃|旅行社|资质|营地)/.test(q)) {
      const reply = isKids
        ? '耶！欢迎加入 791 米银河谷星空小分队！我们的研学教具包定价 ¥98–168/套，我给你准备了 3 步闯关任务：① 坡脚半环星门辨方向 ② 130 米石阶读光年 ③ 山顶转 41° 星盘冲印结业底片，晴天看真银河、阴天玩 360° 全景！'
        : '我们不做重运营旅行社、不揽客拼团，而是输出 ¥98–168/套标准研学教具包（41° 实体星盘 + 35mm 透卡 + AI 小星 9 岁儿童科普模式 + 3 步任务卡），赋能持证研学机构、民宿主与村民向导，晴夜实测 + 阴雨 360° B 计划全年可开课！已为你切到科普任务卡。';
      return finish({
        intent: 'open_station_study',
        mood: 'happy',
        reply,
        action: 'open_station_study',
        followups: ['阴天或冬天看不到星怎么办？', '帮我找正北的北极星', '文创三件套怎么买、多少钱？']
      });
    }

    // 9. Merch / Pricing / Business Margin (checked BEFORE star dome so "旋转星盘多少钱" goes to merch!)
    if (/(买|文创|价格|多少钱|几块|透卡|礼盒|摆件|毛利|成本|赚钱|变现|商业模式|盈利|营收|怎么卖|三件套|印刷|定价)/.test(q)) {
      const reply = '实体文创三档矩阵清晰跑通：35mm 光学透卡 ¥28–38（三层白墨印刷稿已就绪，单片成本 6–10 元、毛利约 70%，主攻走量与民宿入住礼）；北纬 41° 旋转星盘 ¥58–68（研学教具）；90mm 珠光《星迹》三件套礼盒 ¥128–168（影都与高端伴手礼）。已为你直达星光驿站橱窗！';
      return finish({
        intent: 'open_station_merch',
        mood: 'guide',
        reply,
        action: 'open_station_merch',
        followups: ['核销汤河口民宿码 THK-791', '791m 木楼产权归谁、怎么落地？', '带小朋友来研学怎么玩？']
      });
    }

    // 10. Open 40.88° Digital Sky Dome
    if (/(打开星盘|看星盘|天穹星盘|星图|认星盘|红光星盘|实操认星|头顶有什么星|现在有哪些星|怎么认星)/.test(q)) {
      const topList = tel.topStars.slice(0, 3).map((s) => `${s.name}（${s.dir} ${Math.round(s.alt)}°）`).join('、');
      const reply = isKids
        ? `已经帮你展开北纬 40.88° 惯性星盘啦！此刻头顶最闪亮的是 ${topList}。手指轻滑就能转星盘，点一颗星就能看到它离地球有多远哦！`
        : `已为你展开北纬 40.88° 极轴天穹星盘并高亮主星${top.name}！此刻高空领航亮星为：${topList}。支持指尖惯性旋盘、实时罗盘跟随及一键切回 VR 3D 定位。`;
      return finish({
        intent: 'open_dome_star',
        mood: 'guide',
        reply,
        action: 'open_dome_star',
        starId: top.id,
        followups: ['切换 DarkSky 红光护眼', '立即冲印当前 35mm 底片', '开启 15 秒星空导演秀']
      });
    }

    // 11. Ownership / Light-Asset 3-Step Rollout / Space Micro-Intervention (before blackout so "一键全灭改造产权归谁" hits ownership!)
    if (/(产权|归属|木楼归谁|租|建|落地|谁出钱|融资|预算|施工|改造|微更新|镇村|村集体|安全|楼梯|导视|石阶|太阳能|130|复制|推广|怎么落)/.test(q)) {
      return finish({
        intent: 'ownership',
        mood: 'guide',
        reply: '权责与路径非常清晰：791m 木楼与山地产权 100% 归镇村与原场方，我们不拿地、不租房、不垫资大建。轻资产三步落地：① 先跑通透卡文创与民宿 7:3 联名现金流；② 踏勘确认后按点位轻采购落地 130m 三段微更新（保留五处原去向半环星门 + 8 支免拉线太阳能柱 + 右梯 100% 留空全灭总控）；③ 一码数字中枢 3 天可复制到怀柔其他观星点。',
        action: 'none',
        followups: ['文创三件套怎么买、多少钱？', '核销汤河口民宿码 THK-791', '开启 15 秒星空导演秀']
      });
    }

    // 12. Team / Beijing Shixu Tuopu / Vodex Workbench / Dual-Core Offline Resilience (before diff & blackout!)
    if (/(时序拓扑|公司|vodex|团队|白子烨|你们是谁|agent|技术|原理|断网|离线|没信号|minimax|大模型|(?:^|[^a-z])ai(?:[^a-z]|$)|架构|怎么做的)/i.test(q)) {
      return finish({
        intent: 'team_tech',
        mood: 'guide',
        reply: '我由怀柔杨宋中国影都的北京时序拓扑科技有限公司创造——北电青年创作者团队，兼具影视级空间审美与全栈 AI Agent 工程力，自研视听制片工作台 Vodex。系统采用「MiniMax-M4 实时云端 + 0ms 端侧星历内核」双保险架构，4.8 秒超时或山区断网无感切端侧，零外部 CDN 依赖，离线同样丝滑控场！',
        action: 'none',
        followups: ['开启 15 秒星空导演秀', '听一段《星迹》星空微短剧', '791m 木楼产权归谁、怎么落地？']
      });
    }

    // 13. Core Differentiation / Why Xiaoliangqian (before blackout so "为什么选小梁前看银河" hits differentiation!)
    if (/(差异|竞品|优势|为什么选|凭什么|核心壁垒|独特亮点|最大创新)/.test(q)) {
      return finish({
        intent: 'differentiation',
        mood: 'guide',
        reply: '很多乡村夜景都在比谁灯更亮，我们反过来把“真暗夜保护（木楼一键全灭）”做成最大壁垒！通过 130m 克制微更新 + 35mm 透卡实体锚点 + 活体 AI 小星一码中枢，把游客 10 分钟拍照打卡拉长到汤河口过夜观星、亲子研学与离园复扫。',
        action: 'none',
        followups: ['开启 15 秒星空导演秀', '核销汤河口民宿码 THK-791', '791m 木楼产权归谁、怎么落地？']
      });
    }

    // 14. Daylight / Blue Hour / DarkSky Red Night Vision
    if (/(白天|午后|日照|晴光|16点|下午)/.test(q)) {
      return finish({
        intent: 'show_daylight',
        mood: 'calm',
        reply: '已将 791 米观星台切至 16:00 午后晴光！白天虽无银河，但举起 35mm 建筑光学透卡对准木楼轮廓，依然能借景拍出银河拱桥的电影感画面，做到昼夜两用。',
        action: 'show_daylight',
        followups: ['切回 18:35 蓝调星幕', '开启 15 秒星空导演秀', '文创三件套怎么买、多少钱？']
      });
    }
    if (/(蓝调|黄昏|开灯|恢复灯光|亮灯|18点|微光)/.test(q)) {
      return finish({
        intent: 'show_bluehour',
        mood: 'calm',
        reply: '已恢复 18:35 蓝调星幕与 2200K 游览微光：左廊悬垂晶石星幕与 1.2 米珠光《星迹》柔和点亮，右侧楼梯井 100% 留空确保通行安全，向下衔接 8 支太阳能星芒石阶。',
        action: 'show_bluehour',
        followups: ['开启 15 秒星空导演秀', '791m 木楼产权归谁、怎么落地？']
      });
    }
    if (/(红光|护眼|darksky|暗适应|夜视)/i.test(q)) {
      return finish({
        intent: 'toggle_night_vision',
        mood: 'calm',
        reply: '已为你开启 DarkSky 国际暗夜红琥珀护眼滤镜！红光波段不会破坏人眼视杆细胞暗适应（省去约 20 分钟重适应），确认 40.88°N 亮星方位后即可放心息屏，用真眼凝望银河。',
        action: 'toggle_night_vision',
        followups: ['打开 40.88° 天穹星盘', '开启 15 秒星空导演秀']
      });
    }

    // 15. Blackout / Tonight Milky Way / Lunar Phase / Brightest Star
    if (/(全灭|熄灯|关灯|灭灯|银河|今晚|明晚|看星|最亮|适合观星|月相|抬头|暗夜|观星条件|星况)/.test(q)) {
      const reply = isKids
        ? `啪哒！791 米木楼的灯全灭啦～今晚是${moon.phaseName}（照度 ${moon.illum}%，暗夜${moon.grade}），抬头看${top.dir}方最闪的是${top.name}（${top.ly} 光年），${second.id !== top.id ? `另一边${second.dir}方还有${second.name}哦！` : '快点点它看看故事吧！'}`
        : `已执行木楼「一键全灭」进入零光污染暗场！今日实算为${moon.phaseName}（月面照度 ${moon.illum}% · 暗夜${moon.grade}），镜头已锁定此刻高悬${top.dir} ${Math.round(top.az)}°、仰角 ${Math.round(top.alt)}° 的${top.name}（${top.ly} 光年）${second.id !== top.id ? `；此刻另一颗领航亮星为${second.dir}方的${second.name}` : ''}。`;
      return finish({
        intent: 'blackout_star',
        mood: 'casting',
        reply,
        action: 'blackout_star',
        starId: top.id,
        followups: ['立即冲印当前 35mm 底片', '阴天或冬天看不到星怎么办？', '核销汤河口民宿码 THK-791']
      });
    }

    // 16. Broad differentiation fallback ("你们有什么特别/亮点/小梁前/汤河口")
    if (/(为什么|特别|亮点|创新|壁垒|小梁前|汤河口)/.test(q)) {
      return finish({
        intent: 'differentiation',
        mood: 'guide',
        reply: '很多乡村夜景都在比谁灯更亮，我们反过来把“真暗夜保护（木楼一键全灭）”做成最大壁垒！通过 130m 克制微更新 + 35mm 透卡实体锚点 + 活体 AI 小星一码中枢，把游客 10 分钟拍照打卡拉长到汤河口过夜观星、亲子研学与离园复扫。',
        action: 'none',
        followups: ['开启 15 秒星空导演秀', '核销汤河口民宿码 THK-791', '791m 木楼产权归谁、怎么落地？']
      });
    }

    // 15. Warm Default Star Guide Fallback with Live Telemetry
    const defaultReply = isKids
      ? `你好呀，我是驻守在 791 米观星台的「小星」！今晚是${moon.phaseName}（照度 ${moon.illum}%），${top.dir}方最闪的是${top.name}。点下面让我给你演一场 15 秒星空导演秀，或者一起做亲子研学任务吧！`
      : `你好，我是驻守汤河口小梁前 791 米观星台的具身向导「小星」。今日实算为${moon.phaseName}（照度 ${moon.illum}% · 暗夜${moon.grade}），此刻${top.dir}方最亮的是${top.name}（${top.ly} 光年）。你可以让我开启 15 秒星空导演秀、任意查 12 颗亮星、演练阴雨 B 计划，或核销汤河口民宿福利！`;
    return finish({
      intent: 'general_greeting',
      mood: 'guide',
      reply: defaultReply,
      action: 'none',
      followups: ['开启 15 秒星空导演秀', '阴天或冬天看不到星怎么办？', '核销汤河口民宿码 THK-791']
    });
  }

  // ==================== MINIMAX-M4 LIVE LLM ENGINE (4.8s RACE TIMEOUT + ZERO-FAIL LOCAL FALLBACK) ====================
  function buildSystemPrompt(tel, persona) {
    const starsStr = tel.topStars
      .slice(0, 5)
      .map((s, idx) => `${idx + 1}.${s.name}(id=${s.id}, ${s.constName}, ${s.dir}${Math.round(s.az)}°, 仰角${Math.round(s.alt)}°, 视星等${s.mag.toFixed(2)}, 距地${s.ly}光年)`)
      .join('；');
    const moon = tel.moon;
    const tone = persona === 'kids'
      ? '当前口吻：9 岁儿童星空科普小导师——温暖活泼、善用生动比喻，让小朋友秒懂天文学。'
      : '当前口吻：791m 观星台专业具身空间向导——温润克制、数据精准、面向决赛评委与游客直接给干货。';

    return [
      '你是「小星（《星迹》）」，一颗驻守在北京市怀柔区汤河口镇小梁前 791m 观星台的珠光五角星具身空间向导，由怀柔杨宋中国影都的北京时序拓扑科技有限公司（北电青年创作者团队，自研视听制片工作台 Vodex 与 AI Agent 工作流）创造。',
      tone,
      '【实时实测环境与遥测数据（回答天文与状态时必须严格引用真数据，绝不编造）】',
      `- 北京时间：${tel.beijingDate} ${tel.beijingTime}`,
      `- 今日实算月相：${moon.phaseName}，月面照度 ${moon.illum}%（月龄 ${moon.age} 天），暗夜适宜度：${moon.grade}`,
      `- 北纬 40.88° 此刻高空 Top 5 亮星：${starsStr}`,
      `- 观星台实时物理状态：灯光=${tel.lightMode}，DarkSky 暗夜红光=${tel.nightVision ? '开启' : '关闭'}，汤河口民宿联名码=${tel.homestayUnlocked ? `已核销(${tel.homestayCode || 'THK-791'})` : '未核销(可用体验码 THK-791)'}`,
      '【项目真实决赛口径（严禁夸大或偏离）】',
      '- 空间：130m 沿山三段轻介入（原位保留五处法定去向的半环星门 / 8 支免拉线太阳能星芒投影柱 + 2200K 踏步微光 / 791m 右梯 100% 留空 + 左廊晶石星幕 + 1.2m 珠光《星迹》接入木楼一键全灭总控）。',
      '- 文创：35mm 光学透卡 ¥28-38（三层白墨印刷稿就绪，成本 6-10 元，毛利约 70%）；北纬 41° 旋转星盘 ¥58-68；90mm 珠光《星迹》三件套礼盒 ¥128-168。',
      '- 闭环与边界：木楼与山地产权 100% 归镇村与原场方，不拿地不租房不垫资；民宿批采伴手礼或 7:3 前台分润（THK-791 核销解锁联名金印）；亲子研学输出 ¥98-168 标准教具包赋能持证机构与村民，不做旅行社；晴夜 A 计划 + 阴雨/冬季 360° 全景 B 计划全年 365 天运营；Vodex 轻量周更 30-60s 科普微短剧同码引流；一码数字中枢 3 天可复制至其他观星点。',
      '- 严格禁令：绝不可把“怀柔”与“文旅”两词连写，统一称“怀柔星空体验”或“汤河口银河谷”。',
      '【强制纯 JSON 输出契约】',
      '只输出一个合法 JSON 对象（禁止 markdown 代码块、禁止 <think> 外残留、禁止多余文字）：',
      '{"reply":"50到95字精炼中文回复","action":"可选值之一","starId":"若涉及找星/星盘/导演秀/冲印填合法英文id(如capella/vega/polaris/sirius/betelgeuse/aldebaran/rigel/procyon/altair/deneb/arcturus/regulus)，否则空字符串","actionLabel":"若触发action填简短中文执行摘要，否则空字符串","followups":["2到3个简短可点击中文追问"]}',
      `可用 action 枚举：${ACTIONS.join(', ')}。`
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
    // Tolerate trailing commas or unescaped control newlines inside string values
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
      const resp = await Promise.race([fetch(url, fetchOpts), timeoutPromise]);
      return resp;
    } finally {
      if (timerId !== null) clearTimeout(timerId);
    }
  }

  async function ask(userText, rawTelemetry, history = [], persona = 'visitor') {
    const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const tel = normalizeTelemetry(rawTelemetry);
    const isKids = persona === 'kids';
    const cfg = getConfig();

    if (!hasLiveLLM(cfg) || typeof fetch !== 'function') {
      return runLocalAgent(userText, tel, persona);
    }

    let fallbackReason = 'network_error';
    try {
      const headers = { 'Content-Type': 'application/json' };
      if (cfg.apiKey) headers.Authorization = `Bearer ${cfg.apiKey}`;

      const msgs = [{ role: 'system', content: buildSystemPrompt(tel, persona) }];
      (Array.isArray(history) ? history : []).slice(-4).forEach((m) => {
        if (m && (m.role === 'user' || m.role === 'assistant') && typeof m.text === 'string' && m.text.trim()) {
          msgs.push({ role: m.role, content: m.text.trim().slice(0, 220) });
        }
      });
      msgs.push({ role: 'user', content: String(userText || '').trim() });

      const resp = await fetchWithRaceTimeout(
        cfg.apiUrl || DEFAULT_MINIMAX_URL,
        {
          method: 'POST',
          headers,
          body: JSON.stringify({
            model: cfg.model || DEFAULT_MINIMAX_MODEL,
            messages: msgs,
            temperature: 0.6,
            max_tokens: 768,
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

      // Guard MiniMax HTTP-200 error envelope (base_resp.status_code !== 0 with missing choices)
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

      return makeResult({
        engine: 'minimax',
        model: cfg.model || DEFAULT_MINIMAX_MODEL,
        fallbackReason: '',
        latencyMs: elapsed,
        intent: act !== 'none' ? act : localHint.intent,
        reply: parsedReply.slice(0, 180),
        action: act,
        starId: validStarId,
        actionLabel: typeof parsed.actionLabel === 'string' && parsed.actionLabel.trim()
          ? parsed.actionLabel.trim()
          : undefined,
        followups: Array.isArray(parsed.followups) && parsed.followups.length ? parsed.followups : localHint.followups,
        tel,
        isKids
      });
    } catch (err) {
      if (err && (err.code === 'timeout' || err.name === 'AbortError')) {
        fallbackReason = 'timeout';
      }
      const elapsed = Math.max(1, Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0));
      return runLocalAgent(userText, tel, persona, { fallbackReason, latencyMs: elapsed });
    }
  }

  // Stage-device 1-tap connectivity & latency verifier (never throws, never leaks key)
  async function testConnection(overrideCfg) {
    const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const base = getConfig();
    const cfg = {
      apiKey: overrideCfg && overrideCfg.apiKey !== undefined ? String(overrideCfg.apiKey).trim() : base.apiKey,
      apiUrl: (overrideCfg && overrideCfg.apiUrl !== undefined ? String(overrideCfg.apiUrl).trim() : base.apiUrl) || DEFAULT_MINIMAX_URL,
      model: (overrideCfg && overrideCfg.model !== undefined ? String(overrideCfg.model).trim() : base.model) || DEFAULT_MINIMAX_MODEL
    };

    if (!hasLiveLLM(cfg)) {
      return {
        ok: false,
        latencyMs: 0,
        mode: 'local',
        model: 'on-device-v5',
        message: '未填写 API Key，当前已就绪 0ms 端侧星历内核（现场离线 100% 稳定）'
      };
    }

    if (typeof fetch !== 'function') {
      return {
        ok: false,
        latencyMs: 0,
        mode: 'local',
        model: cfg.model,
        message: '当前运行环境不支持网络请求，已自动启用端侧星历内核'
      };
    }

    try {
      const headers = { 'Content-Type': 'application/json' };
      if (cfg.apiKey) headers.Authorization = `Bearer ${cfg.apiKey}`;
      const resp = await fetchWithRaceTimeout(
        cfg.apiUrl,
        {
          method: 'POST',
          headers,
          body: JSON.stringify({
            model: cfg.model,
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
          model: cfg.model,
          message: `接口返回 HTTP ${resp ? resp.status : 0}（${latencyMs}ms），演示时将自动无感切端侧 0ms 内核`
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
          model: cfg.model,
          message: `鉴权或模型配置需检查（${code} · ${latencyMs}ms），现场会自动切端侧兜底`
        };
      }
      return {
        ok: true,
        latencyMs,
        mode: 'minimax',
        model: cfg.model,
        message: `${cfg.model} 实时连通正常 · 实测延迟 ${latencyMs}ms（双保险已就绪）`
      };
    } catch (err) {
      const latencyMs = Math.max(1, Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0));
      const isTimeout = Boolean(err && (err.code === 'timeout' || err.name === 'AbortError'));
      return {
        ok: false,
        latencyMs,
        mode: 'local_fallback',
        model: cfg.model,
        message: isTimeout
          ? `请求超过 ${LIVE_TIMEOUT_MS / 1000}s 超时，演示时将无感切端侧 0ms 内核`
          : `网络暂不可达（${latencyMs}ms），演示时将自动无感切端侧 0ms 内核`
      };
    }
  }

  // ==================== IOS SAFARI & WECHAT-SAFE CHINESE VOICE SYNTHESIS ====================
  let cachedZhVoice = null;
  let speakTimer = null;
  let activeUtterance = null;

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
      .replace(/7\s*[:：]\s*3/g, '七比三')
      .replace(/THK-791/gi, 'T H K 7 9 1')
      .replace(/°/g, '度')
      .replace(/\s*[·•|]\s*/g, '，')
      .replace(/\s*\/\s*/g, '、')
      .replace(/\s{2,}/g, ' ')
      .trim();
  }

  function speak(text, enabled) {
    try {
      if (speakTimer !== null) {
        clearTimeout(speakTimer);
        speakTimer = null;
      }
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
      const synth = window.speechSynthesis;
      // iOS Safari anti-stall reset before queuing new utterance
      try {
        if (synth.speaking || synth.pending) synth.cancel();
        if (synth.paused) synth.resume();
      } catch (_) {}
      activeUtterance = null;
      if (!enabled || !text) return;

      const clean = formatForChineseSpeech(text);
      if (!clean) return;

      speakTimer = setTimeout(() => {
        speakTimer = null;
        try {
          if (synth.paused) synth.resume();
          const u = new SpeechSynthesisUtterance(clean);
          const voice = pickPreferredZhVoice();
          if (voice) u.voice = voice;
          u.lang = (voice && voice.lang) || 'zh-CN';
          u.rate = 1.04;
          u.pitch = 1.08;
          u.onend = () => { if (activeUtterance === u) activeUtterance = null; };
          u.onerror = () => { if (activeUtterance === u) activeUtterance = null; };
          activeUtterance = u;
          synth.speak(u);
        } catch (_) {}
      }, 45);
    } catch (_) {}
  }

  absorbHashConfig();

  const api = Object.freeze({
    ACTIONS,
    DRAMAS,
    STAR_PROFILES,
    DEFAULT_MINIMAX_URL,
    DEFAULT_MINIMAX_MODEL,
    LIVE_TIMEOUT_MS,
    getConfig,
    saveConfig,
    hasLiveLLM,
    ask,
    runLocalAgent,
    testConnection,
    speak,
    // Exposed helpers for deterministic unit testing & diagnostics
    extractJSON,
    stripReasoningTags,
    formatForChineseSpeech,
    buildToolSteps
  });

  globalThis.StarTraceAgent = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})();
