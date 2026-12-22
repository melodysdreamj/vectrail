'use strict';
// Parts and tuning effects of career cars. Pure rules, no drawing.
//
// Eight traits, five slots, one part for every pair of them. The five slots
// form a ring; two neighbours always make a link, and each pair of traits
// has its own link effect. Three or five parts of one trait make a set, and
// every rig resonates with two parts of its favourite trait.
//
// An effect reads "when: what". `when` is a moment (an event of drive()) or a
// state that holds for a while; `what` is a list of [verb, number, number].
const TRAITS = ['slip', 'drift', 'air', 'burst', 'guard', 'flow', 'pulse', 'rush'],
  SLOTS = ['engine', 'cell', 'tyre', 'frame', 'wing'],
  HUES = ['#4aa8ff', '#ff5fae', '#dcecff', '#ff9430', '#4fe07a', '#2fe3d0', '#ffd935', '#ff4d4d'];
// Neighbours in the ring of slots
const RING = [[0, 1], [1, 2], [2, 3], [3, 4], [4, 0]];
// Rows of the picture sheet: engine, wing, tyre, cell, frame
const SHEET = [0, 3, 2, 4, 1];

// What a part changes: top km/h, acc, turn, charge, drain, bend in percent,
// push km/h of the boost, wind km/h in a slipstream, mass in percent
const PARTS = [
  // engine
  { top: 8, wind: 10, acc: -4 },
  { acc: 12, charge: 10, top: -3 },
  { top: 6, acc: 8, push: 6 },
  { push: 13, drain: 7, top: 1 },
  { acc: 8, mass: 20, top: 8 },
  { top: 11, acc: -8 },
  { acc: 18, top: 1 },
  { acc: 10, push: 10, turn: -3, top: 4 },
  // cell
  { wind: 14, drain: -5, top: 3 },
  { charge: 26, top: 2 },
  { drain: -12, top: 2 },
  { push: 11, drain: 3 },
  { drain: -8, mass: 14, top: 7 },
  { drain: -18, push: -4, top: 1 },
  { charge: 12, drain: -6, top: 1 },
  { push: 10, charge: 8, top: 3 },
  // tyre
  { top: 7, wind: 6, turn: -2 },
  { charge: 20, turn: 5, top: 2 },
  { turn: 7, acc: 5, bend: -6 },
  { acc: 10, push: 5, turn: 2 },
  { turn: 9, mass: 8, bend: -8, top: 5 },
  { turn: 9, bend: -12 },
  { turn: 5, top: 4, bend: -6 },
  { turn: 11, acc: 5, top: -2 },
  // frame
  { top: 8, wind: 8, acc: -3 },
  { turn: 7, charge: 10, top: 1 },
  { acc: 12, turn: 3, mass: -12, top: 3 },
  { push: 8, drain: -5, top: 1 },
  { shield: 1, mass: 30, top: 6 },
  { top: 5, turn: 3, bend: -6 },
  { acc: 9, drain: -5, top: 3 },
  { mass: 26, acc: 8, turn: 2, top: 2 },
  // wing
  { top: 9, wind: 6, turn: -3 },
  { turn: 7, charge: 12, top: -1 },
  { turn: 5, wings: 1, top: 3 },
  { push: 10, turn: 2 },
  { turn: 11, bend: -10, top: 4 },
  { turn: 7, bend: -10, top: 1 },
  { turn: 5, drain: -6, top: 3 },
  { turn: 13, bend: -8, top: -2 },
];
const partId = (slot, trait) => slot * 8 + trait,
  traitOf = (p) => p % 8,
  slotOf = (p) => Math.floor(p / 8);

// States hold while they are true, everything else is a moment
const STATES = ['inDraft', 'inAir', 'inDrift', 'inBoost', 'straight', 'behind', 'clean', 'near', 'always'];
const fx = (id, need, when, n, what, cd = 0.4) => ({ id, need, when, n, what, cd });
const pair = (a, b, ...r) => fx('L' + a + b, { link: [a, b] }, ...r),
  set3 = (a, ...r) => fx('T' + a, { set: a, count: 3 }, ...r),
  set5 = (a, ...r) => fx('F' + a, { set: a, count: 5 }, ...r),
  reso = (r, a, ...q) => fx('R' + r, { rig: r, set: a, count: 2 }, ...q);
