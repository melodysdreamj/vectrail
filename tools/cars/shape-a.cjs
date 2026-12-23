"use strict";
// Shape a: the long tailed mid engine car. All lengths in units of the sheet (2.40 over the rear tyres). x right, y up, z to the rear.
const K = require("./kit.cjs");
const { smax, smin, rmax, clamp, step, mix, curve, net, box, poly, line, soften, smoothLine, circle, Mesh } = K;
const L = require("./marks.cjs");
const { abs, min, max, sqrt, hypot, sin, cos, PI } = Math;
const PAINT = 0, STRIPE = 1, TRIM = 2, GLASS = 3, TAIL = 4, BRAKE = 5, METAL = 6, DULL = 7, UNDER = 8, HEAD = 9, PIPE = 10, NUMBER = 11, NONE = 99;
const WB = 1.64, R = 0.475, ARCH = 0.507;

// ---- skins -----------------------------------------------------------------
// height of the top: rows along the car, columns from the middle outwards
const XS = [0, 0.2, 0.4, 0.6, 0.78, 0.92, 1.05, 1.18, 1.34];
const top = net([-2.8, -2.62, -2.45, -2.25, -2.05, -1.85, -1.62, -1.3, -1.0, -0.5, 0, 0.5, 0.9, 1.2, 1.5, 1.8, 2.1, 2.27, 2.45], XS, [
  [0.52, 0.52, 0.51, 0.5, 0.48, 0.46, 0.44, 0.42, 0.38],
  [0.59, 0.59, 0.58, 0.585, 0.59, 0.58, 0.54, 0.5, 0.42],
  [0.655, 0.652, 0.65, 0.67, 0.71, 0.72, 0.68, 0.61, 0.5],
  [0.725, 0.722, 0.718, 0.75, 0.84, 0.87, 0.84, 0.76, 0.62],
  [0.785, 0.78, 0.775, 0.815, 0.93, 0.995, 0.975, 0.9, 0.76],
  [0.835, 0.83, 0.83, 0.87, 0.985, 1.06, 1.06, 1.01, 0.89],
  [0.885, 0.88, 0.885, 0.925, 1.03, 1.105, 1.115, 1.08, 0.97],
  [0.935, 0.935, 0.945, 0.975, 1.04, 1.095, 1.09, 1.03, 0.89],
  [0.965, 0.97, 0.98, 1.0, 1.03, 1.055, 1.025, 0.92, 0.72],
  [1.0, 1.0, 1.01, 1.025, 1.03, 1.005, 0.95, 0.84, 0.62],
  [1.02, 1.02, 1.03, 1.05, 1.055, 1.025, 0.965, 0.85, 0.62],
  [1.02, 1.025, 1.045, 1.08, 1.1, 1.08, 1.015, 0.9, 0.66],
  [1.015, 1.025, 1.05, 1.1, 1.15, 1.14, 1.065, 0.965, 0.73],
  [1.005, 1.015, 1.045, 1.105, 1.18, 1.185, 1.095, 0.985, 0.77],
  [0.99, 1.0, 1.03, 1.09, 1.18, 1.2, 1.105, 1.0, 0.8],
  [0.97, 0.98, 1.005, 1.055, 1.14, 1.17, 1.09, 0.995, 0.8],
  [0.96, 0.965, 0.98, 1.008, 1.055, 1.075, 1.035, 0.935, 0.73],
  [0.96, 0.962, 0.967, 0.98, 1.0, 1.01, 0.985, 0.905, 0.72],
  [0.963, 0.965, 0.968, 0.972, 0.978, 0.978, 0.955, 0.88, 0.71],
]);
// half width of the flank under the shoulder line, and of the shoulder above it
const YS = [0.08, 0.24, 0.38, 0.52, 0.66, 0.8, 0.9, 1.02, 1.2];
const ZS = [-2.7, -2.4, -2.15, -1.9, -1.64, -1.35, -1.1, -0.85, -0.5, 0, 0.45, 0.8, 1.1, 1.64, 1.95, 2.2, 2.45];
const low = net(ZS, YS, [
  [0.9, 0.92, 0.94, 0.95, 0.95, 0.93, 0.9, 0.85, 0.75],
  [1.01, 1.03, 1.055, 1.07, 1.08, 1.06, 1.03, 0.98, 0.86],
  [1.04, 1.07, 1.1, 1.125, 1.14, 1.14, 1.12, 1.06, 0.92],
  [1.06, 1.095, 1.13, 1.155, 1.175, 1.18, 1.17, 1.12, 0.98],
  [1.07, 1.105, 1.14, 1.17, 1.19, 1.195, 1.19, 1.15, 1.02],
  [1.075, 1.11, 1.135, 1.155, 1.165, 1.165, 1.16, 1.11, 0.97],
  [1.085, 1.115, 1.125, 1.115, 1.1, 1.095, 1.09, 1.04, 0.92],
  [1.095, 1.125, 1.115, 1.075, 1.045, 1.04, 1.04, 0.99, 0.87],
  [1.1, 1.13, 1.115, 1.045, 1.005, 0.995, 1.0, 0.96, 0.85],
  [1.1, 1.135, 1.125, 1.045, 0.99, 0.975, 0.985, 0.95, 0.84],
  [1.095, 1.135, 1.14, 1.075, 1.0, 0.975, 0.98, 0.95, 0.85],
  [1.08, 1.125, 1.15, 1.13, 1.08, 1.05, 1.05, 1.03, 0.93],
  [1.06, 1.11, 1.15, 1.165, 1.165, 1.16, 1.155, 1.13, 1.02],
  [1.03, 1.08, 1.13, 1.17, 1.195, 1.21, 1.205, 1.175, 1.06],
  [0.985, 1.03, 1.08, 1.13, 1.165, 1.185, 1.18, 1.145, 1.03],
  [0.92, 0.96, 1.01, 1.06, 1.1, 1.12, 1.115, 1.08, 0.96],
  [0.84, 0.88, 0.93, 0.98, 1.015, 1.03, 1.02, 0.98, 0.87],
]);
const ledge = curve([[-2.7, 0], [-1.7, 0], [-1.3, 0.006], [-1.0, 0.025], [-0.6, 0.042], [0, 0.055], [0.5, 0.07], [0.8, 0.06], [1.05, 0.016], [1.35, 0], [2.6, 0]]), // how far the shoulder stands over the flank
  crease = curve([[-1.7, 0.77], [-1.2, 0.785], [-0.6, 0.835], [0, 0.885], [0.5, 0.935], [0.9, 0.965], [1.3, 0.97]]);
