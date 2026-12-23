"use strict";
// Shape c: the turbine car. Four wheel pods hang on a needle nosed hull; open tunnels between them, a bubble canopy, a fin that runs down to the turbine.
// Units of the sheet (2.40 over the rear tyres). x right, y up, z to the rear.
const K = require("./kit.cjs");
const { smax, smin, rmax, rmin, clamp, step, mix, curve, net, box, poly, soften, smoothLine, circle, Mesh } = K;
const L = require("./marks.cjs");
const { abs, min, max, sqrt, hypot, sin, cos, PI } = Math;
const PAINT = 0, STRIPE = 1, TRIM = 2, GLASS = 3, TAIL = 4, METAL = 6, DULL = 7, UNDER = 8, HEAD = 9, PIPE = 10, NONE = 99;
const WB = 1.58, R = 0.447, ARCH = 0.47, TY = 0.42, TR = 0.275; // height of the turbine and its radius

// ---- the skin seen from above: height over z (rows) and x (columns) ----------
const XS = [0, 0.12, 0.25, 0.4, 0.55, 0.7, 0.85, 1.0, 1.12, 1.25];
const top = net([-3.1, -2.8, -2.55, -2.3, -2.0, -1.6, -1.2, -0.8, -0.4, 0, 0.4, 0.8, 1.2, 1.58, 2.0, 2.3, 2.5], XS, [
  [0.375, 0.35, 0.34, 0.36, 0.38, 0.38, 0.38, 0.36, 0.3, 0.2],
  [0.55, 0.51, 0.48, 0.49, 0.49, 0.48, 0.48, 0.46, 0.38, 0.25],
  [0.67, 0.65, 0.645, 0.68, 0.66, 0.64, 0.66, 0.63, 0.52, 0.32],
  [0.73, 0.71, 0.7, 0.71, 0.71, 0.745, 0.8, 0.785, 0.68, 0.5],
  [0.79, 0.77, 0.745, 0.73, 0.745, 0.825, 0.925, 0.935, 0.87, 0.72],
  [0.845, 0.82, 0.78, 0.74, 0.76, 0.905, 0.995, 1.015, 0.98, 0.89],
  [0.885, 0.865, 0.825, 0.77, 0.74, 0.805, 0.905, 0.92, 0.87, 0.74],
  [0.91, 0.9, 0.875, 0.82, 0.76, 0.74, 0.77, 0.765, 0.69, 0.5],
  [0.93, 0.92, 0.9, 0.855, 0.8, 0.72, 0.64, 0.61, 0.56, 0.45],
  [0.945, 0.94, 0.92, 0.875, 0.81, 0.71, 0.575, 0.52, 0.48, 0.4],
  [0.955, 0.95, 0.93, 0.88, 0.81, 0.7, 0.55, 0.5, 0.47, 0.4],
  [0.96, 0.95, 0.92, 0.865, 0.79, 0.72, 0.68, 0.68, 0.64, 0.5],
  [0.94, 0.92, 0.875, 0.82, 0.77, 0.81, 0.95, 0.985, 0.925, 0.78],
  [0.895, 0.865, 0.815, 0.755, 0.76, 0.9, 1.015, 1.045, 0.995, 0.89],
  [0.82, 0.8, 0.765, 0.725, 0.72, 0.8, 0.94, 0.97, 0.91, 0.77],
  [0.75, 0.737, 0.716, 0.7, 0.705, 0.755, 0.835, 0.845, 0.765, 0.58],
  [0.71, 0.705, 0.692, 0.68, 0.68, 0.695, 0.745, 0.74, 0.65, 0.45],
]);
// the outer side
const plan = curve([[-2.6, 0.93], [-2.4, 1.04], [-2.15, 1.13], [-1.9, 1.17], [-1.58, 1.18], [-1.2, 1.145], [-0.8, 1.04], [-0.4, 0.965], [0, 0.94], [0.4, 0.955], [0.8, 1.04], [1.15, 1.15], [1.58, 1.215], [2.0, 1.215], [2.15, 1.2], [2.3, 1.15], [2.45, 1.06], [2.6, 0.95]]),
  bulge = curve([[0.05, -0.05], [0.25, -0.005], [0.45, 0], [0.65, -0.02], [0.85, -0.055], [1.05, -0.15]]);
