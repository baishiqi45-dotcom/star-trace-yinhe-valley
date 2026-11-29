(() => {
  'use strict';
  const latitude = 40.88;
  const longitude = 116.53;
  const RAD = Math.PI / 180;
  const DAY = 86400000;
  const SYNODIC_MONTH = 29.530588853;
  // Verified reference New Moon epoch: 2000-01-06 18:14 UTC (JD 2451550.259722)
  const REF_NEW_MOON_MS = Date.UTC(2000, 0, 6, 18, 14, 0);

  const wrap = (x, turn = 360) => ((x % turn) + turn) % turn;
  const angleDelta = (a, b) => wrap(a - b + 180) - 180;
  const clamp = (x, min, max) => Math.min(max, Math.max(min, x));

  // Verified J2000 bright-star catalogue
  const stars = [
    ['sirius',     '天狼星',   'Sirius',     101.287155, -16.716116, -1.46,  8.6,  '大犬座', '全天最亮恒星，冬夜升起时像落在山谷南侧的一颗碎钻'],
    ['arcturus',   '大角星',   'Arcturus',   213.915300,  19.182410, -0.05, 36.7,  '牧夫座', '橙金色的暖星，顺着北斗斗柄弧线就能一眼找到它'],
    ['vega',       '织女星',   'Vega',       279.234733,  38.783689,  0.03, 25.0,  '天琴座', '银河西岸最清透的蓝白星，25 年前出发的光此刻正落进眼里'],
    ['capella',    '五车二',   'Capella',     79.172329,  45.997992,  0.08, 42.9,  '御夫座', '秋冬东北天穹的金黄色主星，稳稳挂在小梁前山脊上方'],
    ['rigel',      '参宿七',   'Rigel',       78.634467,  -8.201639,  0.13, 860,   '猎户座', '猎户左足的青白巨星，发出的光跨越了八百六十个春秋'],
    ['procyon',    '南河三',   'Procyon',    114.825493,   5.224993,  0.34, 11.5,  '小犬座', '与天狼星、参宿四构成冬季大三角，清亮而温柔'],
    ['betelgeuse', '参宿四',   'Betelgeuse',  88.792939,   7.407064,  0.50, 550,   '猎户座', '猎户肩头微微泛红的红超巨星，肉眼就能辨出它的暖色'],
    ['altair',     '牛郎星',   'Altair',     297.695827,   8.868322,  0.77, 16.7,  '天鹰座', '隔着银河与织女星遥遥相望，两侧紧挨着两颗伴星'],
    ['aldebaran',  '毕宿五',   'Aldebaran',   68.980163,  16.509302,  0.85, 65.0,  '金牛座', '金牛座的琥珀色之眼，冬夜顺着猎户腰带向右上方即可遇见'],
    ['deneb',      '天津四',   'Deneb',      310.357979,  45.280339,  1.25, 2600,  '天鹅座', '天鹅尾羽处的超级巨星，也是古星官“天津”银河渡口的坐标'],
    ['regulus',    '轩辕十四', 'Regulus',    152.092962,  11.967209,  1.35, 79.0,  '狮子座', '黄道上的王者之星，春夜里领航整个东方天穹'],
    ['polaris',    '北极星',   'Polaris',     37.954561,  89.264109,  1.98, 447,   '小熊座', '仰角恒定在约 40.88°，整座小梁前星轨围绕它静静旋转']
  ].map(([id, name, en, ra, dec, mag, ly, constName, note]) =>
    Object.freeze({ id, name, en, ra, dec, mag, ly, constName, note })
  );

  // Real J2000 constellation stick figures
  const constellations = [
    { name: '北斗七星', pts: [[165.93, 61.75],[165.46, 56.38],[178.46, 53.69],[183.86, 57.03],[193.51, 55.96],[200.98, 54.93],[206.89, 49.31]] },
    { name: '仙后座',   pts: [[2.29, 59.15],[10.13, 56.54],[14.18, 60.72],[21.45, 60.24],[28.60, 63.67]] },
    { name: '夏季大三角', pts: [[279.23, 38.78],[310.36, 45.28],[297.70, 8.87],[279.23, 38.78]] },
    { name: '天鹅座',   pts: [[310.36, 45.28],[305.56, 40.26],[292.68, 27.96]] },
    { name: '天鹅双翼', pts: [[296.24, 45.13],[305.56, 40.26],[311.55, 33.97]] },
    { name: '猎户座',   pts: [[88.79, 7.41],[81.28, 6.35],[83.00, -0.30],[84.05, -1.20],[85.19, -1.94],[86.94, -9.67],[78.63, -8.20],[83.00, -0.30]] },
    { name: '御夫座',   pts: [[79.17, 46.00],[89.88, 44.95],[89.93, 37.21],[81.57, 28.61],[74.25, 33.17],[79.17, 46.00]] }
  ];

  // Sampled true Galactic Equator (b = 0°) in J2000 RA/Dec
  const milkyWayEquatorial = [];
  for (let lDeg = 0; lDeg < 360; lDeg += 10) {
    const l = lDeg * RAD;
    const decG = 27.12825 * RAD;
    const raG = 192.85948 * RAD;
    const l0 = 122.93192 * RAD;
    const sinDec = Math.cos(decG) * Math.cos(l0 - l);
    const dec = Math.asin(clamp(sinDec, -1, 1));
    const y = Math.sin(l0 - l);
    const x = -Math.sin(decG) * Math.cos(l0 - l);
    const ra = wrap((raG + Math.atan2(y, x)) / RAD);
    milkyWayEquatorial.push([ra, dec / RAD]);
  }

  const fixtures = Object.freeze({
    date: '2026-11-25',
    time: '20:00',
    expected: { vega: [297.4, 29.6], capella: [56.5, 35.3] },
    tolerance: 0.5
  });

  function shanghai(epoch = Date.now()) {
    const d = new Date(+epoch + 8 * 3600000);
    const iso = d.toISOString();
    const wk = ['日', '一', '二', '三', '四', '五', '六'][d.getUTCDay()];
    return { date: iso.slice(0, 10), mmdd: iso.slice(5, 10).replace('-', '/'), time: iso.slice(11, 16), weekday: `周${wk}` };
  }
  function at(date, time) {
    return new Date(`${date}T${time}:00+08:00`);
  }
  function sinceJ2000(date) {
    return +date / DAY + 2440587.5 - 2451545;
  }
  function toHorizontal(ra, dec, date) {
    const days = sinceJ2000(date);
    const t = days / 36525;
    const lst = wrap(280.46061837 + 360.98564736629 * days + 0.000387933 * t * t - (t * t * t) / 38710000 + longitude);
    const h = angleDelta(lst, ra) * RAD;
    const d = dec * RAD;
    const p = latitude * RAD;
    return {
      az: wrap(
        Math.atan2(
          -Math.sin(h) * Math.cos(d),
          Math.sin(d) * Math.cos(p) - Math.cos(d) * Math.sin(p) * Math.cos(h)
        ) / RAD
      ),
      alt: Math.asin(clamp(Math.sin(p) * Math.sin(d) + Math.cos(p) * Math.cos(d) * Math.cos(h), -1, 1)) / RAD
    };
  }
  function position(star, date) {
    return { ...star, ...toHorizontal(star.ra, star.dec, date) };
  }
  function sky(date) {
    return stars.map((star) => position(star, date));
  }
  function leaders(date) {
    return sky(date)
      .filter((s) => s.alt > 15)
      .sort((a, b) => a.mag - b.mag)
      .slice(0, 4);
  }
  function sunAltitude(date) {
    const d = sinceJ2000(date);
    const anomaly = wrap(357.528 + 0.9856003 * d) * RAD;
    const lambda = wrap(280.460 + 0.9856474 * d + 1.915 * Math.sin(anomaly) + 0.020 * Math.sin(2 * anomaly)) * RAD;
    const tilt = (23.439 - 0.0000004 * d) * RAD;
    const ra = wrap(Math.atan2(Math.cos(tilt) * Math.sin(lambda), Math.cos(lambda)) / RAD);
    const dec = Math.asin(Math.sin(tilt) * Math.sin(lambda)) / RAD;
    return toHorizontal(ra, dec, date).alt;
  }

  // Real astronomical lunar phase & dark-sky stargazing suitability engine (pure client math, zero API!)
  function moonInfo(date = new Date()) {
    const daysSinceRef = (+date - REF_NEW_MOON_MS) / DAY;
    const cycle = wrap(daysSinceRef, SYNODIC_MONTH);
    const frac = cycle / SYNODIC_MONTH; // 0 = New, 0.5 = Full
    const illum = Math.round(((1 - Math.cos(frac * 2 * Math.PI)) / 2) * 100);
    let phaseName = '新月';
    if (frac < 0.03 || frac >= 0.97) phaseName = '新月';
    else if (frac < 0.22) phaseName = '蛾眉月';
    else if (frac < 0.28) phaseName = '上弦月';
    else if (frac < 0.47) phaseName = '盈凸月';
    else if (frac < 0.53) phaseName = '满月';
    else if (frac < 0.72) phaseName = '亏凸月';
    else if (frac < 0.78) phaseName = '下弦月';
    else phaseName = '残月';

    let grade = '极佳';
    let tip = '月光干扰极低，若晴朗非常适合银河与深空观测';
    let level = 3;
    if (illum > 72) {
      grade = '月明';
      tip = '满月前后月光较亮，更适合认一等亮星与赏月色山谷';
      level = 1;
    } else if (illum > 35) {
      grade = '良好';
      tip = '半月前后，可错开月升/月落时段观赏清晰星空与主星';
      level = 2;
    }
    return { age: Number(cycle.toFixed(1)), frac, illum, phaseName, grade, tip, level };
  }

  function weekForecast(baseDate = new Date()) {
    const baseSh = shanghai(baseDate);
    const startNight = at(baseSh.date, '21:00');
    const out = [];
    for (let i = 0; i < 7; i++) {
      const dt = new Date(+startNight + i * DAY);
      const sh = shanghai(dt);
      const m = moonInfo(dt);
      out.push({
        offset: i,
        label: i === 0 ? '今晚' : i === 1 ? '明晚' : sh.weekday,
        mmdd: sh.mmdd,
        ...m
      });
    }
    return out;
  }

  function direction(az) {
    return ['正北', '东北', '正东', '东南', '正南', '西南', '正西', '西北'][Math.round(wrap(az) / 45) % 8];
  }
  function fistCue(alt) {
    const fists = Math.max(1, Math.round(alt / 10));
    return `伸直手臂约 ${fists} 拳高`;
  }
  function gauge() {
    const stamped = at(fixtures.date, fixtures.time);
    return Object.entries(fixtures.expected).map(([id, [az, alt]]) => {
      const found = position(stars.find((s) => s.id === id), stamped);
      return {
        ...found,
        expectedAz: az,
        expectedAlt: alt,
        passed:
          Math.abs(angleDelta(found.az, az)) <= fixtures.tolerance &&
          Math.abs(found.alt - alt) <= fixtures.tolerance
      };
    });
  }

  const api = Object.freeze({
    latitude,
    longitude,
    stars,
    constellations,
    milkyWayEquatorial,
    fixtures,
    wrap,
    angleDelta,
    clamp,
    shanghai,
    at,
    toHorizontal,
    position,
    sky,
    leaders,
    sunAltitude,
    moonInfo,
    weekForecast,
    direction,
    fistCue,
    gauge
  });
  if (typeof module === 'object' && module.exports) module.exports = api;
  else globalThis.StarEngine = api;
})();
