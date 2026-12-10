(() => {
  'use strict';
  const SE = globalThis.StarEngine;
  const VREngine = globalThis.VRPanoramaEngine;

  const HERO_YAW = -45;
  const HERO_PITCH = -1;
  const HERO_FOV = 104;
  const BLACKOUT_YAW = 28;
  const BLACKOUT_PITCH = 22;
  const BLACKOUT_FOV = 108;

  // Calibrated exact spherical landmarks matching 01_pano_blue_hour.png
  const LANDMARKS = [
    {
      id: 'star_trace',
      yaw: -67,
      pitch: -35,
      kicker: '空间艺术雕塑 · 1200 × 1120 × 320 mm',
      title: '珠光《星迹》雕塑',
      meta: '2200K 内透暖光 · 接入全灭总控',
      desc: '珠光雾白半透主体配 1.5mm 拉丝香槟金折棱，立于左前实心木台，观星时随总控一键熄灭。'
    },
    {
      id: 'canopy',
      yaw: -50,
      pitch: 24,
      kicker: '791m 左廊空间装置',
      title: '悬垂晶石星幕',
      meta: '低位微光 · 观星可全灭',
      desc: '水滴晶石灯串与内壁仙后座光带在蓝调时刻点亮廊架层次，深度观星时零出光。'
    },
    {
      id: 'polaris_ring',
      yaw: -93,
      pitch: -5,
      kicker: '北纬 40.88° 定向装置',
      title: '北极星准星 · 透卡稳拍位',
      meta: 'Ø22cm 极简金属环',
      desc: '固定于西侧观景栏杆，一端对齐北极星，同时可稳托 35mm 光学透卡与手机长曝。'
    },
    {
      id: 'stairwell',
      yaw: 36,
      pitch: -28,
      kicker: '安全动线留空设计',
      title: '敞开楼梯井 · 130m 石阶',
      meta: '右侧 100% 畅通无遮挡',
      desc: '保留原有木楼梯全部通行净宽，向下衔接 8 支免拉线太阳能星芒柱与 2200K 踏步暖光。'
    }
  ];

  const MOODS = [
    { id: 'calm',    label: '久违的安静', line: (s) => `山风把喧嚣留在山下。${s.name}的光跋涉 ${s.ly} 光年，刚好落进小梁前这一刻的安静里。` },
    { id: 'escape',  label: '放空一晚',   line: (s) => `把城市的日程留在海拔之下。${s.name}出发于 ${s.ly} 年前，那时今天的烦恼还不存在。` },
    { id: 'reunion', label: '并肩看星',   line: (s) => `在 791 米木台一起抬头的人，会被同一束跨越 ${s.ly} 光年的星光记住。` },
    { id: 'first',   label: '初次认星',   line: (s) => `第一次亲眼认出${s.name}（${s.en}）。从此以后，抬头看天多了一位老朋友。` },
    { id: 'wind',    label: '晚风微凉',   line: (s) => `燕山晚风微凉，40.88° 的夜空却很亮。${s.name}正悬在${SE.direction(s.az)}方静静发亮。` },
    { id: 'wish',    label: '下次再来',   line: (s) => `把今夜的坐标折进 35mm 底片。无论隔多久，${s.name}都会在银河谷等你重逢。` }
  ];

  const PHOTO_KEYS = ['night_v3_02', 'blue_v3_01', 'trail_v3_04', 'trails_122813'];
  const CTX_STORAGE_KEY = 'st_xiaoxing_ctx_v1';
  const MAX_HISTORY_ITEMS = 60; // Full 30-turn multi-turn memory window (synced with agent.js dual-layer memory)

  const state = {
    sheet: 'vr',           // 'vr' | 'dome' | 'film' | 'window'
    demoDate: SE.shanghai(new Date()).date,
    minutes: 1115,         // 18:35 blue hour default
    blackout: false,
    nightVision: false,
    gyroOn: false,
    gyroHasData: false,
    gyroTouchOffsetYaw: 0,
    gyroTouchOffsetPitch: 0,
    autoOrbit: true,
    interacted: false,
    yaw: HERO_YAW,
    pitch: HERO_PITCH,
    velYaw: 0,
    velPitch: 0,
    fov: HERO_FOV,
    // Smooth GPU shader weights
    curWDay: 0, curWBlue: 1, curWNight: 0, curNV: 0,
    // Dome & Film state
    domeRotation: 0,
    domeVelocity: 0,
    compassOn: false,
    selectedStarId: 'capella',
    filmStock: 'dark',
    filmPhotoKey: 'vr_live',
    filmVrSnapshot: null,
    filmCustomImg: null,
    filmReticle: true,
    moodId: 'escape',
    lastExportUrl: '',
    // Dynamic shooting stars
    meteors: [],
    // V5 Living 小星 & Starlight Station state
    agentOpen: false,
    agentPersona: 'visitor',
    agentVoice: true,
    voiceEnabled: true,
    agentBusy: false,
    agentMood: 'idle',
    agentHistory: [],
    lastTopic: '',
    recentLandmark: null,
    voiceInputState: 'idle',
    activeDramaId: '',
    stationSub: 'merch',
    merchChannel: '现场自提',
    homestayUnlocked: false,
    homestayCode: ''
  };

  const starLock = {
    starId: '',
    triggeredMs: 0,
    lockedMs: 0
  };
  const landmarkLock = {
    id: '',
    triggeredMs: 0,
    lockedMs: 0
  };
  const orbitTour = {
    active: false,
    startMs: 0,
    durationMs: 8500,
    speedDegPerSec: 28,
    targetPitch: 2,
    targetFov: 102
  };
  const LANDMARK_ALIAS = {
    mascot: 'star_trace',
    star_trace: 'star_trace',
    sculpture: 'star_trace',
    curtain: 'canopy',
    canopy: 'canopy',
    crystal: 'canopy',
    stairs: 'stairwell',
    stairwell: 'stairwell',
    polaris_sight: 'polaris_ring',
    polaris_ring: 'polaris_ring'
  };
  const LANDMARK_TO_ALIAS = {
    star_trace: 'mascot',
    canopy: 'curtain',
    stairwell: 'stairs',
    polaris_ring: 'polaris_sight'
  };
  let tourTimers = [];
  let moodRelaxTimer = null;
  let pendingSheetTimer = null;
  let voiceLoadingTimer = null;
  let orbNudgeShowTimer = null;
  let orbNudgeHideTimer = null;
  let orbNudgeDismissed = false;
  let activeSpeakingBtn = null;
  let dramaDirectorActive = false;
  let recInterimText = '';
  let agentTurnSeq = 0;
  let brandTapTimes = [];

  const ASSETS_CDN_BASE = 'https://vodex.studio/star-trace-assets';
  let vr = null;
  let vrHitTargets = [];
  const loadedImages = {};
  let filmPhotosPreloaded = false;
  const vrTexStarted = { blueLite: false, blue: false, night: false, day: false };
  let dayLazyTimer = null;

  function assetUrls(file) {
    const local = `./assets/${file}`;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return [local];
    return [`${ASSETS_CDN_BASE}/${file}`, local];
  }

  function ensureVRTexture(key) {
    if (!vr) return;
    if (key === 'night' && !vrTexStarted.night) {
      vrTexStarted.night = true;
      vr.loadTexture('night', './assets/pano_night.jpg', () => {
        if (!vrTexStarted.day && !dayLazyTimer) {
          dayLazyTimer = setTimeout(() => ensureVRTexture('day'), 1200);
        }
      });
    } else if (key === 'day' && !vrTexStarted.day) {
      vrTexStarted.day = true;
      clearTimeout(dayLazyTimer);
      dayLazyTimer = null;
      vr.loadTexture('day', './assets/pano_day.jpg');
    }
  }

  function preloadFilmPhotos() {
    if (filmPhotosPreloaded) return;
    filmPhotosPreloaded = true;
    PHOTO_KEYS.forEach((k) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.decoding = 'async';
      img.onload = () => {
        loadedImages[k] = img;
        if (state.sheet === 'film') renderFilmCard();
      };
      img.src = `./assets/${k}.jpg`;
    });
  }

  function minsToHHMM(m) {
    const h = Math.floor(m / 60) % 24;
    const mm = m % 60;
    return `${String(h).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
  }

  function getActiveDate() {
    return SE.at(state.demoDate, minsToHHMM(state.minutes));
  }

  function toast(msg, durationMs = 2200) {
    const el = document.getElementById('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(() => el.classList.remove('show'), durationMs);
  }

  function dismissOrbNudge() {
    orbNudgeDismissed = true;
    clearTimeout(orbNudgeShowTimer);
    clearTimeout(orbNudgeHideTimer);
    const el = document.getElementById('orb-nudge');
    if (el && !el.hidden) {
      el.classList.add('fade-out');
      setTimeout(() => { el.hidden = true; }, 440);
    }
  }

  function scheduleOrbNudge() {
    if (orbNudgeDismissed) return;
    clearTimeout(orbNudgeShowTimer);
    clearTimeout(orbNudgeHideTimer);
    orbNudgeShowTimer = setTimeout(() => {
      if (orbNudgeDismissed || state.sheet !== 'vr' || state.agentOpen) return;
      const el = document.getElementById('orb-nudge');
      if (!el) return;
      el.classList.remove('fade-out');
      el.hidden = false;
      orbNudgeHideTimer = setTimeout(() => {
        el.classList.add('fade-out');
        setTimeout(() => { el.hidden = true; }, 440);
      }, 4000);
    }, 1800);
  }

  function dismissHint(fromAutoTimer = false) {
    if (!fromAutoTimer) dismissOrbNudge();
    if (!state.interacted) {
      state.interacted = true;
      const wrap = document.getElementById('vr-hint-wrap');
      if (wrap) wrap.classList.add('fade-out');
    }
  }

  function drawStageStars() {
    const cvs = document.getElementById('stage-stars');
    if (!cvs) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const r = cvs.getBoundingClientRect();
    if (!r.width || !r.height) return;
    cvs.width = r.width * dpr;
    cvs.height = r.height * dpr;
    const ctx = cvs.getContext('2d');
    ctx.scale(dpr, dpr);
    let seed = 7910;
    const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
    for (let i = 0; i < 130; i++) {
      const x = rand() * r.width, y = rand() * r.height;
      const rad = rand() < 0.15 ? 1.35 : 0.7;
      const a = 0.15 + rand() * 0.5;
      ctx.fillStyle = state.nightVision
        ? `rgba(224,130,96,${a * 0.6})`
        : rand() < 0.25 ? `rgba(248,223,165,${a})` : `rgba(218,229,250,${a})`;
      ctx.beginPath(); ctx.arc(x, y, rad, 0, Math.PI * 2); ctx.fill();
    }
  }

  // ==================== TARGET LIGHTING WEIGHTS ====================
  function computeTargetWeights() {
    if (state.blackout) return { day: 0, blue: 0, night: 1 };
    const m = state.minutes;
    // 960 (16:00) = 100% Day -> 1115 (18:35) = 100% Blue Hour -> 1260 (21:00) = 38% Blue (lamps glow) + 62% Night Sky
    if (m <= 1115) {
      const t = SE.clamp((m - 960) / (1115 - 960), 0, 1);
      return { day: 1 - t, blue: t, night: 0 };
    }
    const t = SE.clamp((m - 1115) / (1290 - 1115), 0, 1);
    return { day: 0, blue: 1 - t * 0.62, night: t * 0.62 };
  }

  function syncLightLabels() {
    const hhmm = minsToHHMM(state.minutes);
    document.getElementById('scrubber-clock').textContent = hhmm;
    let phase = '蓝调星幕';
    if (state.blackout) phase = '观星全灭 · 零光害';
    else if (state.minutes < 1035) phase = '午后晴光';
    else if (state.minutes < 1090) phase = '金秋暮色';
    else if (state.minutes < 1165) phase = '蓝调星幕';
    else phase = '游览微光';

    document.getElementById('scrubber-phase').textContent = state.blackout ? '零光污染' : phase;
    document.getElementById('vr-phase-pill').textContent = phase;

    const boBtn = document.getElementById('btn-blackout');
    boBtn.classList.toggle('is-blackout', state.blackout);
    boBtn.setAttribute('aria-checked', String(state.blackout));
    document.getElementById('bo-btn-label').textContent = state.blackout ? '已全灭' : '一键全灭';

    document.querySelectorAll('.mark-btn').forEach((b) => {
      const m = Number(b.dataset.min);
      const isClose = !state.blackout && (
        (m === 960 && state.minutes < 1040) ||
        (m === 1115 && state.minutes >= 1040 && state.minutes <= 1180) ||
        (m === 1260 && state.minutes > 1180)
      );
      b.classList.toggle('active', isClose);
    });
  }

  // ==================== CACHED SKY TRIG & OVERLAY GEOMETRY (ZERO 60FPS LAYOUT THRASHING) ====================
  let cachedSkyKey = '';
  let cachedSkyStars = [];
  let cachedSkyConsts = [];
  let overlayW = 390, overlayH = 844, overlayDpr = 2, overlayNeedsResize = true;
  let lastCompassText = '';
  let compassEl = null;

  function ensureSkyCache() {
    const key = `${state.demoDate}_${state.minutes}`;
    if (cachedSkyKey === key) return;
    cachedSkyKey = key;
    const dt = getActiveDate();
    cachedSkyStars = SE.sky(dt).filter((s) => s.alt > 14);
    cachedSkyConsts = SE.constellations.map((c) =>
      c.pts.map(([ra, dec]) => SE.toHorizontal(ra, dec, dt))
    );
  }

  function invalidateOverlaySize() {
    overlayNeedsResize = true;
  }

  // ==================== 3D SPHERICAL OVERLAY (REAL 40.88°N STARS + HOTSPOTS + METEORS) ====================
  function drawVROverlay(nowSec) {
    const cvs = document.getElementById('vr-overlay-canvas');
    if (!cvs || !vr) return;
    if (overlayNeedsResize) {
      overlayDpr = Math.min(window.devicePixelRatio || 1, 2);
      overlayW = vr.viewW || cvs.clientWidth || 390;
      overlayH = vr.viewH || cvs.clientHeight || 844;
      const cw = Math.round(overlayW * overlayDpr);
      const ch = Math.round(overlayH * overlayDpr);
      if (cvs.width !== cw || cvs.height !== ch) { cvs.width = cw; cvs.height = ch; }
      overlayNeedsResize = false;
    }

    const ctx = cvs.getContext('2d');
    ctx.setTransform(overlayDpr, 0, 0, overlayDpr, 0, 0);
    ctx.clearRect(0, 0, overlayW, overlayH);

    const basis = vr.getCameraBasis();
    const isNV = state.nightVision;
    const skyVisibility = SE.clamp(state.curWNight * 1.15 + state.curWBlue * 0.52, 0, 1);
    vrHitTargets = [];
    ensureSkyCache();

    // Update top azimuth compass text ONLY when integer degree changes (zero 60fps DOM churn)
    const compassAz = Math.round(SE.wrap(vr.yaw));
    const compassPitch = Math.round(vr.pitch);
    const compassTxt = `${SE.direction(compassAz)} ${compassAz}° · 仰角 ${compassPitch >= 0 ? '+' : ''}${compassPitch}°`;
    if (compassTxt !== lastCompassText) {
      lastCompassText = compassTxt;
      if (!compassEl) compassEl = document.getElementById('compass-readout');
      if (compassEl) compassEl.textContent = compassTxt;
    }

    // 1. Real 40.88°N Constellation Lines projected onto 3D VR Sky Dome!
    if (skyVisibility > 0.18) {
      ctx.save();
      ctx.strokeStyle = isNV
        ? `rgba(236, 134, 96, ${0.26 * skyVisibility})`
        : `rgba(232, 190, 116, ${0.24 * skyVisibility})`;
      ctx.lineWidth = 1.05;
      cachedSkyConsts.forEach((pts) => {
        ctx.beginPath();
        let open = false;
        pts.forEach((h) => {
          if (h.alt > 12) {
            const p = vr.project(h.az, h.alt, basis);
            if (p && p.inView) {
              if (!open) { ctx.moveTo(p.x, p.y); open = true; }
              else ctx.lineTo(p.x, p.y);
            } else open = false;
          } else open = false;
        });
        ctx.stroke();
      });
      ctx.restore();

      // 2. Real Bright Stars projected in 3D Sky!
      const placedLabels = [];
      const maxLabelY = state.agentOpen ? overlayH * 0.54 : overlayH - 155;
      const targetLockNdcY = state.agentOpen ? 0.30 : 0.06;
      const nowMs = nowSec * 1000;

      cachedSkyStars.forEach((s) => {
        const p = vr.project(s.az, s.alt, basis);
        if (!p || !p.inView) return;
        const isSel = s.id === state.selectedStarId;
        const isBright = s.mag < 0.9 || s.id === 'polaris' || isSel;
        const pulse = 0.88 + 0.14 * Math.sin(nowSec * 2.5 + s.ra);
        const rGlow = (isSel ? 17 : isBright ? 11 : 6) * pulse;

        const g = ctx.createRadialGradient(p.x, p.y, 0.5, p.x, p.y, rGlow);
        g.addColorStop(0, isNV ? `rgba(255,200,170,${0.95 * skyVisibility})` : `rgba(255,248,228,${0.96 * skyVisibility})`);
        g.addColorStop(0.42, isNV ? `rgba(220,96,68,${0.42 * skyVisibility})` : `rgba(232,190,116,${0.42 * skyVisibility})`);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(p.x, p.y, rGlow, 0, Math.PI * 2); ctx.fill();

        // Restrained champagne-gold optical lock-on starburst when a targeted star arrives near viewport center
        if (starLock.starId === s.id && skyVisibility > 0.18) {
          const distCenter = Math.hypot(p.ndcX, p.ndcY - targetLockNdcY);
          if (!starLock.lockedMs && distCenter < 0.34 && (nowMs - starLock.triggeredMs) > 180) {
            starLock.lockedMs = nowMs;
          }
          if (starLock.lockedMs) {
            const elapsed = (nowMs - starLock.lockedMs) / 1000;
            if (elapsed >= 0 && elapsed < 3.6) {
              const fade = elapsed < 0.25 ? elapsed / 0.25 : Math.max(0, 1 - (elapsed - 0.5) / 3.1);
              const burstAlpha = fade * skyVisibility;
              const ringR = 11 + Math.min(1, elapsed / 1.15) * 28;
              const rayLen = 14 + 10 * Math.sin(Math.min(1, elapsed * 1.4) * Math.PI * 0.5);

              ctx.save();
              ctx.strokeStyle = isNV
                ? `rgba(245, 166, 126, ${(0.72 * burstAlpha).toFixed(3)})`
                : `rgba(248, 223, 165, ${(0.78 * burstAlpha).toFixed(3)})`;
              ctx.lineWidth = 1.15;
              ctx.beginPath(); ctx.arc(p.x, p.y, ringR, 0, Math.PI * 2); ctx.stroke();

              // Secondary fine inner reticle ring
              ctx.strokeStyle = isNV
                ? `rgba(255, 204, 178, ${(0.55 * burstAlpha).toFixed(3)})`
                : `rgba(255, 245, 214, ${(0.62 * burstAlpha).toFixed(3)})`;
              ctx.lineWidth = 0.9;
              ctx.beginPath(); ctx.arc(p.x, p.y, 14 + 2.2 * Math.sin(elapsed * 4.5), 0, Math.PI * 2); ctx.stroke();

              // 4-point restrained champagne-gold optical diffraction spikes
              const rayGradH = ctx.createLinearGradient(p.x - rayLen, p.y, p.x + rayLen, p.y);
              rayGradH.addColorStop(0, 'rgba(248,223,165,0)');
              rayGradH.addColorStop(0.5, isNV ? `rgba(255,204,178,${(0.9 * burstAlpha).toFixed(3)})` : `rgba(255,248,225,${(0.92 * burstAlpha).toFixed(3)})`);
              rayGradH.addColorStop(1, 'rgba(248,223,165,0)');
              ctx.strokeStyle = rayGradH;
              ctx.lineWidth = 1.3;
              ctx.beginPath(); ctx.moveTo(p.x - rayLen, p.y); ctx.lineTo(p.x + rayLen, p.y); ctx.stroke();

              const rayGradV = ctx.createLinearGradient(p.x, p.y - rayLen, p.x, p.y + rayLen);
              rayGradV.addColorStop(0, 'rgba(248,223,165,0)');
              rayGradV.addColorStop(0.5, isNV ? `rgba(255,204,178,${(0.9 * burstAlpha).toFixed(3)})` : `rgba(255,248,225,${(0.92 * burstAlpha).toFixed(3)})`);
              rayGradV.addColorStop(1, 'rgba(248,223,165,0)');
              ctx.strokeStyle = rayGradV;
              ctx.beginPath(); ctx.moveTo(p.x, p.y - rayLen); ctx.lineTo(p.x, p.y + rayLen); ctx.stroke();
              ctx.restore();
            }
          }
        }

        if (isBright) {
          vrHitTargets.push({ type: 'star', data: s, x: p.x, y: p.y, r: 28 });

          ctx.strokeStyle = isNV
            ? `rgba(245,166,126,${(isSel ? 0.92 : 0.55) * skyVisibility})`
            : `rgba(248,223,165,${(isSel ? 0.94 : 0.52) * skyVisibility})`;
          ctx.lineWidth = isSel ? 1.35 : 0.95;
          ctx.beginPath(); ctx.arc(p.x, p.y, isSel ? 9.5 : 6.2, 0, Math.PI * 2); ctx.stroke();

          ctx.font = `${isSel ? 600 : 500} 10.5px "PingFang SC", sans-serif`;
          const tw = ctx.measureText(s.name).width;
          let lx = p.x + 12, ly = p.y + 3.5;
          if (lx + tw > overlayW - 14) lx = p.x - tw - 12;
          const collides = placedLabels.some((b) => lx < b.x + b.w + 8 && lx + tw + 8 > b.x && Math.abs(ly - b.y) < 16);
          if (!collides && p.y > 102 && p.y < maxLabelY) {
            placedLabels.push({ x: lx, y: ly, w: tw });
            ctx.save();
            ctx.shadowColor = 'rgba(0,0,0,0.92)';
            ctx.shadowBlur = 5;
            ctx.fillStyle = isNV
              ? `rgba(255,212,190,${0.94 * skyVisibility})`
              : `rgba(250,242,224,${0.94 * skyVisibility})`;
            ctx.fillText(s.name, lx, ly);
            ctx.restore();
          }
        }
      });

      // 3. Poetic Subtle Shooting Stars in Night / Blackout Sky
      if (state.curWNight > 0.35 && state.meteors.length < 1 && Math.random() < 0.008) {
        state.meteors.push({
          yaw: vr.yaw + (Math.random() - 0.5) * 60,
          pitch: 26 + Math.random() * 34,
          dyaw: (Math.random() < 0.5 ? 1 : -1) * (16 + Math.random() * 14),
          dpitch: -(10 + Math.random() * 10),
          born: nowSec,
          life: 1.05
        });
      }
      state.meteors = state.meteors.filter((m) => nowSec - m.born < m.life);
      state.meteors.forEach((m) => {
        const t = (nowSec - m.born) / m.life;
        const head = vr.project(m.yaw + m.dyaw * t, m.pitch + m.dpitch * t, basis);
        const tailT = Math.max(0, t - 0.24);
        const tail = vr.project(m.yaw + m.dyaw * tailT, m.pitch + m.dpitch * tailT, basis);
        if (head && tail && head.inView) {
          const alpha = Math.sin(t * Math.PI) * 0.85 * skyVisibility;
          const grad = ctx.createLinearGradient(tail.x, tail.y, head.x, head.y);
          grad.addColorStop(0, 'rgba(255,255,255,0)');
          grad.addColorStop(1, isNV ? `rgba(255,190,160,${alpha})` : `rgba(255,248,225,${alpha})`);
          ctx.strokeStyle = grad;
          ctx.lineWidth = 1.6;
          ctx.beginPath(); ctx.moveTo(tail.x, tail.y); ctx.lineTo(head.x, head.y); ctx.stroke();
        }
      });
    }

    // 4. Subtle Architectural Spatial Hotspots + Focused Landmark Champagne-Gold Reticle (HUD Safe-Zone Aware!)
    const hasLockedLandmark = Boolean(landmarkLock.id && (nowSec * 1000 - landmarkLock.triggeredMs) < 12000);
    const pinAlpha = (state.blackout && state.agentOpen && !hasLockedLandmark) ? 0 : (state.blackout ? 0.24 : 0.90);
    const pinMaxY = state.agentOpen
      ? overlayH * 0.54
      : (!state.interacted ? overlayH - 226 : overlayH - 158);
    let nearestLandmark = null;
    let nearestDist = Infinity;
    const projectedLandmarks = [];
    const nowMsLm = nowSec * 1000;

    if (pinAlpha > 0.01 || hasLockedLandmark) LANDMARKS.forEach((lm, idx) => {
      const isFocusedLm = hasLockedLandmark && landmarkLock.id === lm.id;
      const p = vr.project(lm.yaw, lm.pitch, basis);
      if (!p || !p.inView || p.y < 105 || p.y > pinMaxY) return;
      if (!isFocusedLm && pinAlpha <= 0.01) return;
      // Keep bottom-right floating 问小星 orb zone completely unobstructed
      if (!state.agentOpen && p.x > overlayW - 76 && p.y > overlayH - 290) return;
      vrHitTargets.push({ type: 'landmark', data: lm, x: p.x, y: p.y, r: 30 });
      const centerDist = Math.hypot(p.ndcX, p.ndcY);
      projectedLandmarks.push({ lm, p, idx, centerDist, isFocusedLm });
      if (centerDist < nearestDist) { nearestDist = centerDist; nearestLandmark = lm.id; }
    });

    projectedLandmarks.forEach(({ lm, p, idx, centerDist, isFocusedLm }) => {
      const effectiveAlpha = isFocusedLm ? 0.96 : pinAlpha;
      const ringPulse = (isFocusedLm ? 13 : 10) + 4.5 * (0.5 + 0.5 * Math.sin(nowSec * 2.2 + idx * 1.4));
      ctx.save();

      // Restrained champagne-gold architectural lock-on halo when Xiaoxing focuses a landmark!
      if (isFocusedLm) {
        if (!landmarkLock.lockedMs && centerDist < 0.45 && (nowMsLm - landmarkLock.triggeredMs) > 160) {
          landmarkLock.lockedMs = nowMsLm;
        }
        const elapsed = landmarkLock.lockedMs ? (nowMsLm - landmarkLock.lockedMs) / 1000 : 0.2;
        const fade = elapsed < 0.25 ? elapsed / 0.25 : Math.max(0.28, 1 - (elapsed - 0.8) / 8.5);
        const haloR = 20 + Math.min(1, elapsed / 1.1) * 16;
        ctx.strokeStyle = isNV
          ? `rgba(245,166,126,${(0.75 * fade).toFixed(3)})`
          : `rgba(248,223,165,${(0.82 * fade).toFixed(3)})`;
        ctx.lineWidth = 1.25;
        ctx.beginPath(); ctx.arc(p.x, p.y, haloR, 0, Math.PI * 2); ctx.stroke();

        // Subtle 4-direction architectural framing ticks
        const tk = haloR + 6;
        const tLen = 6;
        ctx.lineWidth = 1.15;
        ctx.beginPath();
        ctx.moveTo(p.x - tk, p.y); ctx.lineTo(p.x - tk + tLen, p.y);
        ctx.moveTo(p.x + tk, p.y); ctx.lineTo(p.x + tk - tLen, p.y);
        ctx.moveTo(p.x, p.y - tk); ctx.lineTo(p.x, p.y - tk + tLen);
        ctx.moveTo(p.x, p.y + tk); ctx.lineTo(p.x, p.y + tk - tLen);
        ctx.stroke();
      }

      ctx.strokeStyle = isNV ? `rgba(245,166,126,${0.48 * effectiveAlpha})` : `rgba(248,223,165,${0.54 * effectiveAlpha})`;
      ctx.lineWidth = 1.1;
      ctx.beginPath(); ctx.arc(p.x, p.y, ringPulse, 0, Math.PI * 2); ctx.stroke();

      ctx.fillStyle = isNV ? `rgba(22,6,8,${0.7 * effectiveAlpha})` : `rgba(9,14,27,${0.68 * effectiveAlpha})`;
      ctx.beginPath(); ctx.arc(p.x, p.y, 7.5, 0, Math.PI * 2); ctx.fill();

      ctx.strokeStyle = isNV ? `rgba(245,166,126,${0.92 * effectiveAlpha})` : `rgba(248,223,165,${0.96 * effectiveAlpha})`;
      ctx.lineWidth = 1.25;
      ctx.stroke();

      ctx.fillStyle = isNV ? `rgba(255,210,188,${effectiveAlpha})` : `rgba(255,245,216,${effectiveAlpha})`;
      ctx.beginPath(); ctx.arc(p.x, p.y, 2.6, 0, Math.PI * 2); ctx.fill();

      if (isFocusedLm || (!state.blackout && lm.id === nearestLandmark && centerDist < 0.72)) {
        const tagAlpha = isFocusedLm ? 0.96 : SE.clamp(1 - (centerDist - 0.35) / 0.37, 0.25, 0.94);
        const label = `${lm.title} ›`;
        ctx.font = '500 10.5px "PingFang SC", sans-serif';
        const tw = ctx.measureText(label).width;
        const padX = 9, boxH = 22, boxW = tw + padX * 2;
        let bx = p.x + (isFocusedLm ? 22 : 15);
        if (bx + boxW > overlayW - 12) bx = p.x - boxW - (isFocusedLm ? 22 : 15);
        const by = p.y - boxH / 2;

        ctx.globalAlpha = tagAlpha;
        ctx.fillStyle = isNV ? 'rgba(22, 6, 8, 0.78)' : 'rgba(9, 14, 27, 0.76)';
        roundRect(ctx, bx, by, boxW, boxH, 11);
        ctx.fill();
        ctx.strokeStyle = isNV ? 'rgba(245, 166, 126, 0.55)' : 'rgba(232, 190, 116, 0.58)';
        ctx.lineWidth = 1;
        ctx.stroke();

        ctx.fillStyle = isNV ? '#ffd0bc' : '#f8dfa5';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, bx + padX, by + boxH / 2 + 0.5);
      }
      ctx.restore();
    });
  }

  function recordRecentLandmark(lm) {
    if (!lm) return;
    state.recentLandmark = {
      id: lm.id,
      alias: LANDMARK_TO_ALIAS[lm.id] || lm.id,
      title: lm.title,
      kicker: lm.kicker || '',
      ts: Date.now()
    };
    saveAgentContext();
  }

  // ==================== CONTEXTUAL FOCUS CARD ====================
  function showStarFocus(star) {
    dismissOrbNudge();
    state.selectedStarId = star.id;
    const card = document.getElementById('focus-card');
    document.getElementById('focus-kicker').textContent = `${star.constName} · 距地球约 ${star.ly} 光年 · 视星等 ${star.mag.toFixed(2)}`;
    document.getElementById('focus-title').textContent = `${star.name} ${star.en}`;
    document.getElementById('focus-meta').textContent = `${SE.direction(star.az)} ${star.az.toFixed(1)}° · 仰角 ${star.alt.toFixed(1)}°`;
    document.getElementById('focus-desc').textContent = `${SE.fistCue(star.alt)}。${star.note}`;
    document.getElementById('btn-focus-film').hidden = false;
    const askBtn = document.getElementById('btn-focus-ask');
    if (askBtn) askBtn.hidden = true;
    card.hidden = false;
    const orb = document.getElementById('btn-open-agent');
    if (orb) orb.classList.add('hidden-orb');
  }

  function showLandmarkFocus(lm) {
    dismissOrbNudge();
    recordRecentLandmark(lm);
    const card = document.getElementById('focus-card');
    document.getElementById('focus-kicker').textContent = lm.kicker;
    document.getElementById('focus-title').textContent = lm.title;
    document.getElementById('focus-meta').textContent = lm.meta;
    document.getElementById('focus-desc').textContent = lm.desc;
    document.getElementById('btn-focus-film').hidden = true;
    const askBtn = document.getElementById('btn-focus-ask');
    if (askBtn) askBtn.hidden = false;
    card.hidden = false;
    const orb = document.getElementById('btn-open-agent');
    if (orb) orb.classList.add('hidden-orb');
  }

  function hideFocusCard() {
    document.getElementById('focus-card').hidden = true;
    const orb = document.getElementById('btn-open-agent');
    if (orb) orb.classList.toggle('hidden-orb', state.sheet !== 'vr' || state.agentOpen);
  }

  // ==================== 3D ROTATION-MATRIX GYROSCOPE ENGINE (ZERO GIMBAL LOCK, ZERO COMPASS JITTER) ====================
  const RAD = Math.PI / 180;
  const gyro = {
    rawVec: null,
    smoothVec: null,
    pendingSpikeVec: null,
    lastEventMs: 0,
    lastValidAz: 0,
    curPitch: 0,
    compassHeading: null,
    calibrated: false,
    refAz: 0,
    refPitch: 0,
    baseYaw: HERO_YAW,
    basePitch: HERO_PITCH,
    autoPending: false
  };

  function deviceToLookVec(alphaDeg, betaDeg, gammaDeg) {
    const a = alphaDeg * RAD, b = betaDeg * RAD, g = gammaDeg * RAD;
    const cA = Math.cos(a), sA = Math.sin(a);
    const cB = Math.cos(b), sB = Math.sin(b);
    const cG = Math.cos(g), sG = Math.sin(g);
    const E = -cA * sG - sA * cG * sB;
    const N = -sA * sG + cA * cG * sB;
    const U = -cG * cB;
    const len = Math.hypot(E, N, U) || 1;
    return [E / len, N / len, U / len];
  }

  function recalibrateGyroTo(yawDeg, pitchDeg) {
    gyro.baseYaw = yawDeg;
    gyro.basePitch = pitchDeg;
    gyro.refAz = gyro.lastValidAz;
    gyro.refPitch = SE.clamp(gyro.curPitch, -75, 45);
    state.gyroTouchOffsetYaw = 0;
    state.gyroTouchOffsetPitch = 0;
    gyro.calibrated = Boolean(gyro.smoothVec);
  }

  function updateGyroUI() {
    const btn = document.getElementById('btn-vr-gyro');
    const lbl = document.getElementById('gyro-label');
    if (btn) {
      btn.classList.toggle('active', state.gyroOn);
      btn.setAttribute('aria-pressed', String(state.gyroOn));
    }
    if (lbl) lbl.textContent = state.gyroOn ? '陀螺仪开' : '陀螺仪';
  }

  function stepGyroFilter(dtSec) {
    if (!gyro.rawVec) return;
    const [rE, rN, rU] = gyro.rawVec;
    if (!gyro.smoothVec) {
      gyro.smoothVec = [rE, rN, rU];
      gyro.lastValidAz = Math.atan2(rE, rN) * (180 / Math.PI);
      gyro.curPitch = Math.asin(SE.clamp(rU, -1, 1)) * (180 / Math.PI);
      return;
    }
    const [sE, sN, sU] = gyro.smoothVec;
    const dot = SE.clamp(rE * sE + rN * sN + rU * sU, -1, 1);
    const angDeg = Math.acos(dot) * (180 / Math.PI);
    // Display-locked One-Euro-style adaptive filter: rock-solid anti-tremor when steady, zero lag on real turns
    const rate = angDeg < 0.25 ? 5.5 : angDeg < 3.0 ? 5.5 + ((angDeg - 0.25) / 2.75) * 12.5 : 20.0;
    const k = 1 - Math.exp(-dtSec * rate);
    let nE = sE + (rE - sE) * k;
    let nN = sN + (rN - sN) * k;
    let nU = sU + (rU - sU) * k;
    const len = Math.hypot(nE, nN, nU) || 1;
    nE /= len; nN /= len; nU /= len;
    gyro.smoothVec = [nE, nN, nU];
    gyro.curPitch = Math.asin(SE.clamp(nU, -1, 1)) * (180 / Math.PI);
    // Avoid zenith/nadir azimuth singularity
    if (Math.hypot(nE, nN) > 0.16) {
      gyro.lastValidAz = Math.atan2(nE, nN) * (180 / Math.PI);
    }
  }

  async function toggleGyroscope(forceOn) {
    const wantOn = typeof forceOn === 'boolean' ? forceOn : !state.gyroOn;
    state.autoOrbit = false;
    orbitTour.active = false;
    animTarget = null;
    gyro.autoPending = false;

    if (wantOn) {
      if (typeof DeviceOrientationEvent === 'undefined') {
        toast('当前设备不支持陀螺仪，可直接划屏 360° 环顾');
        return false;
      }
      if (typeof DeviceOrientationEvent.requestPermission === 'function') {
        try {
          const perm = await DeviceOrientationEvent.requestPermission();
          if (perm !== 'granted') {
            toast('未授予陀螺仪权限，可继续手指划屏环顾');
            return false;
          }
        } catch (_) {
          toast('请轻点右上角「陀螺仪」授权，或直接划屏环顾');
          return false;
        }
      }
      state.gyroOn = true;
      gyro.calibrated = false;
      recalibrateGyroTo(state.yaw, state.pitch);
      updateGyroUI();
      dismissHint();
      toast('360° 陀螺仪已开启 · 转动手机环顾（右上可随时关闭）');
      return true;
    } else {
      state.gyroOn = false;
      gyro.calibrated = false;
      updateGyroUI();
      toast('已关闭陀螺仪 · 切回手指 360° 划屏');
      return false;
    }
  }

  // ==================== VR CAMERA INTERACTION (TOUCH DRAG + PINCH ZOOM + GYRO + HIT TEST) ====================
  function bindVRInteractions() {
    const cvs = document.getElementById('vr-canvas');
    let dragging = false;
    let moved = false;
    let lastX = 0, lastY = 0;
    let pinchDist = 0;

    const getPt = (ev) => (ev.touches ? ev.touches[0] : ev);

    const onStart = (ev) => {
      if (state.sheet !== 'vr') return;
      dismissHint();
      cancelCinematicTour();
      state.autoOrbit = false;
      animTarget = null;
      if (ev.touches && ev.touches.length === 2) {
        pinchDist = Math.hypot(
          ev.touches[0].clientX - ev.touches[1].clientX,
          ev.touches[0].clientY - ev.touches[1].clientY
        );
        return;
      }
      dragging = true;
      moved = false;
      state.velYaw = 0;
      state.velPitch = 0;
      const pt = getPt(ev);
      lastX = pt.clientX;
      lastY = pt.clientY;
    };

    const onMove = (ev) => {
      if (state.sheet !== 'vr') return;
      if (ev.touches && ev.touches.length === 2 && pinchDist > 0) {
        const d = Math.hypot(
          ev.touches[0].clientX - ev.touches[1].clientX,
          ev.touches[0].clientY - ev.touches[1].clientY
        );
        state.fov = SE.clamp(state.fov - (d - pinchDist) * 0.14, 58, 116);
        pinchDist = d;
        return;
      }
      if (!dragging) return;
      const pt = getPt(ev);
      const dx = pt.clientX - lastX;
      const dy = pt.clientY - lastY;
      if (Math.hypot(dx, dy) > 3) moved = true;
      const sens = state.fov / 340;
      const dYaw = -dx * sens;
      const dPitch = dy * sens * 0.85;
      if (state.gyroOn && gyro.calibrated) {
        // Touch drag seamlessly adds offset on top of live Gyroscope without fighting!
        state.gyroTouchOffsetYaw += dYaw;
        state.gyroTouchOffsetPitch = SE.clamp(state.gyroTouchOffsetPitch + dPitch, -45, 45);
      } else {
        state.yaw += dYaw;
        state.pitch = SE.clamp(state.pitch + dPitch, -52, 78);
      }
      state.velYaw = dYaw;
      state.velPitch = dPitch;
      lastX = pt.clientX;
      lastY = pt.clientY;
    };

    const onEnd = (ev) => {
      pinchDist = 0;
      if (!dragging) return;
      dragging = false;
      if (!moved) {
        const rect = cvs.getBoundingClientRect();
        const pt = ev.changedTouches ? ev.changedTouches[0] : ev;
        const cx = pt.clientX - rect.left;
        const cy = pt.clientY - rect.top;
        let hit = null, bestD = 36;
        vrHitTargets.forEach((t) => {
          const d = Math.hypot(t.x - cx, t.y - cy);
          if (d < bestD) { bestD = d; hit = t; }
        });
        if (hit) {
          if (hit.type === 'star') showStarFocus(hit.data);
          else showLandmarkFocus(hit.data);
        } else {
          hideFocusCard();
        }
      }
    };

    cvs.addEventListener('mousedown', onStart);
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onEnd);
    cvs.addEventListener('touchstart', onStart, { passive: true });
    cvs.addEventListener('touchmove', onMove, { passive: true });
    cvs.addEventListener('touchend', onEnd);
    cvs.addEventListener('wheel', (e) => {
      if (state.sheet !== 'vr') return;
      e.preventDefault();
      cancelCinematicTour();
      state.fov = SE.clamp(state.fov + e.deltaY * 0.04, 58, 116);
    }, { passive: false });

    // Single unified pure-IMU orientation listener (zero duplicate listeners, spike-guarded, filtered at display refresh rate)
    window.addEventListener('deviceorientation', (ev) => {
      if (ev.alpha == null || ev.beta == null || ev.gamma == null) return;
      if (ev.alpha === 0 && ev.beta === 0 && ev.gamma === 0) return;

      const heading = ev.webkitCompassHeading ?? (360 - ev.alpha);
      if (heading != null && !Number.isNaN(heading)) gyro.compassHeading = SE.wrap(heading);

      const now = performance.now();
      const [E, N, U] = deviceToLookVec(ev.alpha, ev.beta, ev.gamma);

      // Single-sample spike rejection (>52° instantaneous jump within 85ms requires a confirming second frame)
      if (gyro.rawVec && (now - gyro.lastEventMs) < 85) {
        const dot = E * gyro.rawVec[0] + N * gyro.rawVec[1] + U * gyro.rawVec[2];
        if (dot < 0.615) {
          if (!gyro.pendingSpikeVec) {
            gyro.pendingSpikeVec = [E, N, U];
            return;
          }
        }
      }
      gyro.pendingSpikeVec = null;
      gyro.rawVec = [E, N, U];
      gyro.lastEventMs = now;
      state.gyroHasData = true;

      if (!gyro.smoothVec) {
        gyro.smoothVec = [E, N, U];
        gyro.lastValidAz = Math.atan2(E, N) * (180 / Math.PI);
        gyro.curPitch = Math.asin(SE.clamp(U, -1, 1)) * (180 / Math.PI);
      }

      // Auto-activate gyroscope cleanly on Android & already-permitted mobile sessions
      if (gyro.autoPending && !state.gyroOn) {
        gyro.autoPending = false;
        state.gyroOn = true;
        state.autoOrbit = false;
        recalibrateGyroTo(state.yaw, state.pitch);
        updateGyroUI();
        const hintBtn = document.getElementById('vr-hint');
        const hintTxt = document.getElementById('vr-hint-text');
        const hintSub = document.getElementById('vr-hint-sub');
        if (hintBtn) hintBtn.classList.add('is-passive');
        if (hintTxt) hintTxt.textContent = '360° 陀螺仪已自动开启 · 举起手机环顾';
        if (hintSub) hintSub.textContent = '也可同时划屏 · 点右上角「陀螺仪开」随时可关';
        setTimeout(() => dismissHint(true), 4500);
      } else if (state.gyroOn && !gyro.calibrated) {
        recalibrateGyroTo(state.yaw, state.pitch);
      }
    });

    document.getElementById('btn-vr-gyro').addEventListener('click', () => toggleGyroscope());
    document.getElementById('vr-hint').addEventListener('click', () => {
      if (!state.gyroOn && typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {
        toggleGyroscope(true);
      } else {
        dismissHint();
      }
    });
  }

  // ==================== MAIN 60FPS RENDER LOOP ====================
  let animTarget = null;
  function flyTo(yaw, pitch, fov, opts = {}) {
    state.autoOrbit = false;
    orbitTour.active = false;
    animTarget = {
      yaw,
      pitch,
      fov: fov || HERO_FOV,
      slow: Boolean(opts.slow),
      cinematic: Boolean(opts.cinematic),
      resumeOrbit: Boolean(opts.resumeOrbit),
      entrance: Boolean(opts.entrance),
      lockStarId: opts.lockStarId || '',
      lockLandmarkId: opts.lockLandmarkId || ''
    };
    if (opts.lockStarId) {
      starLock.starId = opts.lockStarId;
      starLock.triggeredMs = performance.now();
      starLock.lockedMs = 0;
      landmarkLock.id = '';
    } else if (opts.lockLandmarkId) {
      landmarkLock.id = opts.lockLandmarkId;
      landmarkLock.triggeredMs = performance.now();
      landmarkLock.lockedMs = 0;
      starLock.starId = '';
    }
  }

  function startRenderLoop() {
    let lastTs = null;
    let frameCount = 0;
    const tick = (nowMs) => {
      if (lastTs === null) lastTs = nowMs;
      const dtSec = SE.clamp((nowMs - lastTs) / 1000, 0.001, 0.05);
      lastTs = nowMs;
      const nowSec = nowMs / 1000;
      frameCount++;

      // When a bottom sheet covers most of the VR view, render VR background every 3rd frame (20fps) to keep 60fps silky in sheets
      if (state.sheet !== 'vr') {
        if (state.sheet === 'dome' && state.compassOn && gyro.compassHeading != null) {
          const dRot = SE.angleDelta(gyro.compassHeading, state.domeRotation);
          if (Math.abs(dRot) > 0.25) {
            state.domeRotation = SE.wrap(state.domeRotation + dRot * (1 - Math.exp(-dtSec * 12)));
            renderDomeView();
          }
        }
        if (frameCount % 3 !== 0) {
          requestAnimationFrame(tick);
          return;
        }
      }

      // Step 3D gyroscope filter locked to display refresh rate (60/120Hz)
      if (gyro.rawVec) stepGyroFilter(dtSec);

      // Asymmetric dark-adaptation lighting curve: lamps dim crisply, Milky Way blooms smoothly
      const tw = computeTargetWeights();
      const kDay   = 1 - Math.exp(-dtSec * 6.5);
      const kBlue  = 1 - Math.exp(-dtSec * (tw.blue < state.curWBlue ? 9.2 : 5.6));
      const kNight = 1 - Math.exp(-dtSec * (tw.night > state.curWNight ? 4.4 : 7.5));
      const kNV    = 1 - Math.exp(-dtSec * 7.2);
      state.curWDay   += (tw.day - state.curWDay) * kDay;
      state.curWBlue  += (tw.blue - state.curWBlue) * kBlue;
      state.curWNight += (tw.night - state.curWNight) * kNight;
      state.curNV     += ((state.nightVision ? 1 : 0) - state.curNV) * kNV;

      // Camera kinematics: fly-to OR 3D-matrix Gyroscope (+ seamless touch offset) OR auto-orbit OR inertia coast
      if (animTarget && animTarget.entrance && state.gyroOn && gyro.calibrated) {
        const userMoved = Math.hypot(SE.angleDelta(gyro.lastValidAz, gyro.refAz), gyro.curPitch - gyro.refPitch);
        if (userMoved > 2.5) {
          animTarget = null;
          recalibrateGyroTo(state.yaw, state.pitch);
        }
      }
      if (animTarget) {
        const speed = animTarget.cinematic ? 3.8 : animTarget.slow ? 4.2 : 6.8;
        const f = 1 - Math.exp(-dtSec * speed);
        const dy = SE.angleDelta(animTarget.yaw, state.yaw);
        const dp = animTarget.pitch - state.pitch;
        const df = animTarget.fov - state.fov;
        state.yaw += dy * f;
        state.pitch += dp * f;
        state.fov += df * f;
        if (Math.abs(dy) < 0.16 && Math.abs(dp) < 0.16 && Math.abs(df) < 0.16) {
          const resume = Boolean(animTarget.resumeOrbit);
          const lockId = animTarget.lockStarId;
          const lockLm = animTarget.lockLandmarkId;
          animTarget = null;
          if (lockId && starLock.starId === lockId && !starLock.lockedMs) {
            starLock.lockedMs = nowMs;
          }
          if (lockLm && landmarkLock.id === lockLm && !landmarkLock.lockedMs) {
            landmarkLock.lockedMs = nowMs;
          }
          if (state.gyroOn) recalibrateGyroTo(state.yaw, state.pitch);
          else if (resume && !state.interacted) state.autoOrbit = true;
        }
      } else if (orbitTour.active && state.sheet === 'vr') {
        // Silky 60fps 360° cinematic panoramic tour (user touch or gyro immediately takes over!)
        const elapsed = nowMs - orbitTour.startMs;
        if (state.gyroOn && gyro.calibrated) {
          const userMoved = Math.hypot(SE.angleDelta(gyro.lastValidAz, gyro.refAz), gyro.curPitch - gyro.refPitch);
          if (userMoved > 3.0) {
            orbitTour.active = false;
            hideDirectorPill();
            recalibrateGyroTo(state.yaw, state.pitch);
          }
        }
        if (orbitTour.active) {
          if (elapsed >= orbitTour.durationMs) {
            orbitTour.active = false;
            hideDirectorPill();
            if (state.gyroOn) recalibrateGyroTo(state.yaw, state.pitch);
          } else {
            const prog = elapsed / orbitTour.durationMs;
            // Smooth ease-in first 12%, cruise silky, ease-out last 15%
            const ramp = prog < 0.12 ? prog / 0.12 : prog > 0.85 ? (1 - prog) / 0.15 : 1;
            const eased = Math.sin(SE.clamp(ramp, 0, 1) * Math.PI * 0.5);
            state.yaw += orbitTour.speedDegPerSec * eased * dtSec;
            const pf = 1 - Math.exp(-dtSec * 2.8);
            state.pitch += (orbitTour.targetPitch - state.pitch) * pf;
            state.fov += (orbitTour.targetFov - state.fov) * pf;
          }
        }
      } else if (state.gyroOn && gyro.calibrated) {
        // Silky inertia on touch offset even while Gyroscope is live
        if (Math.abs(state.velYaw) > 0.015 || Math.abs(state.velPitch) > 0.015) {
          state.gyroTouchOffsetYaw += SE.clamp(state.velYaw, -5, 5);
          state.gyroTouchOffsetPitch = SE.clamp(state.gyroTouchOffsetPitch + SE.clamp(state.velPitch, -3.5, 3.5), -45, 45);
          state.velYaw *= 0.92;
          state.velPitch *= 0.90;
        }
        const deltaAz = SE.angleDelta(gyro.lastValidAz, gyro.refAz);
        const targetYaw = gyro.baseYaw + deltaAz + state.gyroTouchOffsetYaw;
        const targetPitch = SE.clamp(gyro.basePitch + (gyro.curPitch - gyro.refPitch) * 1.15 + state.gyroTouchOffsetPitch, -52, 78);
        const gf = 1 - Math.exp(-dtSec * 24);
        state.yaw += SE.angleDelta(targetYaw, state.yaw) * gf;
        state.pitch += (targetPitch - state.pitch) * gf;
      } else if (state.autoOrbit && state.sheet === 'vr') {
        state.yaw += dtSec * 1.85;
      } else if (Math.abs(state.velYaw) > 0.015 || Math.abs(state.velPitch) > 0.015) {
        state.velYaw = SE.clamp(state.velYaw, -6.5, 6.5);
        state.velPitch = SE.clamp(state.velPitch, -4.5, 4.5);
        state.yaw += state.velYaw;
        state.pitch = SE.clamp(state.pitch + state.velPitch, -52, 78);
        state.velYaw *= 0.94;
        state.velPitch *= 0.91;
      }

      state.pitch = SE.clamp(state.pitch, -52, 78);
      state.fov = SE.clamp(state.fov, 58, 116);

      if (vr) {
        vr.yaw = state.yaw;
        vr.pitch = state.pitch;
        vr.fov = state.fov;
        vr.wDay = state.curWDay;
        vr.wBlue = state.curWBlue;
        vr.wNight = state.curWNight;
        vr.nightVision = state.curNV;
        vr.render(nowSec);
        drawVROverlay(nowSec);
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  // ==================== SHEET 1: 40.88° INERTIA POLAR DOME ====================
  function drawSkyDome(canvasId, date, rotationDeg, selectedId, interactive) {
    const cvs = document.getElementById(canvasId);
    if (!cvs) return;
    const ctx = cvs.getContext('2d');
    const W = cvs.width, H = cvs.height, cx = W / 2, cy = H / 2;
    const scale = W / 660;
    const R = W * 0.398;
    const isNV = state.nightVision;

    ctx.clearRect(0, 0, W, H);
    const bg = ctx.createRadialGradient(cx, cy * 0.92, R * 0.06, cx, cy, R * 1.15);
    if (isNV) { bg.addColorStop(0, '#22090c'); bg.addColorStop(0.65, '#120406'); bg.addColorStop(1, '#060203'); }
    else      { bg.addColorStop(0, '#142449'); bg.addColorStop(0.6, '#0b142a'); bg.addColorStop(1, '#050914'); }
    ctx.fillStyle = bg;
    ctx.beginPath(); ctx.arc(cx, cy, R * 1.15, 0, Math.PI * 2); ctx.fill();

    const project = (az, alt) => {
      const r = ((90 - SE.clamp(alt, 0, 90)) / 90) * R;
      const th = (az - rotationDeg - 90) * (Math.PI / 180);
      return [cx + Math.cos(th) * r, cy + Math.sin(th) * r];
    };

    ctx.save();
    ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.clip();

    const mwPts = SE.milkyWayEquatorial
      .map(([ra, dec]) => SE.toHorizontal(ra, dec, date))
      .filter((p) => p.alt > -5)
      .map((p) => project(p.az, Math.max(0, p.alt)));
    if (mwPts.length > 3) {
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      for (let pass = 0; pass < 2; pass++) {
        ctx.strokeStyle = isNV
          ? pass === 0 ? 'rgba(185,72,52,0.12)' : 'rgba(224,130,96,0.08)'
          : pass === 0 ? 'rgba(148,186,255,0.14)' : 'rgba(232,206,160,0.09)';
        ctx.lineWidth = pass === 0 ? R * 0.24 : R * 0.11;
        ctx.beginPath();
        let started = false;
        for (let i = 0; i < mwPts.length; i++) {
          const [x, y] = mwPts[i];
          if (!started) { ctx.moveTo(x, y); started = true; }
          else {
            const [px, py] = mwPts[i - 1];
            if (Math.hypot(x - px, y - py) < R * 0.65) ctx.lineTo(x, y);
            else ctx.moveTo(x, y);
          }
        }
        ctx.stroke();
      }
    }

    let seed = 4088;
    const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
    for (let i = 0; i < 110; i++) {
      const a = rand() * Math.PI * 2, rad = Math.sqrt(rand()) * R;
      ctx.fillStyle = isNV ? `rgba(224,130,96,${0.14 + rand() * 0.3})` : `rgba(220,232,255,${0.14 + rand() * 0.35})`;
      ctx.beginPath(); ctx.arc(cx + Math.cos(a) * rad, cy + Math.sin(a) * rad, 0.8 + rand() * 0.9, 0, Math.PI * 2); ctx.fill();
    }

    ctx.strokeStyle = isNV ? 'rgba(212,91,67,0.22)' : 'rgba(232,190,116,0.18)';
    ctx.lineWidth = 1.2;
    [1, 2 / 3, 1 / 3].forEach((f, i) => {
      ctx.setLineDash(i === 0 ? [] : [4, 5]);
      ctx.beginPath(); ctx.arc(cx, cy, R * f, 0, Math.PI * 2); ctx.stroke();
    });
    ctx.setLineDash([]);
    for (let a = 0; a < 360; a += 45) {
      const th = (a - rotationDeg - 90) * (Math.PI / 180);
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(th) * (R * 0.12), cy + Math.sin(th) * (R * 0.12));
      ctx.lineTo(cx + Math.cos(th) * R, cy + Math.sin(th) * R);
      ctx.stroke();
    }

    ctx.strokeStyle = isNV ? 'rgba(223,123,84,0.38)' : 'rgba(232,190,116,0.34)';
    ctx.lineWidth = 1.5;
    SE.constellations.forEach((c) => {
      const proj = c.pts.map(([ra, dec]) => SE.toHorizontal(ra, dec, date));
      if (proj.filter((p) => p.alt > 2).length < 2) return;
      ctx.beginPath();
      let open = false;
      proj.forEach((p) => {
        if (p.alt > 0) {
          const [x, y] = project(p.az, p.alt);
          if (!open) { ctx.moveTo(x, y); open = true; } else ctx.lineTo(x, y);
        } else open = false;
      });
      ctx.stroke();
    });

    const allStars = SE.sky(date).filter((s) => s.alt > 2);
    const hitTargets = [];
    allStars.forEach((s) => {
      const [x, y] = project(s.az, s.alt);
      const isSel = s.id === selectedId;
      const coreR = SE.clamp(5.2 - s.mag * 1.15, 2.8, 6.2);
      hitTargets.push({ id: s.id, x, y });

      const halo = ctx.createRadialGradient(x, y, 0.5, x, y, isSel ? 26 : 14);
      halo.addColorStop(0, isNV ? 'rgba(255,190,160,0.95)' : 'rgba(255,248,224,0.98)');
      halo.addColorStop(0.35, isNV ? 'rgba(218,96,68,0.42)' : 'rgba(232,190,116,0.42)');
      halo.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = halo;
      ctx.beginPath(); ctx.arc(x, y, isSel ? 26 : 14, 0, Math.PI * 2); ctx.fill();

      ctx.fillStyle = isNV ? '#ffd9c7' : '#fff8e7';
      ctx.beginPath(); ctx.arc(x, y, coreR, 0, Math.PI * 2); ctx.fill();

      if (isSel) {
        ctx.strokeStyle = isNV ? '#f5a67e' : '#f8dfa5';
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(x, y, 16, 0, Math.PI * 2); ctx.stroke();
      }
      if (isSel || s.mag < 0.8 || s.id === 'polaris') {
        ctx.font = `${isSel ? 700 : 500} ${Math.round((isSel ? 22 : 18) * scale)}px "PingFang SC", sans-serif`;
        ctx.fillStyle = isSel ? (isNV ? '#ffd2be' : '#f8dfa5') : (isNV ? 'rgba(235,165,140,0.84)' : 'rgba(232,238,250,0.84)');
        const alignRight = x > cx + R * 0.22;
        ctx.textAlign = alignRight ? 'right' : 'left';
        ctx.fillText(s.name, alignRight ? x - 22 * scale : x + 22 * scale, y + 6 * scale);
      }
    });
    ctx.restore();

    ctx.strokeStyle = isNV ? 'rgba(223,123,84,0.5)' : 'rgba(232,190,116,0.48)';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.stroke();

    const cardinals = [
      { az: 0, label: '北 N', hi: true }, { az: 90, label: '东 E' },
      { az: 180, label: '南 S' }, { az: 270, label: '西 W' }
    ];
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const labelOffset = Math.round(31 * scale);
    cardinals.forEach((c) => {
      const th = (c.az - rotationDeg - 90) * (Math.PI / 180);
      ctx.font = `${c.hi ? 700 : 600} ${Math.round((c.hi ? 21 : 17) * scale)}px "PingFang SC", sans-serif`;
      ctx.fillStyle = c.hi ? (isNV ? '#f5a67e' : '#f8dfa5') : (isNV ? '#a36757' : '#96a0b5');
      ctx.fillText(c.label, cx + Math.cos(th) * (R + labelOffset), cy + Math.sin(th) * (R + labelOffset));
    });

    if (interactive) cvs._hitTargets = hitTargets;
  }

  function renderDomeView() {
    const dt = getActiveDate();
    const visible = SE.sky(dt).filter((s) => s.alt > 10).sort((a, b) => a.mag - b.mag);
    if (!visible.some((s) => s.id === state.selectedStarId) && visible.length) state.selectedStarId = visible[0].id;
    const sel = visible.find((s) => s.id === state.selectedStarId) || SE.position(SE.stars[3], dt);

    document.getElementById('dome-mode-tag').textContent =
      `40.88°N · ${state.compassOn ? '罗盘跟随' : '手动拖转'} · ${minsToHHMM(state.minutes)}`;

    drawSkyDome('sky-dome-canvas', dt, state.domeRotation, sel.id, true);

    const pills = document.getElementById('dome-star-pills');
    pills.innerHTML = visible.slice(0, 7).map(
      (s) => `<button class="star-pill ${s.id === sel.id ? 'active' : ''}" data-sid="${s.id}"><span>${s.name}</span><small>${s.alt.toFixed(0)}°</small></button>`
    ).join('');
    pills.querySelectorAll('.star-pill').forEach((b) => {
      b.addEventListener('click', () => { state.selectedStarId = b.dataset.sid; renderDomeView(); });
    });

    document.getElementById('tel-name').textContent = sel.name;
    document.getElementById('tel-en').textContent = sel.en;
    document.getElementById('tel-const').textContent = sel.constName;
    document.getElementById('tel-ly').textContent = `距地球约 ${sel.ly} 光年 · 视星等 ${sel.mag.toFixed(2)}`;
    document.getElementById('tel-az').textContent = `${sel.az.toFixed(1)}°`;
    document.getElementById('tel-alt').textContent = `${sel.alt.toFixed(1)}°`;
    document.getElementById('tel-guide').textContent =
      sel.id === 'polaris'
        ? `正北 ${sel.az.toFixed(1)}°，仰角 ${sel.alt.toFixed(1)}°。可直接贴近 791m 观景栏北极星准星一眼锁定。`
        : `面向${SE.direction(sel.az)} ${sel.az.toFixed(1)}°，抬头 ${sel.alt.toFixed(1)}°（${SE.fistCue(sel.alt)}）。${sel.note}。`;
  }

  function bindDomeInteractions() {
    const cvs = document.getElementById('sky-dome-canvas');
    let dragging = false, moved = false, lastAngle = 0, rafId = null;
    const coast = () => {
      if (dragging || Math.abs(state.domeVelocity) < 0.08) { state.domeVelocity = 0; rafId = null; return; }
      state.domeRotation = SE.wrap(state.domeRotation - state.domeVelocity);
      state.domeVelocity *= 0.92;
      if (state.sheet === 'dome') drawSkyDome('sky-dome-canvas', getActiveDate(), state.domeRotation, state.selectedStarId, true);
      rafId = requestAnimationFrame(coast);
    };
    const getAngle = (ev) => {
      const r = cvs.getBoundingClientRect();
      const pt = ev.touches ? ev.touches[0] : ev;
      return Math.atan2(pt.clientY - (r.top + r.height / 2), pt.clientX - (r.left + r.width / 2)) * (180 / Math.PI);
    };
    const start = (ev) => { dragging = true; moved = false; state.domeVelocity = 0; if (rafId) cancelAnimationFrame(rafId); lastAngle = getAngle(ev); };
    const move = (ev) => {
      if (!dragging) return;
      const cur = getAngle(ev), delta = SE.angleDelta(cur, lastAngle);
      if (Math.abs(delta) > 0.6) moved = true;
      state.domeVelocity = delta;
      state.domeRotation = SE.wrap(state.domeRotation - delta);
      lastAngle = cur;
      drawSkyDome('sky-dome-canvas', getActiveDate(), state.domeRotation, state.selectedStarId, true);
    };
    const end = (ev) => {
      if (!dragging) return;
      dragging = false;
      if (!moved && cvs._hitTargets) {
        const r = cvs.getBoundingClientRect(), pt = ev.changedTouches ? ev.changedTouches[0] : ev;
        const cx = ((pt.clientX - r.left) / r.width) * cvs.width, cy = ((pt.clientY - r.top) / r.height) * cvs.height;
        let best = null, bestD = 54;
        cvs._hitTargets.forEach((t) => { const d = Math.hypot(t.x - cx, t.y - cy); if (d < bestD) { bestD = d; best = t; } });
        if (best) { state.selectedStarId = best.id; renderDomeView(); }
      } else if (Math.abs(state.domeVelocity) > 0.3) {
        rafId = requestAnimationFrame(coast);
      }
    };
    cvs.addEventListener('mousedown', start); window.addEventListener('mousemove', move); window.addEventListener('mouseup', end);
    cvs.addEventListener('touchstart', start, { passive: true }); cvs.addEventListener('touchmove', move, { passive: true }); cvs.addEventListener('touchend', end);
  }

  // ==================== SHEET 2: 35MM FILM DARKROOM (DIRECT VR SNAPSHOT + PRESETS + WECHAT SAFE) ====================
  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }
  function wrapChineseText(ctx, text, x, y, maxW, lineH) {
    let line = '', curY = y;
    for (const ch of text) {
      const test = line + ch;
      if (ctx.measureText(test).width > maxW && line) { ctx.fillText(line, x, curY); line = ch; curY += lineH; }
      else line = test;
    }
    if (line) ctx.fillText(line, x, curY);
  }
  function drawStarSeal(ctx, cx, cy, r, fill, innerCut) {
    ctx.save(); ctx.translate(cx, cy); ctx.fillStyle = fill; ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = (i * Math.PI) / 5 - Math.PI / 2, rad = i % 2 === 0 ? r : r * 0.48;
      if (i === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad); else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
    }
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = innerCut; ctx.beginPath();
    ctx.arc(-7, -2, 2.5, 0, Math.PI * 2); ctx.arc(7, -2, 2.5, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  function drawMiniStarDial(ctx, cx, cy, R, dt, selectedId, isDark, gold, subInk) {
    ctx.save();
    ctx.strokeStyle = isDark ? 'rgba(232,190,116,0.34)' : 'rgba(155,111,49,0.36)';
    ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([3, 4]); ctx.beginPath(); ctx.arc(cx, cy, R * 0.55, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
    ctx.beginPath(); ctx.moveTo(cx - R, cy); ctx.lineTo(cx + R, cy); ctx.moveTo(cx, cy - R); ctx.lineTo(cx, cy + R); ctx.stroke();
    SE.sky(dt).filter((s) => s.alt > 5).forEach((s) => {
      const rad = ((90 - s.alt) / 90) * R, th = (s.az - 90) * (Math.PI / 180);
      const x = cx + Math.cos(th) * rad, y = cy + Math.sin(th) * rad, sel = s.id === selectedId;
      ctx.fillStyle = sel ? gold : subInk;
      ctx.beginPath(); ctx.arc(x, y, sel ? 7 : 3, 0, Math.PI * 2); ctx.fill();
      if (sel) { ctx.strokeStyle = gold; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.arc(x, y, 13, 0, Math.PI * 2); ctx.stroke(); }
    });
    ctx.fillStyle = subInk; ctx.font = '600 15px ui-monospace, monospace'; ctx.textAlign = 'center';
    ctx.fillText('N', cx, cy - R - 8); ctx.fillText('S', cx, cy + R + 18);
    ctx.fillText('E', cx + R + 13, cy + 5); ctx.fillText('W', cx - R - 14, cy + 5);
    ctx.restore();
  }

  function renderFilmCard() {
    const cvs = document.getElementById('film-canvas');
    const ctx = cvs.getContext('2d');
    const W = cvs.width, H = cvs.height;
    const dt = getActiveDate();
    const star = SE.position(SE.stars.find((s) => s.id === state.selectedStarId) || SE.stars[3], dt);
    const mood = MOODS.find((m) => m.id === state.moodId) || MOODS[1];

    const palettes = {
      dark:   { bg: '#0B0F19', edge: '#182236', hole: '#1F293D', ink: '#F5F0E4', sub: '#A5AEBE', gold: '#E8BE74', line: 'rgba(232,190,116,0.28)', pill: 'rgba(232,190,116,0.14)' },
      ivory:  { bg: '#F4EFE4', edge: '#DFD7C6', hole: '#DED6C4', ink: '#1A1E26', sub: '#5E6570', gold: '#9B6F31', line: 'rgba(155,111,49,0.28)',  pill: 'rgba(155,111,49,0.12)' },
      cobalt: { bg: '#0D1C34', edge: '#1F365B', hole: '#182C4C', ink: '#F4F1EA', sub: '#9FB3CE', gold: '#F0CA82', line: 'rgba(240,202,130,0.30)', pill: 'rgba(240,202,130,0.15)' }
    };
    const P = palettes[state.filmStock] || palettes.dark;
    const isLight = state.filmStock === 'ivory';

    ctx.fillStyle = P.bg; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = state.homestayUnlocked ? P.gold : P.edge;
    ctx.lineWidth = state.homestayUnlocked ? 5 : 4;
    ctx.strokeRect(2, 2, W - 4, H - 4);
    ctx.fillStyle = P.hole;
    for (let y = 52; y < H - 64; y += 64) {
      roundRect(ctx, 20, y, 24, 34, 5); ctx.fill();
      roundRect(ctx, W - 44, y, 24, 34, 5); ctx.fill();
    }

    // Exclusive Co-Branded Champagne-Gold Inner Frame when Homestay Pass (THK-791) is unlocked!
    if (state.homestayUnlocked) {
      ctx.save();
      ctx.strokeStyle = P.gold;
      ctx.globalAlpha = 0.72;
      ctx.lineWidth = 2;
      roundRect(ctx, 56, 30, W - 112, H - 60, 12);
      ctx.stroke();
      ctx.globalAlpha = 0.34;
      ctx.lineWidth = 1;
      roundRect(ctx, 63, 37, W - 126, H - 74, 9);
      ctx.stroke();
      ctx.restore();
    }

    ctx.save(); ctx.fillStyle = P.gold; ctx.font = '600 14px ui-monospace, Menlo, monospace'; ctx.globalAlpha = 0.82;
    ctx.fillText(state.homestayUnlocked ? '35MM · CO-BRANDED GOLD EDITION' : '35MM · STAR TRACE · YINHE VALLEY', 74, 62);
    ctx.textAlign = 'right'; ctx.fillText('FRAME 40.88°N · 791M', W - 74, 62); ctx.restore();

    ctx.strokeStyle = P.line; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(74, 82); ctx.lineTo(W - 74, 82); ctx.stroke();

    ctx.textAlign = 'left'; ctx.fillStyle = P.ink; ctx.font = '600 50px "Songti SC", "STSong", Georgia, serif';
    ctx.fillText('星迹 · 银河谷', 74, 152);
    ctx.fillStyle = P.sub; ctx.font = '500 20px "PingFang SC", sans-serif';
    ctx.fillText('北京怀柔 · 汤河口镇小梁前 791m 观星台', 74, 188);
    drawStarSeal(ctx, W - 114, 146, 36, P.gold, P.bg);

    const px = 74, py = 224, pw = W - 148, ph = 540;
    ctx.save(); roundRect(ctx, px, py, pw, ph, 8); ctx.clip();

    const img = state.filmCustomImg || (state.filmPhotoKey === 'vr_live' ? state.filmVrSnapshot : loadedImages[state.filmPhotoKey]) || loadedImages.night_v3_02;
    if (img && img.width && img.height) {
      const ir = img.width / img.height, pr = pw / ph;
      let sx = 0, sy = 0, sw = img.width, sh = img.height;
      if (ir > pr) { sw = img.height * pr; sx = (img.width - sw) / 2; }
      else { sh = img.width / pr; sy = (img.height - sh) / 2; }
      ctx.drawImage(img, sx, sy, sw, sh, px, py, pw, ph);
    } else {
      ctx.fillStyle = '#121b30'; ctx.fillRect(px, py, pw, ph);
    }

    const vig = ctx.createRadialGradient(px + pw / 2, py + ph / 2, pw * 0.28, px + pw / 2, py + ph / 2, pw * 0.72);
    vig.addColorStop(0, 'rgba(0,0,0,0)'); vig.addColorStop(1, 'rgba(4,7,14,0.34)');
    ctx.fillStyle = vig; ctx.fillRect(px, py, pw, ph);

    if (state.filmReticle) {
      ctx.strokeStyle = 'rgba(248, 223, 165, 0.85)'; ctx.lineWidth = 2.2; ctx.setLineDash([8, 8]);
      ctx.beginPath(); ctx.moveTo(px + 34, py + ph * 0.50); ctx.quadraticCurveTo(px + pw * 0.5, py + ph * 0.08, px + pw - 34, py + ph * 0.42); ctx.stroke();
      ctx.setLineDash([]);
      [[0.31, 0.30], [0.54, 0.21], [0.73, 0.33]].forEach(([fx, fy]) => {
        ctx.beginPath(); ctx.arc(px + pw * fx, py + ph * fy, 11, 0, Math.PI * 2); ctx.stroke();
      });
    }

    ctx.strokeStyle = 'rgba(248,223,165,0.78)'; ctx.lineWidth = 2; const cm = 18;
    ctx.beginPath();
    ctx.moveTo(px + 16, py + 16 + cm); ctx.lineTo(px + 16, py + 16); ctx.lineTo(px + 16 + cm, py + 16);
    ctx.moveTo(px + pw - 16 - cm, py + ph - 16); ctx.lineTo(px + pw - 16, py + ph - 16); ctx.lineTo(px + pw - 16, py + ph - 16 - cm);
    ctx.stroke(); ctx.restore();

    ctx.strokeStyle = P.line; ctx.lineWidth = 1.6; roundRect(ctx, px, py, pw, ph, 8); ctx.stroke();

    const infoY = 820;
    ctx.fillStyle = P.gold; ctx.font = '600 18px "PingFang SC", sans-serif';
    ctx.fillText(`我在小梁前认出的星 · ${star.constName}`, 74, infoY);
    ctx.fillStyle = P.ink; ctx.font = '600 66px "Songti SC", "STSong", Georgia, serif';
    ctx.fillText(star.name, 74, infoY + 76);
    ctx.fillStyle = P.gold; ctx.font = 'italic 26px Georgia, serif';
    ctx.fillText(`${star.en}  ·  ${star.ly} Light-Years`, 74, infoY + 118);
    ctx.fillStyle = P.sub; ctx.font = '500 20px ui-monospace, Menlo, monospace';
    ctx.fillText(`AZ ${star.az.toFixed(1)}° (${SE.direction(star.az)})   ALT ${star.alt.toFixed(1)}°`, 74, infoY + 162);

    ctx.fillStyle = P.pill; roundRect(ctx, 74, infoY + 186, 156, 40, 20); ctx.fill();
    ctx.strokeStyle = P.line; ctx.stroke();
    ctx.fillStyle = P.gold; ctx.font = '600 19px "PingFang SC", sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(`# ${mood.label}`, 152, infoY + 213); ctx.textAlign = 'left';

    drawMiniStarDial(ctx, W - 186, infoY + 114, 108, dt, star.id, !isLight, P.gold, P.sub);

    ctx.strokeStyle = P.line; ctx.beginPath(); ctx.moveTo(74, 1086); ctx.lineTo(W - 74, 1086); ctx.stroke();
    ctx.fillStyle = P.ink; ctx.font = '400 28px "Songti SC", "STSong", Georgia, serif';
    wrapChineseText(ctx, mood.line(star), 74, 1148, W - 148, 46);

    ctx.strokeStyle = P.line; ctx.beginPath(); ctx.moveTo(74, 1340); ctx.lineTo(W - 74, 1340); ctx.stroke();
    ctx.textAlign = 'left';
    ctx.fillStyle = P.sub; ctx.font = '500 17px ui-monospace, Menlo, monospace';
    ctx.fillText(`40.88°N  116.53°E · ELEV 791M`, 74, 1380);
    ctx.fillText(`${state.demoDate}  ${minsToHHMM(state.minutes)} CST`, 74, 1412);

    ctx.textAlign = 'right';
    if (state.homestayUnlocked) {
      ctx.fillStyle = P.gold; ctx.font = '600 18px "PingFang SC", sans-serif';
      ctx.fillText('✦ 汤河口联名民宿 · 住客尊享', W - 74, 1380);
      ctx.font = '600 14.5px ui-monospace, Menlo, monospace';
      ctx.fillText(`PASS ${state.homestayCode || 'THK-791'} · GOLD SEAL`, W - 74, 1412);
    } else {
      ctx.fillStyle = P.gold; ctx.font = '600 18px "PingFang SC", sans-serif';
      ctx.fillText('星迹 · 银河谷纪念底片', W - 74, 1380);
      ctx.fillStyle = P.sub; ctx.font = '500 14px ui-monospace, Menlo, monospace';
      ctx.fillText('BEIJING HUAIROU · 35MM', W - 74, 1412);
    }
    ctx.textAlign = 'left';

    const previewFrame = document.getElementById('film-preview-frame');
    if (previewFrame) previewFrame.classList.toggle('is-vip', state.homestayUnlocked);
  }

  function populateFilmControls() {
    const dt = getActiveDate();
    const visible = SE.sky(dt).filter((s) => s.alt > 10).sort((a, b) => a.mag - b.mag);
    const starBox = document.getElementById('film-star-chips');
    starBox.innerHTML = visible.slice(0, 6)
      .map((s) => `<button class="chip ${s.id === state.selectedStarId ? 'active' : ''}" data-fstar="${s.id}">${s.name}</button>`).join('');
    starBox.querySelectorAll('[data-fstar]').forEach((b) => {
      b.addEventListener('click', () => { state.selectedStarId = b.dataset.fstar; populateFilmControls(); renderFilmCard(); });
    });

    const moodBox = document.getElementById('mood-chips');
    moodBox.innerHTML = MOODS.map((m) => `<button class="chip ${m.id === state.moodId ? 'active' : ''}" data-mood="${m.id}">${m.label}</button>`).join('');
    moodBox.querySelectorAll('[data-mood]').forEach((b) => {
      b.addEventListener('click', () => { state.moodId = b.dataset.mood; populateFilmControls(); renderFilmCard(); });
    });
  }

  // ==================== SHEET 3: LIVE WINDOW & 7-DAY LUNAR CALENDAR ====================
  function drawMoonDisc(frac) {
    const cvs = document.getElementById('moon-phase-canvas');
    if (!cvs) return;
    const ctx = cvs.getContext('2d');
    const W = cvs.width, cx = W / 2, cy = W / 2, R = W * 0.42;
    const isNV = state.nightVision;
    ctx.clearRect(0, 0, W, W);

    const darkColor = isNV ? '#260b0e' : '#16223c';
    const litColor = isNV ? '#f0a078' : '#f7e1a8';
    ctx.fillStyle = darkColor; ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.fill();

    ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.clip();
    const waxing = frac <= 0.5;
    ctx.fillStyle = litColor; ctx.beginPath();
    ctx.arc(cx, cy, R, waxing ? -Math.PI / 2 : Math.PI / 2, waxing ? Math.PI / 2 : -Math.PI / 2); ctx.fill();
    const k = Math.cos(frac * 2 * Math.PI);
    ctx.fillStyle = k > 0 ? darkColor : litColor;
    ctx.beginPath(); ctx.ellipse(cx, cy, Math.abs(k) * R, R, 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();

    ctx.strokeStyle = isNV ? 'rgba(223,123,84,0.55)' : 'rgba(232,190,116,0.55)';
    ctx.lineWidth = 1.8; ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.stroke();
  }

  function renderRemoteWindow() {
    const now = new Date();
    const sh = SE.shanghai(now);
    const sunAlt = SE.sunAltitude(now);
    const top = SE.leaders(now).slice(0, 3);
    const week = SE.weekForecast(now);
    const moon = week[0] || SE.moonInfo(now);

    document.getElementById('hud-moon-text').textContent = `${moon.phaseName.slice(0, 2)} ${moon.illum}%`;
    document.getElementById('remote-date-str').textContent = `${sh.date} ${sh.weekday} · BEIJING CST`;
    document.getElementById('remote-clock').textContent = sh.time;
    document.getElementById('remote-sky-state').textContent =
      sunAlt < -12 ? '此刻暗夜清透 · 适宜观星' : sunAlt < 0 ? '蓝调暮色 · 亮星将现' : '白昼晴光 · 今夜静待星海';

    drawSkyDome('remote-dome-canvas', now, 0, top[0] ? top[0].id : 'polaris', false);

    document.getElementById('remote-leaders').innerHTML = top
      .map((s) => `<div class="mini-star-cell"><b>${s.name}</b><span>${SE.direction(s.az)} ${s.az.toFixed(0)}° · 仰 ${s.alt.toFixed(0)}°</span></div>`).join('');

    drawMoonDisc(moon.frac);
    document.getElementById('moon-phase-name').textContent = moon.phaseName;
    document.getElementById('moon-grade-badge').textContent = `暗夜${moon.grade}`;
    document.getElementById('moon-meta').textContent = `月龄 ${moon.age} 天 · 月面照度 ${moon.illum}%`;
    document.getElementById('moon-tip').textContent = moon.tip;
    document.getElementById('week-forecast-strip').innerHTML = week
      .map((d, i) => `<div class="wk-cell ${i === 0 ? 'today' : ''}"><span class="wk-d">${d.label}</span><span class="wk-i">${d.illum}%</span><span class="wk-g lv${d.level}">${d.grade}</span></div>`).join('');
  }

  // ==================== V5: LIVING AI 小星 EMBODIED AGENT & STARLIGHT STATION ====================
  const Agent = globalThis.StarTraceAgent;

  function setAgentMood(mood, autoRelaxMs = 0) {
    const valid = ['idle', 'thinking', 'casting', 'happy', 'guide', 'calm'].includes(mood) ? mood : 'idle';
    state.agentMood = valid;
    const dock = document.getElementById('agent-dock');
    const orb = document.getElementById('btn-open-agent');
    if (dock) dock.dataset.mood = valid;
    if (orb) orb.dataset.mood = valid;
    clearTimeout(moodRelaxTimer);
    if (autoRelaxMs > 0 && valid !== 'idle' && valid !== 'thinking') {
      moodRelaxTimer = setTimeout(() => {
        if (!state.agentBusy) setAgentMood('idle');
      }, autoRelaxMs);
    }
  }

  function showDirectorPill(text) {
    const pill = document.getElementById('director-pill');
    const txt = document.getElementById('director-pill-text');
    if (!pill || !txt) return;
    txt.textContent = String(text || '').replace(/^[✦⚡◎◆]\s*/, '');
    pill.hidden = false;
  }

  function hideDirectorPill() {
    const pill = document.getElementById('director-pill');
    if (pill) pill.hidden = true;
  }

  function cancelPendingSheetAction() {
    if (pendingSheetTimer) {
      clearTimeout(pendingSheetTimer);
      pendingSheetTimer = null;
    }
  }

  function cancelCinematicTour() {
    tourTimers.forEach((id) => clearTimeout(id));
    tourTimers = [];
    orbitTour.active = false;
    dramaDirectorActive = false;
    cancelPendingSheetAction();
    hideDirectorPill();
  }

  function syncStagePresets() {
    let activeKey = 'bluehour';
    if (state.sheet === 'station') activeKey = 'station';
    else if (state.sheet === 'dome') activeKey = 'dome';
    else if (state.sheet === 'film') activeKey = 'film';
    else if (state.agentOpen) activeKey = 'agent';
    else if (state.blackout) activeKey = 'blackout';
    document.querySelectorAll('.stage-btn[data-preset]').forEach((b) => {
      b.classList.toggle('active', b.dataset.preset === activeKey);
    });
  }

  function syncVoiceUI() {
    const btn = document.getElementById('btn-agent-voice');
    if (btn) {
      btn.classList.toggle('active', state.agentVoice);
      btn.setAttribute('aria-pressed', String(state.agentVoice));
    }
  }

  function setVoiceLoadingUI(loading) {
    const dock = document.getElementById('agent-dock');
    if (dock) dock.classList.toggle('is-voice-loading', Boolean(loading));
    clearTimeout(voiceLoadingTimer);
    if (loading) {
      voiceLoadingTimer = setTimeout(() => {
        const d = document.getElementById('agent-dock');
        if (d) d.classList.remove('is-voice-loading');
      }, 6000);
    }
  }

  function setSpeakingUI(speaking, activeBtn) {
    const dock = document.getElementById('agent-dock');
    const orb = document.getElementById('btn-open-agent');
    activeSpeakingBtn = speaking ? activeBtn : null;
    if (speaking) setVoiceLoadingUI(false);
    if (dock) dock.classList.toggle('is-speaking', Boolean(speaking));
    if (orb) orb.classList.toggle('is-speaking', Boolean(speaking));
    document.querySelectorAll('[data-read-drama]').forEach((b) => {
      const isThis = Boolean(speaking && activeBtn === b);
      b.classList.toggle('active', isThis);
      const card = b.closest('.drama-card');
      if (card) card.classList.toggle('is-playing', isThis);
    });
    document.querySelectorAll('.amsg-replay').forEach((b) => {
      b.classList.toggle('is-playing', Boolean(speaking && activeBtn === b));
    });
    if (!speaking) {
      state.activeDramaId = '';
      if (dramaDirectorActive) {
        dramaDirectorActive = false;
        hideDirectorPill();
      }
    }
  }

  function unlockAgentAudio() {
    if (Agent && typeof Agent.unlockAudio === 'function') {
      try { Agent.unlockAudio(); } catch (_) {}
    }
  }

  function stopAgentVoice() {
    setVoiceLoadingUI(false);
    setSpeakingUI(false, null);
    if (!Agent) return;
    if (typeof Agent.stopVoice === 'function') {
      try { Agent.stopVoice(); } catch (_) {}
    } else if (typeof Agent.speak === 'function') {
      try { Agent.speak('', false); } catch (_) {}
    }
  }

  function playAgentVoice({ clipId = '', text = '', forceEnabled = false, force = false, activeBtn = null } = {}) {
    if (!Agent) return;
    const isForced = Boolean(force || forceEnabled);
    const enabled = isForced || state.agentVoice;
    if (!enabled) {
      stopAgentVoice();
      return;
    }
    if (typeof Agent.playVoice === 'function') {
      // Soft subtle shimmer while cloud TTS fetches, switching seamlessly to 3-bar soundwave at playback start!
      if (!clipId && state.agentOpen) setVoiceLoadingUI(true);
      Agent.playVoice({
        clipId,
        text,
        enabled: state.agentVoice,
        force: isForced,
        onStart: () => setSpeakingUI(true, activeBtn),
        onEnd: () => {
          setVoiceLoadingUI(false);
          setSpeakingUI(false, null);
        }
      });
    } else if (typeof Agent.speak === 'function') {
      setSpeakingUI(true, activeBtn);
      Agent.speak(text, true);
      setTimeout(() => setSpeakingUI(false, null), Math.min(8000, Math.max(2200, (text || '').length * 180)));
    }
  }

  // ==================== CROSS-PLATFORM DUAL-TRACK VOICE INPUT UI ====================
  function updateRecWaveLevel(level) {
    const wave = document.getElementById('agent-rec-wave');
    if (!wave) return;
    wave.classList.remove('is-ambient');
    const lv = SE.clamp(Number(level) || 0, 0, 1);
    const weights = [0.55, 0.86, 1.0, 0.84, 0.52];
    const bars = wave.querySelectorAll('i');
    bars.forEach((bar, i) => {
      const h = SE.clamp(0.24 + lv * 0.88 * weights[i % weights.length], 0.22, 1.05);
      bar.style.setProperty('--lv', h.toFixed(2));
    });
  }

  function setVoiceInputUI(mode, detail = {}) {
    state.voiceInputState = mode || 'idle';
    const dock = document.getElementById('agent-dock');
    const form = document.getElementById('agent-form');
    const recBar = document.getElementById('agent-rec-bar');
    const recText = document.getElementById('agent-rec-text');
    const recWave = document.getElementById('agent-rec-wave');
    const recSend = document.getElementById('btn-rec-send');

    const active = mode === 'requesting' || mode === 'listening' || mode === 'processing';
    if (dock) dock.classList.toggle('is-listening', active);
    if (form) form.hidden = active;
    if (recBar) recBar.hidden = !active;

    if (!active) {
      recInterimText = '';
      if (recWave) {
        recWave.classList.remove('is-ambient');
        recWave.querySelectorAll('i').forEach((b) => b.style.removeProperty('--lv'));
      }
      if (recSend) recSend.disabled = false;
      return;
    }

    if (mode === 'requesting') {
      recInterimText = '';
      if (recWave) recWave.classList.add('is-ambient');
      if (recText) recText.textContent = '正在开启麦克风…';
      if (recSend) recSend.disabled = true;
    } else if (mode === 'listening') {
      if (recSend) recSend.disabled = false;
      if (recWave && detail.mode === 'webspeech') recWave.classList.add('is-ambient');
      if (recText && !recInterimText) {
        const sec = String(Math.max(0, Math.floor(detail.elapsedSec || 0))).padStart(2, '0');
        recText.textContent = `正在聆听… ${sec}s`;
      }
    } else if (mode === 'processing') {
      if (recWave) recWave.classList.add('is-ambient');
      if (recText) recText.textContent = recInterimText || '正在识别语音…';
      if (recSend) recSend.disabled = true;
    }
  }

  function cancelVoiceInput() {
    if (Agent && Agent.voiceInput && typeof Agent.voiceInput.cancel === 'function') {
      try { Agent.voiceInput.cancel(); } catch (_) {}
    }
    setVoiceInputUI('idle');
  }

  function stopVoiceInput() {
    if (Agent && Agent.voiceInput && typeof Agent.voiceInput.stop === 'function') {
      try { Agent.voiceInput.stop(); } catch (_) {}
    } else {
      setVoiceInputUI('idle');
    }
  }

  function startVoiceInput() {
    stopAgentVoice();
    unlockAgentAudio();
    if (state.agentBusy) {
      toast('小星正在回复中，请稍候片刻');
      return false;
    }
    const vi = Agent && Agent.voiceInput;
    if (!vi || typeof vi.start !== 'function') {
      toast('当前环境暂不支持语音输入，可直接打字或使用键盘语音', 2600);
      const inp = document.getElementById('agent-input');
      if (inp) inp.focus();
      return false;
    }
    const sup = typeof vi.isSupported === 'function' ? vi.isSupported() : { supported: true };
    if (!sup || !sup.supported) {
      toast('当前浏览器暂不支持语音输入，可直接打字或点键盘麦克风', 2600);
      const inp = document.getElementById('agent-input');
      if (inp) inp.focus();
      return false;
    }

    recInterimText = '';
    setVoiceInputUI('requesting');
    vi.start({
      onState: (st, detail) => setVoiceInputUI(st, detail || {}),
      onLevel: (lv) => updateRecWaveLevel(lv),
      onInterim: (txt) => {
        const clean = (txt || '').trim();
        if (!clean) return;
        recInterimText = clean;
        const recText = document.getElementById('agent-rec-text');
        if (recText) recText.textContent = clean;
      },
      onFinal: (txt) => {
        setVoiceInputUI('idle');
        const clean = (txt || '').trim();
        if (clean) {
          askXiaoXing(clean, { isPresetChip: false });
        } else {
          toast('没听清刚才那句话，再说一次或直接打字吧', 2500);
        }
      },
      onError: (err) => {
        setVoiceInputUI('idle');
        const tip = (err && err.tip) || '未能开启麦克风，可直接打字或使用键盘语音';
        toast(tip, 2600);
        if (!err || err.code === 'denied' || err.code === 'unsupported') {
          const inp = document.getElementById('agent-input');
          if (inp) setTimeout(() => inp.focus(), 120);
        }
      }
    });
    return true;
  }

  function openHiddenStageModal() {
    if (!Agent) return;
    const cfg = Agent.getConfig();
    const urlInp = document.getElementById('mm-url-input');
    const modelInp = document.getElementById('mm-model-input');
    const keyInp = document.getElementById('mm-key-input');
    const ttsInp = document.getElementById('mm-tts-input');
    if (urlInp) urlInp.value = cfg.apiUrl || '';
    if (modelInp) modelInp.value = cfg.model || '';
    if (keyInp) keyInp.value = cfg.apiKey || '';
    if (ttsInp) ttsInp.value = cfg.ttsUrl || '';
    const st = document.getElementById('mm-test-status');
    if (st) {
      st.className = 'mm-test-status';
      st.textContent = cfg.apiKey ? '已配置本机密钥，可点击左侧按钮实测延迟' : '未填密钥时自动使用 0ms 离线星历内核';
    }
    const modal = document.getElementById('mm-config-modal');
    if (modal) modal.hidden = false;
  }

  function saveAgentContext() {
    try {
      const payload = {
        history: state.agentHistory.slice(-MAX_HISTORY_ITEMS),
        persona: state.agentPersona,
        selectedStarId: state.selectedStarId,
        lastTopic: state.lastTopic || '',
        recentLandmark: state.recentLandmark || null
      };
      sessionStorage.setItem(CTX_STORAGE_KEY, JSON.stringify(payload));
    } catch (_) {}
  }

  function restoreAgentContext() {
    try {
      const raw = sessionStorage.getItem(CTX_STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.history)) {
        state.agentHistory = parsed.history
          .filter((m) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.text === 'string' && m.text.trim())
          .slice(-MAX_HISTORY_ITEMS);
      }
      if (parsed && (parsed.persona === 'visitor' || parsed.persona === 'kids')) {
        state.agentPersona = parsed.persona;
      }
      if (parsed && typeof parsed.selectedStarId === 'string' && SE.stars.some((s) => s.id === parsed.selectedStarId)) {
        state.selectedStarId = parsed.selectedStarId;
      }
      if (parsed && typeof parsed.lastTopic === 'string') {
        state.lastTopic = parsed.lastTopic;
      }
      if (parsed && parsed.recentLandmark && typeof parsed.recentLandmark === 'object' && parsed.recentLandmark.id) {
        state.recentLandmark = parsed.recentLandmark;
      }
    } catch (_) {}
  }

  function clearAgentContext() {
    state.agentHistory = [];
    state.lastTopic = '';
    try { sessionStorage.removeItem(CTX_STORAGE_KEY); } catch (_) {}
    const box = document.getElementById('agent-messages');
    if (box) box.innerHTML = '';
    const chips = document.getElementById('agent-chips');
    if (chips) chips.hidden = false;
  }

  function buildTelemetry() {
    const now = new Date();
    const sh = SE.shanghai(now);
    const starMin = Math.max(state.minutes, 1200);
    const activeDt = SE.at(state.demoDate, minsToHHMM(starMin));
    const allStars = SE.sky(activeDt).map((s) => ({ ...s, dir: SE.direction(s.az) }));
    const topStars = allStars.filter((s) => s.alt > 16).sort((a, b) => a.mag - b.mag).slice(0, 5);
    const week = SE.weekForecast(now);
    const moon = week[0] || SE.moonInfo(now);
    return {
      beijingDate: sh.date,
      beijingTime: sh.time,
      moon,
      topStars,
      allStars,
      selectedStarId: state.selectedStarId,
      minutes: state.minutes,
      timeLabel: minsToHHMM(state.minutes),
      blackout: state.blackout,
      nightVision: state.nightVision,
      focusedLandmarkId: landmarkLock.id || '',
      recentLandmark: state.recentLandmark ? state.recentLandmark.alias : '',
      recentLandmarkTitle: state.recentLandmark ? state.recentLandmark.title : '',
      activeSheet: state.sheet,
      homestayUnlocked: state.homestayUnlocked,
      homestayCode: state.homestayCode,
      turnCount: Math.floor(state.agentHistory.length / 2) + 1
    };
  }

  function scrollAgentToBottom() {
    const box = document.getElementById('agent-messages');
    if (!box) return;
    requestAnimationFrame(() => {
      if (typeof box.scrollTo === 'function') {
        box.scrollTo({ top: box.scrollHeight, behavior: 'smooth' });
      } else {
        box.scrollTop = box.scrollHeight;
      }
    });
  }

  function buildCueNode(rawCue) {
    const clean = (rawCue || '').trim();
    if (!clean) return null;
    const cue = document.createElement('div');
    cue.className = 'amsg-cue';
    const dot = document.createElement('span');
    dot.className = 'cue-dot';
    const txt = document.createElement('span');
    txt.textContent = clean.replace(/^[✦⚡◎◆]\s*/, '');
    cue.appendChild(dot);
    cue.appendChild(txt);
    return cue;
  }

  function buildFollowupsNode(followups) {
    if (!Array.isArray(followups) || !followups.length) return null;
    const frow = document.createElement('div');
    frow.className = 'amsg-followups';
    followups.slice(0, 2).forEach((fq) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'afollow-btn';
      b.textContent = `${fq} ›`;
      b.addEventListener('click', () => {
        unlockAgentAudio();
        askXiaoXing(fq, { isPresetChip: false });
      });
      frow.appendChild(b);
    });
    return frow;
  }

  function buildReplayBtn(text, clipId) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'amsg-replay';
    btn.setAttribute('aria-label', '重听这段');
    btn.title = '重听这段';
    btn.innerHTML = '<svg viewBox="0 0 24 24" width="13" height="13" aria-hidden="true"><path d="M11 5.5 L6.5 9.5 H3.5 V14.5 H6.5 L11 18.5 Z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="M15 9.2 C16.4 10.6 16.4 13.4 15 14.8 M17.8 6.8 C20.4 9.6 20.4 14.4 17.8 17.2" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>';
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (activeSpeakingBtn === btn) {
        stopAgentVoice();
        return;
      }
      playAgentVoice({ clipId: clipId || '', text, forceEnabled: true, force: true, activeBtn: btn });
    });
    return btn;
  }

  function appendAgentMessage(role, text, opts = {}) {
    const box = document.getElementById('agent-messages');
    if (!box) return null;

    // Collapse the 3-pill starter strip as soon as the user begins conversing (zero stacked buttons!)
    if (role === 'user') {
      const chips = document.getElementById('agent-chips');
      if (chips) chips.hidden = true;
    }

    const wrap = document.createElement('div');
    wrap.className = `amsg ${role}`;

    if (role === 'assistant') {
      const cueNode = buildCueNode(opts.statusCue || opts.actionLabel);
      if (cueNode) wrap.appendChild(cueNode);
    }

    const bubble = document.createElement('div');
    bubble.className = 'amsg-bubble';
    if (role === 'assistant') {
      const span = document.createElement('span');
      span.className = 'amsg-text';
      span.textContent = text;
      bubble.appendChild(span);
      bubble.appendChild(buildReplayBtn(text, opts.voiceClip || ''));
    } else {
      bubble.textContent = text;
    }
    wrap.appendChild(bubble);

    if (role === 'assistant' && Array.isArray(opts.followups) && opts.followups.length) {
      box.querySelectorAll('.amsg-followups').forEach((old) => old.remove());
      const frow = buildFollowupsNode(opts.followups);
      if (frow) wrap.appendChild(frow);
    }

    box.appendChild(wrap);
    if (!opts.silentScroll) scrollAgentToBottom();
    return wrap;
  }

  function settlePendingMessage(wrap, text, opts = {}) {
    const box = document.getElementById('agent-messages');
    if (!wrap || !wrap.parentNode) {
      appendAgentMessage('assistant', text, opts);
      return;
    }
    wrap.classList.remove('is-pending');
    wrap.classList.add('is-settled');

    const bubble = wrap.querySelector('.amsg-bubble');
    const cueNode = buildCueNode(opts.statusCue || opts.actionLabel);
    if (cueNode && bubble) wrap.insertBefore(cueNode, bubble);
    if (bubble) {
      bubble.innerHTML = '';
      const span = document.createElement('span');
      span.className = 'amsg-text';
      span.textContent = text;
      bubble.appendChild(span);
      bubble.appendChild(buildReplayBtn(text, opts.voiceClip || ''));
    }

    if (Array.isArray(opts.followups) && opts.followups.length) {
      if (box) box.querySelectorAll('.amsg-followups').forEach((old) => old.remove());
      const frow = buildFollowupsNode(opts.followups);
      if (frow) wrap.appendChild(frow);
    }
    scrollAgentToBottom();
  }

  function resolveStarPos(starId) {
    const dt = getActiveDate();
    const visible = SE.sky(dt).filter((s) => s.alt > 14).sort((a, b) => a.mag - b.mag);
    const chosen = SE.stars.find((s) => s.id === starId) || visible[0] || SE.stars.find((s) => s.id === 'capella') || SE.stars[3];
    return SE.position(chosen, dt);
  }

  function exportFilmCard() {
    const flash = document.getElementById('shutter-flash');
    if (flash) {
      flash.classList.add('pop');
      requestAnimationFrame(() => requestAnimationFrame(() => flash.classList.remove('pop')));
    }
    renderFilmCard();
    const filmCanvas = document.getElementById('film-canvas');
    let dataUrl = '';
    try {
      dataUrl = filmCanvas.toDataURL('image/png');
    } catch (_) {
      // Safe fallback if any external image ever taints canvas on a legacy WebView
      state.filmVrSnapshot = null;
      state.filmCustomImg = null;
      renderFilmCard();
      try {
        dataUrl = filmCanvas.toDataURL('image/png');
      } catch (_e2) {
        toast('请切换内置星空底片后再冲印');
        return;
      }
    }
    state.lastExportUrl = dataUrl;
    document.getElementById('export-result-img').src = dataUrl;
    document.getElementById('export-ms-tag').textContent = state.homestayUnlocked
      ? '暗房已出片 · 民宿联名金印 35MM 底片'
      : '暗房已出片 · 35MM 高清底片';
    document.getElementById('btn-share-native').hidden = !(navigator.share && navigator.canShare);
    document.getElementById('export-modal').hidden = false;
  }

  function runCinematicTour(starId) {
    ensureVRTexture('night');
    cancelCinematicTour();
    setAgentMood('casting', 13500);
    setNightVision(false);

    // Stage 1 (0ms): Establish warm blue-hour pavilion framing before blackout
    if (state.blackout || state.minutes < 1080) {
      state.blackout = false;
      state.minutes = 1115;
      document.getElementById('time-slider').value = 1115;
      syncLightLabels();
      flyTo(HERO_YAW, HERO_PITCH + 3, 106, { cinematic: true });
    } else {
      flyTo(state.yaw + 8, Math.max(state.pitch + 6, 4), 106, { cinematic: true });
    }
    showDirectorPill('✦ 木楼灯光渐暗 · 正在寻找今夜亮星');

    // Stage 2 (500ms): Execute wood pavilion 一键全灭 + silky crane push to tonight's brightest star
    tourTimers.push(setTimeout(() => {
      state.blackout = true;
      if (state.minutes < 1160) {
        state.minutes = 1200;
        document.getElementById('time-slider').value = 1200;
      }
      syncLightLabels();
      const pos = resolveStarPos(starId);
      state.selectedStarId = pos.id;
      const pitchOffset = state.agentOpen ? 15 : 2;
      flyTo(pos.az, SE.clamp(pos.alt - pitchOffset, 8, 54), 100, { cinematic: true, lockStarId: pos.id });
      showDirectorPill(`✦ 已熄灭木楼灯光 · 锁定 ${pos.name}`);

      // Stage 3 (1550ms): Star locked with champagne-gold starburst pulse
      tourTimers.push(setTimeout(() => {
        showDirectorPill(`✦ 已锁定 ${pos.name} · ${pos.ly} 光年`);
      }, 1050));

      // Stage 4 (13500ms): Gracefully conclude ambient sky cue pill
      tourTimers.push(setTimeout(() => {
        hideDirectorPill();
      }, 13000));
    }, 500));
  }

  function startPanoramicOrbit() {
    cancelCinematicTour();
    state.autoOrbit = false;
    animTarget = null;
    starLock.starId = '';
    landmarkLock.id = '';
    setAgentMood('casting', 8800);
    if (state.gyroOn) recalibrateGyroTo(state.yaw, state.pitch);
    orbitTour.active = true;
    orbitTour.startMs = performance.now();
    orbitTour.durationMs = 8500;
    orbitTour.speedDegPerSec = 28;
    orbitTour.targetPitch = state.blackout ? 14 : (state.agentOpen ? -5 : 1);
    orbitTour.targetFov = 102;
    showDirectorPill('✦ 360° 环游 791m 观星台 · 划屏随时接管');
  }

  function focusLandmarkById(rawId, opts = {}) {
    cancelCinematicTour();
    const resolvedId = LANDMARK_ALIAS[String(rawId || '').trim().toLowerCase()] || 'star_trace';
    const lm = LANDMARKS.find((x) => x.id === resolvedId) || LANDMARKS[0];
    recordRecentLandmark(lm);
    setAgentMood('casting', 5000);

    // Ensure architectural landmarks (sculpture / crystal curtain / stairwell) are clearly illuminated if currently in full blackout!
    if (state.blackout && resolvedId !== 'polaris_ring') {
      state.blackout = false;
      state.minutes = 1115;
      document.getElementById('time-slider').value = 1115;
      setNightVision(false);
      syncLightLabels();
    }

    // Frame the landmark cleanly in the visible upper 55% above the Xiaoxing dock (or center when dock closed)
    const camPitch = state.agentOpen
      ? SE.clamp(lm.pitch - 13, -50, 52)
      : SE.clamp(lm.pitch + 4, -36, 60);
    const camFov = resolvedId === 'canopy' ? 98 : 94;
    flyTo(lm.yaw, camPitch, camFov, { cinematic: true, lockLandmarkId: lm.id });

    const cueMap = {
      star_trace: '✦ 珠光《星迹》雕塑 · 1.2m 2200K 微光',
      canopy: '✦ 悬垂晶石星幕 · 蓝调星幕光影',
      stairwell: '✦ 敞开楼梯井 · 右侧 100% 留空安全动线',
      polaris_ring: '✦ 北极星准星 · 35mm 透卡稳拍位'
    };
    showDirectorPill(opts.customCue || cueMap[lm.id] || `✦ ${lm.title}`);
    tourTimers.push(setTimeout(() => hideDirectorPill(), 9500));
  }

  function executeAgentAction(action, starId, landmarkId) {
    if (!action || action === 'none') return;
    cancelCinematicTour();

    if (action === 'cinematic_tour') {
      runCinematicTour(starId);
    } else if (action === 'panoramic_orbit') {
      startPanoramicOrbit();
    } else if (action === 'focus_landmark') {
      focusLandmarkById(landmarkId || starId);
    } else if (action === 'blackout_star' || action === 'aim_star' || action === 'weather_plan') {
      ensureVRTexture('night');
      if (action === 'blackout_star' || action === 'weather_plan') {
        state.blackout = true;
        if (state.minutes < 1160) {
          state.minutes = 1200;
          document.getElementById('time-slider').value = 1200;
        }
        syncLightLabels();
      }
      const pos = resolveStarPos(starId);
      state.selectedStarId = pos.id;
      const pitchOffset = state.agentOpen ? 15 : 2;
      flyTo(pos.az, SE.clamp(pos.alt - pitchOffset, 8, 54), 102, { cinematic: true, lockStarId: pos.id });
      if (action === 'weather_plan') {
        toast('阴雨全景漫游 · 360° 银河已点亮');
      }
    } else if (action === 'open_dome_star') {
      if (state.minutes < 1160) {
        state.minutes = 1200;
        document.getElementById('time-slider').value = 1200;
      }
      const pos = resolveStarPos(starId);
      state.selectedStarId = pos.id;
      syncLightLabels();
      closeAgentDock();
      openSheet('dome');
    } else if (action === 'show_daylight') {
      ensureVRTexture('day');
      state.minutes = 960; state.blackout = false;
      document.getElementById('time-slider').value = 960;
      setNightVision(false); syncLightLabels();
      if (landmarkId) {
        const resolvedId = LANDMARK_ALIAS[String(landmarkId).trim().toLowerCase()] || 'star_trace';
        const lm = LANDMARKS.find((x) => x.id === resolvedId) || LANDMARKS[0];
        focusLandmarkById(landmarkId, { customCue: `✦ 16:00 午后日光木台 · ${lm.title}` });
      } else {
        flyTo(HERO_YAW, HERO_PITCH, HERO_FOV, { cinematic: true });
      }
    } else if (action === 'show_bluehour') {
      state.minutes = 1115; state.blackout = false;
      document.getElementById('time-slider').value = 1115;
      setNightVision(false); syncLightLabels();
      if (landmarkId) {
        focusLandmarkById(landmarkId);
      } else {
        flyTo(HERO_YAW, HERO_PITCH, HERO_FOV, { cinematic: true });
      }
    } else if (action === 'night_vision_on') {
      setNightVision(true);
      toast('已开启暗夜红光护眼');
    } else if (action === 'night_vision_off') {
      setNightVision(false);
      toast('已关闭暗夜红光');
    } else if (action === 'toggle_night_vision') {
      setNightVision(!state.nightVision);
    } else if (action === 'open_film_capture' || action === 'open_film') {
      closeAgentDock();
      openSheet('film');
      if (action === 'open_film_capture') {
        setTimeout(() => {
          if (state.sheet === 'film') exportFilmCard();
        }, 280);
      }
    } else if (action === 'open_station_merch') {
      closeAgentDock();
      openSheet('station');
      openStationSub('merch');
    } else if (action === 'open_station_homestay') {
      closeAgentDock();
      openSheet('station');
      openStationSub('homestay');
    } else if (action === 'open_station_study') {
      state.agentPersona = 'kids';
      closeAgentDock();
      openSheet('station');
      openStationSub('study');
    } else if (action === 'open_station_drama') {
      closeAgentDock();
      openSheet('station');
      openStationSub('drama');
    }
    syncStagePresets();
  }

  async function askXiaoXing(rawText, opts = {}) {
    const text = (rawText || '').trim();
    if (!text || state.agentBusy || !Agent) return;
    const isPresetChip = Boolean(opts && opts.isPresetChip);
    cancelVoiceInput();
    stopAgentVoice();
    // Skip SILENT_WAV unlock when preset chip will immediately play a 0ms local MP3 in the same user gesture!
    if (!isPresetChip || !state.agentVoice) unlockAgentAudio();
    cancelPendingSheetAction();
    const myTurn = ++agentTurnSeq;
    if (!state.agentOpen) openAgentDock(false, true);

    const sendBtn = document.getElementById('btn-agent-send');
    state.agentBusy = true;
    if (sendBtn) sendBtn.disabled = true;
    if (!isPresetChip) setAgentMood('thinking');
    dismissHint();

    // Snapshot full prior 30-turn (60-item) memory BEFORE pushing current user turn (avoids duplicate trailing user msg!)
    const priorHistory = state.agentHistory.slice(-MAX_HISTORY_ITEMS);
    appendAgentMessage('user', text);
    state.agentHistory.push({ role: 'user', text, ts: Date.now() });
    if (state.agentHistory.length > MAX_HISTORY_ITEMS) {
      state.agentHistory = state.agentHistory.slice(-MAX_HISTORY_ITEMS);
    }
    saveAgentContext();

    // For free-form cloud turns, show gentle breathing thinking bubble; for 0ms preset stage chips, land reply directly with zero flicker!
    const box = document.getElementById('agent-messages');
    let pendingWrap = null;
    if (!isPresetChip) {
      pendingWrap = document.createElement('div');
      pendingWrap.className = 'amsg assistant is-pending';
      pendingWrap.innerHTML = '<div class="amsg-bubble"><span class="amsg-thinking">小星正在想 <span class="think-dots"><i></i><i></i><i></i></span></span></div>';
      if (box) box.appendChild(pendingWrap);
      scrollAgentToBottom();
    }

    try {
      const telemetry = buildTelemetry();
      const res = await Agent.ask(text, telemetry, priorHistory, state.agentPersona, { isPresetChip });

      const nextMood = res.mood || (res.action && res.action !== 'none' ? 'casting' : 'happy');
      setAgentMood(nextMood, nextMood === 'casting' ? 3800 : 2600);

      const replyOpts = {
        statusCue: res.statusCue,
        actionLabel: res.actionLabel,
        followups: res.followups,
        voiceClip: res.voiceClip || ''
      };
      if (pendingWrap) settlePendingMessage(pendingWrap, res.reply, replyOpts);
      else appendAgentMessage('assistant', res.reply, replyOpts);

      const resolvedStar = res.starId ? SE.stars.find((s) => s.id === res.starId) : null;
      const landmarkId = res.landmarkId || (res.actionMeta && res.actionMeta.landmarkId) || '';
      const landmarkName = (res.actionMeta && res.actionMeta.landmarkName) || '';
      const actionMeta = res.actionMeta && typeof res.actionMeta === 'object'
        ? {
            action: res.actionMeta.action || res.action || 'none',
            starId: res.actionMeta.starId || res.starId || '',
            starName: res.actionMeta.starName || (resolvedStar ? resolvedStar.name : ''),
            landmarkId: res.actionMeta.landmarkId || landmarkId,
            landmarkName,
            statusCue: res.actionMeta.statusCue || res.statusCue || res.actionLabel || '',
            topic: res.actionMeta.topic || res.intent || '',
            blackout: Boolean(state.blackout || res.action === 'cinematic_tour' || res.action === 'blackout_star' || res.action === 'weather_plan')
          }
        : {
            action: res.action || 'none',
            starId: res.starId || '',
            starName: resolvedStar ? resolvedStar.name : '',
            landmarkId,
            landmarkName,
            statusCue: res.statusCue || res.actionLabel || '',
            topic: res.intent || '',
            blackout: Boolean(state.blackout || res.action === 'cinematic_tour' || res.action === 'blackout_star' || res.action === 'weather_plan')
          };
      if (actionMeta.topic) state.lastTopic = actionMeta.topic;
      if (actionMeta.starId && SE.stars.some((s) => s.id === actionMeta.starId)) {
        state.selectedStarId = actionMeta.starId;
      }

      state.agentHistory.push({
        role: 'assistant',
        text: res.reply,
        statusCue: res.statusCue || '',
        voiceClip: res.voiceClip || '',
        followups: Array.isArray(res.followups) ? res.followups.slice(0, 2) : [],
        actionMeta,
        ts: Date.now()
      });
      if (state.agentHistory.length > MAX_HISTORY_ITEMS) {
        state.agentHistory = state.agentHistory.slice(-MAX_HISTORY_ITEMS);
      }
      saveAgentContext();

      // Immediate 0ms voice playback + subtle .is-voice-loading -> .is-speaking 3-bar champagne-gold soundwave!
      if (state.agentVoice) {
        playAgentVoice({ clipId: res.voiceClip || '', text: res.reply });
      }

      // Only trigger spatial/sheet actions when explicitly requested (res.action === 'none' stays seamlessly in chat!)
      if (res.action && res.action !== 'none') {
        if (res.action.startsWith('open_')) {
          cancelPendingSheetAction();
          const scheduledAction = res.action;
          const scheduledStar = res.starId;
          const scheduledLm = landmarkId;
          pendingSheetTimer = setTimeout(() => {
            pendingSheetTimer = null;
            if (myTurn === agentTurnSeq && state.agentOpen && !state.agentBusy) {
              executeAgentAction(scheduledAction, scheduledStar, scheduledLm);
            }
          }, 850);
        } else {
          executeAgentAction(res.action, res.starId, landmarkId);
        }
      }
    } catch (_) {
      setAgentMood('idle');
      const fallbackTxt = '山谷夜风轻吹，我还在 791 米木台上陪着你，随时可以继续问我。';
      if (pendingWrap) settlePendingMessage(pendingWrap, fallbackTxt);
      else appendAgentMessage('assistant', fallbackTxt);
    } finally {
      state.agentBusy = false;
      if (sendBtn) sendBtn.disabled = false;
    }
  }

  function openAgentDock(forceKids, suppressWelcomeVoice) {
    if (forceKids) {
      state.agentPersona = 'kids';
      saveAgentContext();
    }
    openSheet('vr');
    dismissHint();
    dismissOrbNudge();
    hideFocusCard();
    state.agentOpen = true;
    document.getElementById('agent-dock').hidden = false;
    document.getElementById('btn-open-agent').classList.add('hidden-orb');
    syncVoiceUI();
    syncStagePresets();

    const chips = document.getElementById('agent-chips');
    if (chips) chips.hidden = state.agentHistory.length > 0;

    const box = document.getElementById('agent-messages');
    if (box && box.children.length === 0) {
      if (state.agentHistory.length > 0) {
        // Re-hydrate persisted sessionStorage multi-turn history cleanly (zero amnesia across tabs/reloads!)
        const lastAssistantIdx = state.agentHistory.map((m) => m.role).lastIndexOf('assistant');
        state.agentHistory.forEach((m, idx) => {
          appendAgentMessage(m.role, m.text, {
            statusCue: m.statusCue || (m.actionMeta && m.actionMeta.statusCue) || '',
            voiceClip: m.voiceClip || '',
            followups: idx === lastAssistantIdx ? (m.followups || []) : [],
            silentScroll: true
          });
        });
        scrollAgentToBottom();
      } else {
        const tel = buildTelemetry();
        const greet = state.agentPersona === 'kids'
          ? '小朋友你好呀，我是住在山顶的小星✨ 要不要一起关灯找今晚最亮的星？'
          : `你好呀，我是守在 791 米观星台的小星。今晚是${tel.moon.phaseName}，要不要为你熄灯看星？`;
        appendAgentMessage('assistant', greet, { voiceClip: 'welcome' });
        if (!suppressWelcomeVoice && state.agentVoice) {
          playAgentVoice({ clipId: 'welcome', text: greet });
        }
      }
    }
  }

  function closeAgentDock() {
    state.agentOpen = false;
    agentTurnSeq++;
    cancelVoiceInput();
    cancelCinematicTour();
    const dock = document.getElementById('agent-dock');
    if (dock) dock.hidden = true;
    const orb = document.getElementById('btn-open-agent');
    if (orb) orb.classList.toggle('hidden-orb', state.sheet !== 'vr');
    stopAgentVoice();
    syncStagePresets();
  }

  function openStationSub(sub) {
    const target = ['merch', 'homestay', 'study', 'drama'].includes(sub) ? sub : 'merch';
    state.stationSub = target;
    document.querySelectorAll('.stab-btn').forEach((b) => b.classList.toggle('active', b.dataset.sub === target));
    ['merch', 'homestay', 'study', 'drama'].forEach((k) => {
      const el = document.getElementById(`spane-${k}`);
      if (el) el.hidden = k !== target;
    });
  }

  function syncDramaPanorama(dramaId) {
    ensureVRTexture('night');
    state.minutes = 1200;
    state.blackout = true;
    const slider = document.getElementById('time-slider');
    if (slider) slider.value = 1200;
    setNightVision(false);
    syncLightLabels();
    if (dramaId === 'ep01') {
      const pos = resolveStarPos('capella');
      state.selectedStarId = pos.id;
      flyTo(pos.az, SE.clamp(pos.alt, 14, 62), 96, { cinematic: true, lockStarId: pos.id });
    } else if (dramaId === 'ep03') {
      const pos = resolveStarPos('polaris');
      state.selectedStarId = pos.id;
      flyTo(pos.az, SE.clamp(pos.alt, 18, 62), 94, { cinematic: true, lockStarId: pos.id });
    } else {
      // ep02: One-tap blackout revealing the full 791m Yanshan Milky Way!
      flyTo(BLACKOUT_YAW, BLACKOUT_PITCH, BLACKOUT_FOV, { cinematic: true });
    }
    syncStagePresets();
  }

  function renderDramaCards() {
    const box = document.getElementById('drama-list');
    if (!box || !Agent) return;
    box.innerHTML = Agent.DRAMAS.map((d) => `
      <div class="drama-card" data-drama-card="${d.id}">
        <div class="drama-head">
          <span class="drama-ep">${d.ep}</span>
          <span class="drama-tag">${d.tag}</span>
        </div>
        <b>《${d.title}》</b>
        <p class="drama-script">${d.script}</p>
        <div class="drama-actions">
          <button type="button" class="mini-pill drama-view-vr-btn" data-drama-vr="${d.id}">看背景星空</button>
          <button type="button" class="mini-pill drama-play-btn" data-read-drama="${d.id}">
            <svg viewBox="0 0 24 24" width="12" height="12" aria-hidden="true" style="vertical-align:-1.5px;margin-right:3px;"><path d="M11 5.5 L6.5 9.5 H3.5 V14.5 H6.5 L11 18.5 Z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="M15 9.2 C16.4 10.6 16.4 13.4 15 14.8 M17.8 6.8 C20.4 9.6 20.4 14.4 17.8 17.2" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>听小星讲这段
          </button>
        </div>
      </div>
    `).join('');
    box.querySelectorAll('[data-read-drama]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const d = Agent.DRAMAS.find((x) => x.id === btn.dataset.readDrama);
        if (!d) return;
        if (activeSpeakingBtn === btn) {
          stopAgentVoice();
          return;
        }
        syncDramaPanorama(d.id);
        state.activeDramaId = d.id;
        const clipId = d.voiceClip || `drama_${d.id}`;
        playAgentVoice({ clipId, text: d.script, forceEnabled: true, force: true, activeBtn: btn });
        toast(`小星正在讲《${d.title}》· 背景星空已同步`);
      });
    });
    box.querySelectorAll('[data-drama-vr]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const d = Agent.DRAMAS.find((x) => x.id === btn.dataset.dramaVr);
        if (!d) return;
        const playBtn = box.querySelector(`[data-read-drama="${d.id}"]`);
        openSheet('vr');
        const toastEl = document.getElementById('toast');
        if (toastEl) toastEl.classList.remove('show');
        syncDramaPanorama(d.id);
        if (state.activeDramaId !== d.id) {
          state.activeDramaId = d.id;
          const clipId = d.voiceClip || `drama_${d.id}`;
          playAgentVoice({ clipId, text: d.script, forceEnabled: true, force: true, activeBtn: playBtn });
        }
        dramaDirectorActive = true;
        showDirectorPill(`正在播报《${d.title}》· 划屏边听边环顾`);
      });
    });
  }

  // ==================== SHEET NAVIGATION & PRESETS ====================
  function openSheet(rawName) {
    const alias = { preview: 'vr', card: 'film' }[rawName] || rawName;
    const target = ['vr', 'dome', 'film', 'window', 'station'].includes(alias) ? alias : 'vr';
    state.sheet = target;

    ['dome', 'film', 'window', 'station'].forEach((k) => {
      const el = document.getElementById(`sheet-${k}`);
      if (el) el.hidden = target !== k;
    });
    document.querySelectorAll('.cnav-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.sheet === (target === 'window' ? 'vr' : target));
    });
    document.getElementById('btn-open-window').classList.toggle('active', target === 'window');

    const orb = document.getElementById('btn-open-agent');
    if (orb) orb.classList.toggle('hidden-orb', target !== 'vr' || state.agentOpen);

    if (target !== 'vr') {
      dismissOrbNudge();
      cancelVoiceInput();
      cancelCinematicTour();
      hideFocusCard();
      if (state.agentOpen) {
        state.agentOpen = false;
        const dock = document.getElementById('agent-dock');
        if (dock) dock.hidden = true;
      }
    }
    if (target === 'dome') renderDomeView();
    if (target === 'film') {
      preloadFilmPhotos();
      if (vr && state.filmPhotoKey === 'vr_live') {
        state.filmVrSnapshot = vr.captureSnapshot(document.getElementById('vr-overlay-canvas'));
      }
      populateFilmControls();
      renderFilmCard();
    }
    if (target === 'window') renderRemoteWindow();
    if (target === 'station') openStationSub(state.stationSub);
    syncStagePresets();
  }

  function setNightVision(on) {
    state.nightVision = on;
    document.body.classList.toggle('night-vision', on);
    const btn = document.getElementById('btn-night-vision');
    btn.classList.toggle('active', on);
    document.getElementById('nv-label').textContent = on ? '红光开' : '红光';
    drawStageStars();
    if (state.sheet === 'dome') renderDomeView();
    if (state.sheet === 'window') renderRemoteWindow();
  }

  function applyPreset(preset) {
    document.querySelectorAll('.stage-btn[data-preset]').forEach((b) => b.classList.toggle('active', b.dataset.preset === preset));
    if (preset === 'day') {
      ensureVRTexture('day');
      state.minutes = 960; state.blackout = false;
      document.getElementById('time-slider').value = 960;
      setNightVision(false); syncLightLabels(); openSheet('vr'); flyTo(HERO_YAW, HERO_PITCH, HERO_FOV);
    } else if (preset === 'bluehour') {
      state.minutes = 1115; state.blackout = false;
      document.getElementById('time-slider').value = 1115;
      setNightVision(false); syncLightLabels(); openSheet('vr'); flyTo(HERO_YAW, HERO_PITCH, HERO_FOV);
    } else if (preset === 'blackout') {
      ensureVRTexture('night');
      state.minutes = 1200; state.blackout = true;
      document.getElementById('time-slider').value = 1200;
      setNightVision(false); syncLightLabels(); openSheet('vr'); flyTo(BLACKOUT_YAW, BLACKOUT_PITCH, BLACKOUT_FOV);
    } else if (preset === 'agent') {
      unlockAgentAudio();
      setNightVision(false); openAgentDock(false, true);
      askXiaoXing('熄灯看星');
    } else if (preset === 'station') {
      setNightVision(false); openSheet('station'); openStationSub('homestay');
    } else if (preset === 'dome') {
      state.minutes = 1200; state.selectedStarId = 'capella';
      document.getElementById('time-slider').value = 1200;
      setNightVision(true); syncLightLabels(); openSheet('dome');
    } else if (preset === 'film') {
      state.minutes = 1200; state.blackout = true; state.selectedStarId = 'capella';
      setNightVision(false); syncLightLabels(); openSheet('film');
    } else if (preset === 'window') {
      setNightVision(false); openSheet('window');
    }
  }

  function renderGauge() {
    const res = SE.gauge();
    const box = document.getElementById('stage-gauge');
    const week = SE.weekForecast(new Date());
    const moon = week[0] || SE.moonInfo(new Date());
    document.getElementById('hud-moon-text').textContent = `${moon.phaseName.slice(0, 2)} ${moon.illum}%`;
    if (!box) return;
    box.innerHTML =
      res.map((r) => `<div>${r.name} (${r.en}) · <b>${r.az.toFixed(1)}° / ${r.alt.toFixed(1)}°</b> <span class="gauge-ok">${r.passed ? '✓' : '—'}</span></div>`).join('') +
      `<div style="margin-top:4px;opacity:0.82">今晚月相：${moon.phaseName} (${moon.illum}%) · 暗夜${moon.grade}</div>`;
  }

  // ==================== INIT ====================
  function init() {
    const params = new URLSearchParams(location.search);
    if (params.get('embed') === '1') document.body.classList.add('embed-mobile');

    vr = new VREngine(document.getElementById('vr-canvas'));
    let blueLoaded = false;
    const hideLoader = () => {
      const ld = document.getElementById('vr-loader');
      if (ld) ld.classList.add('hidden');
    };
    const startBlueHD = () => {
      if (vrTexStarted.blue) return;
      vrTexStarted.blue = true;
      // Large 300KB+ HD panoramas stream from high-bandwidth same-origin ./assets/ without crowding vodex.studio API/TTS/ASR pipe!
      vr.loadTexture('blue', './assets/pano_blue.jpg', () => {
        blueLoaded = true;
        if (vr) vr.render(performance.now() / 1000);
        hideLoader();
        ensureVRTexture('night');
      }, { quality: 'hd' });
    };
    // Stage 1: Instant 37.8KB progressive first-frame preview from domestic 101ms-TTFB vodex.studio (with ./assets/ fallback)
    vrTexStarted.blueLite = true;
    vr.loadTexture('blue', assetUrls('pano_blue_lite.jpg'), (_k, img) => {
      if (img) {
        blueLoaded = true;
        if (vr) vr.render(performance.now() / 1000);
        hideLoader();
      }
      startBlueHD();
    }, { quality: 'lite' });
    setTimeout(() => { if (!vrTexStarted.blue) startBlueHD(); }, 1800);
    setTimeout(() => { if (!blueLoaded) hideLoader(); }, 2200);

    // Defer proxy health probe & secondary darkroom photos to keep first 1s bandwidth 100% for 360° first frame!
    setTimeout(() => {
      if (Agent && typeof Agent.probeProxyHealth === 'function') {
        Agent.probeProxyHealth().catch(() => {});
      }
    }, 900);
    setTimeout(() => preloadFilmPhotos(), 6000);
    renderGauge();
    drawStageStars();
    const handleViewportResize = () => {
      drawStageStars();
      invalidateOverlaySize();
      if (vr) vr.invalidateSize();
    };
    window.addEventListener('resize', handleViewportResize);
    window.addEventListener('orientationchange', () => setTimeout(handleViewportResize, 120));

    bindVRInteractions();
    bindDomeInteractions();

    // Smart Device-Aware Default-ON Gyroscope Onboarding
    const needsIOSPerm = typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function';
    const isTouchMobile = ('ontouchstart' in window) || navigator.maxTouchPoints > 0;
    const hintBtn = document.getElementById('vr-hint');
    const hintTxt = document.getElementById('vr-hint-text');
    const hintSub = document.getElementById('vr-hint-sub');

    if (isTouchMobile) {
      // Auto-arm on both Android (instant auto-ON) AND already-granted iOS sessions!
      gyro.autoPending = true;
      if (needsIOSPerm) {
        // iPhone Safari / WeChat: unmistakable 1-tap glowing pill (stays until tapped or user drags)
        if (hintTxt) hintTxt.textContent = '轻点开启 360° 陀螺仪 · 举机环顾';
        if (hintSub) hintSub.textContent = '划屏也能环顾 · 右上可随时开关';
      } else {
        // Android: activates automatically on first sensor tick (<50ms); graceful fallback if emulator/no-sensor
        if (hintBtn) hintBtn.classList.add('is-passive');
        if (hintTxt) hintTxt.textContent = '正在接入 360° 陀螺仪 · 转动手机环顾';
        if (hintSub) hintSub.textContent = '划屏也能环顾 · 右上可随时开关';
        setTimeout(() => {
          if (!state.gyroOn && !state.interacted) {
            gyro.autoPending = false;
            if (hintTxt) hintTxt.textContent = '划屏 360° 环顾 791m 观星台';
            if (hintSub) hintSub.textContent = '右上角可随时切换陀螺仪或暗夜红光';
            setTimeout(() => dismissHint(true), 4200);
          }
        }, 2800);
      }
    } else {
      // Desktop preview shell
      if (hintBtn) hintBtn.classList.add('is-passive');
      if (hintTxt) hintTxt.textContent = '拖动画面 · 360° 环顾 791m 观星台';
      if (hintSub) hintSub.textContent = '手机扫码自动体验陀螺仪体感 · 右上角随时开关';
      setTimeout(() => dismissHint(true), 5500);
    }

    // Top HUD & Bottom Capsule controls (with discreet 5-tap stage host Easter egg on top-left brand pill!)
    document.getElementById('btn-reset-view').addEventListener('click', () => {
      const now = Date.now();
      brandTapTimes = brandTapTimes.filter((t) => now - t < 2500);
      brandTapTimes.push(now);
      if (brandTapTimes.length >= 5) {
        brandTapTimes = [];
        openHiddenStageModal();
        toast('已进入内部云端引擎设置');
        return;
      }
      openSheet('vr');
      flyTo(HERO_YAW, HERO_PITCH, HERO_FOV);
      if (brandTapTimes.length === 1) toast('已复位 791m 观星台视角');
    });
    document.getElementById('btn-open-window').addEventListener('click', () => {
      openSheet(state.sheet === 'window' ? 'vr' : 'window');
    });
    document.getElementById('btn-night-vision').addEventListener('click', () => {
      setNightVision(!state.nightVision);
      toast(state.nightVision ? '已开启 DarkSky 暗夜红光护眼' : '已切回原色星穹模式');
    });

    document.getElementById('time-slider').addEventListener('input', (e) => {
      dismissHint();
      cancelCinematicTour();
      state.minutes = Number(e.target.value);
      if (state.minutes > 1130) ensureVRTexture('night');
      if (state.minutes < 1070) ensureVRTexture('day');
      if (state.blackout && state.minutes < 1140) state.blackout = false;
      syncLightLabels();
      syncStagePresets();
    });

    document.querySelectorAll('.mark-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        dismissHint();
        cancelCinematicTour();
        state.minutes = Number(btn.dataset.min);
        if (state.minutes >= 1160) ensureVRTexture('night');
        if (state.minutes <= 1040) ensureVRTexture('day');
        document.getElementById('time-slider').value = state.minutes;
        state.blackout = false;
        syncLightLabels();
        syncStagePresets();
        if (state.minutes === 960) flyTo(HERO_YAW, HERO_PITCH, HERO_FOV, { cinematic: true });
        else if (state.minutes === 1115) flyTo(HERO_YAW, HERO_PITCH, HERO_FOV, { cinematic: true });
        else flyTo(BLACKOUT_YAW, 16, 106, { cinematic: true });
      });
    });

    // Native iOS swipe-down-to-dismiss on all bottom sheets
    ['dome', 'film', 'window', 'station'].forEach((k) => {
      const sheet = document.getElementById(`sheet-${k}`);
      const panel = sheet.querySelector('.sheet-panel');
      const head = sheet.querySelector('.sheet-head');
      const grab = sheet.querySelector('.sheet-grabber');
      let startY = 0, dy = 0, pulling = false;
      const begin = (ev) => {
        if (ev.target.closest('button')) return;
        pulling = true; dy = 0;
        startY = ev.touches ? ev.touches[0].clientY : ev.clientY;
        panel.classList.add('dragging');
      };
      const move = (ev) => {
        if (!pulling) return;
        const y = ev.touches ? ev.touches[0].clientY : ev.clientY;
        dy = Math.max(0, y - startY);
        panel.style.transform = `translateY(${dy}px)`;
      };
      const finish = () => {
        if (!pulling) return;
        pulling = false;
        panel.classList.remove('dragging');
        panel.style.transform = '';
        if (dy > 76) openSheet('vr');
      };
      [head, grab].forEach((el) => {
        if (!el) return;
        el.addEventListener('touchstart', begin, { passive: true });
        el.addEventListener('touchmove', move, { passive: true });
        el.addEventListener('touchend', finish);
      });
    });

    document.getElementById('btn-blackout').addEventListener('click', () => {
      ensureVRTexture('night');
      dismissHint();
      cancelCinematicTour();
      state.blackout = !state.blackout;
      if (state.blackout && state.minutes < 1160) {
        state.minutes = 1200;
        document.getElementById('time-slider').value = 1200;
      }
      syncLightLabels();
      syncStagePresets();
      if (state.blackout) {
        flyTo(BLACKOUT_YAW, BLACKOUT_PITCH, BLACKOUT_FOV, { cinematic: true });
        toast('木楼景观灯已一键全灭 · 进入零光污染观星态');
      } else {
        flyTo(HERO_YAW, HERO_PITCH, HERO_FOV, { cinematic: true });
        toast('已恢复木楼 2200K 游览微光');
      }
    });

    document.querySelectorAll('.cnav-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const s = btn.dataset.sheet;
        if (s === 'vr' && state.sheet === 'vr') {
          flyTo(HERO_YAW, HERO_PITCH, HERO_FOV);
        } else {
          openSheet(s);
        }
      });
    });

    document.querySelectorAll('[data-close-sheet]').forEach((b) => {
      b.addEventListener('click', () => openSheet('vr'));
    });
    ['dome', 'film', 'window', 'station'].forEach((k) => {
      document.getElementById(`sheet-${k}`).addEventListener('click', (e) => {
        if (e.target.id === `sheet-${k}`) openSheet('vr');
      });
    });

    // V5 Living 小星 Companion Dock, Voice Input & Hidden Stage Engine Config Bindings
    const openAgentFromTrigger = () => {
      dismissOrbNudge();
      const box = document.getElementById('agent-messages');
      const willPlayWelcomeNow = Boolean(box && box.children.length === 0 && state.agentHistory.length === 0 && state.agentVoice);
      if (!willPlayWelcomeNow) unlockAgentAudio();
      openAgentDock();
    };
    document.getElementById('btn-open-agent').addEventListener('click', openAgentFromTrigger);
    const orbNudgeBtn = document.getElementById('orb-nudge');
    if (orbNudgeBtn) orbNudgeBtn.addEventListener('click', openAgentFromTrigger);
    document.getElementById('btn-close-agent').addEventListener('click', closeAgentDock);
    const micBtn = document.getElementById('btn-agent-mic');
    if (micBtn) micBtn.addEventListener('click', () => startVoiceInput());
    const recCancelBtn = document.getElementById('btn-rec-cancel');
    if (recCancelBtn) recCancelBtn.addEventListener('click', () => cancelVoiceInput());
    const recSendBtn = document.getElementById('btn-rec-send');
    if (recSendBtn) recSendBtn.addEventListener('click', () => stopVoiceInput());
    document.getElementById('btn-agent-voice').addEventListener('click', () => {
      state.agentVoice = !state.agentVoice;
      state.voiceEnabled = state.agentVoice;
      syncVoiceUI();
      if (state.agentVoice) {
        unlockAgentAudio();
        toast('已开启小星语音播报');
      } else {
        stopAgentVoice();
        toast('已切换为静音模式');
      }
    });
    document.getElementById('btn-mm-test').addEventListener('click', async (e) => {
      if (!Agent) return;
      const btn = e.currentTarget;
      const st = document.getElementById('mm-test-status');
      const overrideCfg = {
        apiUrl: document.getElementById('mm-url-input').value.trim(),
        model: document.getElementById('mm-model-input').value.trim(),
        apiKey: document.getElementById('mm-key-input').value.trim(),
        ttsUrl: (document.getElementById('mm-tts-input') ? document.getElementById('mm-tts-input').value.trim() : '')
      };
      btn.disabled = true;
      if (st) {
        st.className = 'mm-test-status is-busy';
        st.textContent = '正在实测连通性与响应延迟...';
      }
      try {
        const r = typeof Agent.testConnection === 'function'
          ? await Agent.testConnection(overrideCfg)
          : { ok: false, latencyMs: 0, message: '当前模块未提供测速接口' };
        if (st) {
          const isLocalReady = r.mode === 'local';
          st.className = `mm-test-status ${r.ok ? 'is-ok' : isLocalReady ? 'is-local' : 'is-err'}`;
          const msg = r.message || (r.ok ? '连通成功' : '连通失败');
          const needMs = typeof r.latencyMs === 'number' && r.latencyMs > 0 && !msg.includes('ms');
          const prefix = r.ok ? '✓' : isLocalReady ? '✦' : '×';
          st.textContent = `${prefix} ${msg}${needMs ? ` · ${r.latencyMs}ms` : ''}`;
        }
      } catch (_) {
        if (st) {
          st.className = 'mm-test-status is-err';
          st.textContent = '× 网络异常 · 现场将自动 0ms 切回离线内核';
        }
      } finally {
        btn.disabled = false;
      }
    });
    document.getElementById('btn-close-mm-cfg').addEventListener('click', () => { document.getElementById('mm-config-modal').hidden = true; });
    document.getElementById('mm-config-modal').addEventListener('click', (e) => { if (e.target.id === 'mm-config-modal') e.target.hidden = true; });
    document.getElementById('btn-mm-save').addEventListener('click', () => {
      if (!Agent) return;
      Agent.saveConfig({
        apiUrl: document.getElementById('mm-url-input').value,
        model: document.getElementById('mm-model-input').value,
        apiKey: document.getElementById('mm-key-input').value,
        ttsUrl: document.getElementById('mm-tts-input') ? document.getElementById('mm-tts-input').value : ''
      });
      document.getElementById('mm-config-modal').hidden = true;
      toast(Agent.hasLiveLLM() ? '已启用本机云端对话引擎' : '已切回离线星历内核');
    });
    document.getElementById('btn-mm-clear').addEventListener('click', () => {
      if (!Agent) return;
      Agent.saveConfig({ apiKey: '', apiUrl: '', model: '', ttsUrl: '' });
      document.getElementById('mm-config-modal').hidden = true;
      toast('已清除本机密钥，切回离线内核');
    });
    document.querySelectorAll('#agent-chips .agent-chip').forEach((chip) => {
      chip.addEventListener('click', () => {
        if (typeof chip.scrollIntoView === 'function') {
          chip.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
        }
        askXiaoXing(chip.dataset.ask, { isPresetChip: true });
      });
    });
    document.getElementById('agent-form').addEventListener('submit', (e) => {
      e.preventDefault();
      unlockAgentAudio();
      const inp = document.getElementById('agent-input');
      const v = inp.value.trim();
      if (!v) return;
      inp.value = '';
      askXiaoXing(v, { isPresetChip: false });
    });

    // V5 Starlight Station Bindings
    renderDramaCards();
    document.querySelectorAll('.stab-btn').forEach((b) => {
      b.addEventListener('click', () => openStationSub(b.dataset.sub));
    });
    document.querySelectorAll('#merch-channel-chips .chip').forEach((c) => {
      c.addEventListener('click', () => {
        document.querySelectorAll('#merch-channel-chips .chip').forEach((x) => x.classList.remove('active'));
        c.classList.add('active');
        state.merchChannel = c.dataset.chan;
      });
    });
    document.getElementById('btn-merch-reserve').addEventListener('click', () => {
      const code = `ST-${String(Date.now()).slice(-4)}`;
      const box = document.getElementById('merch-voucher');
      box.hidden = false;
      box.innerHTML = `<strong>✓ 预约码 ${code}</strong><br />方式：${state.merchChannel} · 凭码于汤河口星光驿站或合作民宿前台领取。`;
      toast(`已生成预约码 ${code}`);
    });
    document.getElementById('btn-verify-homestay').addEventListener('click', () => {
      const code = (document.getElementById('homestay-code-input').value || '').trim().toUpperCase();
      if (!code) { toast('请输入礼遇码（体验码 THK-791）'); return; }
      state.homestayUnlocked = true;
      state.homestayCode = code;
      const card = document.getElementById('homestay-card');
      if (card) {
        card.classList.remove('is-unlocked');
        void card.offsetWidth;
        card.classList.add('is-unlocked');
      }
      const st = document.getElementById('homestay-status');
      st.classList.add('unlocked');
      st.innerHTML = `<strong>✦ 已解锁联名礼遇 ${code}</strong> · 35mm 金印底片已开启，并可于前台领取纪念透卡。`;
      const goFilmBtn = document.getElementById('btn-homestay-go-film');
      if (goFilmBtn) goFilmBtn.hidden = false;
      if (state.agentVoice) {
        playAgentVoice({ clipId: 'homestay_gift', text: '欢迎入住汤河口联名小院！专属金印底片边框已经为你点亮，快拍一张今晚的星光纪念照吧。' });
      } else {
        unlockAgentAudio();
      }
      toast(`礼遇码 ${code} 已核销 · 金印底片已解锁`);
    });
    document.getElementById('btn-homestay-go-film').addEventListener('click', () => {
      openSheet('film');
      toast('已载入民宿联名 35mm 金印暗房');
    });
    document.getElementById('btn-launch-kids-agent').addEventListener('click', () => {
      unlockAgentAudio();
      openAgentDock(true, true);
      askXiaoXing('带小朋友听个星空故事');
    });
    document.getElementById('btn-study-book').addEventListener('click', () => {
      const code = `EDU-${String(Date.now()).slice(-4)}`;
      const box = document.getElementById('study-voucher');
      if (box) {
        box.hidden = false;
        box.innerHTML = `<strong>✓ 亲子观星预约号 ${code}</strong><br />含北纬 41° 旋转星盘、35mm 星空透卡与小星伴游，晴雨皆可开启。`;
      }
      toast(`已生成预约号 ${code}`);
    });

    // Focus popover actions
    document.getElementById('btn-focus-close').addEventListener('click', hideFocusCard);
    document.getElementById('btn-focus-film').addEventListener('click', () => openSheet('film'));
    const focusAskBtn = document.getElementById('btn-focus-ask');
    if (focusAskBtn) {
      focusAskBtn.addEventListener('click', () => {
        const lm = state.recentLandmark;
        hideFocusCard();
        unlockAgentAudio();
        openAgentDock(false, true);
        askXiaoXing(lm ? `介绍一下${lm.title}是怎么设计的？` : '介绍一下观星台的空间设计亮点');
      });
    }

    // Dome controls
    document.getElementById('btn-reset-north').addEventListener('click', () => {
      state.domeRotation = 0; state.domeVelocity = 0; renderDomeView(); toast('星盘已复位正北 N');
    });
    document.getElementById('btn-compass').addEventListener('click', async (e) => {
      const btn = e.currentTarget;
      const wantOn = !state.compassOn;
      if (wantOn && typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {
        try {
          const perm = await DeviceOrientationEvent.requestPermission();
          if (perm !== 'granted') { toast('未授予罗盘权限，可直接手指拖转星盘'); return; }
        } catch (_) {
          toast('请直接手指拖转星盘');
          return;
        }
      }
      state.compassOn = wantOn;
      btn.classList.toggle('active', state.compassOn);
      toast(state.compassOn ? '已接入实时罗盘（也可随时点按关闭）' : '已切回手动拖转模式');
      renderDomeView();
    });
    document.getElementById('btn-aim-star-vr').addEventListener('click', () => {
      ensureVRTexture('night');
      const sel = SE.position(SE.stars.find((s) => s.id === state.selectedStarId) || SE.stars[3], getActiveDate());
      if (state.minutes < 1140) { state.minutes = 1200; document.getElementById('time-slider').value = 1200; }
      state.blackout = true; syncLightLabels();
      openSheet('vr');
      flyTo(sel.az, SE.clamp(sel.alt, 10, 72), 92, { cinematic: true, lockStarId: sel.id });
      setTimeout(() => showStarFocus(sel), 480);
    });
    document.getElementById('btn-claim-star').addEventListener('click', () => openSheet('film'));

    // Film controls
    document.querySelectorAll('.stock-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.stock-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        state.filmStock = btn.dataset.stock;
        renderFilmCard();
      });
    });
    document.querySelectorAll('[data-photo]').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('[data-photo]').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        state.filmCustomImg = null;
        state.filmPhotoKey = btn.dataset.photo;
        if (state.filmPhotoKey === 'vr_live' && vr) {
          state.filmVrSnapshot = vr.captureSnapshot(document.getElementById('vr-overlay-canvas'));
        }
        renderFilmCard();
      });
    });
    document.getElementById('photo-upload').addEventListener('change', (e) => {
      const f = e.target.files && e.target.files[0];
      if (!f) return;
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => { state.filmCustomImg = img; renderFilmCard(); toast('已载入你的相册照片'); };
        img.src = reader.result;
      };
      reader.readAsDataURL(f);
    });
    document.getElementById('btn-toggle-reticle').addEventListener('click', (e) => {
      state.filmReticle = !state.filmReticle;
      e.currentTarget.classList.toggle('active', state.filmReticle);
      renderFilmCard();
    });
    document.getElementById('btn-export-png').addEventListener('click', exportFilmCard);
    document.getElementById('btn-close-export').addEventListener('click', () => { document.getElementById('export-modal').hidden = true; });
    document.getElementById('export-modal').addEventListener('click', (e) => { if (e.target.id === 'export-modal') e.target.hidden = true; });
    document.getElementById('btn-download-file').addEventListener('click', () => {
      if (!state.lastExportUrl) return;
      const a = document.createElement('a');
      a.href = state.lastExportUrl;
      a.download = `星迹银河谷_35mm底片_${state.selectedStarId}.png`;
      a.click();
      toast('已触发下载（微信内请直接长按上方图片保存）');
    });
    document.getElementById('btn-share-native').addEventListener('click', async () => {
      try {
        const blob = await (await fetch(state.lastExportUrl)).blob();
        const file = new File([blob], '星迹银河谷_35mm底片.png', { type: 'image/png' });
        if (navigator.canShare && navigator.canShare({ files: [file] })) {
          await navigator.share({ title: '星迹·银河谷 35mm 星光底片', files: [file] });
        }
      } catch (_) {}
    });

    document.getElementById('btn-copy-coord').addEventListener('click', () => {
      const text = '怀柔汤河口镇小梁前 791m 观星台 (40.88°N, 116.53°E)';
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(() => toast('已复制小梁前观星台坐标')).catch(() => toast(text));
      } else toast(text);
    });

    document.querySelectorAll('.stage-btn[data-preset]').forEach((btn) => {
      btn.addEventListener('click', () => applyPreset(btn.dataset.preset));
    });

    // Query param deep links
    const initTab = params.get('tab');
    const initDate = params.get('date');
    const initTime = params.get('time');
    const initNV = params.get('nv') === '1';
    const initBO = params.get('blackout') === '1';
    const initYaw = params.get('yaw');
    const initPitch = params.get('pitch');
    if (initDate && /^\d{4}-\d{2}-\d{2}$/.test(initDate)) {
      state.demoDate = initDate;
    }
    if (initTime && /^\d{2}:\d{2}$/.test(initTime)) {
      const [hh, mm] = initTime.split(':').map(Number);
      state.minutes = SE.clamp(hh * 60 + mm, 960, 1380);
      document.getElementById('time-slider').value = state.minutes;
    }
    if (initBO) {
      state.blackout = true;
      ensureVRTexture('night');
    }
    if (state.minutes < 1060) ensureVRTexture('day');
    if (state.minutes > 1140) ensureVRTexture('night');
    if (initYaw != null && !Number.isNaN(Number(initYaw))) {
      state.yaw = Number(initYaw); state.autoOrbit = false;
    } else if (!initTab && !initBO && !initTime) {
      // Silky cinematic entrance crane sweep on default mobile scan!
      state.yaw = -60;
      state.pitch = 13;
      state.fov = 112;
      state.autoOrbit = false;
      animTarget = { yaw: HERO_YAW, pitch: HERO_PITCH, fov: HERO_FOV, slow: true, resumeOrbit: true, entrance: true };
    }
    if (initPitch != null && !Number.isNaN(Number(initPitch))) { state.pitch = SE.clamp(Number(initPitch), -52, 78); state.autoOrbit = false; }

    // Set initial GPU weights immediately for zero flash on deep-link shots
    const initW = computeTargetWeights();
    state.curWDay = initW.day; state.curWBlue = initW.blue; state.curWNight = initW.night; state.curNV = initNV ? 1 : 0;

    restoreAgentContext();
    syncLightLabels();
    syncVoiceUI();
    setNightVision(initNV);
    openSheet(initTab || 'vr');
    const initSub = params.get('sub');
    if (initTab === 'station' && initSub) openStationSub(initSub);
    if (params.get('agent') === '1') {
      const initAsk = params.get('ask');
      openAgentDock(params.get('kids') === '1', Boolean(initAsk));
      if (initAsk) askXiaoXing(initAsk);
    } else if (!initTab) {
      scheduleOrbNudge();
    }
    startRenderLoop();

    globalThis.__STAR_TRACE_APP__ = {
      state, vr, gyro, openSheet, setNightVision, applyPreset, flyTo,
      toggleGyroscope, deviceToLookVec, recalibrateGyroTo,
      openAgentDock, closeAgentDock, askXiaoXing, openStationSub,
      runCinematicTour, cancelCinematicTour, startPanoramicOrbit, focusLandmarkById,
      executeAgentAction, exportFilmCard,
      openHiddenStageModal, playAgentVoice, stopAgentVoice,
      startVoiceInput, stopVoiceInput, cancelVoiceInput, setVoiceInputUI, updateRecWaveLevel,
      syncDramaPanorama, recordRecentLandmark, showLandmarkFocus, showStarFocus, hideFocusCard, dismissOrbNudge, scheduleOrbNudge,
      saveAgentContext, restoreAgentContext, clearAgentContext,
      gauge: SE.gauge, moonInfo: SE.moonInfo
    };

    if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
      const hadController = Boolean(navigator.serviceWorker.controller);
      let swReloadScheduled = false;
      const triggerSafeUpgradeReload = () => {
        if (!hadController || swReloadScheduled) return;
        try {
          if (sessionStorage.getItem('st_sw_reloaded_v9') === '1') return;
          sessionStorage.setItem('st_sw_reloaded_v9', '1');
        } catch (_) {
          return;
        }
        swReloadScheduled = true;
        location.reload();
      };
      navigator.serviceWorker.addEventListener('controllerchange', triggerSafeUpgradeReload);
      navigator.serviceWorker.addEventListener('message', (ev) => {
        if (ev && ev.data && ev.data.type === 'SW_UPGRADED') {
          triggerSafeUpgradeReload();
        }
      });
      navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' })
        .then((reg) => {
          if (reg && typeof reg.update === 'function') reg.update().catch(() => {});
        })
        .catch(() => {});
    }
  }

  document.addEventListener('DOMContentLoaded', init);
})();
