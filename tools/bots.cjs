// Stand-ins for people: a new, an average and a skilled driver play the
// career with keys, reaction time and mistakes. Used to set the difficulty.
//   node tools/bots.cjs                table of first tries for every event
//   node tools/bots.cjs --runs 60      more runs for every number
//   node tools/bots.cjs --tune         search rival pace and limits for the target curve
//   node tools/bots.cjs --career       whole careers: tries, minutes, gaps between unlocks
const { load } = require('./rules.cjs');
const V = load();
const arg = (n, d) => {
  const i = process.argv.indexOf('--' + n);
  return i < 0 ? d : process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? +process.argv[i + 1] : true;
};

// lag: seconds until a thought reaches the keys, wobble: metres off the line
const PEOPLE = {
  new: { see: 0.32, line: 0.12, err: 1.7, slip: 0.86, pads: 0.35, spare: 88, wise: 0.1, lag: 0.26, miss: 0.35 },
  average: { see: 0.5, line: 0.42, err: 0.9, slip: 0.62, pads: 0.7, spare: 60, wise: 0.6, lag: 0.15, miss: 0.12, hunt: 0.15 },
  skilled: { see: 0.62, line: 0.85, err: 0.3, slip: 0.48, pads: 0.95, spare: 34, wise: 0.95, lag: 0.07, miss: 0.02, hunt: 0.35 },
};
// The first race is a win for somebody who only steers
const ONLYSTEER = { ...PEOPLE.new, slip: 9, spare: 999 };
function person(p, seed, drifty) {
  const m = V.memory(seed),
    q = [];
  let next = 0,
    keys = [0, false, false, false],
    bad = 0;
  const wish = { ...p, slip: drifty ? Math.min(p.slip, 0.4) : p.slip, style2: drifty };
  return (g, c) => {
    const raw = V.helm(g, c, wish, m);
    q.push([g.time, raw]);
    if (g.time >= next) {
      next = g.time + 0.035 + p.lag * 0.35;
      while (q.length > 1 && q[1][0] <= g.time - p.lag) q.shift();
      const [s, slip, turbo] = q[0][1];
      if (m.r() < p.miss * 0.06) bad = g.time + 0.25 + p.lag;
      // Keys know only left, straight on and right
      const dead = g.time < bad ? 0.9 : 0.26;
      keys = [s > dead ? 1 : s < -dead ? -1 : 0, slip, turbo && !(p.spare > 500), false];
    }
    return keys;
  };
}
function play(n, build, p, opt = {}) {
  const g = V.startEvent(n, build, opt),
    e = V.EVENTS[n],
    drive = (opt.noclock && g.ev.clock && (g.ev.clock = 1e4), person)(p, (opt.seed || 1) * 131 + n * 17, e.kind === 'drift');
  while (!g.end) V.step(g, [drive(g, g.cars[0])], 0.01);
  return { g, r: V.judge(g) };
}
// Parts the way each of them would fit what they own
function fit(d, kind, r, n = 0, seek = 0) {
  const own = V.owned(d),
    parts = own.filter((i) => i[0] === 'p').map((i) => +i.slice(1)),
    cars = own.filter((i) => i[0] === 'r').map((i) => +i.slice(1));
  const b = JSON.parse(JSON.stringify(d.b));
  const score = (rig, set) => {
    const m = V.tune(rig, set),
      k = m.base,
      R = V.rigs[rig];
    return R.top + k.top + (k.acc - 1) * 40 + (R.turn * k.turn - 1) * 45 + k.push * 0.35 + (R.charge * k.charge - 1) * 18 + (1 - (R.drain / 26) * k.drain) * 45 + k.wind * 0.2 + m.fx.length * 6 + V.bonusOf(V.EVENTS[n], { parts: set }) + (V.EVENTS[n].kind === 'drift' ? V.slideOf({ rig, parts: set }) * 130 : 0) + (seek ? V.activeEffects(rig, set).filter((e) => !d.f.includes(e.id)).length * seek : 0);
  };
  if (kind === 'new') {
    // Puts on whatever came last
    for (const p of parts) b.parts[V.slotOf(p)] = p;
    b.rig = cars[cars.length - 1];
    return b;
  }
  let top = [-1e9];
  const tries = kind === 'skilled' ? 420 : 60;
  for (let i = 0; i < tries; i++) {
    const set = V.SLOTS.map((_, s) => {
        const o = parts.filter((p) => V.slotOf(p) === s);
        return o.length ? o[Math.floor(r() * o.length)] : null;
      }),
      rig = cars[Math.floor(r() * cars.length)],
      v = score(rig, set);
    if (v > top[0]) top = [v, rig, set];
  }
  b.rig = top[1];
  b.parts = top[2];
  return b;
}
// The save of somebody who reaches event n in order with the given stars
function arrive(n, stars) {
  const d = V.freshSave();
  for (let i = 0; i < n; i++) d.e[i] = [Math.min(3, Math.max(1, Math.round(stars + ((i * 7) % 3) - 1))), 1, 0, 1, 0];
  const found = Math.min(V.EFFECTS.length, Math.round(n * 1.1));
  d.f = V.EFFECTS.slice(0, found).map((e) => e.id);
  return d;
}
const STARS = { new: 1.5, average: 2, skilled: 2.8 };
function rate(n, kind, runs, opt = {}) {
  let won = 0,
    stars = 0,
    time = 0,
    walls = 0,
    fx = 0;
  const list = [],
    d = arrive(n, STARS[kind]);
  for (let i = 0; i < runs; i++) {
    const r = V.dice(i * 977 + n * 13 + 5),
      b = fit(d, kind, r, n),
      card = n >= 6 && kind !== 'new' ? V.CARDS[Math.floor(r() * V.CARDS.length)] : null,
      o = play(n, b, opt.p || PEOPLE[kind], { ...opt, card, seed: i + 1 });
    if (o.r.stars) won++;
    stars += o.r.stars;
    time += o.g.time;
    walls += o.r.val.walls;
    fx += Object.keys(o.g.cars[0].m.found).filter((k) => V.EFFECT[k]).length;
    list.push(o.r);
  }
  return { won: won / runs, stars: stars / runs, time: time / runs, walls: walls / runs, fx: fx / runs, list };
}
const pc = (x) => String(Math.round(x * 100)).padStart(3) + '%';
const label = (n) => {
  const e = V.EVENTS[n];
  return `${V.leagueOf(n) + 1}-${(n % 6) + 1} ${e.kind.padEnd(5)} ${V.courses[e.t].name.padEnd(13)} x${e.laps}`;
};
module.exports = { V, PEOPLE, ONLYSTEER, person, play, fit, arrive, rate };
if (require.main !== module) return;

