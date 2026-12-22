'use strict';
// The career: leagues, events, stars, and what each of them unlocks.
// Everything a player owns follows from the events, stars, effects and feats
// in the save. Nothing is bought, sold or drawn by chance.
const LEAGUES = [
  { name: 'ROOKIE', rival: 0, hue: '#c1ff17' },
  { name: 'STREET', rival: 1, hue: '#38c8ff' },
  { name: 'COAST', rival: 2, hue: '#ff5fae' },
  { name: 'HEAVY', rival: 3, hue: '#ff9430' },
  { name: 'ORBIT', rival: 4, hue: '#35f0dc' },
  { name: 'VECTOR', rival: 5, hue: '#b06cff' },
  { name: 'LEGEND', rival: 5, hue: '#ffd257' },
];
// kind: race, time, out (last one leaves every lap), drift, duel, check
// goals: [what, number], the first one opens the next event
//   place, gap (win by seconds), walls (at most), time, score, left (seconds
//   on the clock), passes
// pace: top speed the rivals were given on top of their car, in km/h, with
//   tires to match. It is the same from the start to the finish.
// tip: the new thing that this event brings
// like: the course gives every fitted part of this trait some top speed
const ev = (kind, t, laps, goals, more = {}) => ({ kind, t, laps, goals, ...more });
const EVENTS = [
  // ROOKIE
  ev('race', 0, 2, [['place', 2], ['place', 1], ['walls', 2]], { crew: [6, 7, 11], pace: -11, tip: 'steer' }),
  ev('race', 3, 2, [['place', 2], ['place', 1], ['gap', 1.5]], { crew: [11, 7, 9], pace: -31, tip: 'boost' }),
  ev('drift', 4, 3, [['score', 4700], ['score', 13600], ['score', 17800]], { tip: 'drift' }),
  ev('time', 1, 2, [['time', 67], ['time', 59.8], ['time', 57.5]], { tip: 'jump', best: 56.8 }),
  ev('race', 6, 2, [['place', 2], ['place', 1], ['walls', 1]], { crew: [10, 6, 11], pace: 20, gates: 3, tip: 'gate' }),
  ev('duel', 0, 2, [['place', 1], ['gap', 1.5], ['walls', 0]], { crew: [0], pace: 17 }),
  // STREET
  ev('race', 8, 3, [['place', 2], ['place', 1], ['passes', 5]], { crew: [9, 1, 7], pace: -27, tip: 'draft' }),
  ev('out', 0, 3, [['place', 2], ['place', 1], ['walls', 1]], { crew: [6, 8, 9], pace: 37, tip: 'out' }),
  ev('check', 5, 3, [['left', 0], ['left', 16], ['left', 17.5]], { clock: 22, more: 7.4, tip: 'check' }),
  ev('drift', 6, 3, [['score', 7600], ['score', 17400], ['score', 19500]], { gates: 3, tip: 'slide' }),
  ev('time', 3, 3, [['time', 80], ['time', 69.2], ['time', 65.5]], { best: 64.5 }),
  ev('duel', 5, 3, [['place', 1], ['gap', 1.5], ['walls', 1]], { crew: [1], pace: -39, gates: 3 }),
  // COAST
  ev('race', 7, 3, [['place', 2], ['place', 1], ['gap', 2]], { crew: [10, 2, 9], pace: -38, tip: 'link' }),
  ev('time', 2, 3, [['time', 88], ['time', 81], ['time', 78]], { best: 77.1, like: 3, tip: 'bonus' }),
  ev('out', 8, 3, [['place', 2], ['place', 1], ['walls', 1]], { crew: [10, 6, 11], pace: 52, gates: 3, like: 0 }),
  ev('check', 7, 3, [['left', 0], ['left', 3.5], ['left', 4.5]], { clock: 16.5, more: 5.6, like: 2 }),
  ev('drift', 4, 3, [['score', 11800], ['score', 14300], ['score', 16100]], { gates: 3, like: 1 }),
  ev('duel', 7, 3, [['place', 1], ['gap', 2], ['walls', 1]], { crew: [2], pace: 1, gates: 3, like: 2 }),
  // HEAVY
  ev('race', 4, 3, [['place', 2], ['place', 1], ['passes', 6]], { crew: [8, 3, 10], pace: 25, tip: 'ram', like: 4 }),
  ev('out', 10, 3, [['place', 2], ['place', 1], ['walls', 1]], { crew: [8, 7, 9], pace: 48, gates: 3, tip: 'ramp', like: 2 }),
  ev('check', 2, 3, [['left', 0], ['left', 2], ['left', 5]], { clock: 17.5, more: 6, like: 3 }),
  ev('time', 6, 3, [['time', 82], ['time', 79.5], ['time', 76.2]], { best: 73.6, like: 1 }),
  ev('race', 5, 3, [['place', 2], ['place', 1], ['walls', 1]], { crew: [3, 9, 11], pace: 25, gates: 4, like: 0 }),
  ev('duel', 4, 3, [['place', 1], ['gap', 2], ['walls', 2]], { crew: [3], pace: 28, gates: 3, like: 4 }),
  // ORBIT
  ev('race', 9, 3, [['place', 2], ['place', 1], ['gap', 2]], { crew: [4, 7, 10], pace: 24, gates: 3, like: 0 }),
  ev('time', 10, 3, [['time', 60], ['time', 58], ['time', 56.8]], { best: 55.3, like: 5 }),
  ev('drift', 11, 3, [['score', 21400], ['score', 26400], ['score', 30500]], { gates: 3, like: 5 }),
  ev('check', 8, 3, [['left', 0], ['left', 1.5], ['left', 2.5]], { clock: 13, more: 4.7, like: 6 }),
  ev('out', 9, 3, [['place', 2], ['place', 1], ['walls', 1]], { crew: [4, 9, 8], pace: 20, gates: 3, like: 7 }),
  ev('duel', 10, 3, [['place', 1], ['gap', 1.5], ['walls', 0]], { crew: [4], pace: -7, gates: 3, like: 6 }),
  // VECTOR
  ev('race', 11, 3, [['place', 2], ['place', 1], ['gap', 2]], { crew: [5, 1, 4], pace: -19, gates: 4, like: 3 }),
  ev('out', 7, 3, [['place', 2], ['place', 1], ['walls', 1]], { crew: [2, 1, 10], pace: 1, gates: 3, like: 4 }),
  ev('drift', 5, 3, [['score', 11700], ['score', 13200], ['score', 14800]], { gates: 4, like: 1 }),
  ev('time', 11, 3, [['time', 71], ['time', 69.2], ['time', 67.8]], { best: 66.4, like: 5 }),
  ev('race', 2, 3, [['place', 2], ['place', 1], ['walls', 1]], { crew: [3, 4, 2], pace: 17, gates: 3, like: 6 }),
  ev('duel', 9, 3, [['place', 1], ['gap', 1.5], ['walls', 1]], { crew: [5], pace: 9, gates: 3, like: 7 }),
  // LEGEND: everybody again, at their best
  ev('race', 0, 3, [['place', 2], ['place', 1], ['gap', 3]], { crew: [0, 1, 5], pace: 25, gates: 3, like: 0 }),
  ev('race', 8, 3, [['place', 2], ['place', 1], ['passes', 8]], { crew: [1, 2, 4], pace: 9, gates: 3, like: 2 }),
  ev('out', 6, 3, [['place', 2], ['place', 1], ['walls', 0]], { crew: [2, 3, 5], pace: 19, gates: 3, like: 4 }),
  ev('race', 4, 3, [['place', 2], ['place', 1], ['walls', 1]], { crew: [3, 5, 1], pace: 24, gates: 3, like: 7 }),
  ev('out', 11, 3, [['place', 2], ['place', 1], ['gap', 2]], { crew: [4, 5, 3], pace: 7, gates: 3, like: 6 }),
  ev('race', 9, 3, [['place', 2], ['place', 1], ['gap', 3]], { crew: [5, 4, 2], pace: 26, gates: 4, like: 5 }),
];
const leagueOf = (n) => Math.floor(n / 6),
  MAXSTARS = EVENTS.length * 3;