const EFFECTS = [
  // Two neighbours with the same trait
  pair(0, 0, 'inDraft', 0, [['fill', 13]]),
  pair(1, 1, 'long', 1.5, [['charge', 1.8, 3]]),
  pair(2, 2, 'inAir', 0, [['fill', 26]]),
  pair(3, 3, 'empty', 0, [['burst', 1.2]], 5),
  pair(4, 4, 'broken', 0, [['burst', 1], ['shield', 1]], 9),
  pair(5, 5, 'tick', 4, [['stack', 4, 24]]),
  pair(6, 6, 'always', 0, [['wide', 1.5]]),
  pair(7, 7, 'pass', 0, [['stack', 7, 28]]),
  // Two different neighbours
  pair(0, 1, 'sling', 0, [['charge', 2, 4], ['grip', 20, 4]], 3),
  pair(0, 2, 'land', 0, [['reach', 2, 7]], 2),
  pair(0, 3, 'sling', 0, [['burst', 1.3]], 3),
  pair(0, 4, 'drafted', 2, [['shield', 1]], 9),
  pair(0, 5, 'drafted', 1, [['stack', 5, 25]], 1),
  pair(0, 6, 'pad', 0, [['reach', 1.8, 6], ['gas', 6]], 2),
  pair(0, 7, 'pass', 0, [['gas', 22]], 2),
  pair(1, 2, 'land', 0, [['charge', 2.5, 5]], 2),
  pair(1, 3, 'driftEnd', 60, [['burst', 0.9]], 1.5),
  pair(1, 4, 'long', 2, [['shield', 1]], 9),
  pair(1, 5, 'driftEnd', 45, [['stack', 4, 24]], 1),
  pair(1, 6, 'driftEnd', 45, [['wide', 1.6, 6], ['gas', 6]], 2),
  pair(1, 7, 'driftEnd', 60, [['shock', 24]], 3),
  pair(2, 3, 'land', 0, [['burst', 1.4]], 2),
  pair(2, 4, 'land', 0, [['shield', 1]], 6),
  pair(2, 5, 'land', 0, [['stack', 7, 28]], 1),
  pair(2, 6, 'pad', 0, [['hop', 0.7]], 4),
  pair(2, 7, 'land', 0, [['shock', 30], ['gas', 10]], 2),
  pair(3, 4, 'held', 2, [['shield', 1]], 10),
  pair(3, 5, 'clean', 6, [['save', 38]]),
  pair(3, 6, 'pad', 0, [['free', 2.2]], 2),
  pair(3, 7, 'touch', 0, [['gas', 16], ['burst', 0.5]], 2),
  pair(4, 5, 'tick', 12, [['shield', 1]]),
  pair(4, 6, 'gate', 0, [['shield', 1], ['gas', 10]], 1),
  pair(4, 7, 'touch', 0, [['burst', 0.9]], 2.5),
  pair(5, 6, 'pad', 0, [['stack', 4, 28]], 1),
  pair(5, 7, 'pass', 0, [['top', 26, 3]], 1.5),
  pair(6, 7, 'gate', 0, [['shock', 34], ['burst', 0.8]], 1),
  // Three of a kind
  set3(0, 'always', 0, [['reach', 1.8]]),
  set3(1, 'inDrift', 0, [['grip', 18], ['top', 20]]),
  set3(2, 'inAir', 0, [['top', 44], ['fill', 12]]),
  set3(3, 'inBoost', 0, [['top', 28]]),
  set3(4, 'always', 0, [['tough', 60]]),
  set3(5, 'straight', 0.6, [['top', 18]]),
  set3(6, 'pad', 0, [['gas', 16]], 1),
  set3(7, 'behind', 0, [['top', 14]]),
  // Five of a kind
  set5(0, 'sling', 0, [['burst', 2.4], ['ghost', 2.4]], 4),
  set5(1, 'inDrift', 0, [['save', 100], ['fill', 12]]),
  set5(2, 'boost', 60, [['hop', 0.8]], 5),
  set5(3, 'full', 0, [['free', 4]], 6),
  set5(4, 'touch', 0, [['shock', 26], ['gas', 14]], 2),
  set5(5, 'tick', 3, [['stack', 4, 44]]),
  set5(6, 'gate', 0, [['burst', 1.6], ['gas', 30]], 1),
  set5(7, 'pass', 0, [['burst', 1.5], ['gas', 20]], 1.5),
  // Rigs that find two parts of their favourite trait
  reso(0, 0, 'inDraft', 0, [['top', 16]]),
  reso(1, 1, 'driftEnd', 45, [['gas', 9]], 1),
  reso(2, 3, 'full', 0, [['burst', 1.4]], 6),
  reso(3, 4, 'touch', 0, [['shock', 20], ['shield', 1]], 7),
  reso(4, 2, 'jump', 0, [['gas', 24]], 2),
  reso(5, 6, 'pad', 0, [['burst', 1.5]], 1),
  reso(6, 1, 'inDrift', 0, [['top', 16]]),
  reso(7, 5, 'clean', 5, [['top', 13]]),
  reso(8, 7, 'lap', 0, [['free', 3], ['burst', 1.5]], 1),
];
const EFFECT = Object.fromEntries(EFFECTS.map((e) => [e.id, e]));
// Built into the rigs themselves; stands in the same words on their cards
const NATURE = [
  { when: 'inDraft', n: 0, what: [['top', 18]], done: 1 },
  { when: 'inDrift', n: 0, what: [['charge', 1.55]], done: 1 },
  { when: 'inBoost', n: 0, what: [['save', 27]], done: 1 },
  { when: 'touch', n: 0, what: [['shock', 12], ['gas', 10]], cd: 3 },
  { when: 'inAir', n: 0, what: [['fill', 20]] },
  { when: 'pad', n: 0, what: [['gas', 9]], cd: 1 },
  { when: 'driftEnd', n: 60, what: [['burst', 0.45]], cd: 1 },
  { when: 'tick', n: 5, what: [['stack', 3, 21]] },
  { when: 'always', n: 0, what: [['less', 1]] },
];