const nose = curve([[0, -3.13], [0.03, -3.03], [0.09, -2.89], [0.18, -2.72], [0.3, -2.55], [0.43, -2.45], [0.56, -2.42], [0.68, -2.46], [0.8, -2.55], [0.95, -2.52], [1.05, -2.36], [1.14, -2.05], [1.2, -1.7]]),
  tail = curve([[0, 2.36], [0.27, 2.36], [0.34, 2.26], [0.43, 2.14], [0.56, 2.19], [0.72, 2.34], [0.86, 2.47], [0.97, 2.5], [1.06, 2.43], [1.14, 2.28], [1.2, 2.06], [1.25, 1.75]]);
// ---- the space below the skin: height of its roof ------------------------------
const under = net([-2.9, -2.5, -2.2, -2.0, -1.6, -1.15, -0.95, -0.6, -0.3, 0, 0.3, 0.7, 0.98, 1.15, 1.6, 2.05, 2.25, 2.5], [0, 0.1, 0.25, 0.4, 0.55, 0.68, 0.76, 0.85, 0.95, 1.1], [
  [0.34, 0.35, 0.36, 0.36, 0.32, 0.3, 0.28, 0.25, 0.1, 0],
  [0.35, 0.44, 0.6, 0.64, 0.57, 0.4, 0.22, 0, -0.1, -0.1],
  [0.35, 0.48, 0.63, 0.655, 0.59, 0.4, 0.2, 0, -0.1, -0.1],
  [0.4, 0.52, 0.63, 0.65, 0.56, 0.3, 0.05, -0.1, -0.1, -0.1],
  [0.45, 0.55, 0.62, 0.62, 0.52, 0.22, 0, -0.1, -0.1, -0.1],
  [0.5, 0.57, 0.61, 0.61, 0.55, 0.36, 0.15, 0.05, 0.03, 0.03],
  [0.55, 0.59, 0.62, 0.63, 0.6, 0.5, 0.4, 0.3, 0.26, 0.24],
  [0.6, 0.62, 0.65, 0.66, 0.63, 0.55, 0.45, 0.4, 0.38, 0.36],
  [0.62, 0.64, 0.67, 0.68, 0.64, 0.55, 0.45, 0.4, 0.38, 0.36],
  [0.62, 0.64, 0.67, 0.68, 0.64, 0.54, 0.44, 0.38, 0.355, 0.34],
  [0.62, 0.64, 0.67, 0.68, 0.64, 0.53, 0.42, 0.34, 0.3, 0.29],
  [0.6, 0.63, 0.66, 0.67, 0.62, 0.5, 0.36, 0.24, 0.2, 0.18],
  [0.57, 0.6, 0.64, 0.64, 0.58, 0.42, 0.24, 0.12, 0.09, 0.08],
  [0.55, 0.58, 0.62, 0.62, 0.54, 0.32, 0.1, 0, -0.05, -0.05],
  [0.5, 0.55, 0.61, 0.62, 0.54, 0.25, 0, -0.1, -0.1, -0.1],
  [0.48, 0.54, 0.63, 0.61, 0.52, 0.33, 0.05, -0.1, -0.1, -0.1],
  [0.47, 0.54, 0.645, 0.59, 0.5, 0.43, 0.38, 0.3, 0.1, -0.1],
  [0.47, 0.54, 0.645, 0.58, 0.5, 0.435, 0.395, 0.34, 0.16, -0.1],
]);
const holes = [
  poly(soften([[-1.52, 0.34], [-1.43, 0.55], [-1.27, 0.77], [-0.95, 0.89], [-0.55, 0.905], [-0.18, 0.875], [0.02, 0.825], [0.09, 0.785], [0.02, 0.755], [-0.4, 0.69], [-0.7, 0.62], [-1.05, 0.5], [-1.3, 0.385]], 0.12, 4)),
  poly(soften([[0.08, 0.68], [0.3, 0.765], [0.6, 0.875], [0.95, 0.955], [1.24, 0.95], [1.4, 0.87], [1.47, 0.75], [1.4, 0.65], [1.15, 0.6], [0.82, 0.605], [0.55, 0.64], [0.3, 0.665]], 0.1, 4)),
];