// Items: r rig, p part, n paint, w rim, l light, f finish, s trail
const FREE = ['r0', 'n0', 'n1', 'n2', 'n3', 'w0', 'w1', 'l0', 'l1', 'f0', 's0'];
// One for the first win of every event, in the order of EVENTS
const EVENT_GIFTS = [
  'p11', 'p17', 'p0', 'p26', 'p37', 'r1',
  'p8', 'p19', 'p28', 'p1', 'p38', 'r2',
  'p2', 'p34', 'p10', 'p20', 'p25', 'r4',
  'p7', 'p31', 'p12', 'p3', 'p39', 'r3',
  'p5', 'p29', 'p22', 'p13', 'p32', 'r7',
  'p15', 'p23', 'p33', 'p27', 'p6', 'r8',
  'n14', 'n15', 'l10', 'f5', 'n16', 'n17',
];
const STAR_GIFTS = [
  [3, 'l2'], [7, 'p16'], [11, 'n4'], [15, 'p35'], [20, 'w2'], [25, 'p4'], [30, 'r5'], [35, 'p21'], [45, 'p30'], [55, 'p14'],
  [65, 'p24'], [70, 'r6'], [75, 'p9'], [85, 'p18'], [90, 'n11'], [95, 'p36'], [99, 'l8'], [103, 's4'], [106, 'n13'], [110, 'l11'],
];
const FX_GIFTS = [[2, 's1'], [5, 'n5'], [14, 'f2'], [26, 'w4'], [44, 'w5'], [52, 's3'], [56, 'n12'], [61, 'f4']];
// Feats count over the whole career: [what, how often, item]. They grow with
// every race, won or lost, and carry on when stars and effects get rare. The
// numbers keep the average driver of tools/bots.cjs within four races of the
// next one.
const FEATS = [
  ['pad', 1050, 'l3'], ['score', 700000, 'n6'], ['pad', 1150, 'f1'], ['gate', 380, 'w3'], ['passes', 180, 'n18'], ['score', 800000, 'l4'],
  ['jump', 400, 'n7'], ['clean', 50, 's2'], ['pad', 1500, 'l12'], ['gate', 500, 'w6'], ['passes', 230, 'n19'], ['score', 1100000, 'l5'],
  ['jump', 560, 'n8'], ['clean', 65, 'f3'], ['pad', 1800, 'w8'], ['score', 1200000, 'l13'], ['pad', 1900, 'n20'], ['passes', 300, 'l6'],
  ['score', 1300000, 'n9'], ['clean', 70, 'w7'], ['score', 1350000, 'l14'], ['jump', 700, 'n21'], ['passes', 340, 's5'],
  ['score', 1450000, 'l7'], ['jump', 750, 'n10'], ['clean', 75, 'w9'], ['pad', 2300, 'l15'], ['gate', 850, 'n22'], ['passes', 380, 'l9'],
  ['pad', 2400, 'w10'], ['gate', 900, 'l16'], ['score', 1650000, 'n23'],
];