const side = (z, y) => { const l = ledge(z); return low(z, y) + (l > 1e-4 ? l * step(-0.055, 0.03, y - crease(z)) : 0); };
const nose = curve([[0, -2.7], [0.2, -2.69], [0.4, -2.64], [0.55, -2.57], [0.7, -2.49], [0.85, -2.375], [0.98, -2.22], [1.1, -1.98], [1.2, -1.65]]),
  chin = curve([[0.1, 0.25], [0.3, 0.13], [0.42, 0.06], [0.5, 0.018], [0.56, 0], [0.64, 0.012], [0.8, 0.03], [1.1, 0.05]]); // how far the front goes back, by height
const tailPlan = curve([[0, 2.375], [0.3, 2.37], [0.6, 2.345], [0.8, 2.31], [0.95, 2.255], [1.08, 2.13], [1.17, 1.93], [1.23, 1.64]]),
  tailFall = curve([[0.1, -0.2], [0.3, -0.11], [0.45, -0.045], [0.58, -0.002], [0.66, -0.004], [0.74, -0.02], [0.86, -0.02], [0.95, -0.006], [1.05, 0], [1.3, 0]]);
const tail = (x, y) => tailPlan(x) + tailFall(y);

// ---- canopy: height over the middle, half width of the glass line ------------
const roof = curve([[-1.8, 0.755], [-1.6, 0.878], [-1.3, 1.02], [-1.15, 1.1], [-0.95, 1.208], [-0.75, 1.306], [-0.54, 1.392], [-0.34, 1.452], [-0.14, 1.486], [0.04, 1.494], [0.27, 1.48], [0.47, 1.45], [0.68, 1.4], [0.88, 1.34], [1.08, 1.265], [1.29, 1.17], [1.5, 1.055], [1.64, 0.972], [1.85, 0.84]], true);
const glassLine = curve([[-1.6, 0.13], [-1.5, 0.29], [-1.27, 0.46], [-0.97, 0.61], [-0.65, 0.73], [-0.3, 0.81], [0, 0.835], [0.3, 0.82], [0.55, 0.77], [0.9, 0.665], [1.2, 0.555], [1.45, 0.42], [1.57, 0.31], [1.64, 0.16]], true);
const BASE = 0.8, rise = (v) => { const a = v ** 1.3, b = v ** 12; return 0.85 * a + 0.15 * b; };
// width of the dome at its base, so that it meets the body on the glass line
const wide = curve([-1.8, -1.5, -1.35, -1.15, -0.9, -0.6, -0.3, 0, 0.3, 0.6, 0.9, 1.15, 1.35, 1.5, 1.8].map((z) => { const q = clamp(z, -1.5, 1.5), g = glassLine(q), v = (top(q, g) - BASE) / (roof(q) - BASE); return [z, g / sqrt(1 - rise(min(0.985, v)))]; }));
const canopy = (x, y, z) => {
  const zz = clamp(z, -1.85, 1.9), w = wide(zz), h = roof(zz), H = max(0.03, h - BASE), u = x / w, v = max(0, y - BASE) / H;
  return max((sqrt(max(1e-9, u * u + rise(v))) - 1) * min(w, H * 1.3) * 0.9, -1.75 - z, z - 1.8);
};
// place on the dome: z along the car, turn 0 at the side .. 1 on top; and the turn of a place
const place = (z, t) => { const a = (t * PI) / 2, s = sin(a) ** 2; let lo = 0, hi = 1; for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; rise(m) < s ? (lo = m) : (hi = m); } return [cos(a) * wide(z), BASE + lo * (roof(z) - BASE), z]; };
const turnOf = (x, y, z) => { const v = max(0, y - BASE) / max(0.03, roof(z) - BASE); return Math.atan2(sqrt(rise(v)), abs(x) / wide(z)) / (PI / 2); };
// the dark rail between side window and roof: from the foot of the windscreen over the door to the rear deck
const railLow = curve([[-0.9, 0.2], [-0.7, 0.33], [-0.5, 0.465], [-0.3, 0.575], [-0.1, 0.645], [0.2, 0.68], [0.5, 0.68], [0.9, 0.665], [1.2, 0.645], [1.6, 0.62]], true),
  railTop = curve([[-1.0, 0.26], [-0.8, 0.4], [-0.5, 0.56], [-0.3, 0.65], [-0.1, 0.712], [0.2, 0.745], [0.5, 0.75], [0.9, 0.745], [1.2, 0.738], [1.6, 0.735]], true);
const stripeHalf = 0.128;

