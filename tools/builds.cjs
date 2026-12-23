// Which car wins where? Searches a best build for every event among all cars and
// parts, then drives all of those builds in all events. No single build
// should win more than a few of them.
//   node tools/builds.cjs find 0/3 > a.txt   first third of the events
//   node tools/builds.cjs table a.txt b.txt c.txt
const fs = require('fs');
const B = require('./bots.cjs');
const V = B.V,
  [, , mode, ...rest] = process.argv;
// One of each kind on every world, early and late
const PICK = [3, 8, 10, 13, 15, 16, 18, 20, 22, 24, 25, 26, 28, 30, 32, 33, 34, 36, 37, 40];
const label = (n) => `${V.leagueOf(n) + 1}-${(n % 6) + 1} ${V.EVENTS[n].kind.padEnd(5)} ${V.courses[V.EVENTS[n].t].name.padEnd(13)}`;
// Higher is better: seconds saved, points, or the lead over the best rival
function worth(n, b, seeds = 2) {
  const e = V.EVENTS[n];
  let sum = 0;
  for (let s = 1; s <= seeds; s++) {
    const { g, r } = B.play(n, b, B.PEOPLE.skilled, { seed: s * 7, noclock: true, pace: e.crew ? 45 : null });
    if (e.kind === 'drift') sum += r.val.score / 100;
    else if (!e.crew) sum -= g.cars[0].done || 400;
    else {
      const me = g.cars[0],
        z = V.courses[g.t].len * g.laps,
        // Everybody's finish time, estimated for cars still on the road
        at = (c) => (c.done && !c.out ? c.done : g.time + (z - c.z) / 125);
      sum += Math.min(...g.cars.slice(1).map(at)) - at(me) + (me.out ? -10 : 0);
    }
  }
  return sum / seeds;
}
const text = (b) => `${V.rigs[b.rig].name.padEnd(7)} ${b.parts.map((p) => 'WDSBGFPR'[V.traitOf(p)]).join('')}`;
const rnd = V.dice(4711 + parseInt(rest[0] || '0', 10));
const any = () => ({ rig: Math.floor(rnd() * 9), parts: V.SLOTS.map((_, s) => s * 8 + Math.floor(rnd() * 8)), look: [0, 0, 0, 0, 0] });
if (mode === 'find') {
  const [part, of] = rest[0].split('/').map(Number);
  PICK.forEach((n, i) => {
    if (i % of !== part) return;
    // The best of a random crowd, then every single change that helps
    let list = Array.from({ length: 70 }, any).map((b) => [worth(n, b, 1), b]);
    list.sort((a, b) => b[0] - a[0]);
    let [top, best] = list[0];
    top = worth(n, best);
    const middle = list[35][0];
    for (let pass = 0; pass < 2; pass++) {
      let moved = false;
      const steps = [...V.PARTS.keys()].map((p) => ['p', p]).concat(V.rigs.map((_, r) => ['r', r]));
      for (const [k, v] of steps) {
        const b = JSON.parse(JSON.stringify(best));
        if (k === 'p') b.parts[V.slotOf(v)] = v;
        else b.rig = v;
        const w = worth(n, b);
        if (w > top) [top, best, moved] = [w, b, true];
      }
      if (!moved) break;
    }
    console.log(JSON.stringify({ n, label: label(n), best, text: text(best), top: +top.toFixed(2), middle: +middle.toFixed(2) }));
  });
} else if (mode === 'table') {
  const rows = rest.flatMap((f) => fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, '').trim().split(/\r?\n/)).map((l) => JSON.parse(l)).sort((a, b) => a.n - b.n);
  const score = rows.map((r) => rows.map((q) => worth(r.n, q.best)));
  const wins = rows.map(() => 0);
  rows.forEach((r, i) => {
    const order = score[i].map((v, j) => [v, j]).sort((a, b) => b[0] - a[0]);
    wins[order[0][1]]++;
    console.log(`${r.label} best ${text(rows[order[0][1]].best)}  second ${text(rows[order[1][1]].best)}  lead over a random car ${(order[0][0] - r.middle).toFixed(1)}`);
  });
  console.log('\nWins by build:');
  rows.map((r, j) => [wins[j], text(r.best)]).filter((r) => r[0]).sort((a, b) => b[0] - a[0]).forEach(([w, t]) => console.log(String(w).padStart(3), 'of', rows.length, t));
}