// Strategy cards for one event. `trait` adds one part to the count of a set.
const CARDS = [
  { id: 'c0', when: 'start', what: [['gas', 60]] },
  { id: 'c1', when: 'start', what: [['shield', 2]] },
  { id: 'c2', when: 'always', what: [['top', 7]] },
  { id: 'c3', when: 'always', what: [['grip', 12]] },
  { id: 'c4', when: 'always', what: [['charge', 1.35]] },
  { id: 'c5', when: 'always', what: [['save', 16]] },
  { id: 'c6', when: 'behind', what: [['top', 12]] },
  { id: 'c7', when: 'lap', what: [['burst', 1.8]] },
  { id: 'c8', when: 'gate', what: [['gas', 22]] },
  { id: 'c9', when: 'pass', what: [['burst', 0.8]], cd: 2 },
  ...TRAITS.map((_, i) => ({ id: 't' + i, when: 'always', what: [], trait: i })),
];

// Perks of the choice gates. Taken by driving through their lane.
const PERKS = [
  { id: 'burst', hue: '#ff9430', what: [['burst', 1.6]] },
  { id: 'gas', hue: '#c1ff17', what: [['gas', 40]] },
  { id: 'shield', hue: '#4fe07a', what: [['shield', 1]] },
  { id: 'grip', hue: '#2fe3d0', what: [['grip', 35, 9]] },
  { id: 'charge', hue: '#ff5fae', what: [['charge', 2.2, 9]] },
  { id: 'top', hue: '#4aa8ff', what: [['top', 18, 9]] },
  { id: 'free', hue: '#ffd935', what: [['free', 3.2]] },
  { id: 'shock', hue: '#ff4d4d', what: [['shock', 40]] },
];

// Effects that a set of parts brings out. Cards and the ZR rig may help.
function counts(parts, extra) {
  const n = Array(8).fill(0);
  for (const p of parts) if (p != null) n[traitOf(p)]++;
  if (extra != null) n[extra]++;
  return n;
}
function linkOf(parts, a, b) {
  if (parts[a] == null || parts[b] == null) return null;
  const x = traitOf(parts[a]),
    y = traitOf(parts[b]);
  return EFFECT['L' + Math.min(x, y) + Math.max(x, y)];
}
function activeEffects(rig, parts, card) {
  const n = counts(parts, card?.trait),
    less = rig === 8 ? 1 : 0,
    out = [];
  for (const [a, b] of RING) {
    const e = linkOf(parts, a, b);
    if (e && !out.includes(e)) out.push(e);
  }
  for (const e of EFFECTS)
    if (e.need.set != null) {
      if (e.need.rig != null ? e.need.rig === rig && n[e.need.set] >= 2 : n[e.need.set] >= e.need.count - less) out.push(e);
    }
  return out;
}
// Effects that one other owned part would add, for the hints in the garage
function oneStep(rig, parts, owned) {
  const now = activeEffects(rig, parts).map((e) => e.id),
    out = new Map();
  for (const p of owned) {
    const s = slotOf(p);
    if (parts[s] === p) continue;
    const next = parts.slice();
    next[s] = p;
    for (const e of activeEffects(rig, next)) if (!now.includes(e.id) && !out.has(e.id)) out.set(e.id, p);
  }
  return out;
}