// ---- openings, seen from the side (z, y), from above (z, x) or from behind and in front (x, y) ----
const intake = poly(soften([[0.365, 0.475], [0.6, 0.455], [0.945, 0.9], [0.9, 0.965], [0.68, 0.955]], [0.05, 0.09, 0.05, 0.05, 0.08])),
  scoop = poly(soften([[1.17, 1.0], [1.3, 1.1], [1.6, 1.115], [1.79, 0.905], [1.72, 0.89], [1.42, 0.935]], [0.03, 0.08, 0.1, 0.03, 0.03, 0.1])),
  lampRear = poly(soften([[-0.9, 0.918], [0.9, 0.918], [0.955, 0.86], [0.925, 0.665], [0.86, 0.672], [0.8, 0.722], [-0.8, 0.722], [-0.86, 0.672], [-0.925, 0.665], [-0.955, 0.86]], [0.08, 0.08, 0.05, 0.03, 0.03, 0.04, 0.04, 0.03, 0.03, 0.05])),
  bumper = poly([[0, 0.745], [0.503, 0.745], [0.503, 0.662], [0.79, 0.515], [0.93, 0.28], [0.95, 0], [-0.95, 0], [-0.93, 0.28], [-0.79, 0.515], [-0.503, 0.662], [-0.503, 0.745]]),
  mouth = poly([[0, 0.528], [0.33, 0.528], [0.36, 0.52], [0.76, 0.522], [0.82, 0.49], [0.93, 0.2], [0.93, 0], [-0.93, 0], [-0.93, 0.2], [-0.82, 0.49], [-0.76, 0.522], [-0.36, 0.52], [-0.33, 0.528]]);
// lower edge of the painted flank
const hem = curve([[-2.7, 0.165], [-2.1, 0.165], [-1.35, 0.13], [-1.08, 0.145], [-0.95, 0.22], [-0.78, 0.3], [-0.4, 0.345], [0.3, 0.37], [0.65, 0.335], [0.9, 0.26], [1.08, 0.19], [1.3, 0.16], [1.9, 0.19], [2.05, 0.262], [2.2, 0.272], [2.5, 0.272]]);