// ---- canopy ------------------------------------------------------------------
const roof = curve([[-1.15, 0.8], [-0.98, 0.885], [-0.8, 0.965], [-0.6, 1.045], [-0.4, 1.103], [-0.15, 1.16], [0.1, 1.193], [0.35, 1.2], [0.6, 1.185], [0.8, 1.142], [1.0, 1.065], [1.2, 0.955], [1.4, 0.82]], true),
  glassLine = curve([[-0.99, 0.1], [-0.93, 0.18], [-0.8, 0.305], [-0.5, 0.455], [-0.15, 0.55], [0.15, 0.57], [0.45, 0.54], [0.72, 0.45], [0.92, 0.33], [1.03, 0.2]], true);
const BASE = 0.76, rise = (v) => 0.88 * v ** 1.35 + 0.12 * v ** 10;
const wide = curve([-1.3, -0.95, -0.8, -0.6, -0.35, -0.1, 0.15, 0.4, 0.6, 0.8, 0.95, 1.4].map((z) => { const q = clamp(z, -0.95, 0.95), g = glassLine(q) * (z > 1 ? 0.8 : 1), v = (top(q, g) - BASE) / (roof(q) - BASE); return [z, g / sqrt(1 - rise(min(0.96, max(0.02, v))))]; }));
const canopy = (x, y, z) => {
  const zz = clamp(z, -1.15, 1.4), w = wide(zz), H = max(0.03, roof(zz) - BASE), u = x / w, v = max(0, y - BASE) / H;
  return max((sqrt(max(1e-9, u * u + rise(v))) - 1) * min(w, H * 1.2) * 0.85, -1.1 - z, z - 1.36);
};
// ---- fin: upright in front, falling to the turbine -----------------------------
const ridge = curve([[0.6, 1.4], [0.7, 1.425], [0.8, 1.428], [0.95, 1.385], [1.2, 1.265], [1.5, 1.105], [1.8, 0.968], [2.1, 0.848], [2.36, 0.745], [2.6, 0.665]]),
  edge = curve([[0.6, 0.012], [0.8, 0.015], [1.2, 0.028], [1.6, 0.048], [2.0, 0.067], [2.5, 0.09]]);
const pane = (x, y, z) => canopy(x, y, z) + 0.002;
const fin = (x, y, z) => {
  const h = ridge(z), q = h - y, s = (x - edge(z) - 0.09 * max(0, q) - 0.16 * max(0, q - 0.12) ** 2) * 0.95, t = -q * 0.9, f = 0.655 + (y - 1.42) * -0.06 + 0.5 * max(0, 1.2 - y) ** 2 - z;
  fin.m = (t > s && t > f && t > z - 2.36) || (f > t && s < -0.007) ? STRIPE : PAINT; // the front edge too, with a white border
  fin.e = z < 0.75 ? s + 0.007 : s - t;
  return max(s, t, f, z - 2.36);
};
const band = curve([[-3.12, 0.004], [-2.6, 0.03], [-1.8, 0.056], [-1.0, 0.07], [0, 0.06], [0.65, 0.045]]); // half width of the stripe before the fin