const FULL = 100,
  MAXSTACK = 60;
// The tuned state of a car. parts: five part numbers or null
function tune(rig, parts, card, extra = {}) {
  const k = { ...PLAIN },
    pct = { acc: 0, turn: 0, charge: 0, drain: 0, bend: 0 };
  let shield = 0,
    mass = [100, 100, 98, 170, 92, 100, 106, 96, 104][rig];
  for (const p of parts) {
    if (p == null) continue;
    const s = PARTS[p];
    k.top += s.top || 0;
    k.push += s.push || 0;
    k.wind += s.wind || 0;
    k.wings += s.wings || 0;
    shield += s.shield || 0;
    mass += s.mass || 0;
    for (const q in pct) pct[q] += s[q] || 0;
  }
  for (const q in pct) k[q] = Math.max(0.3, 1 + pct[q] / 100);
  // The three standard cars are levelled with the rest, but only when tuned
  k.top += ([7, 12, -16][rig] || 0) + (extra.top || 0);
  const fx = activeEffects(rig, parts, card).map((e) => ({ ...e }));
  if (!NATURE[rig].done) fx.push({ id: 'N' + rig, cd: 0.4, ...NATURE[rig] });
  if (card?.what.length) fx.push({ n: 0, cd: 0.4, ...card });
  return {
    rig,
    parts,
    base: k,
    k: { ...k },
    mass: mass / 100,
    shield: shield + (extra.shield || 0),
    fx,
    ev: [['start', 1]],
    buf: {},
    stk: {},
    wait: {},
    held: {},
    on: 0,
    calm: 0,
    wind: 0,
    slide: 0,
    burn: 0,
    still: 0,
    // For the screen: effects as they fire, and all that ever did
    show: [],
    found: {},
  };
}
function outfit(c, m) {
  c.m = m;
  c.shield = m.shield;
  return c;
}
// Read-outs for the garage, 0 to 1
function sheetOf(rig, parts) {
  const r = rigs[rig],
    m = tune(rig, parts),
    k = m.base;
  return {
    speed: (r.top + k.top) / 430,
    accel: k.acc / 1.6,
    grip: (r.turn * k.turn) / 1.75,
    charge: (r.charge * k.charge) / 2.9,
    boost: ((158 + k.push) * 26) / (r.drain * k.drain) / 420,
  };
}

