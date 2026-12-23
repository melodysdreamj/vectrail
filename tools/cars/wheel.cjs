"use strict";
// The wheels: tyre, rim, brake disc and caliper, modelled round the origin, axle along x, outer side towards +x. Radius 0.485, width 0.46.
// Tyre, disc and caliper are the same on all cars; the rims follow the sheets: a five pairs of spokes, b five forked ones, c ten slim ones.
// The outline of the spokes is traced from distances, front, machined edge and flanks follow it; everything round is turned on the lathe.
const K = require("./kit.cjs");
const { Mesh, circle, clamp, mix, curve, rmin, soften } = K;
const { sin, cos, PI, abs, max, hypot, round } = Math;
const TRIM = 2, METAL = 6, RUBBER = 7;
const R = 0.485, W = 0.46, H = W / 2;

// ---- tyre --------------------------------------------------------------------
// Profile from the outer bead over the tread to the inner bead: [radius, x]. The picture runs along it from top to bottom, once round the wheel from left to right
const GROOVES = [0.27 * W, 0.1 * W, -0.1 * W, -0.27 * W], GW = 0.0085, GD = 0.011; // where the shader of the game draws its ribs as well
const crown = (x) => R - 0.0035 * (x / 0.17) ** 2 - 0.9 * max(0, abs(x) - 0.165) ** 1.6;
const half = [[0.384, H - 0.05], [0.386, H - 0.034], [0.394, H - 0.021], [0.408, H - 0.0095], [0.424, H - 0.0035], [0.438, H - 0.002], [0.45, H - 0.006], [0.462, H - 0.0165], [0.4715, H - 0.031]];
function profile(lod) {
  const side = lod ? half.filter((_, i) => (lod === 1 ? [0, 2, 4, 6, 8] : [0, 3, 6, 8]).includes(i)) : half, o = side.map((v) => v.slice());
  if (lod === 0) {
    o.push([crown(0.175), 0.175], [crown(0.15), 0.15]);
    for (const g of GROOVES) o.push([crown(g + GW), g + GW], [crown(g) - GD, g + GW * 0.7], [crown(g) - GD, g - GW * 0.7], [crown(g - GW), g - GW]);
    o.push([crown(0.15), -0.15], [crown(0.175), -0.175]);
  } else if (lod === 1) o.push([crown(0.165), 0.165], [R, 0.06], [R, -0.06], [crown(0.165), -0.165]);
  else o.push([crown(0.15), 0.15], [crown(0.15), -0.15]);
  for (const [r, x] of side.reverse()) o.push([r, -x]);
  return o;
}
// length along the full profile without grooves: the measure for the height in the picture
const track = (() => {
  const o = half.map((v) => v.slice());
  for (let x = 0.19; x > -0.1901; x -= 0.01) o.push([crown(x), x]);
  for (const [r, x] of half.slice().reverse()) o.push([r, -x]);
  const at = [0];
  for (let i = 1; i < o.length; i++) at.push(at[i - 1] + hypot(o[i][0] - o[i - 1][0], o[i][1] - o[i - 1][1]));
  return { o, at, long: at[at.length - 1] };
})();
// place in the picture (0 .. 1) of a point of the profile; and back
function vOf(r, x) {
  let best = 1e9, v = 0;
  for (let i = 0; i < track.o.length - 1; i++) {
    const [a, b] = track.o[i], [c, d] = track.o[i + 1], l = track.at[i + 1] - track.at[i], t = clamp(((r - a) * (c - a) + (x - b) * (d - b)) / (l * l)), e = hypot(r - a - (c - a) * t, x - b - (d - b) * t);
    if (e < best) (best = e), (v = (track.at[i] + l * t) / track.long);
  }
  return v;
}
function onTrack(v) {
  const s = v * track.long;
  let i = 0;
  while (i < track.o.length - 2 && s > track.at[i + 1]) i++;
  const t = (s - track.at[i]) / (track.at[i + 1] - track.at[i]);
  return [mix(track.o[i][0], track.o[i + 1][0], t), mix(track.o[i][1], track.o[i + 1][1], t)];
}
function tyre(lod) {
  const M = new Mesh(), n = [56, 28, 18][lod], p = profile(lod), N = p.length, v = p.map(([r, x]) => vOf(r, x)), tan = [];
  // normals of the pieces of the profile; neighbours that turn little share one
  const d = p.slice(1).map((b, i) => { const a = p[i], q = K.unit([-(b[1] - a[1]), b[0] - a[0], 0]); return [q[0], q[1], hypot(b[0] - a[0], b[1] - a[1])]; });
  const nor = (j, e) => { const a = d[j], b = d[e ? j + 1 : j - 1]; if (!b || a[0] * b[0] + a[1] * b[1] < 0.72) return a; const q = K.unit([a[0] * a[2] + b[0] * b[2], a[1] * a[2] + b[1] * b[2], 0]); return q; };
  for (let j = 0; j < N - 1; j++) {
    const n0 = nor(j, 0), n1 = nor(j, 1), first = M.p.length / 3;
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * 2 * PI, c = cos(a), s = sin(a);
      for (const [q, m, w] of [[p[j], n0, v[j]], [p[j + 1], n1, v[j + 1]]]) { M.vert([q[1], q[0] * c, q[0] * s], [m[1], m[0] * c, m[0] * s], [i / n, w]); tan.push(0, -s, c, -1); }
    }
    for (let i = 0; i < n; i++) { const a = first + i * 2; M.tri(a, a + 1, a + 3, RUBBER); M.tri(a, a + 3, a + 2, RUBBER); }
  }
  M.tan = tan;
  return M;
}