function skin(x, y, z) {
  let d = smax((y - top(z, x)) * 0.86, (x - plan(z) - bulge(y)) * 0.93, 0.12);
  d = smax(d, (nose(x) - z) * 0.72 + 0.1 * max(0, 0.45 - y), 0.11);
  d = smax(d, (z - tail(x)) * 0.72 + 0.12 * (y - 0.5) * step(0.4, 0.7, x), mix(0.02, 0.07, step(0.3, 0.6, x)));
  return d;
}
const hemF = curve([[-2.7, 0.2], [-2.05, 0.19], [2.0, 0.19], [2.1, 0.2], [2.5, 0.232]]);
const LIP = 0.012; // how far the paint rolls into an opening
const mouths = (x, y, z, d, far) => {
  const a = (under(z, x) - y) * 0.7, t = min(-min(holes[0](z, x), holes[1](z, x)) * 0.95, y - 0.1, max(hypot(y - R, abs(z) - WB) - ARCH - 0.035, 0.67 - x), far ? d + 0.1 : 1), e = rmax(d, a, 0.03);
  mouths.m = max(a - d, t - e) - LIP;
  return rmax(e, t, 0.03);
};
const shell = (x, y, z) => smin(skin(x, y, z), max(fin(x, y, z), 0.6 - y), z > 0.9 ? 0.14 * step(0.9, 1.3, z) * step(2.5, 1.7, z) + 0.03 : 0.03);
const slot = (x, y, z) => (z > 0 ? min(0.034 - hypot(x - 0.935, max(0, abs(y - 0.49) - 0.18)), z - 2.35) : min(0.032 - hypot(x - 0.81, max(0, abs(y - 0.45) - 0.19)), -2.36 - z));
// far: the simple solid of the last step, without cabin, slots and ways through
function carve(x, y, z, far) {
  x = abs(x);
  const f = fin(x, y, z), k = fin.m, c = pane(x, y, z), s = shell(x, y, z);
  let d = mouths(x, y, z, s, far), m = mouths.m > 0 ? TRIM : PAINT;
  const cut = (e, k) => { if (e > d) (d = e), (m = k); };
  cut(hemF(z) - y, UNDER);
  cut(min(ARCH - hypot(y - R, z - (z < 0 ? -WB : WB)), x - 0.7, top(z, x) - 0.028 - y), UNDER);
  cut(min(TR + 0.01 - hypot(x, y - TY), z - 1.7), TRIM); // seat of the turbine
  if (abs(z) > 2.2 && !far) cut(slot(x, y, z), TRIM);
  if (far) { if (c + 0.02 < d && c < f) (d = c + 0.02), (m = TRIM); } // something dark below the glass
  else cut(min(-c - 0.03, y - 0.68, f), TRIM); // the cabin
  if (m === PAINT) {
    if (c < 0.01 && y > 0.7) m = TRIM; // black line round the glass
    else if (z > 2.35 && x < edge(2.36) && y > 0.64) m = STRIPE; // over the end of the hull down to the turbine
    else if (z > 0.62 ? k === STRIPE && f < 0.06 && z < 2.45 : x < band(z) && y > 0.4) m = STRIPE;
  }
  carve.m = m;
  return d;
}
const body = (x, y, z) => { const d = carve(x, y, z, false); body.m = carve.m; return d; }, bodyFar = (x, y, z) => { const d = carve(x, y, z, true); bodyFar.m = carve.m; return d; };
body.lip = bodyFar.lip = 3;
function glass(x, y, z) {
  x = abs(x);
  const c = pane(x, y, z), t = max(top(z, x) - 0.012 - y, -fin(x, y, z) - 0.012);
  glass.m = t > c ? NONE : x < band(z) ? STRIPE : x < band(z) + 0.02 || abs(z + 0.12 - (1.2 - y) * 0.1) < 0.008 ? TRIM : GLASS;
  return max(c, t);
}
glass.lip = 6;
// ---- dark parts inside and below -----------------------------------------------
const keel = curve([[-2.6, 0.0], [-2.3, 0.05], [-1.9, 0.22], [-1.3, 0.36], [-0.6, 0.41], [1.2, 0.41], [1.8, 0.36], [2.2, 0.3], [2.5, 0.28]]), back = curve([[-2.9, 0.34], [-2.3, 0.5], [-1.6, 0.66], [2.0, 0.66], [2.4, 0.6]]);
function core(x, y, z) {
  x = abs(x);
  core.m = TRIM;
  return max(smax((x - keel(z)) * 0.9, (y - back(z)) * 0.95, 0.12), 0.14 - y, -2.4 - z, z - 2.3, min(TR - 0.006 - hypot(x, y - TY), z - 1.93)); // and nothing inside of the turbine
}
core.lip = 3;