const runs = arg('runs', 24);
const only = arg('event', 0);
// --list 0,5,41 keeps to some events, counted from 0
const pick = process.argv.includes('--list') ? process.argv[process.argv.indexOf('--list') + 1].split(',').map(Number) : null;
if (arg('career', false)) {
  careers();
} else if (arg('tune', false)) {
  tuneAll();
} else {
  console.log('event                               new    average  skilled   stars n/a/s     seconds  walls n/a/s   effects');
  for (let n = 0; n < V.EVENTS.length; n++) {
    if (only && n !== only - 1) continue;
    if (pick && !pick.includes(n)) continue;
    const [a, b, c] = ['new', 'average', 'skilled'].map((k) => rate(n, k, runs));
    console.log(
      `${label(n).padEnd(34)} ${pc(a.won)}   ${pc(b.won)}    ${pc(c.won)}     ${a.stars.toFixed(1)} ${b.stars.toFixed(1)} ${c.stars.toFixed(1)}     ${b.time.toFixed(0).padStart(4)}    ${a.walls.toFixed(1)} ${b.walls.toFixed(1)} ${c.walls.toFixed(1)}     ${b.fx.toFixed(1)}`,
    );
  }
  const w = !pick || pick.includes(0) ? rate(0, 'new', runs, { p: ONLYSTEER }) : null;
  if (w) console.log('1-1 with steering only:', pc(w.won), 'wins the race outright:', pc(w.list.filter((r) => r.place === 1).length / runs));
}
// Share of first tries that should reach the first star: average, new, skilled
function wanted(n) {
  const l = V.leagueOf(n),
    i = n % 6,
    rival = i === 5 && l < 6 ? 0.03 : 0;
  return [
    [0.97, 0.88, 0.78, 0.7, 0.62, 0.5, 0.42][l] - i * [0.012, 0.02, 0.016, 0.014, 0.018, 0.02, 0.01][l] - rival,
    [0.88, 0.62, 0.42, 0.28, 0.16, 0.08, 0.04][l] - i * [0.035, 0.03, 0.02, 0.016, 0.012, 0.006, 0.004][l] - rival,
    [0.96, 0.95, 0.92, 0.9, 0.88, 0.85, 0.8][l],
  ];
}
// Prints one line of JSON per event: the pace of the rivals or the limits
function tuneAll() {
  const part = process.argv.includes('--part') ? process.argv[process.argv.indexOf('--part') + 1].split('/').map(Number) : null;
  const q = (a, p) => a.slice().sort((x, y) => x - y)[Math.min(a.length - 1, Math.max(0, Math.round(p * (a.length - 1))))];
  for (let n = 0; n < V.EVENTS.length; n++) {
    if (only && n !== only - 1) continue;
    if (pick && !pick.includes(n)) continue;
    if (part && n % part[1] !== part[0]) continue;
    const e = V.EVENTS[n],
      [want, wantNew, wantTop] = wanted(n);
    if (e.crew) {
      const find = (kind, w) => {
        let lo = -120,
          hi = 90;
        for (let i = 0; i < 7; i++) {
          const mid = (lo + hi) / 2;
          // The first race is measured with somebody who only steers
          if (rate(n, kind, runs, { pace: mid, p: n || kind !== 'new' ? undefined : ONLYSTEER }).won >= w) lo = mid;
          else hi = mid;
        }
        return (lo + hi) / 2;
      };
      // The most careful of the three groups sets the pace
      const p = { average: find('average', want), new: V.leagueOf(n) < 2 ? find('new', n ? wantNew : 0.92) : 99, skilled: find('skilled', wantTop) },
        pace = Math.round(Math.min(p.average, p.new, p.skilled));
      console.log(JSON.stringify({ n, label: label(n), pace, average: Math.round(p.average), new: Math.round(p.new), skilled: Math.round(p.skilled) }));
    } else {
      const free = { noclock: true },
        a = rate(n, 'average', runs * 2, free),
        s = rate(n, 'skilled', runs * 2, free),
        w = rate(n, 'new', runs * 2, free),
        v = (o) => o.list.map((r) => (e.kind === 'time' ? r.val.time : e.kind === 'drift' ? r.val.score : -r.val.time));
      const up = e.kind !== 'time',
        easy = up ? Math.min : Math.max,
        at = (o, share) => q(v(o), up ? 1 - share : share);
      // Checkpoint runs are measured with a clock that never runs out
      let one = easy(at(a, want), at(s, wantTop));
      if (V.leagueOf(n) < 2) one = easy(one, at(w, wantNew));
      const show = (o) => [0.9, 0.7, 0.5, 0.3, 0.1].map((k) => +at(o, k).toFixed(1)).join(' ');
      console.log(JSON.stringify({ n, label: label(n), kind: e.kind, goals: [one, at(a, 0.35), at(s, 0.5)].map((x) => +x.toFixed(2)), best: +at(s, 0.08).toFixed(2), new: show(w), average: show(a), skilled: show(s) }));
    }
  }
}
function careers() {
  for (const kind of ['new', 'average', 'skilled']) {
    const all = [];
    for (let s = 1; s <= (typeof arg('career') === 'number' ? arg('career') : 4); s++) {
      const d = V.freshSave(),
        r = V.dice(s * 7919);
      let min = 0,
        plays = 0,
        dry = 0,
        worst = 0,
        early = 0,
        league = 0,
        full = 0;
      const marks = [];
      while (plays < 400) {
        let n = V.nextEvent(d);
        // Everything won: go round the events that still miss a star
        if (V.starsOf(d, n)) {
          const open = V.EVENTS.map((_, i) => i).filter((i) => V.starsOf(d, i) < 3);
          if (!open.length || full) break;
          n = open.reduce((a, i) => (d.e[i][3] < d.e[a][3] ? i : a));
        }
        const row = d.e[n] || [0, 0, 0, 0, 0],
          help = kind === 'skilled' ? 0 : V.helpOf(row[4]),
          b = fit(d, kind, r, n, V.starsOf(d, 41) ? 40 : 6),
          o = play(n, b, PEOPLE[kind], { card: n >= 6 ? V.CARDS[Math.floor(r() * 18)] : null, help, seed: plays * 13 + s }),
          res = V.settle(d, o.g, o.r);
        d.b = b;
        plays++;
        min += o.g.time / 60 + 0.5;
        if (res.fresh.length) {
          if (!early) early = min;
          worst = Math.max(worst, dry);
          dry = 0;
        } else dry++;
        if (!league && V.starsOf(d, 35)) {
          league = min;
          marks.push(`champion after ${plays} plays`);
        }
        if (!full && V.owned(d).length === V.FREE.length + 97) full = min;
        if (kind === 'new' && league) break;
      }
      all.push({ min, plays, worst, early, league, full, items: V.owned(d).length, stars: V.allStars(d), fx: d.f.length, marks });
    }
    for (const a of all)
      console.log(
        kind.padEnd(8),
        `first unlock ${a.early.toFixed(1)} min, longest run without one ${a.worst} plays, champion after ${(a.league / 60).toFixed(1)} h, every unlock after ${a.full ? (a.full / 60).toFixed(1) + ' h' : '-'}, stopped at ${(a.min / 60).toFixed(1)} h, ${a.plays} plays, stars ${a.stars}, items ${a.items}, effects ${a.fx}`,
      );
  }
}