// ---- rims --------------------------------------------------------------------
const face = { a: curve([[0, 0.142], [0.06, 0.142], [0.11, 0.144], [0.18, 0.15], [0.27, 0.166], [0.364, 0.1838]]), b: curve([[0, 0.146], [0.08, 0.146], [0.14, 0.151], [0.22, 0.161], [0.364, 0.1838]]), c: curve([[0, 0.14], [0.06, 0.14], [0.12, 0.145], [0.22, 0.158], [0.364, 0.1838]]) };
// one arm: line from a to b, half widths wa and wb
const arm = (p, q, a, b, wa, wb) => {
  const ex = b[0] - a[0], ey = b[1] - a[1], t = clamp(((p - a[0]) * ex + (q - a[1]) * ey) / (ex * ex + ey * ey)), px = p - a[0] - ex * t, py = q - a[1] - ey * t;
  return hypot(px, py) - mix(wa, wb, t);
};
const LOOK = {
  a: { bolts: 7, hub: 0.099, flat: (p, q) => arm(p, abs(q), [0.075, 0.0205], [0.3614, 0.1174], 0.0165, 0.0112), arms: 5, edge: 0.0062, round: 0.013, tint: 118, bright: 255, cap: 80 },
  b: { bolts: 5, hub: 0.101, flat: (p, q) => rmin(arm(p, q, [0.06, 0], [0.158, 0], 0.024, 0.0185), arm(p, abs(q), [0.158, 0.003], [0.3589, 0.125], 0.0155, 0.0125), 0.03), arms: 5, edge: 0.0052, round: 0.02, tint: 82, bright: 150, cap: 60 },
  c: { bolts: 5, hub: 0.0975, flat: (p, q) => arm(p, abs(q), [0.0745, 0.0215], [0.3614, 0.1174], 0.0145, 0.009), arms: 5, edge: 0.0056, round: 0.012, tint: 95, bright: 245, cap: 70 },
};
const BOLT = 0.0745;
// Outline of the star in its own plane, u down and v to the rear: one fifth traced, simplified and turned round. Every point has the direction outwards
const END = 0.364;
function star(k, lod) {
  const L = LOOK[k], d = (p, q) => rmin(L.flat(p, q), hypot(p, q) - L.hub, L.round), E = 1e-5, grad = (p, q) => { const a = d(p + E, q) - d(p - E, q), b = d(p, q + E) - d(p, q - E), l = hypot(a, b) || 1; return [a / l, b / l]; };
  const trace = (w, way) => {
    // from the valley at angle w out along one side of the arm
    let r = 0.05;
    while (d(r * cos(w), r * sin(w)) < 0) r += 1e-4;
    let p = r * cos(w), q = r * sin(w);
    const out = [];
    for (let i = 0; i < 4000 && hypot(p, q) < END; i++) {
      for (let s = 0; s < 3; s++) { const g = grad(p, q), e = d(p, q); p -= g[0] * e; q -= g[1] * e; }
      const g = grad(p, q);
      out.push([p, q, g[0], g[1]]);
      p += -g[1] * way * 5e-4; q += g[0] * way * 5e-4;
    }
    return out;
  };
  const tol = [1.6e-4, 2e-3, 4e-3][lod], far = [0.05, 0.15, 0.4][lod];
  const less = (o) => { // keeps what is needed for the form
    if (o.length < 3) return o;
    const a = o[0], b = o[o.length - 1], l = hypot(b[0] - a[0], b[1] - a[1]) || 1;
    let m = -1, e = 0;
    for (let i = 1; i < o.length - 1; i++) { const h = abs((o[i][0] - a[0]) * (b[1] - a[1]) - (o[i][1] - a[1]) * (b[0] - a[0])) / l; if (h > e) (e = h), (m = i); }
    if (e < tol) { if (l < far) return [a, b]; m = o.length >> 1; }
    return less(o.slice(0, m + 1)).slice(0, -1).concat(less(o.slice(m)));
  };
  const S = PI / L.arms, one = less(trace(S, -1)).concat(less(trace(0, 1)).reverse()), pair = one.concat(one.slice(0, -1).reverse().slice(0, -1).map(([p, q, a, b]) => [p, -q, a, -b])), all = [];
  for (let i = 0; i < L.arms; i++) { const t = -2 * S * i, c = cos(t), s = sin(t); for (const [p, q, a, b] of pair) all.push([p * c - q * s, p * s + q * c, a * c - b * s, a * s + b * c]); }
  return all.reverse();
}
function spokes(k, lod) {
  const M = new Mesh(), L = LOOK[k], F = face[k], O = star(k, lod), N = O.length, tint = [], E = lod === 2 ? 0 : L.edge;
  const slope = (u, v) => { const r = hypot(u, v) || 1e-6, g = (F(r + 1e-3) - F(r - 1e-3)) / 2e-3; return [-g * u / r, -g * v / r]; };
  // u is -y, v is z
  const put = (u, v, x, n, t) => { tint.push(t); return M.vert([x, -u, v], K.unit([n[0], -n[1], n[2]])); }, quad = (a, b, c, d) => { M.tri(a, b, c, METAL); M.tri(a, c, d, METAL); };
  const loop = (f) => O.map((p) => f(p, F(hypot(p[0], p[1]))));
  const strip = (A, B) => { for (let i = 0; i < N; i++) { const j = (i + 1) % N; quad(A[i], A[j], B[j], B[i]); } };
  // flanks, a little wider towards the back
  const deep = (r) => mix(0.05, 0.034, clamp((r - 0.1) / 0.2));
  strip(loop(([u, v, a, b], h) => put(u, v, h - E, [0.28, a, b], L.tint)), loop(([u, v, a, b], h) => { const e = deep(hypot(u, v)); return put(u + a * e * 0.28, v + b * e * 0.28, h - e, [0.28, a, b], L.tint); }));
  if (E) strip(loop(([u, v, a, b], h) => { const s = slope(u, v); return put(u - a * E, v - b * E, h, [1, s[0] + a, s[1] + b], L.bright); }), loop(([u, v, a, b], h) => { const s = slope(u, v); return put(u, v, h - E, [1, s[0] + a, s[1] + b], L.bright); }));
  // front with holes for cap and bolts
  const holes = lod ? [] : [circle(0.0525, 30).reverse()];
  if (lod === 0) for (let i = 0; i < L.bolts; i++) { const a = (i / L.bolts) * 2 * PI; holes.push(circle(0.0118, 12, a).map(([u, v]) => [u - BOLT * cos(a), v + BOLT * sin(a)]).reverse()); }
  const got = K.fill(O.map(([u, v, a, b]) => [u - a * E, v - b * E]), holes), id = got.points.map(([u, v]) => { const s = slope(u, v); return put(u, v, F(hypot(u, v)), [1, s[0], s[1]], L.tint); });
  for (const [a, b, c] of got.tri) M.tri(id[a], id[c], id[b], METAL);
  holes.forEach((h, i) => {
    const mid = h.reduce((s, p) => [s[0] + p[0] / h.length, s[1] + p[1] / h.length], [0, 0]), x = F(hypot(...mid)), n = h.length, low = x - (i ? 0.0175 : 0.02), w = h.map(([u, v]) => { const q = [0, mid[0] - u, mid[1] - v]; return [put(u, v, F(hypot(u, v)), q, i ? 60 : 40), put(u, v, low, q, 30)]; });
    for (let j = 0; j < n; j++) quad(w[j][0], w[(j + 1) % n][0], w[(j + 1) % n][1], w[j][1]);
    const f = h.map(([u, v]) => put(u, v, low, [1, 0, 0], 26));
    for (let j = 1; j < n - 1; j++) M.tri(f[0], f[j], f[j + 1], METAL);
  });
  M.tint = tint;
  return M.set("along", 0);
}
// everything of the rim that is made by hand
function rim(k, lod) {
  const M = new Mesh(), L = LOOK[k], F = face[k], h0 = F(0), ax = [1, 0, 0], O = [0, 0, 0], n = [56, 24, 16][lod], add = (m, tint, turns) => M.merge(m.set("tint", tint).set("along", turns ? 1 : 0));
  // barrel: dark inside, then the step the spokes end on, then the lip
  add(new Mesh().lathe(lod ? [[0.345, -0.17], [0.334, 0.12], [0.352, 0.176]] : [[0.362, -0.205], [0.348, -0.17], [0.329, -0.13], [0.327, 0.06], [0.336, 0.128], [0.3385, 0.152]], O, ax, n, METAL, { soft: 0.8, flip: true }), 95, true);
  if (!lod) add(new Mesh().lathe([[0.3385, 0.152], [0.3425, 0.163], [0.3555, 0.1775], [0.3625, 0.1835]], O, ax, n, METAL, { soft: 0.85, flip: true }), L.tint, true);
  add(new Mesh().lathe(lod ? [[0.352, 0.176], [0.366, 0.199], [0.3755, 0.2], [0.387, 0.182]] : [[0.3625, 0.1835], [0.366, 0.1975], [0.3685, 0.2], [0.3755, 0.2], [0.3785, 0.1965], [0.388, 0.18]], O, ax, n, METAL, { soft: 0.7, flip: true }), L.bright, true);
  // cap
  const cap = lod ? [[0, h0 + 0.003], [0.049, h0 - 0.004]] : [[0, h0 + 0.0025], [0.041, h0 + 0.0025], [0.0455, h0 - 0.0005], [0.049, h0 - 0.006], [0.049, h0 - 0.02]];
  add(new Mesh().lathe(cap, O, ax, [32, 12, 8][lod], METAL, { soft: 0.8, flip: true }), L.cap, true);
  if (lod === 0) {
    add(new Mesh().lathe([[0.0375, h0 + 0.0026], [0.0385, h0 + 0.0036], [0.0405, h0 + 0.0036], [0.0415, h0 + 0.002]], O, ax, 32, METAL, { soft: 0.9, flip: true }), L.bright, true);
    // the V of the brand on the cap
    for (const s of [1, -1]) add(new Mesh().plate([[0, -0.018], [0.0075, -0.018], [0.0235, 0.0165], [0.016, 0.0165]].map(([a, b]) => [a * s, b]), (u, v, w) => [h0 + 0.0022 + w, v, -u], 0, 0.002, 0.0005, METAL), 255, false);
    // bolts in their pockets, valve
    for (let i = 0; i < L.bolts; i++) { const a = (i / L.bolts) * 2 * PI, c = [F(BOLT) - 0.0175, BOLT * cos(a), BOLT * sin(a)]; add(new Mesh().lathe([[0, 0.012], [0.0052, 0.012], [0.0078, 0.0095], [0.0078, 0]], c, ax, 6, METAL, { soft: 0.95, flip: true }), 200, false); add(new Mesh().lathe([[0, 0.0123], [0.003, 0.0123]], c, ax, 6, METAL, { flip: true }), 20, false); }
    add(new Mesh().lathe([[0, 0.03], [0.0035, 0.03], [0.004, 0.0]], [0.15, -0.3335, 0], [1, 0.25, 0], 6, METAL, { flip: true }), 60, false);
  }
  M.merge(spokes(k, lod));
  return M;
}