function hold(c, m, name, v, s) {
  const b = m.buf[name];
  if (!b || v >= b[0]) m.buf[name] = [v, Math.max(s, b && v === b[0] ? b[1] : 0)];
}
// One moment of an effect. Returns false when it had nothing to do.
function apply(g, c, id, what) {
  const m = c.m;
  let did = false;
  for (const [verb, a, b] of what) {
    did = true;
    if (verb === 'gas') c.energy = cap(c.energy + a, 0, FULL);
    else if (verb === 'burst') c.power = Math.max(c.power, a);
    else if (verb === 'shield') {
      if (c.shield >= 3) did = false;
      c.shield = Math.min(3, c.shield + a);
    } else if (verb === 'free') hold(c, m, 'free', 1, a);
    else if (verb === 'ghost') hold(c, m, 'ghost', 1, a);
    else if (verb === 'hop') did = leap(c, a);
    else if (verb === 'shock') shock(g, c, a);
    else if (verb === 'stack') m.stk[id] = Math.min(b, (m.stk[id] || 0) + a);
    else hold(c, m, verb, a, b || 1);
  }
  return did;
}
function shock(g, c, r) {
  c.wave = 1;
  for (const o of g.cars) {
    const d = Math.abs(o.z - c.z);
    if (o === c || o.done || d > r || (o.lane && c.lane && o.lane !== c.lane)) continue;
    if (o.shield > 0) o.shield--;
    else {
      o.v *= 0.9;
      o.dx += (o.x < c.x ? -1 : 1) * 7 * (1 - d / r + 0.3);
    }
  }
}
function contact(g, a, b) {
  for (const [c, o] of [[a, b], [b, a]]) {
    const m = c.m;
    if (!m) continue;
    m.calm = 0;
    if (m.near !== o.i || g.time - (m.nearAt || -9) > 0.7) {
      m.ev.push(['touch', 1]);
      c.hits = (c.hits || 0) + 1;
    }
    m.near = o.i;
    m.nearAt = g.time;
  }
}
function holds(g, c, m, f, bend) {
  switch (f.when) {
    case 'inDraft':
      return c.draft;
    case 'inAir':
      return c.air > 0;
    case 'inDrift':
      return c.combo > 0;
    case 'inBoost':
      return c.boost;
    case 'straight':
      return m.still > f.n;
    case 'behind':
      return g.cars.length > 1 && g.cars.some((o) => o !== c && !o.out && (o.done || o.z > c.z));
    case 'clean':
      return m.calm > f.n;
    case 'always':
      return true;
  }
  return false;
}
function react(g, c, dt, bend) {
  const m = c.m;
  if (c.wave) c.wave = Math.max(0, c.wave - dt * 1.6);
  for (const b in m.buf) if ((m.buf[b][1] -= dt) <= 0) delete m.buf[b];
  for (const id in m.wait) if ((m.wait[id] -= dt) <= 0) delete m.wait[id];
  const list = m.ev;
  m.ev = [];
  // Moments that take time to build up
  if (c.draft) {
    m.wind += dt;
    list.push(['drafted', m.wind, dt]);
    m.gone = 0;
  } else if (m.wind > 0) {
    m.gone = (m.gone || 0) + dt;
    if (m.gone > 0.12) {
      if (m.wind > 0.5) list.push(['sling', m.wind]);
      m.wind = 0;
    }
  }
  if (c.combo > 0) {
    m.slide += dt;
    list.push(['long', m.slide, dt]);
  } else m.slide = 0;
  if (c.boost) {
    m.burn += dt;
    list.push(['held', m.burn, dt]);
  } else m.burn = 0;
  m.still = Math.abs(c.steer) < 0.14 && !c.combo && c.v > 150 ? m.still + dt : 0;
  if (list.some((e) => e[0] === 'crash' || e[0] === 'broken')) m.calm = 0;
  m.calm += dt;
  if (c.v > 60) list.push(['tick', m.calm, dt]);
  if (c.energy >= FULL && !m.brim) list.push(['full', 1]);
  m.brim = c.energy >= FULL - 8 && (m.brim || c.energy >= FULL);
  // Places won and lost
  if (g.cars.length > 1 && g.time > 1.5) {
    const at = g.cars.reduce((n, o) => n + (o !== c && !o.out && (o.done || o.z > c.z + 1) ? 1 : 0), 0);
    if (m.place != null && at < m.place) {
      list.push(['pass', 1]);
      c.passes = (c.passes || 0) + 1;
    }
    m.place = at;
  }
  // Feats of the whole career
  for (const [name] of list)
    if (name === 'jump') c.jumps = (c.jumps || 0) + 1;
    else if (name === 'pad') c.pads = (c.pads || 0) + 1;
    else if (name === 'gate') c.taken = (c.taken || 0) + 1;
  if (list.some((e) => e[0] === 'crash')) {
    c.walls = (c.walls || 0) + 1;
    for (const id in m.stk) m.stk[id] = 0;
  }
  for (const f of m.fx) {
    if (STATES.includes(f.when)) continue;
    if (m.wait[f.id]) continue;
    for (const [name, v, step] of list) {
      if (name !== f.when) continue;
      // Timed moments come back every n seconds while they last
      if (step ? Math.floor(v / f.n) === Math.floor((v - step) / f.n) : v < f.n) continue;
      if (!apply(g, c, f.id, f.what)) continue;
      m.wait[f.id] = f.cd || 0.4;
      tell(g, m, f.id);
      break;
    }
  }
  // Factors for the next hundredth of a second
  const k = m.k,
    b = m.base,
    q = m.buf;
  let top = b.top,
    turn = b.turn,
    charge = b.charge,
    drain = b.drain,
    reach = q.reach ? q.reach[0] : 1,
    wide = q.wide ? q.wide[0] : 0,
    tough = 0,
    fill = 0;
  if (q.top) top += q.top[0];
  if (q.grip) turn *= 1 + q.grip[0] / 100;
  if (q.charge) charge *= q.charge[0];
  for (const f of m.fx) {
    if (!STATES.includes(f.when)) continue;
    const on = holds(g, c, m, f, bend);
    if (on && f.what.length && f.what[0][0] !== 'less') {
      m.held[f.id] = (m.held[f.id] || 0) + dt;
      if (m.held[f.id] > 0.35) {
        if (!m.wait[f.id]) tell(g, m, f.id);
        m.wait[f.id] = 0.5;
      }
    }
    if (!on) continue;
    for (const [verb, a] of f.what) {
      if (verb === 'top') top += a;
      else if (verb === 'fill') fill += a;
      else if (verb === 'grip') turn *= 1 + a / 100;
      else if (verb === 'charge') charge *= a;
      else if (verb === 'save') drain *= 1 - a / 100;
      else if (verb === 'reach') reach = Math.max(reach, a);
      else if (verb === 'wide') wide = Math.max(wide, a);
      else if (verb === 'tough') tough = Math.max(tough, a);
    }
  }
  let sum = 0;
  for (const id in m.stk) sum += m.stk[id];
  k.top = top + Math.min(MAXSTACK, sum);
  k.turn = turn;
  k.charge = charge;
  k.drain = drain;
  k.reach = reach;
  k.wide = Math.sqrt(reach);
  k.pad = wide;
  k.stay = 1 - tough / 100;
  k.free = q.free ? 1 : 0;
  k.ghost = q.ghost ? 1 : 0;
  m.sum = sum;
  if (fill) c.energy = cap(c.energy + fill * dt, 0, FULL);
}
function tell(g, m, id) {
  m.found[id] = (m.found[id] || 0) + 1;
  m.show.push([id, g.time]);
  if (m.show.length > 12) m.show.shift();
}

