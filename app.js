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

  const state = {
    sheet: 'vr',           // 'vr' | 'dome' | 'film' | 'window'
    demoDate: '2026-11-25',
    minutes: 1115,         // 18:35 blue hour default
    blackout: false,
    nightVision: false,
    gyroOn: false,
    autoOrbit: true,
    interacted: false,
    yaw: HERO_YAW,
    pitch: HERO_PITCH,
    targetYaw: HERO_YAW,
    targetPitch: HERO_PITCH,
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
    meteors: []
  };

  let vr = null;
  let vrHitTargets = [];
  const loadedImages = {};

  function preloadFilmPhotos() {
    PHOTO_KEYS.forEach((k) => {
      const img = new Image();
      img.src = `./assets/${k}.jpg`;
      img.onload = () => {
        loadedImages[k] = img;
        if (state.sheet === 'film') renderFilmCard();
      };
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

  function toast(msg) {
    const el = document.getElementById('toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(() => el.classList.remove('show'), 2200);
  }

  function dismissHint() {
    if (!state.interacted) {
      state.interacted = true;
      const hint = document.getElementById('vr-hint');
      if (hint) hint.classList.add('fade-out');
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

  // ==================== 3D SPHERICAL OVERLAY (REAL 40.88°N STARS + HOTSPOTS + METEORS) ====================
  function drawVROverlay(nowSec) {
    const cvs = document.getElementById('vr-overlay-canvas');
    if (!cvs || !vr) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = cvs.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const cw = Math.round(rect.width * dpr);
    const ch = Math.round(rect.height * dpr);
    if (cvs.width !== cw || cvs.height !== ch) {
      cvs.width = cw; cvs.height = ch;
    }

    const ctx = cvs.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, rect.width, rect.height);

    const basis = vr.getCameraBasis();
    const dt = getActiveDate();
    const isNV = state.nightVision;
    const skyVisibility = SE.clamp(state.curWNight * 1.15 + state.curWBlue * 0.52, 0, 1);
    vrHitTargets = [];

    // Update live top azimuth compass text
    const compassAz = SE.wrap(vr.yaw);
    const pitchStr = `${vr.pitch >= 0 ? '+' : ''}${Math.round(vr.pitch)}°`;
    document.getElementById('compass-readout').textContent = `${SE.direction(compassAz)} ${Math.round(compassAz)}° · 仰角 ${pitchStr}`;

    // 1. Real 40.88°N Constellation Lines projected onto 3D VR Sky Dome!
    if (skyVisibility > 0.18) {
      ctx.save();
      ctx.strokeStyle = isNV
        ? `rgba(236, 134, 96, ${0.26 * skyVisibility})`
        : `rgba(232, 190, 116, ${0.24 * skyVisibility})`;
      ctx.lineWidth = 1.05;
      SE.constellations.forEach((c) => {
        ctx.beginPath();
        let open = false;
        c.pts.forEach(([ra, dec]) => {
          const h = SE.toHorizontal(ra, dec, dt);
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
      const visibleStars = SE.sky(dt).filter((s) => s.alt > 14);
      const placedLabels = [];
      visibleStars.forEach((s) => {
        const p = vr.project(s.az, s.alt, basis);
        if (!p || !p.inView) return;
        const isSel = s.id === state.selectedStarId;
        const isBright = s.mag < 0.9 || s.id === 'polaris' || isSel;
        const pulse = 0.88 + 0.14 * Math.sin(nowSec * 2.5 + s.ra);
        const rGlow = (isSel ? 16 : isBright ? 11 : 6) * pulse;

        const g = ctx.createRadialGradient(p.x, p.y, 0.5, p.x, p.y, rGlow);
        g.addColorStop(0, isNV ? `rgba(255,200,170,${0.95 * skyVisibility})` : `rgba(255,248,228,${0.96 * skyVisibility})`);
        g.addColorStop(0.42, isNV ? `rgba(220,96,68,${0.42 * skyVisibility})` : `rgba(232,190,116,${0.42 * skyVisibility})`);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(p.x, p.y, rGlow, 0, Math.PI * 2); ctx.fill();

        if (isBright) {
          vrHitTargets.push({ type: 'star', data: s, x: p.x, y: p.y, r: 28 });

          ctx.strokeStyle = isNV
            ? `rgba(245,166,126,${(isSel ? 0.9 : 0.55) * skyVisibility})`
            : `rgba(248,223,165,${(isSel ? 0.92 : 0.52) * skyVisibility})`;
          ctx.lineWidth = isSel ? 1.3 : 0.95;
          ctx.beginPath(); ctx.arc(p.x, p.y, isSel ? 9 : 6.2, 0, Math.PI * 2); ctx.stroke();

          ctx.font = `${isSel ? 600 : 500} 10.5px "PingFang SC", sans-serif`;
          const tw = ctx.measureText(s.name).width;
          let lx = p.x + 11, ly = p.y + 3.5;
          if (lx + tw > rect.width - 14) lx = p.x - tw - 11;
          const collides = placedLabels.some((b) => lx < b.x + b.w + 8 && lx + tw + 8 > b.x && Math.abs(ly - b.y) < 16);
          if (!collides && p.y > 102 && p.y < rect.height - 155) {
            placedLabels.push({ x: lx, y: ly, w: tw });
            ctx.save();
            ctx.shadowColor = 'rgba(0,0,0,0.92)';
            ctx.shadowBlur = 5;
            ctx.fillStyle = isNV
              ? `rgba(255,212,190,${0.92 * skyVisibility})`
              : `rgba(250,242,224,${0.92 * skyVisibility})`;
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

    // 4. Subtle Architectural Spatial Hotspots + Auto-Revealing Micro Tag for Nearest Landmark
    const pinAlpha = state.blackout ? 0.28 : 0.90;
    let nearestLandmark = null;
    let nearestDist = Infinity;
    const projectedLandmarks = [];

    LANDMARKS.forEach((lm, idx) => {
      const p = vr.project(lm.yaw, lm.pitch, basis);
      if (!p || !p.inView || p.y < 110 || p.y > rect.height - 155) return;
      vrHitTargets.push({ type: 'landmark', data: lm, x: p.x, y: p.y, r: 30 });
      const centerDist = Math.hypot(p.ndcX, p.ndcY);
      projectedLandmarks.push({ lm, p, idx, centerDist });
      if (centerDist < nearestDist) { nearestDist = centerDist; nearestLandmark = lm.id; }
    });

    projectedLandmarks.forEach(({ lm, p, idx, centerDist }) => {
      const ringPulse = 10 + 4.5 * (0.5 + 0.5 * Math.sin(nowSec * 2.2 + idx * 1.4));
      ctx.save();
      ctx.strokeStyle = isNV ? `rgba(245,166,126,${0.48 * pinAlpha})` : `rgba(248,223,165,${0.54 * pinAlpha})`;
      ctx.lineWidth = 1.1;
      ctx.beginPath(); ctx.arc(p.x, p.y, ringPulse, 0, Math.PI * 2); ctx.stroke();

      ctx.fillStyle = isNV ? `rgba(22,6,8,${0.7 * pinAlpha})` : `rgba(9,14,27,${0.68 * pinAlpha})`;
      ctx.beginPath(); ctx.arc(p.x, p.y, 7.5, 0, Math.PI * 2); ctx.fill();

      ctx.strokeStyle = isNV ? `rgba(245,166,126,${0.92 * pinAlpha})` : `rgba(248,223,165,${0.96 * pinAlpha})`;
      ctx.lineWidth = 1.25;
      ctx.stroke();

      ctx.fillStyle = isNV ? `rgba(255,210,188,${pinAlpha})` : `rgba(255,245,216,${pinAlpha})`;
      ctx.beginPath(); ctx.arc(p.x, p.y, 2.6, 0, Math.PI * 2); ctx.fill();

      // Delicate floating spatial tag on the nearest landmark (hidden in blackout so pure sky shines)
      if (!state.blackout && lm.id === nearestLandmark && centerDist < 0.72) {
        const tagAlpha = SE.clamp(1 - (centerDist - 0.35) / 0.37, 0.25, 0.94);
        const label = `${lm.title} ›`;
        ctx.font = '500 10.5px "PingFang SC", sans-serif';
        const tw = ctx.measureText(label).width;
        const padX = 9, boxH = 22, boxW = tw + padX * 2;
        let bx = p.x + 15;
        if (bx + boxW > rect.width - 12) bx = p.x - boxW - 15;
        const by = p.y - boxH / 2;

        ctx.globalAlpha = tagAlpha;
        ctx.fillStyle = isNV ? 'rgba(22, 6, 8, 0.76)' : 'rgba(9, 14, 27, 0.72)';
        roundRect(ctx, bx, by, boxW, boxH, 11);
        ctx.fill();
        ctx.strokeStyle = isNV ? 'rgba(245, 166, 126, 0.45)' : 'rgba(232, 190, 116, 0.45)';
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

  // ==================== CONTEXTUAL FOCUS CARD ====================
  function showStarFocus(star) {
    state.selectedStarId = star.id;
    const card = document.getElementById('focus-card');
    document.getElementById('focus-kicker').textContent = `${star.constName} · 距地球约 ${star.ly} 光年 · 视星等 ${star.mag.toFixed(2)}`;
    document.getElementById('focus-title').textContent = `${star.name} ${star.en}`;
    document.getElementById('focus-meta').textContent = `${SE.direction(star.az)} ${star.az.toFixed(1)}° · 仰角 ${star.alt.toFixed(1)}°`;
    document.getElementById('focus-desc').textContent = `${SE.fistCue(star.alt)}。${star.note}`;
    document.getElementById('btn-focus-film').hidden = false;
    card.hidden = false;
  }

  function showLandmarkFocus(lm) {
    const card = document.getElementById('focus-card');
    document.getElementById('focus-kicker').textContent = lm.kicker;
    document.getElementById('focus-title').textContent = lm.title;
    document.getElementById('focus-meta').textContent = lm.meta;
    document.getElementById('focus-desc').textContent = lm.desc;
    document.getElementById('btn-focus-film').hidden = true;
    card.hidden = false;
  }

  function hideFocusCard() {
    document.getElementById('focus-card').hidden = true;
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
      state.autoOrbit = false;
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
      state.yaw -= dx * sens;
      state.pitch = SE.clamp(state.pitch + dy * sens * 0.85, -36, 78);
      state.velYaw = -dx * sens;
      state.velPitch = dy * sens * 0.85;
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
        let hit = null, bestD = 34;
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
      state.fov = SE.clamp(state.fov + e.deltaY * 0.04, 58, 116);
    }, { passive: false });

    // Gyroscope real mobile VR handler
    let gyroBaseAlpha = null;
    window.addEventListener('deviceorientation', (ev) => {
      if (!state.gyroOn) return;
      if (ev.alpha == null || ev.beta == null) return;
      const heading = ev.webkitCompassHeading != null ? ev.webkitCompassHeading : (360 - ev.alpha);
      if (gyroBaseAlpha == null) gyroBaseAlpha = heading - state.yaw;
      const desiredYaw = heading - gyroBaseAlpha;
      const desiredPitch = SE.clamp(ev.beta - 78, -32, 76);
      state.yaw += SE.angleDelta(desiredYaw, state.yaw) * 0.18;
      state.pitch += (desiredPitch - state.pitch) * 0.18;
    });

    document.getElementById('btn-vr-gyro').addEventListener('click', async (e) => {
      dismissHint();
      state.autoOrbit = false;
      gyroBaseAlpha = null;
      if (!state.gyroOn) {
        if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {
          try {
            const perm = await DeviceOrientationEvent.requestPermission();
            if (perm !== 'granted') {
              toast('未授予陀螺仪权限，可继续手指 360° 划屏环顾');
              return;
            }
          } catch (_) {
            toast('当前浏览器不支持陀螺仪，可直接划屏环顾');
            return;
          }
        }
        state.gyroOn = true;
        e.currentTarget.classList.add('active');
        document.getElementById('gyro-label').textContent = 'VR已开';
        toast('已开启手机陀螺仪 VR · 举起手机环顾 791m 观星台');
      } else {
        state.gyroOn = false;
        e.currentTarget.classList.remove('active');
        document.getElementById('gyro-label').textContent = '陀螺仪';
        toast('已切回手指划屏 360° 环顾');
      }
    });
  }

  // ==================== MAIN 60FPS RENDER LOOP ====================
  let animTarget = null;
  function flyTo(yaw, pitch, fov) {
    state.autoOrbit = false;
    animTarget = { yaw, pitch, fov: fov || HERO_FOV };
  }

  function startRenderLoop() {
    let lastTs = performance.now();
    const tick = (nowMs) => {
      const dtSec = Math.min(0.05, (nowMs - lastTs) / 1000);
      lastTs = nowMs;
      const nowSec = nowMs / 1000;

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

      // Camera kinematics: silky fly-to OR gentle auto-orbit OR native-feel inertia coast
      if (animTarget) {
        const speed = animTarget.slow ? 3.2 : 6.4;
        const f = 1 - Math.exp(-dtSec * speed);
        const dy = SE.angleDelta(animTarget.yaw, state.yaw);
        const dp = animTarget.pitch - state.pitch;
        const df = animTarget.fov - state.fov;
        state.yaw += dy * f;
        state.pitch += dp * f;
        state.fov += df * f;
        if (Math.abs(dy) < 0.14 && Math.abs(dp) < 0.14 && Math.abs(df) < 0.14) {
          const resume = Boolean(animTarget.resumeOrbit);
          animTarget = null;
          if (resume && !state.interacted) state.autoOrbit = true;
        }
      } else if (state.autoOrbit && !state.gyroOn && state.sheet === 'vr') {
        state.yaw += dtSec * 1.85;
      } else if (!state.gyroOn) {
        if (Math.abs(state.velYaw) > 0.015 || Math.abs(state.velPitch) > 0.015) {
          state.velYaw = SE.clamp(state.velYaw, -6.5, 6.5);
          state.velPitch = SE.clamp(state.velPitch, -4.5, 4.5);
          state.yaw += state.velYaw;
          state.pitch = SE.clamp(state.pitch + state.velPitch, -36, 78);
          state.velYaw *= 0.94;
          state.velPitch *= 0.91;
        }
      }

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
    ctx.strokeStyle = P.edge; ctx.lineWidth = 4; ctx.strokeRect(2, 2, W - 4, H - 4);
    ctx.fillStyle = P.hole;
    for (let y = 52; y < H - 64; y += 64) {
      roundRect(ctx, 20, y, 24, 34, 5); ctx.fill();
      roundRect(ctx, W - 44, y, 24, 34, 5); ctx.fill();
    }

    ctx.save(); ctx.fillStyle = P.gold; ctx.font = '600 14px ui-monospace, Menlo, monospace'; ctx.globalAlpha = 0.78;
    ctx.fillText('35MM · STAR TRACE · YINHE VALLEY', 74, 62);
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

    ctx.strokeStyle = P.line; ctx.beginPath(); ctx.moveTo(74, 1344); ctx.lineTo(W - 74, 1344); ctx.stroke();
    ctx.fillStyle = P.sub; ctx.font = '500 18px ui-monospace, Menlo, monospace';
    ctx.fillText(`40.88°N  116.53°E  ·  ELEV 791M`, 74, 1384);
    ctx.fillText(`${state.demoDate}  ${minsToHHMM(state.minutes)} CST  ·  BEIJING HUAIROU`, 74, 1416);

    ctx.textAlign = 'right'; ctx.fillStyle = P.gold; ctx.font = '600 18px "PingFang SC", sans-serif';
    ctx.fillText('星迹 · 银河谷纪念底片', W - 74, 1400); ctx.textAlign = 'left';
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

  // ==================== SHEET NAVIGATION & PRESETS ====================
  function openSheet(rawName) {
    const alias = { preview: 'vr', card: 'film' }[rawName] || rawName;
    const target = ['vr', 'dome', 'film', 'window'].includes(alias) ? alias : 'vr';
    state.sheet = target;

    ['dome', 'film', 'window'].forEach((k) => {
      document.getElementById(`sheet-${k}`).hidden = target !== k;
    });
    document.querySelectorAll('.cnav-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.sheet === (target === 'window' ? 'vr' : target));
    });
    document.getElementById('btn-open-window').classList.toggle('active', target === 'window');

    if (target !== 'vr') hideFocusCard();
    if (target === 'dome') renderDomeView();
    if (target === 'film') {
      if (vr && state.filmPhotoKey === 'vr_live') {
        state.filmVrSnapshot = vr.captureSnapshot(document.getElementById('vr-overlay-canvas'));
      }
      populateFilmControls();
      renderFilmCard();
    }
    if (target === 'window') renderRemoteWindow();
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
      state.minutes = 960; state.blackout = false;
      document.getElementById('time-slider').value = 960;
      setNightVision(false); syncLightLabels(); openSheet('vr'); flyTo(HERO_YAW, HERO_PITCH, HERO_FOV);
    } else if (preset === 'bluehour') {
      state.minutes = 1115; state.blackout = false;
      document.getElementById('time-slider').value = 1115;
      setNightVision(false); syncLightLabels(); openSheet('vr'); flyTo(HERO_YAW, HERO_PITCH, HERO_FOV);
    } else if (preset === 'blackout') {
      state.minutes = 1200; state.blackout = true;
      document.getElementById('time-slider').value = 1200;
      setNightVision(false); syncLightLabels(); openSheet('vr'); flyTo(BLACKOUT_YAW, BLACKOUT_PITCH, BLACKOUT_FOV);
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
      res.map((r) => `<div>${r.name} (${r.en}): <b>${r.az.toFixed(1)}° / ${r.alt.toFixed(1)}°</b> <span class="gauge-ok">${r.passed ? 'PASS ✓' : 'FAIL'}</span></div>`).join('') +
      `<div style="margin-top:4px;opacity:0.8">今晚月相：${moon.phaseName} (${moon.illum}%) · 暗夜${moon.grade}</div>`;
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
    vr.loadTexture('blue', './assets/pano_blue.jpg', () => { blueLoaded = true; hideLoader(); });
    vr.loadTexture('night', './assets/pano_night.jpg');
    vr.loadTexture('day', './assets/pano_day.jpg');
    setTimeout(() => { if (!blueLoaded) hideLoader(); }, 1800);

    preloadFilmPhotos();
    renderGauge();
    drawStageStars();
    window.addEventListener('resize', drawStageStars);

    bindVRInteractions();
    bindDomeInteractions();

    // Auto-fade gesture hint after 5.5s
    setTimeout(dismissHint, 5500);

    // Top HUD & Bottom Capsule controls
    document.getElementById('btn-reset-view').addEventListener('click', () => {
      openSheet('vr');
      flyTo(HERO_YAW, HERO_PITCH, HERO_FOV);
      toast('已复位 791m 观星台主视角');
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
      state.minutes = Number(e.target.value);
      if (state.blackout && state.minutes < 1140) state.blackout = false;
      syncLightLabels();
    });

    document.querySelectorAll('.mark-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        dismissHint();
        state.minutes = Number(btn.dataset.min);
        document.getElementById('time-slider').value = state.minutes;
        state.blackout = false;
        syncLightLabels();
        if (state.minutes === 960) flyTo(HERO_YAW, HERO_PITCH, HERO_FOV);
        else if (state.minutes === 1115) flyTo(HERO_YAW, HERO_PITCH, HERO_FOV);
        else flyTo(BLACKOUT_YAW, 16, 106);
      });
    });

    // Native iOS swipe-down-to-dismiss on all bottom sheets
    ['dome', 'film', 'window'].forEach((k) => {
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
      dismissHint();
      state.blackout = !state.blackout;
      if (state.blackout && state.minutes < 1160) {
        state.minutes = 1200;
        document.getElementById('time-slider').value = 1200;
      }
      syncLightLabels();
      if (state.blackout) {
        flyTo(BLACKOUT_YAW, BLACKOUT_PITCH, BLACKOUT_FOV);
        toast('木楼景观灯已一键全灭 · 进入零光污染观星态');
      } else {
        flyTo(HERO_YAW, HERO_PITCH, HERO_FOV);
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
    ['dome', 'film', 'window'].forEach((k) => {
      document.getElementById(`sheet-${k}`).addEventListener('click', (e) => {
        if (e.target.id === `sheet-${k}`) openSheet('vr');
      });
    });

    // Focus popover actions
    document.getElementById('btn-focus-close').addEventListener('click', hideFocusCard);
    document.getElementById('btn-focus-film').addEventListener('click', () => openSheet('film'));

    // Dome controls
    document.getElementById('btn-reset-north').addEventListener('click', () => {
      state.domeRotation = 0; state.domeVelocity = 0; renderDomeView(); toast('星盘已复位正北 N');
    });
    document.getElementById('btn-compass').addEventListener('click', (e) => {
      state.compassOn = !state.compassOn;
      e.currentTarget.classList.toggle('active', state.compassOn);
      if (state.compassOn && typeof DeviceOrientationEvent !== 'undefined') {
        if (typeof DeviceOrientationEvent.requestPermission === 'function') DeviceOrientationEvent.requestPermission().catch(() => {});
        window.addEventListener('deviceorientation', (ev) => {
          if (!state.compassOn) return;
          const heading = ev.webkitCompassHeading ?? (ev.alpha != null ? 360 - ev.alpha : null);
          if (heading != null) { state.domeRotation = SE.wrap(heading); renderDomeView(); }
        });
        toast('已尝试接入罗盘，不支持时可直接手指拖转');
      } else toast('已切回手动拖转模式');
      renderDomeView();
    });
    document.getElementById('btn-aim-star-vr').addEventListener('click', () => {
      const sel = SE.position(SE.stars.find((s) => s.id === state.selectedStarId) || SE.stars[3], getActiveDate());
      if (state.minutes < 1140) { state.minutes = 1200; document.getElementById('time-slider').value = 1200; }
      state.blackout = true; syncLightLabels();
      openSheet('vr');
      flyTo(sel.az, SE.clamp(sel.alt, 10, 72), 72);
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
    document.getElementById('btn-export-png').addEventListener('click', () => {
      const flash = document.getElementById('shutter-flash');
      if (flash) {
        flash.classList.add('pop');
        requestAnimationFrame(() => requestAnimationFrame(() => flash.classList.remove('pop')));
      }
      const t0 = performance.now();
      renderFilmCard();
      const dataUrl = document.getElementById('film-canvas').toDataURL('image/png');
      const ms = Math.max(1, Math.round(performance.now() - t0));
      state.lastExportUrl = dataUrl;
      document.getElementById('export-result-img').src = dataUrl;
      document.getElementById('export-ms-tag').textContent = `暗房已出片 · 端侧本地耗时 ${ms}ms`;
      document.getElementById('btn-share-native').hidden = !(navigator.share && navigator.canShare);
      document.getElementById('export-modal').hidden = false;
    });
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
    const initTime = params.get('time');
    const initNV = params.get('nv') === '1';
    const initBO = params.get('blackout') === '1';
    const initYaw = params.get('yaw');
    const initPitch = params.get('pitch');
    if (initTime && /^\d{2}:\d{2}$/.test(initTime)) {
      const [hh, mm] = initTime.split(':').map(Number);
      state.minutes = SE.clamp(hh * 60 + mm, 960, 1380);
      document.getElementById('time-slider').value = state.minutes;
    }
    if (initBO) state.blackout = true;
    if (initYaw != null && !Number.isNaN(Number(initYaw))) {
      state.yaw = Number(initYaw); state.autoOrbit = false;
    } else if (!initTab && !initBO && !initTime) {
      // Silky cinematic entrance crane sweep on default mobile scan!
      state.yaw = -60;
      state.pitch = 13;
      state.fov = 112;
      state.autoOrbit = false;
      animTarget = { yaw: HERO_YAW, pitch: HERO_PITCH, fov: HERO_FOV, slow: true, resumeOrbit: true };
    }
    if (initPitch != null && !Number.isNaN(Number(initPitch))) { state.pitch = SE.clamp(Number(initPitch), -36, 78); state.autoOrbit = false; }

    // Set initial GPU weights immediately for zero flash on deep-link shots
    const initW = computeTargetWeights();
    state.curWDay = initW.day; state.curWBlue = initW.blue; state.curWNight = initW.night; state.curNV = initNV ? 1 : 0;

    syncLightLabels();
    setNightVision(initNV);
    openSheet(initTab || 'vr');
    startRenderLoop();

    globalThis.__STAR_TRACE_APP__ = { state, vr, openSheet, setNightVision, applyPreset, flyTo, gauge: SE.gauge, moonInfo: SE.moonInfo };

    if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    }
  }

  document.addEventListener('DOMContentLoaded', init);
})();