// ---- brake -------------------------------------------------------------------
const DISC = 0.268, DX = 0.05;
function disc(lod) {
  const M = new Mesh(), ax = [1, 0, 0], O = [0, 0, 0], n = [48, 20][lod], dark = (m, s) => M.merge(m.set("shade", s));
  dark(new Mesh().lathe([[0.137, DX], [DISC - 0.002, DX], [DISC, DX - 0.002], [DISC, DX - 0.012]], O, ax, n, METAL, { soft: 0.8, flip: true }), 1);
  if (!lod) dark(new Mesh().lathe([[DISC, DX - 0.012], [DISC - 0.006, DX - 0.013], [DISC - 0.006, DX - 0.021], [DISC, DX - 0.022], [DISC, DX - 0.034], [0.1, DX - 0.034]], O, ax, n, METAL, { soft: 0.8, flip: true }), 0.4);
  // bell in the middle with its rivets
  dark(new Mesh().lathe([[0.03, DX + 0.03], [0.108, DX + 0.03], [0.116, DX + 0.022], [0.118, DX + 0.004], [0.137, DX + 0.002], [0.137, DX]], O, ax, n, METAL, { soft: 0.8, flip: true }), 0.22);
  if (lod === 0) {
    const hole = (r, a, q, x, s, m = 7) => dark(new Mesh().flat(circle(q, m, a).map(([u, v]) => [x, r * cos(a) + u, r * sin(a) + v]), METAL), s);
    for (let i = 0; i < 12; i++) { const a = (i / 12) * 2 * PI; for (const [r, b] of [[0.153, 0], [0.177, 0.13], [0.203, 0.26], [0.23, 0.38], [0.252, 0.47]]) hole(r, a + b, 0.0042, DX + 0.0006, 0); }
    for (let i = 0; i < 10; i++) hole(0.1275, ((i + 0.5) / 10) * 2 * PI, 0.005, DX + 0.0032, 1, 6);
  }
  return M;
}
function caliper(lod) {
  const M = new Mesh(), few = lod ? 4 : 14, x1 = 0.099, put = (m, s) => M.merge(m.set("shade", s));
  // seen from outside, angle 0 points to the rear; the body sits over the edge of the disc
  const arc = (r, a, b, n) => Array.from({ length: n + 1 }, (_, i) => { const t = n ? mix(a, b, i / n) : a; return [r * cos(t), r * sin(t)]; }), at = (u, v, w) => [w, v, u];
  put(new Mesh().plate(arc(0.292, -0.62, 0.62, few).concat(arc(0.262, 0.7, 0.7, 0), [[0.158 * cos(0.6), 0.158 * sin(0.6)]], arc(0.178, 0.46, -0.46, few / 2), [[0.158 * cos(0.6), -0.158 * sin(0.6)]], arc(0.262, -0.7, -0.7, 0)), at, -0.03, x1 - 0.012, lod ? 0.004 : 0.007, TRIM), 1);
  if (lod) return M;
  // raised block with the pistons
  put(new Mesh().plate(arc(0.279, -0.47, 0.47, few).concat(arc(0.196, 0.4, -0.4, few / 2)), at, x1 - 0.02, x1, lod ? 0.003 : 0.0055, TRIM), 1);
  {
    for (const a of [-0.3, 0, 0.3]) put(new Mesh().lathe([[0, x1 + 0.003], [0.015, x1 + 0.003], [0.0185, x1 - 0.001]], [0, 0.247 * sin(a), 0.247 * cos(a)], [1, 0, 0], 12, TRIM, { soft: 0.9, flip: true }), 1);
    for (const a of [-0.545, 0.545]) { const o = [0, 0.232 * sin(a), 0.232 * cos(a)]; put(new Mesh().lathe([[0, x1 - 0.004], [0.007, x1 - 0.004], [0.0095, x1 - 0.007], [0.0095, x1 - 0.013]], o, [1, 0, 0], 6, TRIM, { soft: 0.9, flip: true }), 0.25); }
    // cut-outs between the pistons
    for (const a of [-0.15, 0.15]) put(new Mesh().plate(soften([[0.206, -0.0045], [0.268, -0.0045], [0.268, 0.0045], [0.206, 0.0045]].map(([r, t]) => [r * cos(a) - t * sin(a), r * sin(a) + t * cos(a)]), 0.004, 2), at, x1 - 0.002, x1 + 0.0004, 0.0002, TRIM), 0.12);
    // brake line
    put(new Mesh().sweep([[x1 - 0.03, 0.15, 0.225], [x1 - 0.02, 0.0, 0.302], [x1 - 0.03, -0.15, 0.225]].map(([x, y, z]) => [x - 0.02, y, z]), circle(0.0035, 5), TRIM, { up: [1, 0, 0] }), 0.1);
  }
  return M;
}
const parts = (lod, k = "a") => [{ name: "tyre", mesh: tyre(lod) }, { name: "rim", mesh: rim(k, lod) }].concat(lod < 2 ? [{ name: "disc", mesh: disc(lod) }, { name: "caliper", mesh: caliper(lod) }] : []);
module.exports = { R, W, GROOVES, GW, crown, onTrack, vOf, long: track.long, parts };