const freshSave = () => ({
  v: 1,
  e: {},
  f: [],
  n: {},
  s: [],
  b: { rig: 0, parts: [null, null, null, null, null], look: [0, 0, 0, 0, 0] },
  u: 0,
});
const starsOf = (d, n) => d.e[n]?.[0] || 0,
  allStars = (d) => EVENTS.reduce((s, _, n) => s + starsOf(d, n), 0),
  wins = (d, l) => [0, 1, 2, 3, 4, 5].reduce((s, i) => s + (starsOf(d, l * 6 + i) > 0 ? 1 : 0), 0);
// Inside a league two events are open at a time; the rival waits until four
// of the five others are won. The next league follows the rival.
function leagueOpen(d, l) {
  return l === 0 || starsOf(d, l * 6 - 1) > 0;
}
function eventOpen(d, n) {
  const l = leagueOf(n),
    i = n % 6;
  if (!leagueOpen(d, l)) return false;
  if (l === 6 || starsOf(d, n)) return true;
  const before = [0, 1, 2, 3, 4].filter((k) => starsOf(d, l * 6 + k) > 0).length;
  return i === 5 ? before >= 4 : i <= before + (l ? 1 : 0);
}
// The event the big button starts: the first open one that is not won yet,
// then the ones with stars left
function nextEvent(d) {
  for (let n = 0; n < EVENTS.length; n++) if (eventOpen(d, n) && !starsOf(d, n)) return n;
  for (let n = 0; n < EVENTS.length; n++) if (eventOpen(d, n) && starsOf(d, n) < 3) return n;
  return EVENTS.length - 1;
}
// Everything owned, in the order in which it can be explained
function owned(d) {
  const out = FREE.slice(),
    stars = allStars(d);
  EVENT_GIFTS.forEach((id, n) => starsOf(d, n) && out.push(id));
  for (const [k, id] of STAR_GIFTS) if (stars >= k) out.push(id);
  for (const [k, id] of FX_GIFTS) if (d.f.length >= k) out.push(id);
  for (const [w, k, id] of FEATS) if ((d.n[w] || 0) >= k) out.push(id);
  courses.forEach((_, t) => courseOpen(d, t) && t > 2 && out.push('t' + t));
  return [...new Set(out)];
}
const courseOpen = (d, t) => t < 3 || EVENTS.some((e, n) => e.t === t && starsOf(d, n) > 0);
// How an item is earned: [source, have, need, event number]
function sourceOf(d, id) {
  const n = EVENT_GIFTS.indexOf(id);
  if (n >= 0) return ['event', starsOf(d, n) ? 1 : 0, 1, n];
  let q = STAR_GIFTS.find((r) => r[1] === id);
  if (q) return ['stars', allStars(d), q[0]];
  q = FX_GIFTS.find((r) => r[1] === id);
  if (q) return ['fx', d.f.length, q[0]];
  q = FEATS.find((r) => r[2] === id);
  if (q) return [q[0], Math.floor(d.n[q[0]] || 0), q[1]];
  if (id[0] === 't') {
    const e = EVENTS.findIndex((v) => v.t === +id.slice(1));
    return ['event', 0, 1, e];
  }
  return ['free', 1, 1];
}
// The closest unlocks that are still missing, nearest first
function nextGifts(d, count = 3) {
  const have = owned(d),
    out = [],
    n = nextEvent(d),
    stars = allStars(d);
  if (EVENT_GIFTS[n] && !starsOf(d, n)) out.push({ id: EVENT_GIFTS[n], src: 'event', at: 0, of: 1, near: 0.6, n });
  const s = STAR_GIFTS.find((r) => r[0] > stars);
  if (s) out.push({ id: s[1], src: 'stars', at: stars, of: s[0], near: (s[0] - stars) / 3 });
  const f = FX_GIFTS.find((r) => r[0] > d.f.length);
  if (f) out.push({ id: f[1], src: 'fx', at: d.f.length, of: f[0], near: (f[0] - d.f.length) / 1.5 + 0.5 });
  const feats = FEATS.filter((r) => !have.includes(r[2]))
    .map(([w, k, id]) => ({ id, src: w, at: Math.floor(d.n[w] || 0), of: k, near: (1 - (d.n[w] || 0) / k) * 6 + 1 }))
    .sort((a, b) => a.near - b.near);
  if (feats[0]) out.push(feats[0]);
  return out.sort((a, b) => a.near - b.near).slice(0, count);
}