// ---- fine things for the relief picture: honeycomb in the ducts behind the doors and beside the tail ----
function marks(x, y, z, m, nx, ny, nz) {
  if (m !== TRIM || z < 0.35 || y < 0.2 || ny < -0.4 || (y > 0.68 && canopy(x, y, z) < 0.03)) return null;
  const q = abs(nx) > max(abs(ny), abs(nz)) ? L.comb(z, y, 0.024) : abs(ny) > abs(nz) ? L.comb(z, x, 0.024) : L.comb(x, y, 0.024), k = L.step(0.35, 0.6, z) * 0.8;
  q[0] *= k; q[1] = 1 - (1 - q[1]) * k;
  return q;
}
const hidden = (x, y, z) => y > 0.66 && pane(x, y, z) < -0.027;

// The cover behind the rear wheel: a panel of its own in the skin of the body that fills the rear part of the arch and reaches over the wheel.
// Between it and the body stays the dark gap of the arch
const COVER = { z: 1.735, r: ARCH - 0.019, low: 0.14, foot: 0.2 };
function cover(lod) {
  const M = new Mesh(), [rows, cols] = [[14, 7], [8, 3], [4, 1]][lod], a0 = Math.asin((COVER.foot - R) / COVER.r), a1 = Math.acos((COVER.z - WB) / COVER.r), yt = R + COVER.r * sin(a1);
  const flank = (y, z) => { let a = 1, b = 1.4; for (let i = 0; i < 30; i++) { const m = (a + b) / 2; skin(m, y, z) > 0 ? (b = m) : (a = m); } return a; };
  const up = (x, y, z) => { const e = 1e-3, d = skin(x, y, z); return K.unit([skin(x + e, y, z) - d, skin(x, y + e, z) - d, skin(x, y, z + e) - d]); };
  // places in the side view: k from below to the top, t from the front edge to the gap
  const place = (k, t) => { const a = mix(a0, a1, k), f = [COVER.z + 0.012 * sin(PI * k), mix(COVER.low, yt, k)], g = [WB + COVER.r * cos(a), R + COVER.r * sin(a)], sag = 4 * t * (1 - t) * (1 - k) ** 3 * 0.012; return [mix(f[0], g[0], t), mix(f[1], g[1], t) + sag]; };
  const id = [], out = [];
  for (let i = 0; i <= rows; i++) { id.push([]); for (let j = 0; j <= cols; j++) { const [z, y] = place(i / rows, j / cols), x = flank(y, z) - 0.002, n = up(x, y, z); id[i].push(M.vert([x, y, z], n)); out.push([[x, y, z], n]); } }
  for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) { const a = id[i][j], b = id[i + 1][j], c = id[i + 1][j + 1], d = id[i][j + 1]; if (i < rows - 1) M.tri(a, b, c, PAINT); M.tri(a, i < rows - 1 ? c : b, d, PAINT); }
  // the edge: rolled a little, then inwards
  const ring = [], at = (i, j) => out[i * (cols + 1) + j];
  for (let j = cols; j > 0; j--) ring.push(at(0, j));
  for (let i = 0; i < rows; i++) ring.push(at(i, 0));
  for (let i = rows; i > 0; i--) ring.push(at(i, i === rows ? 0 : cols));
  const N = ring.length, side = ring.map(([p], i) => { const a = ring[(i + N - 1) % N][0], b = ring[(i + 1) % N][0], v = [0, b[2] - a[2], a[1] - b[1]], l = hypot(v[1], v[2]) || 1; return [0, v[1] / l, v[2] / l]; });
  const rim = (dx, d, f) => ring.map(([p, n], i) => M.vert([p[0] + dx, p[1] + side[i][1] * d, p[2] + side[i][2] * d], K.unit(K.add(K.mul(n, f), side[i], 1 - f)))), r0 = rim(0, 0, 1), r1 = rim(-0.005, 0.005, 0.4), r2 = rim(-0.04, 0.005, 0.02);
  for (let i = 0; i < N; i++) { const k = (i + 1) % N; for (const [u, v, m] of [[r0, r1, PAINT], [r1, r2, i < cols + rows ? PAINT : UNDER]]) { M.tri(u[i], u[k], v[k], m); M.tri(u[i], v[k], v[i], m); } } // dark towards the gap
  // all of them have to face outwards
  for (let t = 0; t < M.t.length; t += 3) { const P = (k) => M.p.slice(M.t[t + k] * 3, M.t[t + k] * 3 + 3), n = K.cross(K.sub(P(1), P(0)), K.sub(P(2), P(0))), s = [0, 1, 2].reduce((v, k) => v + K.dot(n, M.n.slice(M.t[t + k] * 3, M.t[t + k] * 3 + 3)), 0); if (s < 0) [M.t[t + 1], M.t[t + 2]] = [M.t[t + 2], M.t[t + 1]]; }
  return M;
}

