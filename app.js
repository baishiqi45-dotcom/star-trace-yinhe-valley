(() => {
  'use strict';
  const SE = globalThis.StarEngine;

  const MOODS = [
    { id: 'calm',    label: '久违的安静', line: (s) => `山风把喧嚣留在山下。${s.name}的光跋涉 ${s.ly} 光年，刚好落进小梁前这一刻的安静里。` },
    { id: 'escape',  label: '放空一晚',   line: (s) => `把城市的日程留在海拔之下。${s.name}出发于 ${s.ly} 年前，那时今天的烦恼还不存在。` },
    { id: 'reunion', label: '并肩看星',   line: (s) => `在 791 米木台一起抬头的人，会被同一束跨越 ${s.ly} 光年的星光记住。` },
    { id: 'first',   label: '初次认星',   line: (s) => `第一次亲眼认出${s.name}（${s.en}）。从此以后，抬头看天多了一位老朋友。` },
    { id: 'wind',    label: '晚风微凉',   line: (s) => `燕山晚风微凉，40.88° 的夜空却很亮。${s.name}正悬在${SE.direction(s.az)}方静静发亮。` },
    { id: 'wish',    label: '下次再来',   line: (s) => `把今夜的坐标折进 35mm 底片。无论隔多久，${s.name}都会在银河谷等你重逢。` }
  ];

  const PHOTO_KEYS = ['day_000201', 'blue_v3_01', 'night_v3_02', 'trail_v3_04', 'trails_122813'];
  const state = {
    tab: 'preview',
    demoDate: '2026-11-25',
    minutes: 1115, // 18:35 blue hour default so first screen immediately glows!
    useRealtime: false,
    nightVision: false,
    blackout: false, // 791m wooden tower master blackout switch!
    domeRotation: 0,
    domeVelocity: 0,
    compassOn: false,
    selectedStarId: 'capella',
    filmStock: 'dark', // 'dark' | 'ivory' | 'cobalt'
    filmPhotoKey: 'night_v3_02',
    filmCustomImg: null,
    filmReticle: true,
    moodId: 'escape',
    lastExportUrl: ''
  };

  const loadedImages = {};
  function preloadImages() {
    PHOTO_KEYS.forEach((k) => {
      const img = new Image();
      img.src = `./assets/${k}.jpg`;
      img.onload = () => {
        loadedImages[k] = img;
        if (state.tab === 'film') renderFilmCard();
      };
    });
  }

  function minsToHHMM(m) {
    const h = Math.floor(m / 60) % 24;
    const mm = m % 60;
    return `${String(h).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
  }

  function getActiveDate() {
    if (state.useRealtime) return new Date();
    return SE.at(state.demoDate, minsToHHMM(state.minutes));
  }

  function toast(msg) {
    const el = document.getElementById('toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(() => el.classList.remove('show'), 2200);
  }

  // ==================== AMBIENT STARS ====================
  function drawAmbientStars(canvasId, count) {
    const canvas = document.getElementById(canvasId);
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    canvas.width = rect.width * dpr;
    canvas.height = rect.height * dpr;
    const ctx = canvas.getContext('2d');
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, rect.width, rect.height);
    let seed = canvasId.length * 1337;
    const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
    const isNV = state.nightVision;
    for (let i = 0; i < count; i++) {
      const x = rand() * rect.width;
      const y = rand() * rect.height;
      const r = rand() < 0.14 ? 1.4 : 0.75;
      const alpha = 0.16 + rand() * 0.52;
      ctx.fillStyle = isNV
        ? `rgba(224, 130, 96, ${alpha * 0.65})`
        : rand() < 0.25 ? `rgba(247, 217, 156, ${alpha})` : `rgba(218, 229, 250, ${alpha})`;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // ==================== TAB 1: SAME-CAMERA DAY -> BLUE HOUR -> BLACKOUT PREVIEW ====================
  function renderPreview() {
    const dt = SE.at(state.demoDate, minsToHHMM(state.minutes));
    const hhmm = minsToHHMM(state.minutes);
    const sunAlt = SE.sunAltitude(dt);
    const allStars = SE.sky(dt);
    const visibleTop = SE.leaders(dt).slice(0, 3);

    document.getElementById('scrubber-clock').textContent = hhmm;
    document.getElementById('preview-sun-readout').textContent = `太阳仰角 ${sunAlt.toFixed(1)}°`;
    document.getElementById('hud-clock').textContent = state.useRealtime ? SE.shanghai().time : hhmm;

    document.querySelectorAll('.qt-btn').forEach((b) =>
      b.classList.toggle('active', Math.abs(Number(b.dataset.min) - state.minutes) <= 5)
    );

    // Smoothly transition from 15:00 day_000201 -> 18:35 blue_v3_01 -> 20:00+ dark sky!
    const blueMix = SE.clamp((state.minutes - 990) / 110, 0, 1); // 16:30 -> 18:20 smooth crossfade
    const deepNight = SE.clamp((state.minutes - 1115) / 145, 0, 1); // 18:35 -> 21:00 deeper night
    const isBO = state.blackout;

    let phase = '午后晴光';
    if (isBO) phase = '观星全灭 · 零光害';
    else if (state.minutes < 1035) phase = '午后晴光';
    else if (state.minutes < 1100) phase = '金秋暮色';
    else if (state.minutes < 1170) phase = '蓝调微光';
    else phase = '银河暗夜';

    document.getElementById('preview-phase-badge').textContent = phase;
    document.getElementById('preview-active-const').textContent =
      visibleTop.length ? `今夜主星 · ${visibleTop.map((s) => s.name).join(' / ')}` : '星穹演进中';

    const dayImg = document.getElementById('preview-photo-day');
    const blueImg = document.getElementById('preview-photo-blue');
    const grade = document.getElementById('preview-grade');

    // Update blackout UI bar
    const boBtn = document.getElementById('btn-blackout');
    boBtn.classList.toggle('is-blackout', isBO);
    boBtn.setAttribute('aria-checked', String(isBO));
    boBtn.querySelectorAll('.bo-opt').forEach((o) =>
      o.classList.toggle('active', (o.dataset.bo === 'on') === isBO)
    );
    document.getElementById('bo-title').textContent = isBO ? '木楼景观灯总控 · 已一键全灭' : '木楼景观灯总控 · 游览微光';
    document.getElementById('bo-desc').textContent = isBO
      ? '周围彻底无光污染，肉眼暗适应与银河长曝最佳状态'
      : '2200K 低位暖光引路，观星时可一键全灭';

    if (isBO) {
      // Total blackout mode: switch off tower lights (show cool dark unlit 000201 silhouette with ZERO warm lamp glow!)
      blueImg.style.opacity = '0';
      dayImg.style.filter = 'brightness(0.27) saturate(0.28) contrast(1.22)';
      grade.style.background = state.nightVision
        ? 'linear-gradient(180deg, rgba(24,5,7,0.68) 0%, rgba(10,3,4,0.62) 55%, rgba(6,2,3,0.78) 100%)'
        : 'linear-gradient(180deg, rgba(5,11,30,0.76) 0%, rgba(7,13,28,0.58) 54%, rgba(4,7,16,0.74) 100%)';
    } else {
      blueImg.style.opacity = blueMix.toFixed(2);
      const dayBri = (1 - blueMix * 0.25).toFixed(2);
      dayImg.style.filter = `brightness(${dayBri}) saturate(1)`;
      const blueBri = (1 - deepNight * 0.42).toFixed(2);
      blueImg.style.filter = `brightness(${blueBri}) contrast(${(1 + deepNight * 0.1).toFixed(2)})`;
      const ga = deepNight * 0.52;
      grade.style.background = state.nightVision
        ? `linear-gradient(180deg, rgba(35,10,12,${0.32 + ga}) 0%, rgba(8,3,4,${0.38 + ga}) 100%)`
        : `linear-gradient(180deg, rgba(6,13,34,${ga}) 0%, rgba(6,10,22,${ga * 0.85}) 100%)`;
    }

    // Draw real-time computed star arcs across upper sky portion of viewport
    const cvs = document.getElementById('preview-sky-canvas');
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = cvs.getBoundingClientRect();
    if (rect.width && rect.height) {
      cvs.width = rect.width * dpr;
      cvs.height = rect.height * dpr;
      const ctx = cvs.getContext('2d');
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, rect.width, rect.height);

      const W = rect.width;
      const H = rect.height;
      const skyFactor = isBO ? 1 : SE.clamp(blueMix * 0.55 + deepNight * 0.45, 0.15, 1);

      ctx.save();
      const shiftX = ((state.minutes - 900) / 510) * 56 - 22;
      const x0 = W * 0.10 + shiftX, y0 = H * 0.48;
      const cx0 = W * 0.50 + shiftX * 0.6, cy0 = H * 0.04;
      const x1 = W * 0.96 + shiftX * 0.4, y1 = H * 0.36;

      // Soft organic multi-cloud Milky Way glow (no flat stroke bar!)
      if (skyFactor > 0.42) {
        const gAlpha = (skyFactor - 0.40) * (isBO ? 0.42 : 0.20);
        for (let t = 0.04; t <= 0.96; t += 0.065) {
          const mt = 1 - t;
          const bx = mt * mt * x0 + 2 * mt * t * cx0 + t * t * x1;
          const by = mt * mt * y0 + 2 * mt * t * cy0 + t * t * y1;
          const rad = (isBO ? 42 : 28) * (0.75 + 0.45 * Math.sin(t * Math.PI));
          const ng = ctx.createRadialGradient(bx, by, 1, bx, by, rad);
          if (state.nightVision) {
            ng.addColorStop(0, `rgba(232, 118, 86, ${gAlpha * 0.45})`);
            ng.addColorStop(0.55, `rgba(180, 68, 50, ${gAlpha * 0.18})`);
            ng.addColorStop(1, 'rgba(0,0,0,0)');
          } else {
            ng.addColorStop(0, `rgba(196, 222, 255, ${gAlpha * 0.48})`);
            ng.addColorStop(0.5, `rgba(128, 168, 232, ${gAlpha * 0.22})`);
            ng.addColorStop(1, 'rgba(0,0,0,0)');
          }
          ctx.fillStyle = ng;
          ctx.beginPath();
          ctx.arc(bx, by, rad, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Delicate optical star-arch trajectory line
      ctx.strokeStyle = state.nightVision
        ? `rgba(238, 146, 108, ${0.22 + skyFactor * 0.38})`
        : `rgba(247, 217, 156, ${0.20 + skyFactor * 0.42})`;
      ctx.lineWidth = isBO ? 1.25 : 1.05;
      ctx.setLineDash([3.5, 5.5]);
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.quadraticCurveTo(cx0, cy0, x1, y1);
      ctx.stroke();

      // Rich crisp background starfield in deep night & blackout mode!
      if (isBO || deepNight > 0.30) {
        let sSeed = 791;
        const rnd = () => ((sSeed = (sSeed * 16807) % 2147483647) - 1) / 2147483646;
        const cnt = isBO ? 85 : 30;
        for (let i = 0; i < cnt; i++) {
          const sx = rnd() * W;
          const sy = rnd() * H * 0.46;
          const sr = 0.55 + rnd() * (isBO ? 1.1 : 0.75);
          const sa = 0.22 + rnd() * (isBO ? 0.72 : 0.45);
          ctx.fillStyle = state.nightVision
            ? `rgba(255,190,158,${sa})`
            : rnd() < 0.22 ? `rgba(247,225,172,${sa})` : `rgba(232,242,255,${sa})`;
          ctx.beginPath();
          ctx.arc(sx, sy, sr, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      const shown = allStars.filter((s) => s.alt > 12).slice(0, 6).map((s, idx) => ({
        ...s,
        isMain: idx < 3,
        px: W * (0.14 + ((SE.wrap(s.az + 60) / 360) * 0.72)),
        py: H * (0.46 - (SE.clamp(s.alt, 10, 82) / 90) * 0.36)
      }));
      ctx.setLineDash([]);
      shown.forEach((s) => {
        const { px, py, isMain } = s;
        const glowR = isMain ? (isBO ? 13 : 9.5) : 5;
        const grad = ctx.createRadialGradient(px, py, 0.5, px, py, glowR);
        grad.addColorStop(0, state.nightVision ? 'rgba(255,192,158,0.98)' : 'rgba(255,248,224,0.98)');
        grad.addColorStop(0.4, state.nightVision ? 'rgba(212,91,67,0.42)' : 'rgba(232,190,116,0.42)');
        grad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(px, py, glowR, 0, Math.PI * 2);
        ctx.fill();

        if (isMain) {
          ctx.strokeStyle = state.nightVision ? 'rgba(242,162,121,0.82)' : 'rgba(247,217,156,0.85)';
          ctx.lineWidth = 1.1;
          ctx.beginPath();
          ctx.arc(px, py, 6.2, 0, Math.PI * 2);
          ctx.stroke();
        }
      });

      // Place main star labels left-to-right with clean side separation
      const mainStars = shown.filter((s) => s.isMain).sort((a, b) => a.px - b.px);
      ctx.font = '600 10.5px "PingFang SC", sans-serif';
      const placedBoxes = [];
      mainStars.forEach((s, i) => {
        const tw = ctx.measureText(s.name).width;
        const nextStar = mainStars[i + 1];
        const crowdedRight = nextStar && (nextStar.px - s.px < tw + 24);
        let lx = crowdedRight ? (s.px - tw - 10) : (s.px + 10);
        let ly = s.py + 3.5;
        if (lx + tw > W - 10) lx = s.px - tw - 10;
        if (lx < 10) lx = s.px + 10;
        for (const b of placedBoxes) {
          if (lx < b.x + b.w + 6 && lx + tw + 6 > b.x && Math.abs(ly - b.y) < 14) {
            ly = s.py > H * 0.25 ? s.py - 12 : s.py + 19;
          }
        }
        placedBoxes.push({ x: lx, y: ly, w: tw });
        ctx.save();
        ctx.shadowColor = 'rgba(0,0,0,0.88)';
        ctx.shadowBlur = 4;
        ctx.fillStyle = state.nightVision ? '#ffd0bc' : '#faf0d6';
        ctx.fillText(s.name, lx, ly);
        ctx.restore();
      });
      ctx.restore();
    }

    const strip = document.getElementById('preview-star-strip');
    strip.innerHTML = visibleTop
      .map(
        (s) => `
      <div class="mini-star-cell" data-pick="${s.id}">
        <b>${s.name}</b>
        <span>${SE.direction(s.az)} ${s.az.toFixed(0)}° · 仰 ${s.alt.toFixed(0)}°</span>
      </div>`
      )
      .join('');
    strip.querySelectorAll('.mini-star-cell').forEach((el) => {
      el.addEventListener('click', () => {
        state.selectedStarId = el.dataset.pick;
        switchTab('dome');
      });
    });
  }

  // ==================== TAB 2 & TAB 4: SILKY INERTIA POLAR DOME ====================
  function drawSkyDome(canvasId, date, rotationDeg, selectedId, interactive) {
    const cvs = document.getElementById(canvasId);
    if (!cvs) return;
    const ctx = cvs.getContext('2d');
    const W = cvs.width;
    const H = cvs.height;
    const cx = W / 2;
    const cy = H / 2;
    const scale = W / 660;
    const R = W * 0.398;
    const isNV = state.nightVision;

    ctx.clearRect(0, 0, W, H);
    const bg = ctx.createRadialGradient(cx, cy * 0.92, R * 0.06, cx, cy, R * 1.12);
    if (isNV) {
      bg.addColorStop(0, '#1e090c');
      bg.addColorStop(0.65, '#110406');
      bg.addColorStop(1, '#060203');
    } else {
      bg.addColorStop(0, '#142347');
      bg.addColorStop(0.6, '#0b142a');
      bg.addColorStop(1, '#050914');
    }
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.arc(cx, cy, R * 1.12, 0, Math.PI * 2);
    ctx.fill();

    const project = (az, alt) => {
      const r = ((90 - SE.clamp(alt, 0, 90)) / 90) * R;
      const theta = (az - rotationDeg - 90) * (Math.PI / 180);
      return [cx + Math.cos(theta) * r, cy + Math.sin(theta) * r];
    };

    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, Math.PI * 2);
    ctx.clip();

    // True Galactic Equator Milky Way band
    const mwPts = SE.milkyWayEquatorial
      .map(([ra, dec]) => SE.toHorizontal(ra, dec, date))
      .filter((p) => p.alt > -5)
      .map((p) => project(p.az, Math.max(0, p.alt)));
    if (mwPts.length > 3) {
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (let pass = 0; pass < 2; pass++) {
        ctx.strokeStyle = isNV
          ? pass === 0 ? 'rgba(185, 72, 52, 0.11)' : 'rgba(224, 130, 96, 0.08)'
          : pass === 0 ? 'rgba(148, 186, 255, 0.13)' : 'rgba(232, 206, 160, 0.09)';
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

    // Background micro-stars
    let seed = 4088;
    const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
    for (let i = 0; i < 110; i++) {
      const a = rand() * Math.PI * 2;
      const rad = Math.sqrt(rand()) * R;
      ctx.fillStyle = isNV ? `rgba(224,130,96,${0.12 + rand() * 0.3})` : `rgba(220,232,255,${0.12 + rand() * 0.35})`;
      ctx.beginPath();
      ctx.arc(cx + Math.cos(a) * rad, cy + Math.sin(a) * rad, 0.8 + rand() * 0.9, 0, Math.PI * 2);
      ctx.fill();
    }

    // Altitude circles & azimuth spokes
    ctx.strokeStyle = isNV ? 'rgba(212,91,67,0.2)' : 'rgba(232,190,116,0.16)';
    ctx.lineWidth = 1.2;
    [1, 2 / 3, 1 / 3].forEach((f, i) => {
      ctx.setLineDash(i === 0 ? [] : [4, 5]);
      ctx.beginPath();
      ctx.arc(cx, cy, R * f, 0, Math.PI * 2);
      ctx.stroke();
    });
    ctx.setLineDash([]);
    for (let a = 0; a < 360; a += 45) {
      const th = (a - rotationDeg - 90) * (Math.PI / 180);
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(th) * (R * 0.12), cy + Math.sin(th) * (R * 0.12));
      ctx.lineTo(cx + Math.cos(th) * R, cy + Math.sin(th) * R);
      ctx.stroke();
    }

    // Real constellation linework
    ctx.strokeStyle = isNV ? 'rgba(223,123,84,0.36)' : 'rgba(232,190,116,0.32)';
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

    // Bright stars & reticle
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
      ctx.beginPath();
      ctx.arc(x, y, isSel ? 26 : 14, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = isNV ? '#ffd9c7' : '#fff8e7';
      ctx.beginPath();
      ctx.arc(x, y, coreR, 0, Math.PI * 2);
      ctx.fill();

      if (isSel) {
        ctx.strokeStyle = isNV ? '#f2a279' : '#f7d99c';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(x, y, 16, 0, Math.PI * 2);
        ctx.stroke();
        [0, 90, 180, 270].forEach((deg) => {
          const t = deg * Math.PI / 180;
          ctx.beginPath();
          ctx.moveTo(x + Math.cos(t) * 19, y + Math.sin(t) * 19);
          ctx.lineTo(x + Math.cos(t) * 25, y + Math.sin(t) * 25);
          ctx.stroke();
        });
      }

      if (isSel || s.mag < 0.8 || s.id === 'polaris') {
        ctx.font = isSel ? '700 22px "PingFang SC", sans-serif' : '500 18px "PingFang SC", sans-serif';
        ctx.fillStyle = isSel ? (isNV ? '#ffd2be' : '#f7d99c') : (isNV ? 'rgba(235,165,140,0.82)' : 'rgba(232,238,250,0.82)');
        const alignRight = x > cx + R * 0.45;
        ctx.textAlign = alignRight ? 'right' : 'left';
        ctx.fillText(s.name, alignRight ? x - 22 : x + 22, y + 7);
      }
    });
    ctx.restore();

    // Outer brass degree ring & cardinals
    ctx.strokeStyle = isNV ? 'rgba(223,123,84,0.5)' : 'rgba(232,190,116,0.48)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, Math.PI * 2);
    ctx.stroke();

    for (let deg = 0; deg < 360; deg += 10) {
      const th = (deg - rotationDeg - 90) * (Math.PI / 180);
      const major = deg % 30 === 0;
      ctx.strokeStyle = major
        ? isNV ? 'rgba(223,123,84,0.65)' : 'rgba(232,190,116,0.65)'
        : isNV ? 'rgba(223,123,84,0.25)' : 'rgba(232,190,116,0.22)';
      ctx.lineWidth = major ? 2 : 1;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(th) * R, cy + Math.sin(th) * R);
      ctx.lineTo(cx + Math.cos(th) * (R + (major ? 10 : 5)), cy + Math.sin(th) * (R + (major ? 10 : 5)));
      ctx.stroke();
    }

    const cardinals = [
      { az: 0, label: '北 N', hi: true },
      { az: 90, label: '东 E' },
      { az: 180, label: '南 S' },
      { az: 270, label: '西 W' }
    ];
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const labelOffset = Math.round(31 * scale);
    cardinals.forEach((c) => {
      const th = (c.az - rotationDeg - 90) * (Math.PI / 180);
      const lx = cx + Math.cos(th) * (R + labelOffset);
      const ly = cy + Math.sin(th) * (R + labelOffset);
      const fSize = Math.round((c.hi ? 21 : 17) * scale);
      ctx.font = `${c.hi ? 700 : 600} ${fSize}px "PingFang SC", sans-serif`;
      ctx.fillStyle = c.hi ? (isNV ? '#f2a279' : '#f7d99c') : (isNV ? '#a36757' : '#96a0b5');
      ctx.fillText(c.label, lx, ly);
    });

    if (interactive) cvs._hitTargets = hitTargets;
  }

  function renderDomeView() {
    const dt = getActiveDate();
    const visible = SE.sky(dt).filter((s) => s.alt > 10).sort((a, b) => a.mag - b.mag);
    if (!visible.some((s) => s.id === state.selectedStarId) && visible.length) state.selectedStarId = visible[0].id;
    const sel = visible.find((s) => s.id === state.selectedStarId) || SE.position(SE.stars[3], dt);

    document.getElementById('dome-mode-tag').textContent =
      `40.88°N · ${state.compassOn ? '罗盘跟随' : '手动拖转'} · ${state.useRealtime ? '实时' : minsToHHMM(state.minutes)}`;

    drawSkyDome('sky-dome-canvas', dt, state.domeRotation, sel.id, true);

    const pills = document.getElementById('dome-star-pills');
    pills.innerHTML = visible
      .slice(0, 7)
      .map(
        (s) => `
      <button class="star-pill ${s.id === sel.id ? 'active' : ''}" data-sid="${s.id}">
        <span>${s.name}</span><small>${s.alt.toFixed(0)}°</small>
      </button>`
      )
      .join('');
    pills.querySelectorAll('.star-pill').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.selectedStarId = btn.dataset.sid;
        renderDomeView();
      });
    });

    document.getElementById('tel-name').textContent = sel.name;
    document.getElementById('tel-en').textContent = sel.en;
    document.getElementById('tel-const').textContent = sel.constName;
    document.getElementById('tel-ly').textContent = `距地球约 ${sel.ly} 光年 · 视星等 ${sel.mag.toFixed(2)}`;
    document.getElementById('tel-az').textContent = `${sel.az.toFixed(1)}°`;
    document.getElementById('tel-alt').textContent = `${sel.alt.toFixed(1)}°`;
    document.getElementById('tel-guide').textContent =
      sel.id === 'polaris'
        ? `正北 ${sel.az.toFixed(1)}°，仰角 ${sel.alt.toFixed(1)}°。可直接贴近 791m 观景栏极简北极星准星一眼锁定它。`
        : `面向${SE.direction(sel.az)} ${sel.az.toFixed(1)}°，抬头 ${sel.alt.toFixed(1)}°（${SE.fistCue(sel.alt)}）。${sel.note}。看清方位后请放下手机抬头寻找。`;
  }

  function bindDomeInteractions() {
    const cvs = document.getElementById('sky-dome-canvas');
    let dragging = false;
    let moved = false;
    let lastAngle = 0;
    let rafId = null;

    const coast = () => {
      if (dragging || Math.abs(state.domeVelocity) < 0.08) {
        state.domeVelocity = 0;
        rafId = null;
        return;
      }
      state.domeRotation = SE.wrap(state.domeRotation - state.domeVelocity);
      state.domeVelocity *= 0.92;
      if (state.tab === 'dome') drawSkyDome('sky-dome-canvas', getActiveDate(), state.domeRotation, state.selectedStarId, true);
      rafId = requestAnimationFrame(coast);
    };

    const getPointerAngle = (ev) => {
      const rect = cvs.getBoundingClientRect();
      const pt = ev.touches ? ev.touches[0] : ev;
      return Math.atan2(pt.clientY - (rect.top + rect.height / 2), pt.clientX - (rect.left + rect.width / 2)) * (180 / Math.PI);
    };

    const start = (ev) => {
      dragging = true;
      moved = false;
      state.domeVelocity = 0;
      if (rafId) { cancelAnimationFrame(rafId); rafId = null; }
      lastAngle = getPointerAngle(ev);
    };
    const move = (ev) => {
      if (!dragging) return;
      const cur = getPointerAngle(ev);
      const delta = SE.angleDelta(cur, lastAngle);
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
        const rect = cvs.getBoundingClientRect();
        const pt = ev.changedTouches ? ev.changedTouches[0] : ev;
        const cx = ((pt.clientX - rect.left) / rect.width) * cvs.width;
        const cy = ((pt.clientY - rect.top) / rect.height) * cvs.height;
        let best = null, bestDist = 54;
        cvs._hitTargets.forEach((t) => {
          const d = Math.hypot(t.x - cx, t.y - cy);
          if (d < bestDist) { bestDist = d; best = t; }
        });
        if (best) {
          state.selectedStarId = best.id;
          renderDomeView();
        }
      } else if (Math.abs(state.domeVelocity) > 0.3) {
        rafId = requestAnimationFrame(coast);
      }
    };

    cvs.addEventListener('mousedown', start);
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', end);
    cvs.addEventListener('touchstart', start, { passive: true });
    cvs.addEventListener('touchmove', move, { passive: true });
    cvs.addEventListener('touchend', end);
  }

  // ==================== TAB 3: 35MM FILM STUDIO (3 STOCKS + WECHAT LONG-PRESS MODAL) ====================
  function renderFilmCard() {
    const cvs = document.getElementById('film-canvas');
    const ctx = cvs.getContext('2d');
    const W = cvs.width;  // 900
    const H = cvs.height; // 1480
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

    ctx.fillStyle = P.bg;
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = P.edge;
    ctx.lineWidth = 4;
    ctx.strokeRect(2, 2, W - 4, H - 4);

    // 35mm sprocket perforations
    ctx.fillStyle = P.hole;
    for (let y = 52; y < H - 64; y += 64) {
      roundRect(ctx, 20, y, 24, 34, 5); ctx.fill();
      roundRect(ctx, W - 44, y, 24, 34, 5); ctx.fill();
    }

    ctx.save();
    ctx.fillStyle = P.gold;
    ctx.font = '600 14px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.globalAlpha = 0.78;
    ctx.fillText('35MM · STAR TRACE · YINHE VALLEY', 74, 62);
    ctx.textAlign = 'right';
    ctx.fillText('FRAME 40.88°N · 791M', W - 74, 62);
    ctx.restore();

    ctx.strokeStyle = P.line;
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(74, 82); ctx.lineTo(W - 74, 82); ctx.stroke();

    ctx.textAlign = 'left';
    ctx.fillStyle = P.ink;
    ctx.font = '600 50px "Songti SC", "STSong", Georgia, serif';
    ctx.fillText('星迹 · 银河谷', 74, 152);
    ctx.fillStyle = P.sub;
    ctx.font = '500 20px "PingFang SC", sans-serif';
    ctx.fillText('北京怀柔 · 汤河口镇小梁前 791m 观星台', 74, 188);
    drawStarSeal(ctx, W - 114, 146, 36, P.gold, P.bg);

    // Photo window (752 × 540)
    const px = 74, py = 224, pw = W - 148, ph = 540;
    ctx.save();
    roundRect(ctx, px, py, pw, ph, 8);
    ctx.clip();

    const img = state.filmCustomImg || loadedImages[state.filmPhotoKey];
    if (img) {
      const ir = img.width / img.height;
      const pr = pw / ph;
      let sx = 0, sy = 0, sw = img.width, sh = img.height;
      if (ir > pr) { sw = img.height * pr; sx = (img.width - sw) / 2; }
      else { sh = img.width / pr; sy = (img.height - sh) / 2; }
      ctx.drawImage(img, sx, sy, sw, sh, px, py, pw, ph);
    } else {
      ctx.fillStyle = '#141c2f';
      ctx.fillRect(px, py, pw, ph);
    }

    const vig = ctx.createRadialGradient(px + pw / 2, py + ph / 2, pw * 0.28, px + pw / 2, py + ph / 2, pw * 0.72);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, 'rgba(4,7,14,0.32)');
    ctx.fillStyle = vig;
    ctx.fillRect(px, py, pw, ph);

    if (state.filmReticle) {
      ctx.strokeStyle = 'rgba(247, 217, 156, 0.85)';
      ctx.lineWidth = 2.2;
      ctx.setLineDash([8, 8]);
      ctx.beginPath();
      ctx.moveTo(px + 34, py + ph * 0.50);
      ctx.quadraticCurveTo(px + pw * 0.5, py + ph * 0.08, px + pw - 34, py + ph * 0.42);
      ctx.stroke();
      ctx.setLineDash([]);
      [[0.31, 0.30], [0.54, 0.21], [0.73, 0.33]].forEach(([fx, fy]) => {
        ctx.beginPath();
        ctx.arc(px + pw * fx, py + ph * fy, 11, 0, Math.PI * 2);
        ctx.stroke();
      });
    }

    ctx.strokeStyle = 'rgba(247,217,156,0.75)';
    ctx.lineWidth = 2;
    const cm = 18;
    ctx.beginPath();
    ctx.moveTo(px + 16, py + 16 + cm); ctx.lineTo(px + 16, py + 16); ctx.lineTo(px + 16 + cm, py + 16);
    ctx.moveTo(px + pw - 16 - cm, py + ph - 16); ctx.lineTo(px + pw - 16, py + ph - 16); ctx.lineTo(px + pw - 16, py + ph - 16 - cm);
    ctx.stroke();
    ctx.restore();

    ctx.strokeStyle = P.line;
    ctx.lineWidth = 1.6;
    roundRect(ctx, px, py, pw, ph, 8);
    ctx.stroke();

    // Star telemetry + mini polar dial
    const infoY = 820;
    ctx.fillStyle = P.gold;
    ctx.font = '600 18px "PingFang SC", sans-serif';
    ctx.fillText(`我在小梁前认出的星 · ${star.constName}`, 74, infoY);
    ctx.fillStyle = P.ink;
    ctx.font = '600 66px "Songti SC", "STSong", Georgia, serif';
    ctx.fillText(star.name, 74, infoY + 76);
    ctx.fillStyle = P.gold;
    ctx.font = 'italic 26px Georgia, serif';
    ctx.fillText(`${star.en}  ·  ${star.ly} Light-Years`, 74, infoY + 118);
    ctx.fillStyle = P.sub;
    ctx.font = '500 20px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillText(`AZ ${star.az.toFixed(1)}° (${SE.direction(star.az)})   ALT ${star.alt.toFixed(1)}°`, 74, infoY + 162);

    ctx.fillStyle = P.pill;
    roundRect(ctx, 74, infoY + 186, 156, 40, 20); ctx.fill();
    ctx.strokeStyle = P.line; ctx.stroke();
    ctx.fillStyle = P.gold;
    ctx.font = '600 19px "PingFang SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`# ${mood.label}`, 152, infoY + 213);
    ctx.textAlign = 'left';

    drawMiniStarDial(ctx, W - 186, infoY + 114, 108, dt, star.id, !isLight, P.gold, P.sub);

    ctx.strokeStyle = P.line;
    ctx.beginPath(); ctx.moveTo(74, 1086); ctx.lineTo(W - 74, 1086); ctx.stroke();

    ctx.fillStyle = P.ink;
    ctx.font = '400 28px "Songti SC", "STSong", Georgia, serif';
    wrapChineseText(ctx, mood.line(star), 74, 1148, W - 148, 46);

    ctx.strokeStyle = P.line;
    ctx.beginPath(); ctx.moveTo(74, 1344); ctx.lineTo(W - 74, 1344); ctx.stroke();

    const dateStr = state.useRealtime ? `${SE.shanghai().date}  ${SE.shanghai().time}` : `${state.demoDate}  ${minsToHHMM(state.minutes)}`;
    ctx.fillStyle = P.sub;
    ctx.font = '500 18px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillText(`40.88°N  116.53°E  ·  ELEV 791M`, 74, 1384);
    ctx.fillText(`${dateStr} CST  ·  BEIJING HUAIROU`, 74, 1416);

    ctx.textAlign = 'right';
    ctx.fillStyle = P.gold;
    ctx.font = '600 18px "PingFang SC", sans-serif';
    ctx.fillText('星迹 · 银河谷纪念底片', W - 74, 1400);
    ctx.textAlign = 'left';
  }

  function drawStarSeal(ctx, cx, cy, r, fill, innerCut) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.fillStyle = fill;
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = (i * Math.PI) / 5 - Math.PI / 2;
      const rad = i % 2 === 0 ? r : r * 0.48;
      if (i === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
      else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
    }
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = innerCut;
    ctx.beginPath();
    ctx.arc(-7, -2, 2.5, 0, Math.PI * 2);
    ctx.arc(7, -2, 2.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawMiniStarDial(ctx, cx, cy, R, dt, selectedId, isDark, gold, subInk) {
    ctx.save();
    ctx.strokeStyle = isDark ? 'rgba(232,190,116,0.34)' : 'rgba(155,111,49,0.36)';
    ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([3, 4]);
    ctx.beginPath(); ctx.arc(cx, cy, R * 0.55, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.moveTo(cx - R, cy); ctx.lineTo(cx + R, cy);
    ctx.moveTo(cx, cy - R); ctx.lineTo(cx, cy + R);
    ctx.stroke();

    SE.sky(dt).filter((s) => s.alt > 5).forEach((s) => {
      const rad = ((90 - s.alt) / 90) * R;
      const th = (s.az - 90) * (Math.PI / 180);
      const x = cx + Math.cos(th) * rad;
      const y = cy + Math.sin(th) * rad;
      const sel = s.id === selectedId;
      ctx.fillStyle = sel ? gold : subInk;
      ctx.beginPath(); ctx.arc(x, y, sel ? 7 : 3, 0, Math.PI * 2); ctx.fill();
      if (sel) {
        ctx.strokeStyle = gold; ctx.lineWidth = 1.6;
        ctx.beginPath(); ctx.arc(x, y, 13, 0, Math.PI * 2); ctx.stroke();
      }
    });

    ctx.fillStyle = subInk;
    ctx.font = '600 15px ui-monospace, monospace';
    ctx.textAlign = 'center';
    ctx.fillText('N', cx, cy - R - 8);
    ctx.fillText('S', cx, cy + R + 18);
    ctx.fillText('E', cx + R + 13, cy + 5);
    ctx.fillText('W', cx - R - 14, cy + 5);
    ctx.restore();
  }

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function wrapChineseText(ctx, text, x, y, maxW, lineH) {
    let line = '', curY = y;
    for (const ch of text) {
      const test = line + ch;
      if (ctx.measureText(test).width > maxW && line) {
        ctx.fillText(line, x, curY);
        line = ch; curY += lineH;
      } else line = test;
    }
    if (line) ctx.fillText(line, x, curY);
  }

  function populateFilmControls() {
    const dt = getActiveDate();
    const visible = SE.sky(dt).filter((s) => s.alt > 10).sort((a, b) => a.mag - b.mag);
    const starBox = document.getElementById('film-star-chips');
    starBox.innerHTML = visible.slice(0, 6)
      .map((s) => `<button class="chip ${s.id === state.selectedStarId ? 'active' : ''}" data-fstar="${s.id}">${s.name}</button>`)
      .join('');
    starBox.querySelectorAll('[data-fstar]').forEach((b) => {
      b.addEventListener('click', () => {
        state.selectedStarId = b.dataset.fstar;
        populateFilmControls();
        renderFilmCard();
      });
    });

    const moodBox = document.getElementById('mood-chips');
    moodBox.innerHTML = MOODS.map(
      (m) => `<button class="chip ${m.id === state.moodId ? 'active' : ''}" data-mood="${m.id}">${m.label}</button>`
    ).join('');
    moodBox.querySelectorAll('[data-mood]').forEach((b) => {
      b.addEventListener('click', () => {
        state.moodId = b.dataset.mood;
        populateFilmControls();
        renderFilmCard();
      });
    });
  }

  // ==================== TAB 4: LIVE REMOTE SKY + REAL 7-DAY LUNAR CALENDAR ====================
  function drawMoonDisc(frac) {
    const cvs = document.getElementById('moon-phase-canvas');
    if (!cvs) return;
    const ctx = cvs.getContext('2d');
    const W = cvs.width, cx = W / 2, cy = W / 2, R = W * 0.42;
    const isNV = state.nightVision;
    ctx.clearRect(0, 0, W, W);

    // Dark side of moon
    ctx.fillStyle = isNV ? '#240c0f' : '#16223c';
    ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.fill();

    // Lit portion using accurate phase cosine projection
    ctx.save();
    ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.clip();
    const litColor = isNV ? '#f0a078' : '#f7e1a8';
    const darkColor = isNV ? '#240c0f' : '#16223c';
    const waxing = frac <= 0.5;
    // Right half lit when waxing, left half lit when waning
    ctx.fillStyle = litColor;
    ctx.beginPath();
    ctx.arc(cx, cy, R, waxing ? -Math.PI / 2 : Math.PI / 2, waxing ? Math.PI / 2 : -Math.PI / 2);
    ctx.fill();

    const k = Math.cos(frac * 2 * Math.PI); // 1 at new, 0 at quarter, -1 at full
    ctx.fillStyle = k > 0 ? darkColor : litColor;
    ctx.beginPath();
    ctx.ellipse(cx, cy, Math.abs(k) * R, R, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.strokeStyle = isNV ? 'rgba(223,123,84,0.55)' : 'rgba(232,190,116,0.55)';
    ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.stroke();
  }

  function renderRemoteWindow() {
    const now = new Date();
    const sh = SE.shanghai(now);
    const sunAlt = SE.sunAltitude(now);
    const top = SE.leaders(now).slice(0, 3);
    const week = SE.weekForecast(now);
    const moon = week[0] || SE.moonInfo(now);

    document.getElementById('remote-date-str').textContent = `${sh.date} ${sh.weekday} · BEIJING CST`;
    document.getElementById('remote-clock').textContent = sh.time;
    document.getElementById('remote-sky-state').textContent =
      sunAlt < -12 ? '此刻暗夜清透 · 适宜观星' : sunAlt < 0 ? '蓝调暮色 · 亮星将现' : '白昼晴光 · 今夜静待星海';

    drawSkyDome('remote-dome-canvas', now, 0, top[0] ? top[0].id : 'polaris', false);

    document.getElementById('remote-leaders').innerHTML = top
      .map(
        (s) => `
      <div class="mini-star-cell">
        <b>${s.name}</b>
        <span>${SE.direction(s.az)} ${s.az.toFixed(0)}° · 仰 ${s.alt.toFixed(0)}°</span>
      </div>`
      )
      .join('');

    // Lunar phase & 7-day forecast
    drawMoonDisc(moon.frac);
    document.getElementById('moon-phase-name').textContent = moon.phaseName;
    document.getElementById('moon-grade-badge').textContent = `暗夜${moon.grade}`;
    document.getElementById('moon-meta').textContent = `月龄 ${moon.age} 天 · 月面照度 ${moon.illum}%`;
    document.getElementById('moon-tip').textContent = moon.tip;

    document.getElementById('week-forecast-strip').innerHTML = week
      .map(
        (d, i) => `
      <div class="wk-cell ${i === 0 ? 'today' : ''}">
        <span class="wk-d">${d.label}</span>
        <span class="wk-i">${d.illum}%</span>
        <span class="wk-g lv${d.level}">${d.grade}</span>
      </div>`
      )
      .join('');
  }

  // ==================== NAVIGATION & PRESETS ====================
  function switchTab(rawTab) {
    const alias = rawTab === 'card' ? 'film' : rawTab;
    const valid = ['preview', 'dome', 'film', 'window'];
    const tab = valid.includes(alias) ? alias : 'preview';
    state.tab = tab;
    document.querySelectorAll('.view').forEach((v) => v.classList.toggle('active', v.dataset.view === tab));
    document.querySelectorAll('.dock-item').forEach((d) => d.classList.toggle('active', d.dataset.tab === tab));
    document.getElementById('view-container').scrollTop = 0;
    document.getElementById('hud-clock').textContent = (tab === 'window' || state.useRealtime) ? SE.shanghai().time : minsToHHMM(state.minutes);

    if (tab === 'preview') renderPreview();
    if (tab === 'dome') renderDomeView();
    if (tab === 'film') { populateFilmControls(); renderFilmCard(); }
    if (tab === 'window') renderRemoteWindow();
  }

  function setNightVision(on) {
    state.nightVision = on;
    document.body.classList.toggle('night-vision', on);
    document.getElementById('nv-label').textContent = on ? '红光已开' : '红光护眼';
    const st = document.getElementById('stage-darksky-state');
    if (st) st.textContent = on ? '当前：DarkSky 红琥珀护眼' : '当前：深靛星穹模式';
    drawAmbientStars('stage-stars', 140);
    drawAmbientStars('app-bg-stars', 72);
    switchTab(state.tab);
  }

  function applyPreset(preset) {
    document.querySelectorAll('.stage-btn[data-preset]').forEach((b) =>
      b.classList.toggle('active', b.dataset.preset === preset)
    );
    state.useRealtime = false;
    if (preset === 'day') {
      state.minutes = 980; state.blackout = false;
      document.getElementById('time-slider').value = 980;
      setNightVision(false); switchTab('preview');
    } else if (preset === 'bluehour') {
      state.minutes = 1115; state.blackout = false;
      document.getElementById('time-slider').value = 1115;
      setNightVision(false); switchTab('preview');
    } else if (preset === 'night') {
      state.minutes = 1200; state.selectedStarId = 'capella';
      document.getElementById('time-slider').value = 1200;
      setNightVision(true); switchTab('dome');
    } else if (preset === 'film') {
      state.minutes = 1200; state.selectedStarId = 'capella';
      setNightVision(false); switchTab('film');
    } else if (preset === 'window') {
      state.useRealtime = true;
      setNightVision(false); switchTab('window');
    }
  }

  function renderGauge() {
    const res = SE.gauge();
    const box = document.getElementById('stage-gauge');
    if (!box) return;
    const week = SE.weekForecast(new Date());
    const moon = week[0] || SE.moonInfo(new Date());
    box.innerHTML =
      res.map((r) => `<div>${r.name} (${r.en}): <b>${r.az.toFixed(1)}° / ${r.alt.toFixed(1)}°</b> <span class="gauge-ok">${r.passed ? 'PASS ✓' : 'FAIL'}</span></div>`).join('') +
      `<div style="margin-top:4px;opacity:0.8">基准：2026-11-25 20:00 CST · 今晚月相：${moon.phaseName} (${moon.illum}%)</div>`;
  }

  function init() {
    const params = new URLSearchParams(location.search);
    if (params.get('embed') === '1') document.body.classList.add('embed-mobile');

    preloadImages();
    renderGauge();
    drawAmbientStars('stage-stars', 140);
    drawAmbientStars('app-bg-stars', 72);
    window.addEventListener('resize', () => {
      drawAmbientStars('stage-stars', 140);
      drawAmbientStars('app-bg-stars', 72);
      if (state.tab === 'preview') renderPreview();
    });

    document.querySelectorAll('.dock-item').forEach((btn) =>
      btn.addEventListener('click', () => switchTab(btn.dataset.tab))
    );
    document.querySelectorAll('.stage-btn[data-preset]').forEach((btn) =>
      btn.addEventListener('click', () => applyPreset(btn.dataset.preset))
    );
    const stageNV = document.getElementById('stage-darksky-toggle');
    if (stageNV) stageNV.addEventListener('click', () => setNightVision(!state.nightVision));

    document.getElementById('btn-night-vision').addEventListener('click', () => {
      setNightVision(!state.nightVision);
      toast(state.nightVision ? '已开启 DarkSky 暗夜红光护眼' : '已切回深靛星穹模式');
    });
    document.getElementById('btn-time-mode').addEventListener('click', () => {
      state.useRealtime = !state.useRealtime;
      toast(state.useRealtime ? '已切换至北京时间实时天穹' : '已切换至 2026-11-25 演示时刻');
      switchTab(state.tab);
    });

    // Tab 1 controls
    document.getElementById('time-slider').addEventListener('input', (e) => {
      state.useRealtime = false;
      state.minutes = Number(e.target.value);
      renderPreview();
    });
    document.querySelectorAll('.qt-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.useRealtime = false;
        state.minutes = Number(btn.dataset.min);
        document.getElementById('time-slider').value = state.minutes;
        renderPreview();
      });
    });
    document.getElementById('btn-blackout').addEventListener('click', () => {
      state.blackout = !state.blackout;
      if (state.blackout && state.minutes < 1140) {
        state.minutes = 1200;
        document.getElementById('time-slider').value = 1200;
      }
      renderPreview();
      toast(state.blackout ? '木楼景观灯已一键全灭 · 进入零光污染观星态' : '已恢复木楼 2200K 游览微光');
    });
    document.getElementById('btn-go-dome').addEventListener('click', () => switchTab('dome'));
    document.getElementById('btn-open-archive').addEventListener('click', () => {
      document.getElementById('archive-modal').hidden = false;
    });
    document.getElementById('btn-close-archive').addEventListener('click', () => {
      document.getElementById('archive-modal').hidden = true;
    });
    document.getElementById('archive-modal').addEventListener('click', (e) => {
      if (e.target.id === 'archive-modal') e.target.hidden = true;
    });

    // Tab 2 controls
    bindDomeInteractions();
    document.getElementById('btn-reset-north').addEventListener('click', () => {
      state.domeRotation = 0;
      state.domeVelocity = 0;
      renderDomeView();
      toast('星盘已复位正北 N');
    });
    document.getElementById('btn-compass').addEventListener('click', (e) => {
      state.compassOn = !state.compassOn;
      e.currentTarget.classList.toggle('active', state.compassOn);
      if (state.compassOn && typeof DeviceOrientationEvent !== 'undefined') {
        if (typeof DeviceOrientationEvent.requestPermission === 'function') {
          DeviceOrientationEvent.requestPermission().catch(() => {});
        }
        window.addEventListener('deviceorientation', (ev) => {
          if (!state.compassOn) return;
          const heading = ev.webkitCompassHeading ?? (ev.alpha != null ? 360 - ev.alpha : null);
          if (heading != null) { state.domeRotation = SE.wrap(heading); renderDomeView(); }
        });
        toast('已尝试接入手机罗盘，不支持时可直接手动拖转');
      } else toast('已切换至手动拖转模式');
      renderDomeView();
    });
    document.getElementById('btn-claim-star').addEventListener('click', () => {
      toast('已锁定恒星坐标，进入 35mm 暗房冲印');
      switchTab('film');
    });

    // Tab 3 Film controls + WeChat-safe Export Modal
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
        renderFilmCard();
      });
    });
    document.getElementById('photo-upload').addEventListener('change', (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          state.filmCustomImg = img;
          renderFilmCard();
          toast('已载入你的相册照片');
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
    document.getElementById('btn-toggle-reticle').addEventListener('click', (e) => {
      state.filmReticle = !state.filmReticle;
      e.currentTarget.classList.toggle('active', state.filmReticle);
      renderFilmCard();
    });

    document.getElementById('btn-export-png').addEventListener('click', () => {
      const t0 = performance.now();
      renderFilmCard();
      const cvs = document.getElementById('film-canvas');
      const dataUrl = cvs.toDataURL('image/png');
      const ms = Math.max(1, Math.round(performance.now() - t0));
      state.lastExportUrl = dataUrl;
      document.getElementById('export-result-img').src = dataUrl;
      document.getElementById('export-ms-tag').textContent = `暗房已出片 · 端侧本地耗时 ${ms}ms`;
      const shareBtn = document.getElementById('btn-share-native');
      shareBtn.hidden = !(navigator.share && navigator.canShare);
      document.getElementById('export-modal').hidden = false;
    });
    document.getElementById('btn-close-export').addEventListener('click', () => {
      document.getElementById('export-modal').hidden = true;
    });
    document.getElementById('export-modal').addEventListener('click', (e) => {
      if (e.target.id === 'export-modal') e.target.hidden = true;
    });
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
        const res = await fetch(state.lastExportUrl);
        const blob = await res.blob();
        const file = new File([blob], `星迹银河谷_35mm底片.png`, { type: 'image/png' });
        if (navigator.canShare && navigator.canShare({ files: [file] })) {
          await navigator.share({ title: '星迹·银河谷 35mm 星光底片', files: [file] });
        }
      } catch (_) {}
    });

    // Tab 4 Copy Coordinates
    document.getElementById('btn-copy-coord').addEventListener('click', () => {
      const text = '怀柔汤河口镇小梁前 791m 观星台 (40.88°N, 116.53°E)';
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(() => toast('已复制小梁前观星台坐标')).catch(() => toast(text));
      } else toast(text);
    });

    // Query param deep links
    const initTab = params.get('tab');
    const initTime = params.get('time');
    const initNV = params.get('nv') === '1';
    const initBO = params.get('blackout') === '1';
    const initStock = params.get('stock');
    if (initTime && /^\d{2}:\d{2}$/.test(initTime)) {
      const [hh, mm] = initTime.split(':').map(Number);
      state.minutes = hh * 60 + mm;
      document.getElementById('time-slider').value = state.minutes;
    }
    if (initBO) state.blackout = true;
    if (initStock && ['dark', 'ivory', 'cobalt'].includes(initStock)) {
      state.filmStock = initStock;
      document.querySelectorAll('.stock-btn').forEach((b) => b.classList.toggle('active', b.dataset.stock === initStock));
    }

    state.tab = initTab || 'preview';
    setNightVision(initNV);
    globalThis.__STAR_TRACE_APP__ = { state, switchTab, setNightVision, applyPreset, renderFilmCard, gauge: SE.gauge, moonInfo: SE.moonInfo };

    if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    }
  }

  document.addEventListener('DOMContentLoaded', init);
})();
