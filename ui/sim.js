'use strict';
// Physics use metres, seconds and km/h. The leader advances all four drivers
// at a fixed 100 Hz. Each car stays on its own branch of the island viaduct.
const courses = [
  {
    name: 'NEON DRIFT',
    img: 'seoul',
    len: 3360,
    tint: '#ff427b',
    curve: [
      0, 0.18, 0.83, 0.91, 0.04, -0.28, -0.96, -0.65, 0.05, 0.4, 1, 0.32, -0.15, -0.98, -0.5, 0.26, 0.15,
      -0.63, 0.1, 0.8, 0.72, -0.4, -0.88, 0,
    ],
  },
  {
    name: 'SKY JUMP',
    img: 'island',
    len: 3600,
    tint: '#21dbff',
    curve: [
      0, -0.35, -0.8, -0.35, 0, 0, 0.18, 0.31, 0.06, 0.64, 0.87, -0.47, -0.91, 0.32, 0.9, 0.13, 0, 0,
      -0.24, -0.32, -0.05, 0.42, -0.6, -0.15,
    ],
  },
  {
    name: 'ORBIT SHIFT',
    img: 'orbit',
    len: 4080,
    tint: '#ffab32',
    curve: [
      0, 0.36, 0.94, 0.91, 0, -0.31, -1, -0.99, -0.63, -0.16, 0.08, 0.73, 0.95, 0.58, 0, -0.94, -0.89,
      0.3, 0.99, 0.8, -0.31, -0.92, -0.41, 0.02,
    ],
  },
];
const rigs = [
  { name: 'VX • 07', top: 350, turn: 1, charge: 1 },
  { name: 'RS • 07', top: 334, turn: 1.2, charge: 1.55 },
  { name: 'GT • 07', top: 369, turn: 0.92, charge: 0.88 },
];
const paints = ['#f8f8ff', '#ff374e', '#ffbe16', '#2b9bff', '#ad59ff', '#14eab1', '#384359'],
  lights = ['#41eaff', '#ff4784', '#baff13', '#ffa833', '#b292ff'];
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
function island(z) {
  let a = mod(z - 640, 1800);
  return a;
}
function fork(z) {
  let s = island(z);
  return ease(cap((s - 198) / 130)) * ease(cap((590 - s) / 152));
}
function height(t, z) {
  let d = (z * tau) / courses[t].len;
  if (t === 1) {
    let a = island(z);
    return (
      3 * Math.sin(4 * d) +
      1.1 * Math.cos(10 * d) +
      (a > 1690 || a < 178 ? ease(cap((a > 1690 ? a - 1690 : 178 - a) / 110)) * 3 : 0)
    );
  }
  return t === 0
    ? 3 * Math.sin(4 * d) + 1.6 * Math.sin(9 * d)
    : 10 * Math.sin(d * 3) + 4 * Math.cos(d * 6);
}
function roll(t, z) {
  return (t === 2 ? 0.78 : t === 1 ? 0.14 : 0.095) * turn(t, z);
}
function pad(t, z) {
  let L = courses[t].len / 6,
    k = Math.floor(mod(z, courses[t].len) / L),
    a = mod(z, L);
  if (t === 1 && fork(z) > 0.85 && mod(z, 58) < 17) return 4;
  if (a < 62 || a > 86 || (t === 1 && island(z) < 600)) return null;
  return [-4, 4, 0, 4, -4, 0][(k + t) % 6];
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
      a.done && b.done ? a.done - b.done : a.done ? -1 : b.done ? 1 : b.z - a.z || a.i - b.i,
    );
}
function robot(g, c) {
  const bend = turn(g.t, c.z + 48);
  let target = 3.8 * Math.sin(c.z * 0.009 + c.i * 7.4) + bend * 1.4;
  if (g.t === 1 && island(c.z) < 580) target = c.i % 2 ? 4 : -4;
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
function drive(g, c, keys, dt) {
  if (c.done) return;
  const { t, time } = g,
    [input, slip, turbo, brake] = keys,
    sp = rigs[c.load[0]],
    bend = turn(t, c.z),
    old = c.z,
    air = t === 1 && island(old) < 178;
  c.flash = Math.max(0, c.flash - dt);
  c.bump = Math.max(0, c.bump - dt);
  c.power = Math.max(0, c.power - dt);
  c.steer = lerp(c.steer, input, dt * (air ? 5 : 10));
  c.draft = +g.cars.some(
    (o) => o !== c && !o.done && o.z - c.z > 3 && o.z - c.z < 29 && Math.abs(c.x - o.x) < 1.8,
  );
  let drift = slip && !brake && !air && c.v > 95 && (Math.abs(c.steer) > 0.13 || Math.abs(bend) > 0.3);
  c.drift = lerp(
    c.drift,
    drift ? (Math.abs(c.steer) > 0.13 ? c.steer : Math.sign(bend) * 0.8) : 0,
    dt * 7,
  );
  if (drift) {
    c.combo += dt * c.v * 0.48;
    c.energy = cap(c.energy + dt * sp.charge * 23, 0, 100);
  } else if (c.combo > 0) {
    c.bonus = Math.round(c.combo);
    c.flash = 0.95;
    if (c.combo > 90) c.power = Math.max(0.5, c.power);
    c.combo = 0;
  }
  if (!turbo) c.lock = 0;
  if (c.energy <= 0.2) c.lock = 1;
  c.boost = +(turbo && !c.lock && c.energy > 0 && !brake);
  c.energy = cap(c.energy + dt * (c.boost ? -(c.load[0] === 2 ? 19 : 26) : c.draft ? 7 : 1.85), 0, 100);
  const quick = c.boost || c.power > 0;
  let target =
    sp.top +
    (t === 2 ? 60 : 0) +
    (quick ? 158 : 0) +
    (c.draft ? (c.load[0] === 0 ? 37 : 19) : 0) -
    Math.abs(bend) * (drift ? 0 : 41) -
    (drift ? 18 : 0);
  if (!c.human)
    target =
      320 +
      (t === 2 ? 49 : 0) +
      17 * Math.sin(c.z * 0.007 + c.i * 2) +
      c.i * 4 +
      (quick ? 96 : 0) -
      Math.abs(bend) * 35;
  c.v = cap(
    c.v +
      dt *
        (brake ? -170 : cap((target - c.v) * 1.6, quick ? -78 : -119, (quick ? 160 : 96) + c.v * 0.07)),
    0,
    590,
  );
  let traction = Math.min(1, c.v / 130);
  c.dx = lerp(
    c.dx,
    traction *
      (c.steer * sp.turn * (drift ? 12.9 : 10.2) * (air ? 0.66 : 1) -
        bend * (drift ? 3.2 : 5.3) * Math.pow(c.v / 330, 1.7)),
    dt * (drift ? 4.7 : 8),
  );
  c.x += c.dx * dt;
  if (t === 1 && fork(old) > 0.02) {
    if (!c.lane) c.lane = c.x < 0 ? -1 : 1;
    if (c.x * c.lane < 1.25) {
      c.x = c.lane * 1.25;
      c.dx = 0;
    }
  } else c.lane = 0;
  if (Math.abs(c.x) > 6.85) {
    if (!c.bump && c.v > 100) {
      c.bump = 0.56;
      c.v *= 0.75;
      c.energy = Math.max(0, c.energy - 5);
    }
    c.x = Math.sign(c.x) * 6.84;
    c.dx = -Math.sign(c.x) * 3.1;
  }
  let mult = 1 - Math.abs(bend) * 0.008 + c.x * bend * 0.004;
  c.z += ((dt * c.v) / 3.6) * mult;
  if (air) c.z = Math.max(c.z, old + 57 * dt);
  const strip = pad(t, c.z);
  if (strip != null && Math.abs(strip - c.x) < 1.75 && !brake) c.power = 0.9;
  if (t === 1 && island(c.z) < 178) {
    const a = island(c.z) / 178;
    c.air = Math.sin(Math.PI * a);
    c.airtime += dt;
  } else {
    if (c.air > 0) {
      c.power = 0.85;
      c.energy = cap(c.energy + 12, 0, 100);
    }
    c.air = 0;
    c.airtime = 0;
  }
  if (c.z >= courses[t].len * c.lap) {
    let split = time - c.last;
    c.best = c.best ? Math.min(split, c.best) : split;
    c.last = time;
    if (c.lap === 3) {
      c.done = time;
      if (!g.limit) g.limit = time + 32;
    } else c.lap++;
  }
}
function step(g, inputs, dt) {
  if (g.end) return;
  g.time += dt;
  if (g.time < 0) return;
  for (const c of g.cars) drive(g, c, c.human ? inputs[c.i] || [0, 0, 0, 0] : robot(g, c), dt);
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
      let d = a.x < b.x ? -1 : 1,
        px = (3.04 - Math.abs(a.x - b.x)) * 0.5;
      a.x += px * d;
      b.x -= px * d;
      if (Math.abs(a.z - b.z) > 2.5) {
        let back = a.z < b.z ? a : b,
          front = back === a ? b : a;
        back.v = Math.min(back.v, front.v * 0.988);
        back.z = front.z - 4.38;
      }
      a.dx += d * 0.5;
      b.dx -= d * 0.5;
    }
  if (g.cars.every((c) => c.done) || (g.limit && g.time >= g.limit) || g.time > 330) g.end = 1;
}