const solids = { body, bodyFar, core, glass };
const splits = {
  band: (x, y, z) => (z < 0.62 ? x - band(z) : 1),
  band2: (x, y, z) => (z < 0.7 ? x - band(z) - 0.02 : 1),
  edge: (x, y, z) => (z > 2.352 ? x - edge(2.36) : z > 1.5 || (z > 0.62 && z < 0.75 && y > 1.1) ? (fin(x, y, z), clamp(fin.e, -1, 1)) : 1),
  mouth: (x, y, z) => (mouths(x, y, z, shell(x, y, z)), clamp(mouths.m, -1, 1)),
  frame: (x, y, z) => (z > -1.2 && z < 1.4 && y > 0.7 ? pane(x, y, z) - 0.01 : 1),
  post: (x, y, z) => abs(z + 0.12 - (1.2 - y) * 0.1) - 0.008,
};

module.exports = {
  name: "c", solids, splits, marks, hidden, shade: (m, s) => (m === METAL ? max(s, 0.75) : s), debug: { top, canopy, skin },
  plan: [
    { name: "body", solid: "body", hard: 0.031, far: "bodyFar", h: 0.0092, box: [0, 0.05, -3.2, 1.3, 1.5, 2.6], goal: [14500, 5140, 900], split: ["band", "edge", "mouth", "frame"] },
    { name: "body", solid: "core", h: 0.014, box: [0, 0.05, -2.9, 0.6, 0.8, 2.5], goal: [700, 260, 90] },
    { name: "glass", solid: "glass", h: 0.01, box: [0, 0.65, -1.2, 0.9, 1.3, 1.45], goal: [1900, 550, 150], split: ["band", "band2", "post"] },
  ],
  hand(lod) {
    const M = new Mesh(), C = new Mesh(), few = [5, 2, 1][lod], n = [56, 40, 14][lod], less = [56, 24, 14][lod];
    // ---- turbine: casing, light ring, blades, cone
    const o = [0, TY, 0], ax = [0, 0, 1];
    C.lathe(lod ? [[TR, 1.9], [TR, 2.42], [TR - 0.008, 2.492], [TR - 0.034, 2.512], [TR - 0.053, 2.485]] : [[TR, 1.9], [TR, 2.42], [TR - 0.004, 2.475], [TR - 0.018, 2.506], [TR - 0.034, 2.512], [TR - 0.048, 2.504], [TR - 0.053, 2.485]], o, ax, n, TRIM);
    C.lathe([[TR - 0.052, 2.495], [TR - 0.055, 2.519], [TR - 0.0615, 2.527], [TR - 0.068, 2.519], [TR - 0.0695, 2.504]], o, ax, n, TAIL, { soft: -1 }); // one normal at every corner: the game makes far lamps thicker along it
    C.lathe([[TR - 0.0675, 2.506], [TR - 0.08, 2.45], [TR - 0.096, 2.3], [TR - 0.115, 2.12], [0, 2.1]], o, ax, less, TRIM);
    C.lathe([[0.085, 2.1], [0.083, 2.2], [0.078, 2.215], [0.066, 2.21]], o, ax, [24, 14, 8][lod], TRIM);
    C.lathe([[0.066, 2.21], [0.063, 2.27], [0.05, 2.315], [0.028, 2.345], [0, 2.352]], o, ax, [24, 14, 8][lod], TRIM);
    // blades: nearly straight, dark, with a thin light rear edge
    if (lod < 2) for (let i = 0, N = 16, S = [3, 1][lod]; i < N; i++) {
      const turn = (i / N) * 2 * PI + 0.05, r = (t) => mix(0.07, 0.186, t), P = (t, b, z) => { const a = turn + 0.07 * t + b; return [r(t) * cos(a), TY + r(t) * sin(a), z]; };
      for (let j = 0; j < S; j++) {
        const t0 = j / S, t1 = (j + 1) / S, z = (t) => 2.3 + 0.05 * t, w = 0.27, e = (t) => 0.0046 / r(t);
        C.flat([P(t0, 0, z(t0)), P(t0, w, z(t0) - 0.09), P(t1, w, z(t1) - 0.09), P(t1, 0, z(t1))].reverse(), DULL);
        C.flat([P(t0, 0, z(t0)), P(t1, 0, z(t1)), P(t1, -e(t1), z(t1)), P(t0, -e(t0), z(t0))].reverse(), METAL);
        if (!lod) C.flat([P(t0, -e(t0), z(t0)), P(t0, w - 0.03, z(t0) - 0.095), P(t1, w - 0.03, z(t1) - 0.095), P(t1, -e(t1), z(t1))], DULL);
      }
    }
    C.tone(METAL, 170);
    C.m.forEach((k, t) => { if (k === METAL) for (let i = 0; i < 3; i++) { const c = C.t[t * 3 + i] * 3; C.n[c] = 0; C.n[c + 1] = 0.45; C.n[c + 2] = 0.893; } }); // they shine as if they looked up a little: straight back they would mirror the dark road
    M.merge(cover(lod));
    // ---- lamps: light tubes in their slots
    const at = (x, y, dir) => { let z = dir > 0 ? 2.7 : -2.8; while (skin(x, y, z) > 0 && abs(z) > 1.9) z -= dir * 0.004; return z + dir * (lod === 2 ? 0.006 : -0.012); };
    const tube = (x, y0, y1, dir, m) => { const N = [10, 5, 3][lod], L = []; for (let i = 0; i <= N; i++) { const y = mix(y0, y1, i / N); L.push([x, y, at(x, y, dir)]); } M.sweep(L, circle(0.0135, [8, 6, 4][lod]), m, { up: [0, 0, dir], soft: -1 }); };
    tube(0.935, 0.325, 0.655, 1, TAIL);
    tube(0.81, 0.27, 0.63, -1, HEAD);
    // ---- floor: one flat plate with hard edges, fins below
    const floor = [[0.9, 2.41], [0.5, 2.4], [0.2, 2.4], [0.2, 1.92], [0, 1.92]], bow = [[0, -2.62], [0.2, -2.6], [0.55, -2.52], [0.8, -2.44]], line = smoothLine([[0.8, -2.1], [0.7, -2.02], [0.69, -1.6], [0.7, -1.2], [0.8, -1.08], [0.93, -0.95], [1.0, -0.7], [1.0, 0.75], [0.94, 0.95], [0.8, 1.05], [0.7, 1.15], [0.69, 1.6], [0.72, 2.02], [0.88, 2.12]], [3, 2, 1][lod]);
    const half = bow.concat(line, floor), all = half.concat(half.slice(0, -1).reverse().filter((p) => p[0] > 0).map(([x, z]) => [-x, z])), lift = (z) => 0.145 + 0.11 * step(1.3, 2.2, z) + 0.055 * step(-1.4, -2.2, z);
    C.plate(all, (u, v, w) => [u, w + lift(v), v], -0.03, 0, 0.004, TRIM);
    // in front: a dark belly below the floor, three fins on its edge
    M.skin([[-2.46, 0.172], [-2.42, 0.15], [-2.41, 0.12], [-2.42, 0.094], [-2.416, 0.086], [-1.8, 0.1]].map(([z, y]) => (lod === 2 ? [0, 0.69] : [0, 0.2, 0.42, 0.69]).map((x) => [x, y, z])), DULL, { closed: false, soft: 0.8, flip: true });
    for (const [Q, x] of [[M, 0.42], [C, 0]]) Q.plate([[-2.5, 0.185], [-2.49, 0.115], ...(lod === 2 ? [] : [[-2.478, 0.085]]), [-2.458, 0.076], [-2.36, 0.084], [-2.2, 0.1], [-2.2, 0.185]], (u, v, w) => [x + w, v, u], -0.0075, 0.0075, 0.0022, TRIM);
    // behind: a dark belly between the wheels that ends in one straight edge, two fins on each side that stand on it, and a light line along the edge of the floor.
    // Without the belly the road shows between the fins, and from the camera above the car they look like claws
    M.skin([[2.38, 0.222], [2.338, 0.2], [2.325, 0.155], [2.346, 0.094], [2.342, 0.086], [1.8, 0.1]].map(([z, y]) => (lod === 2 ? [0, 0.71] : [0, 0.17, 0.315, 0.47, 0.63, 0.71]).map((x) => [x, y, z])), DULL, { closed: false, soft: 0.8 });
    for (const x of [0.315, 0.63]) M.plate([[2.2, 0.24], [2.2, 0.1], [2.3, 0.084], [2.362, 0.076], ...(lod === 2 ? [] : [[2.38, 0.085]]), [2.391, 0.118], [2.397, 0.24]], (u, v, w) => [x + w, v, u], -0.0075, 0.0075, 0.0022, (i) => (i === 1 ? METAL : TRIM));
    M.skin([-0.003, -0.015].map((h) => [[0.2, 2.402], [0.5, 2.402], [0.9, 2.412]].map(([x, z]) => [x, lift(z) + h, z])), METAL, { closed: false });
    M.tone(METAL, 64);
    // liner beside the wheels, so that their inner side is not seen under the floor
    for (const w of [WB, -WB]) M.plate([[w - 0.5, 0.1], [w + 0.5, 0.1], [w + 0.5, 0.45], [w - 0.5, 0.45]], (u, v, t) => [0.712 + t, v, u], -0.004, 0.004, 0, UNDER);
    // the ways beside the hull end in the dark: from behind nobody looks through under the car
    M.plate([[0.2, 0.13], [0.715, 0.13], [0.715, 0.66], [0.2, 0.66]], (u, v, w) => [u, v, 1.5 + w], -0.004, 0.004, 0, UNDER);
    // ---- cabin
    if (lod < 2) {
      M.plate(soften([[0.2, 0.55], [0.6, 0.6], [0.72, 1.02], [0.63, 1.06], [0.48, 0.74], [0.18, 0.7]], 0.05, 2), (u, v, w) => [0.2 + w, v, u - 0.22], -0.13, 0.13, 0.025, TRIM);
      const tuck = (o) => { for (let i = 0; i < o.p.length; i += 3) while (o.p[i + 1] > 0.7 && canopy(abs(o.p[i]), o.p[i + 1], o.p[i + 2]) > -0.035 && abs(o.p[i]) > 0.01) o.p[i] *= 0.97; return o; };
      C.merge(tuck(new Mesh().skin([-0.42, -0.4, -0.2, 0, 0.2, 0.4, 0.42].map((x) => { const e = abs(x) > 0.41 ? 0.03 : 0; return [[x, 0.68, -0.74], [x, 0.84 - e, -0.72], [x, 0.875 - e, -0.62], [x, 0.85 - e, -0.52], [x, 0.7, -0.48]]; }), TRIM, { flip: false })));
    }
    const list = [{ name: "body", mesh: M.both().merge(C) }];
    if (lod < 2) {
      const S = new Mesh(), r = circle(0.1, [14, 8][lod]).map(([a, b]) => [-0.2 + a, 0.87 + b * 0.9, -0.42 - b * 0.3]);
      S.sweep(r, circle(0.012, 5), TRIM, { closed: true, up: [0, 0.3, 0.95] });
      list.push({ name: "body", mesh: S });
    }
    return list;
  },
  wheels: [[-0.945, R, -WB, R, 0.39, true], [0.945, R, -WB, R, 0.39, true], [-0.93, R, WB, R, 0.42, false], [0.93, R, WB, R, 0.42, false]],
  points: {
    lamps: { tail: [[-0.935, 0.455, 2.49], [0.935, 0.455, 2.49], [-0.213, TY, 2.52], [0.213, TY, 2.52], [0, TY + 0.213, 2.52], [0, TY - 0.213, 2.52]], brake: [[0, TY, 2.35]], head: [[-0.8, 0.45, -2.5], [0.8, 0.45, -2.5]] },
    flame: [[0, TY, 2.5, 0.36]],
    wing: { y: 0.92, z: 1.95, half: 1.05, foot: 0.55 },
  },
};