// ---- choice gates ---------------------------------------------------------
// Three lanes, or two, 24 m long. seed keeps them equal for every driver.
function dice(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
// Free places: straight enough, no jump, fork, pad, ramp or finish nearby
function gatePlaces(t, n) {
  const C = courses[t],
    ok = [];
  for (let z = 160; z < C.len - 120; z += 10) {
    let good = true;
    for (let d = -60; d <= 40 && good; d += 10) {
      const s = z + d,
        m = C.marks ? mark(t, s) : null,
        i = island(s, t);
      if (Math.abs(turn(t, s)) > 0.72 || (m && m[1]) || pad(t, s) != null) good = false;
      if (C.iso && (i < 640 || i > C.iso[1] - 130)) good = false;
    }
    if (good) ok.push(z);
  }
  const out = [];
  for (let i = 0; i < n && ok.length; i++) {
    const want = ((i + 0.5) / n) * C.len,
      z = ok.reduce((a, b) => (Math.abs(b - want) < Math.abs(a - want) ? b : a));
    if (!out.some((o) => Math.abs(o - z) < 260)) out.push(z);
  }
  return out;
}
function gates(t, laps, per, lanes, seed) {
  const r = dice(seed),
    out = [];
  for (let l = 0; l < laps; l++)
    for (const z of gatePlaces(t, per)) {
      const pool = PERKS.map((_, i) => i);
      out.push({ z: z + l * courses[t].len, set: Array.from({ length: lanes }, () => pool.splice(Math.floor(r() * pool.length), 1)[0]) });
    }
  return out;
}
const gateLane = (n, x) => (n === 2 ? (x < 0 ? 0 : 1) : x < -2.3 ? 0 : x > 2.3 ? 2 : 1),
  laneX = (n, i) => (n === 2 ? [-3.6, 3.6][i] : [-4.7, 0, 4.7][i]);
function passGates(g, c, old) {
  for (const q of g.gates)
    if (old < q.z && c.z >= q.z) {
      const p = PERKS[q.set[gateLane(q.set.length, c.x)]];
      apply(g, c, 'g', p.what);
      c.m.ev.push(['gate', 1]);
      c.perk = [p.id, g.time];
    }
}
