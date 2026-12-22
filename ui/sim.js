'use strict';
// Physics use metres, seconds and km/h. The leader advances all drivers at a
// fixed 100 Hz. Each car stays on its own branch of the island viaduct.
//
// Courses 0 to 2 with a standard car are the ranked ones: their numbers and
// the order of the sums below must not change, or old records turn unfair.
// `node tools/check.cjs` compares them with the first release bit by bit.
//
// The other courses reuse one of the three worlds (0 Seoul, 1 ocean, 2 orbit):
//   mood    light and sky of the renderer
//   iso     ocean only: first jump and distance between jumps, in metres
//   tunnel  Seoul only: underpass from, to
//   marks   one entry per cell of len / marks.length metres: [x, kind, from]
//           kind 1 boost pad, 2 jump ramp; from: metres into the cell
const courses = [
  {
    name: 'NEON DRIFT',
    world: 0,
    mood: 'night',
    add: 0,
    len: 3360,
    tint: '#ff427b',
    tunnel: [1216, 1424],
    curve: [
      0, 0.18, 0.83, 0.91, 0.04, -0.28, -0.96, -0.65, 0.05, 0.4, 1, 0.32, -0.15, -0.98, -0.5, 0.26, 0.15,
      -0.63, 0.1, 0.8, 0.72, -0.4, -0.88, 0,
    ],
  },
  {
    name: 'SKY JUMP',
    world: 1,
    mood: 'day',
    add: 0,
    len: 3600,
    tint: '#21dbff',
    iso: [640, 1800],
    curve: [
      0, -0.35, -0.8, -0.35, 0, 0, 0.18, 0.31, 0.06, 0.64, 0.87, -0.47, -0.91, 0.32, 0.9, 0.13, 0, 0,
      -0.24, -0.32, -0.05, 0.42, -0.6, -0.15,
    ],
  },
  {
    name: 'ORBIT SHIFT',
    world: 2,
    mood: 'earth',
    add: 60,
    len: 4080,
    tint: '#ffab32',
    curve: [
      0, 0.36, 0.94, 0.91, 0, -0.31, -1, -0.99, -0.63, -0.16, 0.08, 0.73, 0.95, 0.58, 0, -0.94, -0.89,
      0.3, 0.99, 0.8, -0.31, -0.92, -0.41, 0.02,
    ],
  },
  {
    name: 'DAWN RUSH',
    world: 0,
    mood: 'dawn',
    add: 0,
    len: 2800,
    tint: '#ff9a6b',
    tunnel: [1550, 1758],
    hills: [[2.2, 2], [1.2, 5]],
    curve: [
      0, 0.12, 0.52, 0.72, 0.3, -0.2, -0.62, -0.78, -0.4, 0.15, 0.1, -0.05, 0.1, 0.46, 0.8, 0.62, -0.1,
      -0.66, -0.52, -0.06,
    ],
    marks: [[0, 1, 250], [-4, 1, 60], [4, 1, 200], [0, 0, 0], [0, 1, 40], [4, 1, 60], [0, 0, 0], [-4, 1, 60], [0, 0, 0], [0, 1, 40]],
  },
  {
    name: 'BACK ALLEY',
    world: 0,
    mood: 'night',
    add: 0,
    len: 2520,
    tint: '#b05cff',
    tunnel: [1150, 1358],
    hills: [[1.6, 3], [1.4, 7]],
    curve: [
      0, 0.62, 0.98, -0.2, -0.96, -0.55, 0.6, 1, 0.24, -0.3, 0.2, 0.85, 0.1, -0.92, -0.98, 0.1, 0.9, -0.12,
    ],
    marks: [[4, 1, 40], [0, 0, 0], [-4, 1, 150], [0, 0, 0], [0, 2, 40], [4, 1, 60], [0, 0, 0], [-4, 1, 120], [0, 0, 0]],
  },
  {
    name: 'MIDNIGHT MILE',
    world: 0,
    mood: 'neon',
    add: 0,
    len: 3920,
    tint: '#38c8ff',
    tunnel: [2400, 2608],
    hills: [[4.2, 3], [1.2, 8]],
    curve: [
      0, 0, -0.18, -0.66, -0.9, -0.3, 0.08, 0, 0.24, 0.74, 0.95, 0.42, 0, -0.08, -0.55, -0.86, -0.2, 0.12, 0,
      0.1, 0.64, 0.98, 0.5, -0.3, -0.88, -0.56, 0.2, 0.05,
    ],
    marks: [[0, 1, 120], [0, 0, 0], [0, 2, 260], [4, 1, 60], [0, 0, 0], [-4, 1, 60], [0, 2, 60], [0, 1, 200], [0, 0, 0], [-4, 1, 60], [4, 1, 60], [0, 0, 0], [0, 1, 150]],
  },
  {
    name: 'SUNSET BAY',
    world: 1,
    mood: 'sunset',
    add: 0,
    len: 3600,
    tint: '#ff7a4d',
    iso: [1900, 3600],
    hills: [[2.6, 3], [1, 9]],
    curve: [
      0, 0.28, 0.72, 0.6, -0.1, -0.68, -0.9, -0.34, 0.3, 0.78, 0.5, 0, 0, 0, 0.12, 0.2, -0.05, -0.62, -0.84,
      -0.2, 0.55, 0.7, -0.35, -0.3,
    ],
    marks: [[0, 1, 200], [-4, 1, 60], [4, 1, 200], [0, 0, 0], [0, 1, 60], [0, 0, 0], [0, 0, 0], [0, 0, 0], [-4, 1, 100], [0, 1, 200], [4, 1, 60], [0, 0, 0]],
  },
  {
    name: 'TRIPLE LEAP',
    world: 1,
    mood: 'day',
    add: 0,
    len: 3600,
    tint: '#2fe0b5',
    iso: [420, 1200],
    hills: [[2.4, 3], [1, 6]],
    curve: [
      0, 0.2, 0.05, 0, 0, 0.3, 0.72, -0.2, -0.86, -0.7, -0.05, 0, 0, -0.34, 0.1, 0.88, 0.6, 0.12, 0, 0, 0.26,
      -0.7, -0.64, 0,
    ],
    marks: [[0, 1, 120], [0, 0, 0], [0, 0, 0], [0, 1, 260], [0, 1, 60], [0, 0, 0], [0, 0, 0], [0, 1, 260], [0, 1, 60], [0, 0, 0], [0, 0, 0], [0, 1, 260]],
  },
  {
    name: 'CORAL COAST',
    world: 1,
    mood: 'morning',
    add: 0,
    len: 3000,
    tint: '#ffd257',
    iso: [900, 1500],
    hills: [[3.4, 2], [1.4, 5]],
    curve: [
      0, -0.5, -0.92, -0.4, 0.5, 0.1, 0, 0.25, -0.1, 0.7, 0.96, 0.2, -0.82, -0.6, 0.2, 0.05, 0, -0.32, 0.72,
      0.48,
    ],
    marks: [[0, 1, 200], [4, 1, 60], [-4, 1, 200], [0, 0, 0], [0, 0, 0], [0, 1, 200], [4, 1, 100], [0, 0, 0], [0, 0, 0], [-4, 1, 200]],
  },
  {
    name: 'RED GIANT',
    world: 2,
    mood: 'giant',
    add: 60,
    len: 4080,
    tint: '#ff5a2c',
    hills: [[11, 2], [5, 5]],
    curve: [
      0, -0.4, -0.96, -0.8, -0.1, 0.55, 1, 0.9, 0.25, 0, -0.2, -0.84, -0.6, 0.36, 0.98, 0.72, 0, 0, -0.62, -1,
      -0.5, 0.42, 0.7, 0.1,
    ],
    marks: [[0, 1, 120], [4, 1, 100], [0, 0, 0], [-4, 1, 100], [0, 2, 240], [0, 1, 200], [4, 1, 100], [0, 0, 0], [0, 2, 60], [-4, 1, 200], [0, 0, 0], [0, 1, 100]],
  },
  {
    name: 'ZERO LINE',
    world: 2,
    mood: 'earth',
    add: 60,
    len: 3060,
    tint: '#6fe3ff',
    hills: [[7, 2], [3, 6]],
    curve: [
      0, 0, 0.3, 0.86, 0.4, 0, 0, -0.55, -1, -0.5, 0.15, 0, 0.7, 0.92, -0.2, -0.9, -0.42, 0.1,
    ],
    marks: [[0, 1, 120], [0, 2, 260], [-4, 1, 100], [0, 1, 200], [0, 0, 0], [0, 2, 60], [4, 1, 100], [0, 0, 0], [0, 1, 200]],
  },
  {
    name: 'HALO RUN',
    world: 2,
    mood: 'halo',
    add: 60,
    len: 3740,
    tint: '#c98bff',
    hills: [[9, 3], [4, 7]],
    curve: [
      0, 0.7, 1, 0.2, -0.86, -1, -0.3, 0.64, 0.98, 0.3, -0.5, -0.98, 0, 0.94, 0.8, -0.24, -0.96, -0.9, 0.18,
      0.86, -0.1, -0.42,
    ],
    marks: [[0, 1, 60], [-4, 1, 100], [0, 0, 0], [4, 1, 60], [0, 0, 0], [0, 2, 150], [0, 1, 200], [-4, 1, 60], [0, 0, 0], [4, 1, 60], [0, 0, 0]],
  },
];
// Rigs 0 to 2 are the standard cars. body: drawn shape, see bodies.js
const rigs = [
  { name: 'VX • 07', top: 350, turn: 1, charge: 1, drain: 26, draft: 37, body: 0 },
  { name: 'RS • 07', top: 334, turn: 1.2, charge: 1.55, drain: 26, draft: 19, body: 0 },
  { name: 'GT • 07', top: 369, turn: 0.92, charge: 0.88, drain: 19, draft: 19, body: 1 },
  { name: 'MX • 21', top: 356, turn: 0.95, charge: 1, drain: 25, draft: 19, body: 2 },
  { name: 'LM • 33', top: 356, turn: 1.06, charge: 0.95, drain: 25, draft: 22, body: 3 },
  { name: 'EV • 00', top: 345, turn: 1.1, charge: 1.2, drain: 24, draft: 19, body: 1 },
  { name: 'DR • 86', top: 342, turn: 1.12, charge: 1.7, drain: 26, draft: 19, body: 2 },
  { name: 'XR • 12', top: 346, turn: 1, charge: 0.9, drain: 23, draft: 24, body: 3 },
  { name: 'ZR • 01', top: 334, turn: 1.08, charge: 1.1, drain: 25, draft: 22, body: 0 },
];
// The first seven paints, five lights and four rims belong to the standard cars
const paints = [
    '#f8f8ff', '#ff374e', '#ffbe16', '#2b9bff', '#ad59ff', '#14eab1', '#384359',
    '#ff7ab8', '#ff7a1a', '#0f6b52', '#1b2f8f', '#d9b36a', '#8fd3ff', '#c1ff17',
    '#7a0f2b', '#e8d9c0', '#3a2a66', '#ffe14d', '#008c9e', '#b5562b', '#b9ffe4',
    '#d11fff', '#7d8b2a', '#14161d',
  ],
  lights = [
    '#41eaff', '#ff4784', '#baff13', '#ffa833', '#b292ff',
    '#ff3b3b', '#ffffff', '#2bff9a', '#ff6bf0', '#4b7bff', '#ffe36b', '#ff7a3c',
    '#ff9ec7', '#00ffd5', '#c9a2ff', '#ff2bd6', '#9dff70',
  ],
  rims = ['#171c2c', '', '#ffe59b', '#f43c7d', '#ff7a1a', '#35ff9e', '#ffffff', '#5a6bff', '#ff3b3b', '#ffe14d', '#b06bff'];
