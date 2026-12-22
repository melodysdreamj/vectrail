'use strict';
// Computer drivers of the career. They steer the same car with the same
// physics as the player; a level only changes how early they look, how clean
// their line is and how much top speed their car was given. Nobody gets extra
// speed for being behind the player at the finish.
const STYLES = {
  // see: seconds ahead, line: use of the inside, err: wandering in metres,
  // slip: bend from which they drift, pads/gates: chance to go for one,
  // spare: boost gauge they keep before pressing the button
  clean: { see: 0.55, line: 0.55, err: 0.5, slip: 0.58, pads: 0.7, spare: 60 },
  tail: { see: 0.55, line: 0.4, err: 0.6, slip: 0.6, pads: 0.5, spare: 55, hunt: 1 },
  jump: { see: 0.45, line: 0.35, err: 1.1, slip: 0.5, pads: 1, spare: 30 },
  ram: { see: 0.5, line: 0.3, err: 0.8, slip: 0.7, pads: 0.4, spare: 50, push: 1 },
  line: { see: 0.65, line: 0.95, err: 0.15, slip: 0.46, pads: 0.9, spare: 40 },
  crown: { see: 0.65, line: 0.85, err: 0.2, slip: 0.46, pads: 1, spare: 30, hunt: 0.6 },
};
// The same person on an easier day. Level 0 only steers, from about 0.4 on they
// boost and drift late, at 1 they drive as described above.
function eased(p, level) {
  const k = 1 - level;
  return {
    ...p,
    see: p.see - 0.12 * k,
    line: p.line * (1 - 0.6 * k),
    err: p.err + 0.8 * k,
    slip: level < 0.3 ? 9 : p.slip + 0.45 * k,
    spare: level < 0.15 ? 999 : p.spare + (97 - p.spare) * k,
    pads: p.pads * (1 - 0.7 * k),
    hunt: (p.hunt || 0) * level,
    push: level > 0.4 ? p.push : 0,
  };
}
// Six rivals, one per league, and the crowd that fills the grid
const CAST = [
  { name: 'MIRA', style: 'clean', rig: 0, load: [0, 2, 1, 2], parts: [null, null, null, null, null] },
  { name: 'KAI', style: 'tail', rig: 0, load: [0, 3, 1, 0], parts: [0, 11, 16, 24, 32] },
  { name: 'ZIA', style: 'jump', rig: 4, load: [4, 7, 3, 1], parts: [2, 11, 18, 26, 34] },
  { name: 'BRUNO', style: 'ram', rig: 3, load: [3, 8, 2, 3], parts: [4, 12, 20, 31, 39] },
  { name: 'ION', style: 'line', rig: 7, load: [7, 6, 0, 0], parts: [5, 13, 21, 29, 33] },
  { name: 'NOVA', style: 'crown', rig: 8, load: [8, 4, 1, 4], parts: [7, 11, 17, 25, 32] },
  { name: 'TAE', style: 'clean', rig: 1, load: [1, 1, 0, 1], parts: [1, 9, null, null, null] },
  { name: 'RIN', style: 'line', rig: 0, load: [0, 5, 2, 2], parts: [5, null, 21, null, null] },
  { name: 'LEO', style: 'ram', rig: 2, load: [2, 6, 0, 3], parts: [7, 15, null, 28, null] },
  { name: 'UMA', style: 'tail', rig: 0, load: [0, 4, 3, 4], parts: [0, null, 16, null, 32] },
  { name: 'JIN', style: 'jump', rig: 1, load: [1, 3, 1, 0], parts: [2, 10, null, 26, null] },
  { name: 'SOL', style: 'clean', rig: 2, load: [2, 2, 2, 3], parts: [3, 11, null, null, 35] },
];
function wander(m, s) {
  return Math.sin(s * 1.7 + m.a) * 0.6 + Math.sin(s * 0.73 + m.b) * 0.4;
}
// Steering wheel, drift, boost and brake for car c with the manners of p.
// m: memory of this driver, kept outside the car
function helm(g, c, p, m) {
  const t = g.t,
    C = courses[t],
    sp = rigs[c.load[0]],
    k = c.m ? c.m.k : PLAIN,
    ms = c.v / 3.6,
    z = c.z,
    now = turn(t, z + ms * 0.12),
    soon = turn(t, z + 14 + ms * p.see),
    late = turn(t, z + 30 + ms * p.see * 2.2);
  let x = cap(soon * 6.4 * p.line, -5.7, 5.7);
  if (Math.abs(soon) < 0.2) x = cap(late * 3 * p.line, -4, 4);
  // Boost pads, ramps and gates
  const hop = 26 + ms * 0.9;
  for (let d = 8; d < hop; d += 12) {
    const q = pad(t, z + d);
    if (q != null) {
      const id = Math.floor((z + d) / 90);
      if (m.pad !== id) {
        m.pad = id;
        m.go = m.r() < p.pads;
      }
      if (m.go) x = q;
      break;
    }
    if (C.marks && mark(t, z + d)?.[1] === 2) x = cap(x, -2.4, 2.4);
  }
  if (g.gates)
    for (const q of g.gates)
      if (q.z > z && q.z - z < 60 + ms * 1.1) {
        if (m.gate !== q.z) {
          m.gate = q.z;
          m.pick = m.r() < (p.wise ?? 0.5) ? choose(g, c, q) : Math.floor(m.r() * q.set.length);
        }
        x = laneX(q.set.length, m.pick);
        break;
      }
  // One of the two lanes of the viaduct; the right one has the pads
  if (C.world === 1) {
    const i = island(z + 40, t);
    if (i < 590 || c.lane) {
      if (m.way == null) m.way = m.r() < p.pads ? 1 : m.r() < 0.5 ? -1 : 1;
      const w = c.lane || m.way;
      x = w * cap(Math.abs(x * w > 0 ? x : 4), 2.6, 5.2);
      if (w > 0 && m.go !== false) x = 4;
    } else m.way = null;
  }
  // Other cars
  let near = null,
    gap = 1e9;
  for (const o of g.cars) {
    if (o === c || o.done || (o.lane && c.lane && o.lane !== c.lane)) continue;
    const d = o.z - z;
    if (d > -4 && d < gap && d < 60) {
      near = o;
      gap = d;
    }
    // A push lasts about a second, then the driver has to let go for a while
    if (p.push && o.human && Math.abs(d) < 8 && Math.abs(o.x - c.x) < 5.5 && g.time > (m.rest || 0)) {
      if (!m.since) m.since = g.time;
      x = o.x;
      if (g.time - m.since > 1.1) {
        m.rest = g.time + 5;
        m.since = 0;
      }
    }
  }
  if (near && gap > 0) {
    const close = c.v - near.v;
    if (p.hunt && gap > 7 && gap < 48 && Math.abs(soon) < 0.6 && m.r() < p.hunt) x = near.x;
    else if (gap < 9 + Math.max(0, close) * 0.12 && Math.abs(near.x - c.x) < 3.2 && !p.push)
      x = near.x + (near.x > 0 ? -3.6 : 3.6);
  }
  // Driving for drift points: along the wall, as close as they dare
  if (p.style2 && Math.abs(now) > 0.28 && !c.lane) x = Math.sign(x || now) * (3.3 + 1.7 * p.line);
  x = cap(x + wander(m, z * 0.011) * p.err, -6, 6);
  const drift = Math.abs(soon) > p.slip && c.v > 215 && !(c.air > 0) && c.energy < 97,
    slide = drift || (p.style2 && Math.abs(now) > 0.28 && c.v > 150),
    hold = (now * (slide ? 3.2 : 5.3) * Math.pow(c.v / 330, 1.7)) / (sp.turn * k.turn * (slide ? 12.9 : 10.2)),
    steer = cap(hold + (x - c.x) * 0.3 - c.dx * 0.075, -1, 1);
  const free = Math.abs(soon) < 0.62 || c.energy > 92;
  return [steer, slide, (c.energy > p.spare && free) || (!!c.boost && c.energy > 6 && Math.abs(now) < 0.85), false];
}
// A sensible lane of a gate
function choose(g, c, q) {
  const worth = (i) => {
    const id = PERKS[i].id;
    if (id === 'shield') return c.shield ? 1 : 5;
    if (id === 'gas') return c.energy < 60 ? 8 : 3;
    if (id === 'shock') return g.cars.some((o) => o !== c && Math.abs(o.z - c.z) < 35) ? 7 : 1;
    return { burst: 7, top: 8, free: c.energy > 25 ? 8 : 4, grip: 4, charge: 5 }[id];
  };
  return q.set.reduce((a, v, i) => (worth(v) > worth(q.set[a]) ? i : a), 0);
}
function memory(seed) {
  const r = dice(seed);
  return { r, a: r() * 6.3, b: r() * 6.3 };
}
function pilot(g, c) {
  const a = c.ai;
  if (!a.m) a.m = memory(a.seed);
  // They look at the road 33 times a second
  if (!a.keys || a.wait <= 0) {
    a.keys = helm(g, c, a.p, a.m);
    a.wait = 3;
  }
  a.wait--;
  return a.keys;
}