// ---- running an event ----------------------------------------------------
// Help after two lost tries in a row. It grows with every further loss, so that
// nobody stays behind an event for good: km/h off the rivals, share of the
// time and of the points, seconds on the clock and at every checkpoint.
const HELP = [null, [16, 1.08, 0.75, 6, 0.8], [36, 1.13, 0.6, 9, 1.2], [60, 1.18, 0.48, 12, 1.6], [90, 1.25, 0.36, 16, 2.2]];
const helpOf = (losses) => [0, 0, 1, 3, 4][Math.min(4, losses || 0)];
function goalsOf(n, help) {
  const e = EVENTS[n];
  if (!help) return e.goals;
  // Rivals ease off, limits widen, one star
  const [w, v] = e.goals[0];
  return [[w, w === 'time' ? Math.ceil(v * HELP[help][1]) : w === 'score' ? Math.round((v * HELP[help][2]) / 100) * 100 : v]];
}
// How much of their skill the rivals show, from the first event to the last
const levelOf = (n) => [[0, 0.16, 0.2, 0.25, 0.3, 0.45], 0.5, 0.62, 0.74, 0.85, 0.95, 1].map((v) => (v.length ? v[n % 6] : v))[leagueOf(n)];
function rival(i, who, pace, seed, level = 1) {
  const p = CAST[who],
    c = car(i, p.load, false);
  c.who = who;
  c.ai = { p: eased(STYLES[p.style], level), seed: seed * 31 + who * 7 + i, m: null };
  const m = tune(p.rig, p.parts, null, { top: pace });
  // A faster car needs tires that hold it in the bends
  if (pace > 0) m.k.turn = m.base.turn *= 1 + pace / 160;
  return outfit(c, m);
}
const BONUS = 6;
const bonusOf = (e, b, card) => (e.like == null ? 0 : BONUS * counts(b.parts, card?.trait)[e.like]);
// Cars that turn and charge well score more for the same slide
function slideOf(b) {
  const k = tune(b.rig, b.parts).base,
    r = rigs[b.rig];
  return Math.sqrt(r.turn * k.turn) * Math.pow(r.charge * k.charge, 0.35);
}
function myCar(b, card, help, top = 0) {
  const c = car(0, [b.rig, b.look[0], b.look[1], b.look[2], b.look[3], b.look[4]], true);
  return outfit(c, tune(b.rig, b.parts, card, { shield: help ? 2 : 0, top }));
}
function startEvent(n, build, { card = null, help = 0, seed = 1, pace = null } = {}) {
  const e = EVENTS[n],
    me = myCar(build, card, help, bonusOf(e, build, card)),
    base = (pace ?? e.pace ?? 0) - (help ? HELP[help][0] : 0),
    cars = [me];
  (e.crew || []).forEach((who, i) => cars.push(rival(i + 1, who, base - [0, 5, 11][i], seed + n, levelOf(n))));
  // The grid: the player starts behind the others, or side by side in a duel
  const spots = cars.length === 4 ? [[-12, 2.8], [0, -2.8], [0, 2.8], [-9, -2.8]] : [[0, 2.8], [0, -2.8]];
  cars.forEach((c, i) => ([c.z, c.x] = cars.length > 1 ? spots[i] : [0, 0]));
  return {
    t: e.t,
    laps: e.laps,
    time: -3.2,
    end: 0,
    limit: 0,
    cars,
    gates: e.gates ? gates(e.t, e.laps, e.gates, e.t === 4 ? 2 : 3, seed * 97 + n) : null,
    ev: { n, kind: e.kind, clock: e.clock ? e.clock + (help ? HELP[help][3] : 0) : 0, more: e.more ? e.more + (help ? HELP[help][4] : 0) : 0, next: 1, fail: 0, help, start: cars.length, slide1: e.kind === 'drift' ? slideOf(build) : 0 },
  };
}
// A drive without a result: own car on an open course
function startFree(t, build, seed = 1) {
  const me = myCar(build, null, false);
  me.x = 0;
  return { t, laps: 99, time: -1.2, end: 0, limit: 0, cars: [me], gates: gates(t, 99, 3, 3, seed), ev: { n: -1, kind: 'free', next: 1, fail: 0, start: 1 } };
}
const POSTS = 4;
function rules(g, dt) {
  const e = g.ev,
    me = g.cars[0];
  if (e.kind === 'check' && !me.done) {
    e.clock -= dt;
    const L = courses[g.t].len / POSTS;
    if (me.z >= e.next * L) {
      e.next++;
      if (!me.done && e.next <= POSTS * g.laps) {
        e.clock += e.more;
        e.plus = [e.more, g.time];
      }
    }
    if (e.clock <= 0) {
      e.clock = 0;
      e.fail = 1;
      g.end = 1;
    }
  }
  if (e.kind === 'drift') {
    // A slide pays for speed, angle and closeness to the wall. The longer it
    // lasts the more it counts, up to five times. Touching the wall loses it,
    // a jump or a hop does not end it.
    if ((me.walls || 0) !== (e.walls || 0)) {
      if (e.run > 60) e.lost = [Math.round(e.run * e.mult), g.time];
      e.run = e.slide = 0;
    } else if (me.combo > 0) {
      e.slide = (e.slide || 0) + dt;
      e.run = (e.run || 0) + (dt * me.v * 0.16 * e.slide1 * Math.abs(me.drift) * (1 + 1.6 * cap((Math.abs(me.x) - 3.2) / 3.2)));
      e.gone = 0;
    } else if (e.run > 0 && !(me.air > 0) && (e.gone += dt) > 0.7) {
      me.score = (me.score || 0) + e.run * e.mult;
      e.bank = [Math.round(e.run * e.mult), g.time];
      e.run = e.slide = 0;
    }
    e.walls = me.walls || 0;
    e.mult = 1 + Math.min(4, Math.floor((e.slide || 0) / 1.5));
    if (me.done && e.run > 0) {
      me.score = (me.score || 0) + e.run * e.mult;
      e.run = 0;
    }
  }
  if (e.kind === 'out') {
    // The last car to start a new lap leaves the race
    const run = g.cars.filter((c) => !c.out);
    for (let lap = 1; lap < g.laps; lap++) {
      if (e.next !== lap) continue;
      const slow = run.filter((c) => c.lap <= lap && !c.done);
      if (run.length > 1 && slow.length <= 1 && run.length > g.laps - lap + (g.cars.length - g.laps)) {
        // Two cars may cross the line in the same moment
        const last = slow[0] || run.reduce((a, c) => (c.z < a.z ? c : a));
        last.out = last.done = g.time;
        e.drop = [last.i, g.time];
        e.next = lap + 1;
        if (last === me) g.limit = Math.min(g.limit || 1e9, g.time + 1.6);
      }
    }
  }
  if (me.done && !e.shut) {
    e.shut = 1;
    // Nobody waits for the last car; the order at that moment counts
    g.limit = Math.min(g.limit || 1e9, me.done + (g.cars.length > 1 && !me.out ? 6 : 1.4));
  }
}
// Stars and read-outs of a finished event
function judge(g) {
  const e = EVENTS[g.ev.n],
    me = g.cars[0],
    order = rank(g),
    place = order.indexOf(me) + 1,
    other = order.find((c) => c !== me),
    goals = goalsOf(g.ev.n, g.ev.help),
    gap = place === 1 && other ? (other.done && !other.out ? other.done : g.time) - me.done : 0,
    finished = !!me.done && !me.out && !g.ev.fail,
    val = {
      place: finished || e.kind === 'out' ? place : 9,
      gap,
      walls: me.walls || 0,
      time: finished ? me.done : 1e9,
      score: Math.round(me.score || 0),
      left: finished ? g.ev.clock : -1,
      passes: me.passes || 0,
    },
    met = goals.map(([w, n]) =>
      w === 'place' || w === 'walls' || w === 'time' ? val[w] <= n : w === 'left' ? val.left > 0 && val.left >= n : val[w] >= n,
    );
  // In a race the finer goals count only on top of the first one
  const stars = met[0] ? met.filter(Boolean).length : 0,
    first = goals[0][0];
  return {
    stars,
    met,
    val,
    goals,
    place,
    best: first === 'score' ? val.score : first === 'left' ? Math.round(Math.max(0, val.left) * 1000) : finished ? Math.round(me.done * 1000) : 0,
    author: e.best && finished && me.done <= e.best ? 1 : 0,
  };
}
const higher = (n) => ['drift', 'check'].includes(EVENTS[n].kind);
// Write a result into the save. Returns what is new.
function settle(d, g, r) {
  const n = g.ev.n,
    had = owned(d),
    was = d.e[n] || [0, 0, 0, 0, 0],
    me = g.cars[0],
    better = r.stars && r.best && (!was[1] || (higher(n) ? r.best > was[1] : r.best < was[1]));
  d.e[n] = [Math.max(was[0], r.stars), better ? r.best : was[1], was[2] || r.author, was[3] + 1, r.stars ? 0 : (was[4] || 0) + 1];
  const found = Object.keys(me.m.found).filter((id) => EFFECT[id] && !d.f.includes(id));
  d.f.push(...found);
  tally(d, me, r);
  return { fresh: owned(d).filter((id) => !had.includes(id)), found, better: !!better && was[1] > 0, first: !was[0] && r.stars > 0 };
}
function tally(d, me, r) {
  const add = (k, v) => (d.n[k] = Math.min(9e6, Math.round((d.n[k] || 0) + (v || 0))));
  add('passes', me.passes);
  add('score', me.score);
  add('jump', me.jumps);
  add('pad', me.pads);
  add('gate', me.taken);
  if (r?.stars && !me.walls) add('clean', 1);
}