const cap = (x, l = 0, h = 1) => Math.min(h, Math.max(l, x)),
  mod = (x, k) => ((x % k) + k) % k,
  lerp = (x, y, k) => x + (y - x) * k,
  ease = (t) => t * t * (3 - 2 * t),
  tau = Math.PI * 2;
function turn(t, z) {
  const c = courses[t],
    a = c.curve,
    v = (mod(z, c.len) * a.length) / c.len,
    k = Math.floor(v);
  return lerp(a[k], a[(k + 1) % a.length], ease(v - k));
}
// Metres since the last take-off edge: below 178 there is no road, then the
// road splits in two and joins again at 590
function island(z, t = 1) {
  const i = courses[t].iso;
  return i ? mod(z - i[0], i[1]) : 1e6;
}
function fork(z, t = 1) {
  let s = island(z, t);
  return ease(cap((s - 198) / 130)) * ease(cap((590 - s) / 152));
}
// Only the renderer uses the height
function height(t, z) {
  let c = courses[t],
    d = (z * tau) / c.len,
    lip = (a, per) =>
      a > per - 110 || a < 178 ? ease(cap((a > per - 110 ? a - per + 110 : 178 - a) / 110)) * 3 : 0;
  if (c.hills) return c.hills.reduce((h, [a, f], i) => h + a * Math.sin(f * d + i), 0) + (c.iso ? lip(island(z, t), c.iso[1]) : 0);
  if (t === 1) return 3 * Math.sin(4 * d) + 1.1 * Math.cos(10 * d) + lip(island(z), 1800);
  return t === 0
    ? 3 * Math.sin(4 * d) + 1.6 * Math.sin(9 * d)
    : 10 * Math.sin(d * 3) + 4 * Math.cos(d * 6);
}
function roll(t, z) {
  const w = courses[t].world;
  return (w === 2 ? 0.78 : w === 1 ? 0.14 : 0.095) * turn(t, z);
}
// Lane of the boost pad at z, or null
function pad(t, z) {
  const c = courses[t];
  if (c.marks) {
    if (c.iso && fork(z, t) > 0.85 && mod(z, 58) < 17) return 4;
    const m = mark(t, z);
    return m && m[1] === 1 ? m[0] : null;
  }
  let L = c.len / 6,
    k = Math.floor(mod(z, c.len) / L),
    a = mod(z, L);
  if (t === 1 && fork(z) > 0.85 && mod(z, 58) < 17) return 4;
  if (a < 62 || a > 86 || (t === 1 && island(z) < 600)) return null;
  return [-4, 4, 0, 4, -4, 0][(k + t) % 6];
}
// Pad or ramp of a course with a list of marks
function mark(t, z) {
  const c = courses[t],
    a = mod(z, c.len),
    L = c.len / c.marks.length,
    m = c.marks[Math.floor(a / L)],
    b = a % L;
  return m[1] && b >= m[2] && b <= m[2] + 24 ? m : null;
}
function clockText(s) {
  if (!Number.isFinite(s) || s <= 0) return '00:00.000';
  return (
    [Math.floor(s / 60), Math.floor(s) % 60].map((a) => ('0' + a).slice(-2)).join(':') +
    '.' +
    String(Math.floor(s * 1000) % 1000).padStart(3, '0')
  );
}
function car(i, load, human) {
  return {
    i,
    human,
    load,
    z: -Math.floor(i / 2) * 6,
    x: i % 2 ? 2.8 : -2.8,
    v: 0,
    dx: 0,
    steer: 0,
    energy: 58,
    boost: 0,
    power: 0,
    drift: 0,
    combo: 0,
    bonus: 0,
    flash: 0,
    air: 0,
    airtime: 0,
    bump: 0,
    draft: 0,
    done: 0,
    last: 0,
    best: 0,
    lap: 1,
    lock: 0,
  };
}
function race(t, loads) {
  return {
    t,
    time: -3.2,
    end: 0,
    limit: 0,
    cars: [0, 1, 2, 3].map((i) =>
      car(i, loads[i] || [(i + 1) % 3, 1 + i, 1 + (i % 3), (i + 1) % 5], !!loads[i]),
    ),
  };
}
function rank(g) {
  return g.cars
    .slice()
    .sort((a, b) =>
      a.out || b.out
        ? (a.out ? (b.out ? b.out - a.out : 1) : -1)
        : a.done && b.done
          ? a.done - b.done
          : a.done
            ? -1
            : b.done
              ? 1
              : b.z - a.z || a.i - b.i,
    );
}
// The plain computer driver of online and ranked races
function robot(g, c) {
  const w = courses[g.t].world,
    bend = turn(g.t, c.z + 48);
  let target = 3.8 * Math.sin(c.z * 0.009 + c.i * 7.4) + bend * 1.4;
  if (w === 1 && island(c.z, g.t) < 580) target = c.i % 2 ? 4 : -4;
  let plate = pad(g.t, c.z + 42);
  if (plate !== null && c.i % 2) target = plate;
  let dx = target - c.x;
  let steer = cap(dx * 0.32 + bend * 0.35, -1, 1);
  return [
    steer,
    Math.abs(bend) > 0.54 && c.v > 245,
    (c.energy > 84 && Math.abs(bend) < 0.56) || (c.boost && c.energy > 14),
    false,
  ];
}
// Factors of a car without parts. Tuned cars bring their own set in c.m.k,
// see tuning.js. Every value here must leave the sums below untouched.
const PLAIN = { top: 0, acc: 1, turn: 1, charge: 1, drain: 1, push: 0, wind: 0, reach: 1, wide: 1, bend: 1, slide: 1, wings: 0, pad: 0, stay: 1, free: 0 };
function drive(g, c, keys, dt) {
  if (c.done) return;
  const { t, time } = g,
    [input, slip, turbo, brake] = keys,
    sp = rigs[c.load[0]],
    C = courses[t],
    m = c.m,
    k = m ? m.k : PLAIN,
    bend = turn(t, c.z),
    old = c.z,
    gap = C.world === 1 && island(old, t) < 178,
    air = gap || c.hop > 0;
  c.flash = Math.max(0, c.flash - dt);
  c.bump = Math.max(0, c.bump - dt);
  c.power = Math.max(0, c.power - dt);
  c.steer = lerp(c.steer, input, dt * (air ? 5 : 10));
  c.draft = +g.cars.some(
    (o) =>
      o !== c && !o.done && o.z - c.z > 3 && o.z - c.z < 29 * k.reach && Math.abs(c.x - o.x) < 1.8 * k.wide,
  );
  let drift = slip && !brake && !air && c.v > 95 && (Math.abs(c.steer) > 0.13 || Math.abs(bend) > 0.3);
  c.drift = lerp(
    c.drift,
    drift ? (Math.abs(c.steer) > 0.13 ? c.steer : Math.sign(bend) * 0.8) : 0,
    dt * 7,
  );
  if (drift) {
    c.combo += dt * c.v * 0.48;
    c.energy = cap(c.energy + dt * sp.charge * 23 * k.charge, 0, 100);
  } else if (c.combo > 0) {
    c.bonus = Math.round(c.combo);
    c.flash = 0.95;
    if (c.combo > 90) c.power = Math.max(0.5, c.power);
    if (m) m.ev.push(['driftEnd', c.combo]);
    if (g.ev && g.ev.kind !== 'drift') c.score = (c.score || 0) + c.combo * (1 + Math.min(1.5, c.combo / 400));
    c.combo = 0;
  }
  if (!turbo) c.lock = 0;
  if (c.energy <= 0.2) {
    if (m && !c.lock) m.ev.push(['empty', 1]);
    c.lock = 1;
  }
  const was = c.boost;
  c.boost = +(turbo && !c.lock && c.energy > 0 && !brake);
  if (m && c.boost && !was) m.ev.push(['boost', c.energy]);
  c.energy = cap(
    c.energy + dt * (c.boost ? -sp.drain * k.drain * (k.free ? 0 : 1) : c.draft ? 7 : 1.85),
    0,
    100,
  );
  const quick = c.boost || c.power > 0;
  let target =
    sp.top +
    C.add +
    (quick ? 158 + k.push : 0) +
    (c.draft ? sp.draft + k.wind : 0) -
    Math.abs(bend) * (drift ? 0 : 41 * k.bend) -
    (drift ? 18 * k.slide : 0);
  if (c.human || m) target += k.top;
  else
    target =
      320 +
      (C.world === 2 ? 49 : 0) +
      17 * Math.sin(c.z * 0.007 + c.i * 2) +
      c.i * 4 +
      (quick ? 96 : 0) -
      Math.abs(bend) * 35;
  c.v = cap(
    c.v +
      dt *
        (brake
          ? -170
          : cap((target - c.v) * 1.6, quick ? -78 : -119, ((quick ? 160 : 96) + c.v * 0.07) * k.acc)),
    0,
    // Tuned cars may go beyond the limit of the standard cars
    m ? 680 : 590,
  );
  let traction = Math.min(1, c.v / 130);
  c.dx = lerp(
    c.dx,
    traction *
      (c.steer * sp.turn * k.turn * (drift ? 12.9 : 10.2) * (air && !k.wings ? 0.66 : 1) -
        bend * (drift ? 3.2 : 5.3) * Math.pow(c.v / 330, 1.7)),
    dt * (drift ? 4.7 : 8),
  );
  c.x += c.dx * dt;
  if (C.world === 1 && fork(old, t) > 0.02) {
    if (!c.lane) c.lane = c.x < 0 ? -1 : 1;
    if (c.x * c.lane < 1.25) {
      c.x = c.lane * 1.25;
      c.dx = 0;
    }
  } else c.lane = 0;
  if (Math.abs(c.x) > 6.85) {
    if (!c.bump && c.v > 100) {
      c.bump = 0.56;
      if (m && c.shield > 0) {
        c.shield--;
        m.ev.push(['broken', 1]);
      } else {
        c.v *= m ? 1 - 0.25 * k.stay : 0.75;
        c.energy = Math.max(0, c.energy - 5 * k.stay);
        if (m) m.ev.push(['crash', 1]);
      }
    }
    c.x = Math.sign(c.x) * 6.84;
    c.dx = -Math.sign(c.x) * 3.1;
  }
  let mult = 1 - Math.abs(bend) * 0.008 + c.x * bend * 0.004;
  c.z += ((dt * c.v) / 3.6) * mult;
  if (gap) c.z = Math.max(c.z, old + 57 * dt);
  const strip = pad(t, c.z);
  if (strip != null && Math.abs(strip - c.x) < 1.75 + k.pad && !brake && !(c.hop > 0)) {
    if (m && !m.on) m.ev.push(['pad', 1]);
    if (m) m.on = 1;
    c.power = Math.max(0.9 + k.pad * 0.3, m ? c.power : 0);
  } else if (m) m.on = 0;
  if (C.marks && !(c.hop > 0)) {
    const r = mark(t, c.z);
    if (r && r[1] === 2 && Math.abs(c.x) < 3.4 && c.v > 80) leap(c, 0.95);
  }
  if (C.world === 1 && island(c.z, t) < 178) {
    const a = island(c.z, t) / 178;
    if (!c.air && m) m.ev.push(['jump', 1]);
    c.air = Math.sin(Math.PI * a);
    c.airtime += dt;
  } else if (c.hop > 0) {
    c.hop -= dt;
    c.air = Math.max(0.001, 0.36 * Math.sin(Math.PI * cap(1 - c.hop / c.hops)));
    c.airtime += dt;
    if (c.hop <= 0) c.hop = 0;
  } else {
    if (c.air > 0) {
      c.power = m ? Math.max(0.85, c.power) : 0.85;
      c.energy = cap(c.energy + 12, 0, 100);
      if (m) m.ev.push(['land', c.airtime]);
    }
    c.air = 0;
    c.airtime = 0;
  }
  if (c.z >= C.len * c.lap) {
    let split = time - c.last;
    c.best = c.best ? Math.min(split, c.best) : split;
    c.last = time;
    if (c.lap === (g.laps || 3)) {
      c.done = time;
      if (!g.limit) g.limit = time + 32;
    } else c.lap++;
    if (m) m.ev.push(['lap', c.lap]);
  }
  if (m) {
    if (g.gates) passGates(g, c, old);
    react(g, c, dt, bend);
  }
}
// Short flight from a ramp or a tuning effect
function leap(c, s) {
  if (c.hop > 0 || c.air > 0) return false;
  c.hop = c.hops = s;
  if (c.m) c.m.ev.push(['jump', 1]);
  return true;
}
function step(g, inputs, dt) {
  if (g.end) return;
  g.time += dt;
  if (g.time < 0) return;
  for (const c of g.cars)
    drive(g, c, c.human ? inputs[c.i] || [0, 0, 0, 0] : c.ai ? pilot(g, c) : robot(g, c), dt);
  for (let a of g.cars)
    for (let b of g.cars) {
      if (
        a.i >= b.i ||
        a.done ||
        b.done ||
        Math.abs(a.z - b.z) > 4.4 ||
        Math.abs(a.x - b.x) > 3.02 ||
        (a.lane && b.lane && a.lane !== b.lane)
      )
        continue;
      if (a.m && (a.m.k.ghost || b.m.k.ghost)) continue;
      // Tuned cars differ in weight and may be thrown aside
      let share = a.m ? b.m.mass / (a.m.mass + b.m.mass) : 0.5;
      // and only lose speed when they really stand behind each other
      const beside = a.m && Math.abs(a.x - b.x) > 2.2;
      let d = a.x < b.x ? -1 : 1,
        px = (3.04 - Math.abs(a.x - b.x)) * share;
      a.x += px * d;
      b.x -= (a.m ? (px / share) * (1 - share) : px) * d;
      if (Math.abs(a.z - b.z) > 2.5 && !beside) {
        let back = a.z < b.z ? a : b,
          front = back === a ? b : a;
        if (!back.m || back.m.mass < 1.8) back.v = Math.min(back.v, front.v * 0.988);
        else if (front.v < back.v) front.v = back.v * 1.01;
        back.z = front.z - 4.38;
      }
      a.dx += d * 0.5;
      b.dx -= d * 0.5;
      if (a.m) contact(g, a, b);
    }
  if (g.ev) rules(g, dt);
  if (g.cars.every((c) => c.done) || (g.limit && g.time >= g.limit) || g.time > 330) g.end = 1;
}