let topHere = 0;
function skin(x, y, z) {
  topHere = top(z, x);
  let d = smax((y - topHere) * 0.9, (x - side(z, y)) * 0.95, 0.15);
  if (z < -1.4) d = rmax(d, (nose(x) + chin(y) - z) * 0.8, 0.025);
  else if (z > 1.5) d = rmax(d, (z - tail(x, y)) * 0.85, 0.014);
  return d;
}
// Openings are drawn on the skin itself: the nearest place on it decides, so that their walls stand upright on the paint
const F3 = [0, 0, 0];
const foot = (x, y, z, s) => {
  const e = 1e-3, a = (skin(x + e, y, z) - s) / e, b = (skin(x, y + e, z) - s) / e, c = (skin(x, y, z + e) - s) / e, k = s / max(0.2, a * a + b * b + c * c);
  F3[0] = x - a * k; F3[1] = y - b * k; F3[2] = z - c * k;
  return F3;
};
const outA = poly(soften([[-1.4, 0.9], [-1.33, 1.02], [-1.03, 1.04], [-1.12, 0.92]], [0.05, 0.05, 0.03, 0.05])), outB = poly(soften([[-1.12, 0.72], [-1.06, 0.8], [-0.78, 0.835], [-0.88, 0.74]], [0.04, 0.05, 0.02, 0.04]));
const lampFront = poly(soften([[0.515, 0.6], [0.545, 0.665], [0.87, 0.83], [0.985, 0.876], [1.005, 0.855], [0.955, 0.74], [0.88, 0.69]], [0.02, 0.02, 0.08, 0.02, 0.02, 0.05, 0.05]));
function body(x, y, z) {
  x = abs(x);
  const s = skin(x, y, z), t = topHere;
  let d = s, m = PAINT;
  const cut = (e, k) => { if (e > d) (d = e), (m = k); };
  cut(hem(z) - y, UNDER);
  // wheel arches, closed inside
  const w = z < 0 ? -WB : WB;
  cut(min(ARCH - hypot(y - R, z - w), x - 0.66, t - 0.03 - y), UNDER);
  if (z > 1.9) {
    cut(min(-lampRear(x, y), z - tail(x, y) + 0.055), TRIM);
    cut(min(-bumper(x, y), z - 2.02), TRIM);
  }
  if (z < -1.8) {
    if (x > 0.45 && x < 1.1 && y > 0.5 && y < 0.95 && s > -0.12) { const f = foot(x, y, z, s); cut(min(-lampFront(f[0], f[1]), s + 0.06), TRIM); }
    cut(min(-mouth(x, y), -2.3 - z), TRIM);
  }
  if (z > 0.2 && z < 2) {
    if (z < 1.1) cut(min(-intake(z, y), x - mix(0.99, 0.84, clamp((z - 0.38) / 0.5))), TRIM);
    else if (x > 0.7 && y > 0.85 && s > -0.12) { const f = foot(x, y, z, s); cut(min(-scoop(f[2], f[0]), s + 0.055), TRIM); }
  }
  // outlets behind the front wheels
  if (z < -0.55 && z > -1.6 && x > 0.55 && y > 0.8 && s > -0.13) { const f = foot(x, y, z, s); cut(min(-min(outA(f[2], f[0]), outB(f[2], f[0])), s + 0.075), TRIM); }
  const c = canopy(x, y, z);
  if (y > 0.45) cut(min(-c - 0.035, y - 0.5, max(0.6 - x, 1.05 - abs(z))), TRIM); // the cabin, apart from the wheel arches
  if (m === PAINT && y > 0.6) {
    if (x < stripeHalf && z < 2.372) m = STRIPE;
    else if (c < 0.016 && abs(y - t) < 0.05) m = TRIM; // black frame round the glass
  }
  body.m = m;
  return d;
}
function core(x, y, z) {
  // dark floor and inner body: nothing may be seen through
  x = abs(x);
  let d = box(x, y - 0.22, z + 0.25, 0.655, 0.1, 2.1, 0.03);
  d = min(d, box(x, y - 0.4, z + 0.02, 0.98, 0.12, 1.12, 0.02));
  d = min(d, box(x, y - 0.4, z - 1.95, 0.75, 0.17, 0.1, 0.02));
  core.m = UNDER;
  return d;
}
const railG = (x, y, z) => { if (z < -1.0) return 1; const t = turnOf(x, y, z); return max(railLow(z) - t, t - railTop(z)); };
const pillar = (x, y, z) => max(abs(z - 0.52 + (y - 1.1) * 0.12) - 0.02, turnOf(x, y, z) - railLow(z) - 0.02);
function glass(x, y, z) {
  const c = canopy(x, y, z), t = top(z, abs(x)) - 0.012 - y;
  glass.m = t > c ? NONE : abs(x) < stripeHalf ? STRIPE : railG(x, y, z) < 0 || pillar(x, y, z) < 0 ? TRIM : GLASS;
  return max(c, t);
}
// The race number, laid onto the paint. at(s, t): a place in space for a place in the plane of the writing (from the middle, right and up)
const GLYPH = [[[[0.12, 0], [0.5, 0], [0.62, 0.12], [0.62, 0.88], [0.5, 1], [0.12, 1], [0, 0.88], [0, 0.12]], [[0.24, 0.19], [0.19, 0.24], [0.19, 0.76], [0.24, 0.81], [0.38, 0.81], [0.43, 0.76], [0.43, 0.24], [0.38, 0.19]]], [[[0.16, 0], [0.37, 0], [0.68, 0.8], [0.68, 1], [0, 1], [0, 0.81], [0.46, 0.81]]]];
function number(at, h) {
  const M = new Mesh(), fine = (o) => o.flatMap((p, i) => { const q = o[(i + 1) % o.length], n = Math.ceil((hypot(q[0] - p[0], q[1] - p[1]) * h) / 0.03); return Array.from({ length: n }, (_, k) => [mix(p[0], q[0], k / n), mix(p[1], q[1], k / n)]); });
  GLYPH.forEach((g, i) => {
    const put = (o) => fine(o).map(([x, y]) => [(x + i * 0.78 - 0.84 + 0.22 * y) * h, (y - 0.5) * h]), { points, tri } = K.fill(put(g[0]), g.slice(1).map(put)), id = points.map(([a, b]) => {
      const p = at(a, b), e = 1e-4, f = (x, y, z) => skin(abs(x), y, z), n = K.unit([f(p[0] + e, p[1], p[2]) - f(p[0] - e, p[1], p[2]), f(p[0], p[1] + e, p[2]) - f(p[0], p[1] - e, p[2]), f(p[0], p[1], p[2] + e) - f(p[0], p[1], p[2] - e)]);
      return M.vert(K.add(p, n, 0.0022), n);
    });
    for (const [a, b, c] of tri) { const P = (k) => M.p.slice(id[k] * 3, id[k] * 3 + 3), q = K.dot(K.cross(K.sub(P(b), P(a)), K.sub(P(c), P(a))), M.n.slice(id[a] * 3, id[a] * 3 + 3)); q > 0 ? M.tri(id[a], id[b], id[c], NUMBER) : M.tri(id[a], id[c], id[b], NUMBER); }
  });
  return M;
}
// first place on the paint when coming from outside
const reach = (f, from, to) => { let a = from; while (f(a) > 0 && (to - a) * (to - from) > 0) a += Math.sign(to - from) * 0.01; let b = a - Math.sign(to - from) * 0.01; for (let i = 0; i < 24; i++) { const m = (a + b) / 2; f(m) > 0 ? (b = m) : (a = m); } return a; };
// ---- shut lines, honeycomb and folds for the relief picture, read from the sheet ----
const LINES = [
  L.line("side", [[-0.72, 1.09], [-0.82, 1.03], [-0.93, 0.935], [-0.98, 0.82], [-0.94, 0.66], [-0.88, 0.5], [-0.835, 0.395], [-0.77, 0.348], [-0.66, 0.336]]), // door
  L.line("side", [[0.44, 1.14], [0.52, 1.03], [0.528, 0.94], [0.42, 0.78], [0.26, 0.56], [0.13, 0.4], [0.04, 0.3]]),
  L.line("side", [[-1.3, 0.792], [-1.1, 0.8], [-0.98, 0.82]]), // front wing
  L.line("side", [[0.62, 1.09], [0.75, 1.045], [0.88, 0.98], [0.945, 0.905], [1.05, 0.9], [1.4, 0.915]]), // tail
  L.line("side", [[1.9, 0.872], [2.08, 0.88], [2.34, 0.895]]), L.line("side", [[-2.3, 0.79], [-2.17, 0.8], [-1.98, 0.825]]),
], OVER = L.line("top", [[1.712, -0.1], [1.71, 0.1], [1.7, 0.22], [1.655, 0.42], [1.5, 0.605], [1.3, 0.715], [1.1, 0.79], [0.85, 0.87], [0.6, 0.935]]);
const RIDGE = L.line("top", [[-2.12, 0.19], [-1.98, 0.225], [-1.8, 0.37], [-1.6, 0.56], [-1.42, 0.72]]);
function marks(x, y, z, m, nx, ny, nz) {
  if (m === TRIM) {
    if (z > 0.3 && z < 1.05 && nx > 0.75 && y < 1) return L.comb(z, y, 0.03);
    if (z > 1.1 && z < 1.9 && ny > 0.55 && x > 0.7) return L.comb(z, x, 0.03);
    if (z < -0.7 && z > -1.5 && ny > 0.5 && x > 0.6) return L.comb(z, x, 0.026);
    if (z > 2.1 && nz > 0.8 && y > 0.66 && y < 0.835) { const q = L.comb(x, y, 0.024, 0.2, 0.2), k = L.step(0.835, 0.79, y) * 0.85; q[0] *= k; q[1] = 1 - (1 - q[1]) * k; return q; }
    return null;
  }
  if (m > STRIPE) return null;
  let d = 1, t = null;
  if (nx > 0.25 && x > 0.6) for (const l of LINES) d = min(d, l(x, y, z, nx, ny, nz));
  if (ny > 0.35 && z > 0.55) d = min(d, OVER(x, y, z, nx, ny, nz));
  if (z < -1.35 && z > -2.2 && x < 0.8 && ny > 0.5) { const r = RIDGE(x, y, z, nx, ny, nz); if (r < 0.05) { t = L.fold(RIDGE.s > 0 ? r : -r, 0.07, 0.011 * L.step(0, 0.25, RIDGE.t) * L.step(1, 0.75, RIDGE.t)); t[0] -= RIDGE.s > 0 ? 0 : 0; } else return null; }
  return L.gap(d) || t;
}
const hidden = (x, y, z) => y > 0.48 && canopy(x, y, z) < -0.03; // the cabin behind dark glass needs no fine picture
body.lip = 3;
glass.lip = 12; // less leaves a hole at the foot of the windscreen
const solids = { body, core, glass };
const splits = {
  stripe: (x) => x - stripeHalf,
  frame: (x, y, z) => (z > -2 && z < 2 && y > 0.8 ? canopy(x, y, z) - 0.016 : 1),
  rail: (x, y, z) => railG(x, y, z),
  pillar: (x, y, z) => pillar(x, y, z),
};

module.exports = {
  debug: { place, glassLine, top, railLow, railTop, skin },
  name: "a", solids, splits, marks, hidden,
  plan: [
    { name: "body", solid: "body", hard: 0.0255, h: 0.0085, box: [0, 0.05, -2.8, 1.3, 1.35, 2.6], goal: [14000, 5200, 900], split: ["stripe", "frame"] },
    { name: "body", solid: "core", h: 0.02, box: [0, 0.02, -2.9, 1.3, 0.7, 2.7], goal: [300, 100, 60] },
    { name: "glass", solid: "glass", h: 0.01, box: [0, 0.7, -1.95, 1.1, 1.6, 1.95], goal: [2200, 600, 150], split: ["stripe", "rail", "pillar"] },
  ],
  hand(lod) {
    // M: right side, mirrored in the end; C: parts across the middle
    const M = new Mesh(), C = new Mesh(), few = [5, 2, 1][lod], seg = [6, 3, 1][lod];
    const at = (z) => (u, v, w) => [u, v, z + w], full = (o) => o.concat(o.slice().reverse().filter((p) => p[0] > 1e-6).map(([a, b]) => [-a, b]));
    // ---- rear ----------------------------------------------------------------
    // light guide: a round bar that follows the panel, on a dark carrier
    const guide = smoothLine([[0.905, 0.7], [0.875, 0.82], [0.862, 0.85], [0.835, 0.864], [0.6, 0.866], [0.3, 0.867], [0, 0.867]], [6, 3, 1][lod]).map(([x, y]) => [x, y, tail(x, y) - 0.022]);
    M.sweep(guide, circle(0.0115, [8, 5, 4][lod]), TAIL, { up: [0, 0, 1], lids: [true, false], soft: -1 }); // one normal at every corner: the game makes far lamps thicker along it
    if (lod < 2) M.sweep(guide.map(([x, y, z]) => [x, y, z - 0.014]), [[-0.024, -0.012], [0.024, -0.012], [0.02, 0.006], [-0.02, 0.006]], TRIM, { up: [0, 0, 1], lids: [true, false] });
    // frame of the diffuser: a blade that runs out and down to the corners
    const blade = full([[0, 0.587], [0.25, 0.587], [0.49, 0.587], [0.66, 0.487], [0.75, 0.375], [0.835, 0.268], [0.965, 0.272], [0.972, 0.248], [0.822, 0.248], [0.735, 0.355], [0.64, 0.465], [0.48, 0.562], [0.25, 0.562], [0, 0.562]]);
    const edged = (i) => (i === 2 ? METAL : TRIM); // plates with a light rim at the back, as on the sheet
    C.plate(blade, (u, v, w) => [u, v, tail(abs(u) * 0.9, 0.58) + 0.035 + w - 0.03 * step(0.5, 0.95, abs(u)) - (0.587 - v) * 0.12], -0.37, 0.012, 0.005, TRIM);
    // cross bar in the corner opening
    M.plate([[0.66, 0.478], [0.8, 0.484], [0.812, 0.466], [0.675, 0.46]], at(2.24), -0.12, 0.06, 0.004, TRIM);
    // upper row: middle panel between two grilles
    C.plate(full([[0, 0.704], [0.215, 0.704], [0.155, 0.598], [0, 0.598]]), at(2.36), -0.1, 0.012, 0.006, TRIM);
    M.plate([[0.232, 0.694], [0.5, 0.69], [0.5, 0.598], [0.18, 0.598]], at(2.26), -0.05, 0.02, 0.004, TRIM);
    M.plate([[0.21, 0.708], [0.49, 0.7], [0.488, 0.688], [0.235, 0.694], [0.178, 0.59], [0.165, 0.598]], at(2.33), -0.08, 0.025, 0.003, TRIM);
    if (lod < 2) M.grille([[0.488, 0.604], [0.488, 0.682], [0.24, 0.686], [0.19, 0.604]], (u, v) => [u, v, 2.2805], 0.024);
    // bar between the lamps and the grilles
    C.plate(full([[0, 0.744], [0.3, 0.743], [0.5, 0.74], [0.5, 0.716], [0.3, 0.721], [0, 0.722]]), (u, v, w) => [u, v, tail(abs(u), 0.72) + w], -0.12, -0.006, 0.003, TRIM);
    // V shaped middle with the brake lamp
    C.plate(full([[0, 0.548], [0.102, 0.548], [0.06, 0.268], [0, 0.268]]), at(2.375), -0.2, 0.01, 0.005, TRIM);
    C.plate(full([[0, 0.565], [0.12, 0.565], [0.074, 0.253], [0, 0.253]]), at(2.36), -0.12, 0.01, 0.006, edged);
    C.plate(soften([[-0.0095, 0.52], [0.0095, 0.52], [0.0095, 0.345], [-0.0095, 0.345]], 0.006, 2), at(2.385), -0.01, 0.01, 0.003, BRAKE);
    // The dark pocket behind the fins, all across: it comes back to the rear at the bottom and ends in one straight edge. Without it the road shows between the
    // fins, and from the camera above the car they look like claws
    const LIP = [[2.284, 0.092], [2.28, 0.084], [1.86, 0.1]], pocket = (xs, back, m) => M.skin(back.concat(LIP).map(([z, y]) => xs.map((x) => [x, y, z])), m, { closed: false, soft: 0.8 });
    pocket(lod === 2 ? [0.13, 0.69] : [0.13, 0.2, 0.32, 0.44, 0.475, 0.57, 0.69], lod === 2 ? [[2.38, 0.515], [2.2, 0.42], [2.21, 0.16]] : [[2.4, 0.515], [2.3, 0.508], [2.23, 0.47], [2.2, 0.4], [2.195, 0.3], [2.205, 0.2], [2.24, 0.12]], DULL);
    pocket([0, 0.1, 0.2], lod === 2 ? [[2.3, 0.56], [2.26, 0.14]] : [[2.3, 0.56], [2.27, 0.4], [2.262, 0.25], [2.274, 0.13]], TRIM);
    // fins: upright plates that stand on its edge; their rear edges lean forward at the bottom and catch the light
    const fin = (x0, x1, y1, z1, t) => {
      const o = [[2.1, 0.42], [2.1, 0.12], [2.2, 0.08], [2.29, 0.072], ...(lod === 2 ? [] : [[2.316, 0.081]]), [2.335, 0.11], ...(lod === 2 ? [] : [[2.385, 0.23]]), [z1 - 0.02, 0.37], [z1, y1], [z1 - 0.12, y1 + 0.015], [2.2, y1 + 0.01]], n = o.length;
      M.plate(o, (u, v, w) => [mix(x0, x1, (v - 0.07) / (y1 - 0.07)) + w, v, u], -t, t, 0.0022, (i, j) => (i === 1 ? METAL : TRIM));
    };
    fin(0.146, 0.205, 0.49, 2.45, 0.0074);
    fin(0.452, 0.446, 0.505, 2.45, 0.0074);
    fin(0.7, 0.676, 0.44, 2.42, 0.0074);
    // frame of the two tunnels
    M.plate([[0.2, 0.5], [0.238, 0.527], [0.633, 0.527], [0.688, 0.46], [0.67, 0.45], [0.627, 0.511], [0.244, 0.511], [0.212, 0.492]], at(2.37), -0.06, 0.06, 0.004, edged);
    // dark skin from the outer fin to the frame at the corner
    M.plate([[0.682, 0.17], [0.86, 0.19], [0.88, 0.262], [0.75, 0.38], [0.665, 0.49], [0.62, 0.5]], (u, v, w) => [u, v, 2.27 + (v - 0.17) * 0.12 + w], -0.04, 0, 0.003, TRIM);
    // floor under the corners, behind the wheels
    M.plate([[0.72, 1.9], [0.955, 1.9], [0.945, 2.13], [0.93, 2.235], [0.78, 2.27], [0.72, 2.25]], (u, v, w) => [u, 0.236 + w + (u - 0.66) * 0.05, v], -0.018, 0, 0.002, TRIM);
    // liner beside the wheel, so that its inner side is not seen from under the car
    for (const w of [WB, -WB]) M.plate([[w - 0.5, 0.108], [w + (w > 0 ? 0.56 : 0.5), 0.108], [w + (w > 0 ? 0.56 : 0.5), 0.36], [w - 0.5, 0.36]], (u, v, t) => [0.688 + t, v, u], -0.004, 0.004, 0, UNDER);
    // and in front of it, so that nothing shines through beside the tyre
    M.plate([[0.5, 0.2], [0.8, 0.2], [0.87, 0.27], [0.88, 0.46], [0.86, 0.66], [0.5, 0.66]], at(2.14), -0.02, 0, 0.002, UNDER);
    // ---- flanks: sill blade -------------------------------------------------
    const sill = smoothLine([[-1.13, 1.085], [-0.7, 1.115], [0, 1.13], [0.7, 1.135], [1.13, 1.12]], [4, 2, 1][lod]);
    M.skin(sill.map(([z, x], i) => { const e = i === 0 || i === sill.length - 1 ? 0.02 : 0; return [[0.8, 0.18], [x - e - 0.003, 0.17], [x - e, 0.167], [x - e, 0.119], [x - e - 0.003, 0.116], [0.8, 0.108]].map(([a, b]) => [a, b, z]); }), TRIM, { soft: 0.97 });
    M.skin(smoothLine([[-1.0, 0.98, 0.17], [-0.5, 1.02, 0.225], [0.2, 1.035, 0.245], [0.75, 1.02, 0.24], [1.08, 1.0, 0.2]], [4, 2, 1][lod]).map(([z, x, y]) => [[0.9, y + 0.03], [x + 0.008, y], [x + 0.01, y - 0.003], [x + 0.01, y - 0.015], [0.9, y - 0.06]].map(([a, b]) => [a, b, z])), TRIM, { soft: 0.97 });
    // ---- front ---------------------------------------------------------------
    // splitter, its back edge under the floor
    const lip = smoothLine([[0, -2.8], [0.3, -2.79], [0.6, -2.72], [0.85, -2.58], [1.0, -2.4], [1.07, -2.18]], [4, 2, 1][lod]), whole = lip.slice(1).reverse().map(([x, z]) => [-x, z]).concat(lip);
    C.skin(whole.map(([x, z]) => { const k = 0.35, a = abs(x), g = Math.sign(x), zb = z + 0.62 * (1 - a * 0.4); return [[x * k, 0.172, zb], [x * 0.997, 0.16, z + 0.003], [x, 0.157, z], [x, 0.123, z], [x * 0.997, 0.12, z + 0.003], [x * k, 0.115, zb]]; }), TRIM, { soft: 0.97, flip: true });
    M.plate([[-2.22, 0.13], [-2.16, 0.13], [-2.13, 0.2], [-2.16, 0.215], [-2.36, 0.195], [-2.36, 0.13]], (u, v, w) => [1.055 + w, v, u], -0.012, 0.012, 0.004, TRIM);
    // struts of the mouth: thin ones beside the grille, broad ones that lean outwards
    M.plate([[0.262, 0.53], [0.282, 0.53], [0.222, 0.165], [0.2, 0.165]], (u, v, w) => [u, v, nose(0.24) + 0.035 - (0.53 - v) * 0.1 + w], 0, 0.22, 0.005, TRIM);
    {
      const n0 = nose(0.36) + 0.012, n1 = nose(0.55) - 0.03, F = [[0.338, 0.53, n0], [0.46, 0.53, n0 + 0.09], [0.655, 0.165, n1 + 0.2], [0.49, 0.165, n1 + 0.02]], mid = F.reduce((s, p) => K.add(s, p, 0.25), [0, 0, 0]);
      M.skin([F.map((p) => K.add(K.mul(K.sub(p, mid), 0.95), mid)), F.map((p) => K.add(p, [0, 0, 0.008])), F.map((p) => K.add(p, [0.02, 0, 0.3]))], TRIM, { soft: 0.85 });
    }
    // grilles
    C.plate(full([[0, 0.525], [0.3, 0.525], [0.24, 0.165], [0, 0.165]]), at(-2.45), 0, 0.05, 0.004, TRIM);
    M.plate([[0.3, 0.525], [0.92, 0.525], [0.94, 0.165], [0.24, 0.165]], (u, v, w) => [u, v, nose(u) + 0.17 + w], 0, 0.05, 0.004, TRIM);
    if (lod < 2) {
      C.grille(full([[0, 0.525], [0.3, 0.525], [0.24, 0.168], [0, 0.168]]), (u, v) => [u, v, -2.4505], 0.028);
      M.grille([[0.3, 0.525], [0.92, 0.525], [0.94, 0.168], [0.24, 0.168]], (u, v) => [u, v, mix(nose(0.3), nose(0.92), (u - 0.3) / 0.62) + 0.1], 0.028);
    }
    // head lamps: housing, light guide in two steps
    const lamp = (pts, dz) => smoothLine(pts, [4, 2, 1][lod]).map(([x, y]) => { let z = -2.6; while (skin(x, y, z) > 0 && z < -1.6) z += 0.004; return [x, y, z + dz]; });
    M.sweep(lamp([[0.585, 0.655], [0.7, 0.715], [0.85, 0.785], [0.97, 0.838]], 0.028), [[-0.016, -0.012], [0.016, -0.012], [0.013, 0.01], [-0.013, 0.01]], HEAD, { up: [0, 0, -1] });
    M.sweep(lamp([[0.98, 0.835], [0.965, 0.79], [0.935, 0.755]], 0.03), [[-0.011, -0.012], [0.011, -0.012], [0.009, 0.01], [-0.009, 0.01]], HEAD, { up: [0, 0, -1] });
    if (lod < 2) M.sweep(lamp([[0.6, 0.63], [0.75, 0.685], [0.9, 0.735]], 0.04), [[-0.02, -0.02], [0.02, -0.02], [0.015, 0.012], [-0.015, 0.012]], TRIM, { up: [0, 0, -1] });
    // ---- cabin ----------------------------------------------------------------
    if (lod < 2) {
      M.plate(soften([[0.2, 0.52], [0.72, 0.56], [0.95, 1.2], [0.86, 1.24], [0.6, 0.72], [0.18, 0.66]], 0.05, 2), (u, v, w) => [0.36 + w, v, u - 0.18], -0.2, 0.2, 0.03, TRIM);
      C.plate(soften([[-1.2, 0.6], [-0.75, 0.6], [-0.72, 0.9], [-0.85, 0.97], [-1.2, 0.93]], 0.04, 2), (u, v, w) => [w, v, u], -0.72, 0.72, 0.01, TRIM);
      C.plate(soften([[-0.7, 0.5], [0.9, 0.5], [0.9, 0.78], [-0.7, 0.7]], 0.05, 2), (u, v, w) => [w, v, u], -0.09, 0.09, 0.01, TRIM);
    }
    // ---- the race number: left of the tail and on both flanks
    if (lod < 2) {
      C.merge(number((s, t) => { const x = -0.79 + s, y = 0.6 + t; return [x, y, reach((z) => skin(-x, y, z), 2.6, 1.8)]; }, 0.115));
      for (const q of [1, -1]) C.merge(number((s, t) => { const z = 0.985 - q * s, y = 0.64 + t; return [q * reach((x) => skin(x, y, z), 1.4, 0.8), y, z]; }, 0.17));
    }
    M.tone(METAL, 120); C.tone(METAL, 120);
    const out = [{ name: "body", mesh: M.both().merge(C) }];
    if (lod < 2) {
      const S = new Mesh(), r = circle(0.14, [14, 8][lod]).map(([a, b]) => [-0.36 + a, 0.93 + b * 0.95, -0.6 - b * 0.3]);
      S.sweep(r, circle(0.014, 5), TRIM, { closed: true, up: [0, 0.3, 0.95] });
      S.merge(new Mesh().plate([[-0.13, -0.02], [0.13, -0.02], [0.13, 0.02], [-0.13, 0.02]], (u, v, w) => [-0.36 + u, 0.93 + v, -0.61 + w], -0.01, 0.01, 0.003, TRIM));
      out.push({ name: "body", mesh: S });
    }
    // ---- the big wing, a part of its own
    {
      const V = new Mesh(), D = new Mesh(), foil = [[2.27, 1.176], [2.262, 1.192], [2.2, 1.181], [2.1, 1.174], [2.0, 1.169], [1.935, 1.163], [1.92, 1.155], [1.935, 1.147], [2.0, 1.1435], [2.1, 1.146], [2.2, 1.158]], o = lod === 2 ? foil.filter((_, i) => [0, 1, 4, 6, 9].includes(i)) : foil;
      // blade, a little higher and shorter at the ends
      D.skin((lod === 2 ? [-1.035, 0, 1.035] : [-1.035, -0.8, -0.4, 0, 0.4, 0.8, 1.035]).map((x) => { const k = step(0.5, 1.035, abs(x)); return o.map(([z, y]) => [x, y + 0.012 * k, mix(z, 2.1 + (z - 2.1) * 0.86, k)]); }), TRIM, { soft: 0.8, flip: true });
      if (lod < 2) D.plate([[-1.03, 0], [1.03, 0], [1.03, 0.014], [-1.03, 0.014]], (u, v, w) => [u, 1.186 + v + 0.012 * step(0.5, 1.035, abs(u)), 2.258 + w - 0.02 * step(0.5, 1.035, abs(u))], 0, 0.005, 0.001, TRIM);
      // end plates in the colour of the stripe
      V.plate(lod === 2 ? [[1.86, 1.1], [2.34, 1.05], [2.36, 1.28], [1.95, 1.27]] : soften([[1.85, 1.075], [1.99, 1.045], [2.33, 1.045], [2.36, 1.075], [2.36, 1.27], [2.33, 1.3], [2.06, 1.29], [1.85, 1.2]], 0.02, few), (u, v, w) => [1.035 + w, v, u], 0, 0.014, 0.003, STRIPE);
      // stays with a way through, on feet
      const y0 = top(2.08, 0.42), leg = (o) => V.plate(o, (u, v, w) => [0.42 + w, v, u], -0.007, 0.007, 0.002, TRIM);
      if (lod === 2) leg([[2.0, y0 - 0.03], [2.17, y0 - 0.03], [2.15, 1.15], [2.02, 1.15]]);
      else {
        leg([[1.985, y0 - 0.03], [2.04, y0 - 0.03], [2.05, y0 + 0.045], [2.055, 1.085], [2.07, 1.1], [2.115, 1.1], [2.125, 1.085], [2.125, y0 + 0.045], [2.12, y0 - 0.03], [2.185, y0 - 0.03], [2.165, 1.16], [2.015, 1.155]]);
        V.plate(soften([[0.395, 1.97], [0.445, 1.97], [0.445, 2.2], [0.395, 2.2]], 0.012, 2), (u, v, w) => [u, top(v, u) + w, v], -0.012, 0.009, 0.004, TRIM);
      }
      out.push({ name: "wing", mesh: V.both().merge(D) });
    }
    return out;
  },
  wheels: [[-0.965, R, -WB, R, 0.4, true], [0.965, R, -WB, R, 0.4, true], [-0.955, R, WB, R, 0.46, false], [0.955, R, WB, R, 0.46, false]],
  points: {
    lamps: { tail: [[-0.9, 0.8, 2.3], [-0.45, 0.867, 2.36], [0, 0.867, 2.38], [0.45, 0.867, 2.36], [0.9, 0.8, 2.3]], brake: [[0, 0.43, 2.39]], head: [[-0.8, 0.76, -2.4], [0.8, 0.76, -2.4]] },
    flame: [[-0.44, 0.36, 2.4, 0.34], [0.44, 0.36, 2.4, 0.34]],
    wing: { y: 1.05, z: 2.05, half: 1.04, foot: 0.42 },
  },
};
