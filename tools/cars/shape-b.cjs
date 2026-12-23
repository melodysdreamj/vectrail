"use strict";
// Shape b: the boxy coupe with flared arches, louvres, roof scoop and twelve round tail lamps. Units of the sheet (2.40 over the rear tyres). x right, y up, z to the rear.
const K = require("./kit.cjs");
const { smax, smin, rmax, rmin, clamp, step, mix, bend, box, poly, soften, smoothLine, circle, Mesh } = K;
const L = require("./marks.cjs");
const { abs, min, max, sqrt, hypot, sin, cos, PI } = Math;
const PAINT = 0, STRIPE = 1, TRIM = 2, GLASS = 3, TAIL = 4, BRAKE = 5, METAL = 6, DULL = 7, UNDER = 8, HEAD = 9, PIPE = 10, NONE = 99;
const WB = 1.515, R = 0.455, AF = 0.476, AR = 0.515;
const stripeHalf = 0.158;

// ---- lower body: height of the top, half width of the sides, nose and tail ---
const base = bend([[-2.6, 0.845], [-2.42, 0.885], [-2.2, 0.915], [-1.5, 1.0], [-0.8, 1.005], [-0.4, 1.03], [0.3, 1.062], [0.9, 1.08], [1.4, 1.115], [1.9, 1.12, 0.1], [2.3, 1.065, 0.06], [2.44, 1.005], [2.6, 0.94]], 0.15),
  fall = bend([[-2.4, 0.5], [-1.95, 0.25], [-1.15, 0.24], [-0.7, 0.7], [0.7, 0.7], [1.1, 0.42], [2, 0.42], [2.4, 0.3]], 0.1),
  ramp = bend([[-1, 0], [0, 0], [1, 1], [2, 1]], 0.13),
  soft = bend([[-1, 0], [0, 0], [1, 1]], 0.03);
// raised panels of the bonnet: outline of their feet, seen from above (z, x)
const dome = poly(soften([[-2.33, -0.4], [-2.33, 0.4], [-2.02, 0.47], [-1.87, 0.8], [-0.3, 0.86], [-0.3, -0.86], [-1.87, -0.8], [-2.02, -0.47]], 0.05, 3)),
  crown = poly(soften([[-1.86, -0.24], [-1.86, 0.24], [-1.68, 0.52], [-0.5, 0.58], [-0.5, -0.58], [-1.68, -0.52]], 0.03, 3));
const top = (z, x) => {
  let t = base(z) - fall(z) * soft(x - 0.87);
  if (z < 0) t += 0.078 * ramp(-dome(z, x) / 0.085) + 0.03 * ramp(-crown(z, x) / 0.05);
  return t;
};
const door = bend([[0.1, 1.03], [0.3, 1.05], [0.415, 1.055], [0.47, 1.012], [0.735, 1.018], [0.8, 1.07], [0.95, 1.072], [1.1, 1.05]], 0.018),
  flat = bend([[0.1, 0.94], [0.6, 0.965], [0.95, 0.965], [1.1, 0.95]], 0.03),
  flareF = bend([[-2.6, 0.9], [-2.32, 0.985], [-2.08, 1.03], [-1.93, 1.158], [-1.18, 1.158], [-0.92, 1.075], [-0.7, 0.98]], 0.012),
  flareR = bend([[0.7, 0.98], [0.86, 1.065], [1.02, 1.18], [1.92, 1.185], [2.035, 0.995], [2.34, 0.945], [2.5, 0.89]], 0.012);
const lip = bend([[-1, 0], [0, 0], [1, 1]], 0.012);
const side = (z, y) => {
  const w = step(-1.15, -0.95, z) * step(1.05, 0.85, z), a = w > 0 ? mix(flat(y), door(y), w) : flat(y), f = (z < 0.1 ? flareF(z) : flareR(z)) - max(0, y - 0.6) * 0.05;
  const r = z < 0 ? hypot(y - 0.44, z + WB) - AF : hypot(y - 0.45, z - WB) - AR; // the skin turns in a little round the wheel openings
  return smax(a, f, 0.012) - (r < 0.07 && y > 0.3 ? 0.36 * lip(0.052 - r) : 0);
};
const nose = bend([[0, -2.44], [0.72, -2.42], [0.92, -2.34], [1.02, -2.16]], 0.05), chin = bend([[0.3, -0.03], [0.5, -0.045], [0.56, -0.01], [0.62, 0], [0.86, 0], [1.0, 0.03]], 0.02);
const tail = bend([[0, 2.44], [0.78, 2.425], [0.885, 2.35], [0.96, 2.18], [1.1, 1.95]], 0.04), rump = bend([[0.3, 0], [0.5, 0.05], [0.62, 0.045], [0.68, 0.006], [0.76, 0], [1.02, -0.004], [1.15, -0.05]], 0.025);

// ---- greenhouse --------------------------------------------------------------
const roof = bend([[-0.2, 1.462], [0.3, 1.52], [0.7, 1.528], [1.15, 1.497], [1.4, 1.46]], 0.2);
const screen = (x, y) => { const q = (x / 0.85) ** 2, t = (y - 1.08) / 0.39; return mix(-0.755 + 0.24 * q, -0.07 + 0.05 * q, t); }; // z of the windscreen
const slope = (y) => 1.15 + (1.492 - y) * 2.057; // z of the rear window
const taper = bend([[-1.25, 0.12], [-0.25, 0], [1.2, 0], [2.2, 0.07]], 0.35);
const house = (x, y, z) => {
  const g = 0.925 - (y - 1.06) * 0.56 - taper(z);
  const s = (x - g) * 0.872, r = y - roof(z) + 0.05 * (x / 0.7) ** 2;
  return rmax(rmax(s, r, 0.05), max((screen(x, y) - z) * 0.49, (z - slope(y)) * 0.437), 0.035);
};
const winSide = poly(soften([[-0.4, 1.085], [0.09, 1.445], [0.885, 1.44], [1.085, 1.13], [0.9, 1.11], [0.4, 1.09]], [0.02, 0.06, 0.05, 0.03, 0.02, 0.02])),
  winFront = poly(soften([[-0.8, 1.095], [0.8, 1.095], [0.645, 1.43], [-0.645, 1.43]], 0.05)),
  winRear = poly(soften([[-0.7, 1.128], [0.7, 1.128], [0.59, 1.432], [-0.59, 1.432]], 0.04));
// how far inside of a window a place on the greenhouse is (less than 0)
const window = (x, y, z) => (z < 0.3 && x < 0.99 - (y - 1.06) * 0.56 - 0.13 ? winFront(x, y) : z > 1.13 && x < 0.8 ? winRear(x, y) : winSide(z, y));
const pillar = (x, y, z) => (x > 0.5 ? abs(z - 0.785) - 0.013 : 1);

// ---- things on top -----------------------------------------------------------
const scoopTop = bend([[0.1, 1.632], [0.35, 1.655], [0.7, 1.658], [1.1, 1.628]], 0.1);
const scoop = (x, y, z) => rmax(rmax(y - scoopTop(z) + 0.02 * (x / 0.3) ** 2, (x - 0.37 + (y - 1.5) * 0.3) * 0.95, 0.03), max(0.13 + (1.64 - y) * -0.03 - z, z - 1.075 - (1.63 - y) * 0.25, 1.4 - y), 0.02);
const mesh = poly(soften([[-0.302, 1.535], [0.302, 1.535], [0.287, 1.601], [-0.287, 1.601]], 0.018, 3));
const duckTop = bend([[1.9, 1.06], [2.13, 1.083], [2.36, 1.118], [2.44, 1.125], [2.6, 1.13]], 0.05);
const fold = bend([[0, -0.024], [0.53, -0.006], [0.74, 0.044], [1, 0.1]], 0.008); // its ends are folded upwards
const duck = (x, y, z) => rmax(rmax(y - duckTop(z) - fold(x) * clamp((z - 2) / 0.36, 0, 1), (x - 0.8 + (y - 1.05) * 0.55) * 0.88, 0.012), max((z - 2.39 - (y - 1.07) * 0.5) * 0.89, 0.95 - y, 2 - z), 0.01);

// ---- openings ----------------------------------------------------------------
const vent = poly(soften([[-0.905, 0.775], [-0.685, 0.775], [-0.565, 0.385], [-0.775, 0.385]], 0.025, 3)),
  maskR = poly(soften([[-0.79, 0.925], [-0.34, 0.925], [-0.27, 0.89], [0.27, 0.89], [0.34, 0.925], [0.79, 0.925], [0.79, 0.61], [0.34, 0.61], [0.28, 0.645], [-0.28, 0.645], [-0.34, 0.61], [-0.79, 0.61]], [0.06, 0.03, 0.03, 0.03, 0.03, 0.06, 0.06, 0.03, 0.03, 0.03, 0.03, 0.06], 4)),
  maskF = poly(soften([[-0.925, 0.806], [0.925, 0.806], [0.925, 0.522], [-0.925, 0.522]], 0.065, 4));
const hem = bend([[-2.6, 0.515], [-1.965, 0.395], [-1.93, 0.3], [1.0, 0.31], [1.95, 0.31], [2.03, 0.49], [2.34, 0.553], [2.5, 0.605]], 0.01);

// far: the simple solid of the last step, without cabin and with shallow openings
function carve(x, y, z, far) {
  x = abs(x);
  let d = rmax((y - top(z, x)) * 0.94, (x - side(z, y)) * 0.8, 0.013), m = PAINT;
  d = rmax(d, (nose(x) + chin(y) - z) * 0.93, 0.02);
  d = rmax(d, (z - tail(x) - rump(y)) * 0.9, 0.02);
  d = rmax(d, min(0.588 - y, x - 0.962 + (z - 2) * 0.12, z - 1.55), 0.006);
  const c = house(x, y, z), q = window(x, y, z);
  d = rmin(d, max(c, 0.98 - y), 0.012);
  d = rmin(d, scoop(x, y, z), 0.01);
  d = rmin(d, duck(x, y, z), 0.008);
  const cut = (e, k) => { if (e > d) (d = e), (m = k); };
  cut(hem(z) - y, UNDER);
  cut(min(z < 0 ? AF - hypot(y - 0.44, z + WB) : AR - hypot(y - 0.45, z - WB), x - 0.62, 1.04 - y), UNDER);
  if (!far) {
    cut(min(-c - 0.05, y - 0.55, 0.9 - x, 1.75 - z, z + 1, max(0.56 - x, 0.94 - abs(z))), TRIM); // the cabin, apart from the wheel arches
    cut(min(-q, y - 1.0, c + 0.1, 1.9 - z), TRIM); // windows
  }
  cut(min(-vent(z, y), x - (far ? 0.98 : 0.96)), TRIM);
  cut(min(-maskR(x, y), z - 2.36), TRIM);
  { const q = maskF(x, y); cut(min(-q, nose(x) + 0.028 - z), TRIM); cut(min(-q - 0.03, nose(x) + 0.09 - z), TRIM); } // in two steps
  // mouth of the scoop in front, grille behind
  cut(min(-mesh(x, y), (far ? 0.18 : 0.3) - z, z), TRIM);
  cut(min(-mesh(x, y), z - (far ? 1.04 : 1.0)), TRIM);
  if (m === PAINT) {
    if (q < 0.014 && abs(c) < 0.02 && y > 1.05) m = TRIM; // rubber round the panes
    else if (x < stripeHalf && y > 0.86) m = STRIPE;
  }
  carve.m = m;
  return d;
}
const body = (x, y, z) => { const d = carve(x, y, z, false); body.m = carve.m; return d; }, bodyFar = (x, y, z) => { const d = carve(x, y, z, true); bodyFar.m = carve.m; return d; };
body.lip = bodyFar.lip = 3;
function glass(x, y, z) {
  x = abs(x);
  const c = house(x, y, z) + 0.016;
  glass.m = window(x, y, z) > 0.012 || y < 1.05 ? NONE : pillar(x, y, z) < 0 ? TRIM : GLASS;
  return c;
}
glass.lip = 3;
const glassFar = (x, y, z) => { const d = glass(x, y, z) - 0.022; glassFar.m = glass.m; return d; };
glassFar.lip = 3;

// ---- dark lower body ---------------------------------------------------------
const bowF = bend([[0, -2.485], [0.74, -2.46], [0.94, -2.375], [1.04, -2.18]], 0.012), wideF = bend([[0.05, 0.965], [0.137, 0.962], [0.15, 0.93], [0.475, 1.02], [0.56, 1.005]], 0.004), stepF = bend([[0.05, 0.0], [0.13, 0.0], [0.146, 0.085], [0.41, 0.0], [0.445, 0.0], [0.51, 0.055]], 0.004),
  mouthF = poly([[-0.8, 0.16], [0.8, 0.16], [0.71, 0.415], [-0.71, 0.415]]),
  profileR = poly(soften([[1.9, 0.14], [2.42, 0.155], [2.465, 0.2], [2.535, 0.49], [2.51, 0.615], [2.3, 0.56], [1.9, 0.47]], [0, 0.02, 0.02, 0.015, 0.01, 0.05, 0])), wideR = bend([[0.1, 0.9], [0.17, 0.912], [0.47, 1.008], [0.62, 0.955]], 0.012),
  tunnel = poly(soften([[-0.41, 0.1], [0.41, 0.1], [0.31, 0.455], [-0.31, 0.455]], [0, 0, 0.03, 0.03])), pipes = poly(soften([[0.388, 0.29], [0.86, 0.29], [0.872, 0.498], [0.333, 0.498]], [0.01, 0.01, 0.01, 0.01])),
  under2 = poly([[0.42, 0.0], [0.83, 0.0], [0.85, 0.27], [0.4, 0.27]]);
const channel = poly([[-0.78, 0.4], [-0.68, 0.165], [0.6, 0.165], [0.72, 0.4]]);
function lower(x, y, z) {
  x = abs(x);
  let d = 1e9, m = TRIM;
  // front bumper
  let a = max(x - max(wideF(y), flareF(z) - 0.004 - max(0, 0.44 - y) * 0.25), y - hem(z) - 0.004, 0.095 - y, z + 2.0, (bowF(x) + stepF(y) - z) * 0.95);
  a = max(a, min(-mouthF(x, y), -2.12 - z, 0.98 - x));
  d = min(d, a);
  // sill: blocks at the ends, a deep channel between, a blade below
  let b = max(x - bend0(y), abs(z + 0.015) - 1.03, 0.092 - y, y - 0.33);
  b = max(b, min(-channel(z, y), x - 0.96));
  d = min(d, b);
  // rear bumper
  let c = max(profileR(z, y), x - wideR(y));
  c = max(c, min(x - 0.68, 2.045 - z), min(-tunnel(x, y), z - 1.95 - (y - 0.14) * 0.9), min(-pipes(x, y), z - 2.33), min(-under2(x, y), z - 2.3));
  d = min(d, c);
  // floor
  d = min(d, box(x, y - 0.2, z, 0.62, 0.08, 2.15, 0.01), box(x, y - 0.36, z + 0.02, 0.9, 0.1, 0.95, 0.01));
  if (y < 0.13 && abs(z) < 2.1) m = UNDER;
  lower.m = m;
  return d;
}
const bend0 = bend([[0.05, 1.06], [0.13, 1.075], [0.18, 1.07], [0.35, 1.045]], 0.01);
lower.lip = 3;
function mirror(x, y, z) {
  const k = 0.84, u = (x - 1.045) / k, v = (y - 1.127) / k - u * 0.15, w = (z + 0.155) / k - u * 0.35;
  const s = smax(smax(abs(u) - 0.075, abs(v) - 0.044 - w * 0.1, 0.05), smax(-w - 0.075 + u * u * 6, w - 0.045, 0.03), 0.05) * k;
  const p = hypot(x - 1.012 + (y - 1.09) * 0.5, z + 0.17 - (y - 1.0) * 0.35) - 0.0125, stalk = max(p, y - 1.12, 0.98 - y);
  mirror.m = w > 0.043 && abs(u) < 0.066 && s > stalk - 0.03 && y > 1.093 ? GLASS : PAINT;
  return smin(s, stalk, 0.02);
}

// ---- shut lines and honeycomb for the relief picture, read from the sheet ----
const SIDES = [
  L.line("side", [[-0.36, 1.12], [-0.42, 1.045], [-0.5, 0.97], [-0.54, 0.86], [-0.545, 0.78], [-0.525, 0.62], [-0.495, 0.42], [-0.475, 0.28]]), // door
  L.line("side", [[0.775, 1.12], [0.8, 1.03], [0.806, 0.9], [0.8, 0.8], [0.765, 0.66], [0.705, 0.47], [0.62, 0.28]]),
  L.line("side", [[-2.25, 0.96], [-2.252, 0.8], [-2.262, 0.6], [-2.27, 0.4]], { smooth: 0 }), L.line("side", [[2.285, 1.02], [2.29, 0.86], [2.305, 0.72], [2.315, 0.5]], { smooth: 0 }), // bumpers
], TOPS = [
  L.line("top", [[-2.41, 0.76], [-2.33, 0.86], [-2.25, 0.915], [-2.1, 0.92], [-0.76, 0.905], [-0.68, 0.89], [-0.6, 0.85]], { smooth: 0 }), // bonnet
  L.line("top", [[2.03, 0.9], [2.16, 0.885], [2.25, 0.862], [2.32, 0.84]]), // boot, down to the foot of the wing
], SLIT = L.line("top", [[-1.21, -0.2], [-1.21, 0.1], [-1.2, 0.3], [-1.175, 0.475]]);
function marks(x, y, z, m, nx, ny, nz) {
  if (m === TRIM) {
    if (z < -2.2 && nz < -0.75 && y > 0.55 && y < 0.775 && x < 0.56) { const q = L.comb(x, y, 0.03, 0.14), k = L.step(0.56, 0.5, x) * L.step(0.55, 0.57, y) * L.step(0.775, 0.755, y); q[0] *= k; q[1] = 1 - (1 - q[1]) * k; return q; }
    if (z > 0.95 && z < 1.06 && nz > 0.8 && y > 1.5) return L.comb(x, y, 0.026);
    if (z > 2.3 && nz > 0.8 && x < 0.34 && y > 0.62 && y < 0.9) return L.comb(x, y, 0.026);
    return null;
  }
  if (m > STRIPE) return null;
  let d = 1;
  if (nx > 0.35 && x > 0.8 && y < 1.12) for (const l of SIDES) d = min(d, l(x, y, z, nx, ny, nz));
  if (ny > 0.5 && y < 1.15) for (const l of TOPS) d = min(d, l(x, y, z, nx, ny, nz));
  if (ny > 0.6 && z < -1 && z > -1.4) { const g = L.gap(SLIT(x, y, z, nx, ny, nz), 0.0075, 0.01); if (g) return g; }
  return L.gap(d);
}
const hidden = (x, y, z) => x < 0.905 && y > 0.5 && z > -1.02 && z < 1.76 && house(x, y, z) < -0.03;

// The game lets pipes glow where they are dark: only their inner side may be
const shade = (m, s, x, y, nx, ny) => { if (m !== PIPE) return m === METAL ? max(s, 0.75) : s; const a = abs(x), u = (a - (a > 0.6 ? 0.692 : 0.507)) * Math.sign(x), v = y - 0.41; return u * nx + v * ny < -0.35 * hypot(u, v) ? s : max(s, 0.85); };
const solids = { body, bodyFar, glass, glassFar, lower, mirror };
const splits = {
  stripe: (x) => x - stripeHalf,
  rubber: (x, y, z) => (y > 1.04 && abs(house(x, y, z)) < 0.03 ? window(x, y, z) - 0.014 : 1),
  pane: (x, y, z) => window(x, y, z) - 0.012,
  pillar: (x, y, z) => pillar(x, y, z),
};

module.exports = {
  name: "b", solids, splits, marks, hidden, shade, debug: { top, side, house, hem },
  plan: [
    { name: "body", solid: "body", hard: 0.0255, far: "bodyFar", h: 0.0088, box: [0, 0.25, -2.6, 1.3, 1.72, 2.6], goal: [14000, 5600, 900], split: ["stripe", "rubber"] },
    { name: "body", solid: "lower", hard: 0.0255, h: 0.0115, box: [0, 0.05, -2.6, 1.2, 0.7, 2.65], goal: [3000, 800, 260] },
    { name: "body", solid: "mirror", h: 0.008, box: [0.95, 0.95, -0.35, 1.25, 1.25, 0], goal: [420, 130, 30] },
    { name: "glass", solid: "glass", far: "glassFar", h: 0.011, box: [0, 0.98, -0.85, 1.0, 1.6, 1.95], goal: [900, 300, 100], split: ["pane", "pillar"] },
  ],
  hand(lod) {
    const M = new Mesh(), C = new Mesh(), few = [5, 2, 1][lod];
    const at = (z) => (u, v, w) => [u, v, z + w], full = (o) => o.concat(o.slice().reverse().filter((p) => p[0] > 1e-6).map(([a, b]) => [-a, b]));
    // ---- rear lamps: ring, dark cup, brake light in the middle
    const n = [32, 24, 8][lod], less = [32, 12, 8][lod]; // round where a light edge is seen, simpler in the dark
    for (const x of [0.4, 0.537, 0.674]) for (const y of [0.838, 0.697]) {
      const o = [x, y, 2.352], ring = lod ? [[0.0625, 0.038], [0.0555, 0.054], [0.0472, 0.038]] : [[0.0615, 0.034], [0.0605, 0.046], [0.0555, 0.0525], [0.05, 0.047], [0.0485, 0.034]]; // in front of its cup, so that it is a whole ring from the side too
      if (lod < 2) M.lathe(lod ? [[0.0675, 0], [0.0655, 0.038]] : [[0.066, 0], [0.066, 0.038], [0.0645, 0.042], [0.062, 0.038], [0.0615, 0.02]], o, [0, 0, 1], less, TRIM);
      M.lathe(ring, o, [0, 0, 1], n, TAIL, { soft: -1 }); // one normal at every corner: the game makes far lamps thicker along it, and split corners would open
      if (lod) M.lathe([[0.0495, 0.037], [0.034, 0.008], [0, 0.015]], o, [0, 0, 1], less, TRIM);
      else M.lathe([[0.0485, 0.034], [0.04, 0.01], [0.027, 0.006]], o, [0, 0, 1], n, TRIM), M.lathe([[0.027, 0.006], [0.022, 0.014], [0, 0.018]], o, [0, 0, 1], n, TRIM);
    }
    // honeycomb plate between them, frame bars
    C.plate(full([[0, 0.89], [0.275, 0.89], [0.275, 0.645], [0, 0.645]]), at(2.37), -0.02, 0.012, 0.003, TRIM);
    if (lod < 2) C.grille([[-0.262, 0.88], [-0.262, 0.655], [0.262, 0.655], [0.262, 0.88]], (u, v) => [u, v, 2.3826], 0.026);
    // ---- pipes: a ring of light metal, inside a tube that glows when it is hot, dark behind
    for (const x of [0.507, 0.692]) {
      const o = [x, 0.41, 2.28];
      M.lathe([[0.075, -0.05], [0.075, 0.145]], o, [0, 0, 1], less, TRIM);
      M.lathe(lod ? [[0.0765, 0.14], [0.0765, 0.182], [0.0635, 0.184]] : [[0.075, 0.14], [0.0768, 0.146], [0.0768, 0.178], [0.0745, 0.186], [0.068, 0.186], [0.0645, 0.18]], o, [0, 0, 1], n, METAL);
      M.lathe(lod ? [[0.0635, 0.184], [0.063, 0.1]] : [[0.0645, 0.18], [0.0635, 0.15], [0.063, 0.1]], o, [0, 0, 1], n, PIPE);
      M.lathe([[lod === 1 ? 0.0665 : 0.063, 0.105], [0, 0.03]], o, [0, 0, 1], less, UNDER);
    }
    M.tone(METAL, 205);
    // ---- below the bumper: a dark pocket all across that comes back to the rear at the bottom and ends in one straight edge; without it the road shows
    // between the fins, and from the camera above the car the lower edge looks torn
    const pocket = (xs, back) => M.skin(back.concat([[2.332, 0.09], [2.328, 0.082], [1.9, 0.1]]).map(([z, y]) => xs.map((x) => [min(x, y < 0.115 ? 0.79 : 0.835), y, z])), DULL, { closed: false, soft: 0.8 });
    pocket(lod === 2 ? [0, 0.42] : [0, 0.12, 0.16, 0.27, 0.42], lod === 2 ? [[2.47, 0.455], [2.25, 0.38], [2.26, 0.15]] : [[2.47, 0.455], [2.32, 0.448], [2.26, 0.41], [2.245, 0.33], [2.255, 0.23], [2.293, 0.13]]);
    pocket(lod === 2 ? [0.4, 0.835] : [0.4, 0.58, 0.62, 0.835], [[2.45, 0.276], [2.35, 0.262], [2.326, 0.2]]);
    // fins that stand on this edge, thick and with rounded feet; the outer ones of the tunnel are the legs of its frame
    const from = M.t.length / 3, fin = (x, x2, y1, z1, t) => {
      const q = (k) => [mix(2.373, z1, k), mix(0.114, y1, k)], o = [[2.2, y1 + 0.01], [2.2, 0.12], [2.26, 0.086], [2.338, 0.076], ...(lod === 2 ? [] : [[2.358, 0.086]]), [2.373, 0.114], ...(lod === 2 ? [] : [[q(0.5)[0] + 0.012, q(0.5)[1]]]), [z1, y1], [z1 - 0.1, y1 + 0.01]];
      M.plate(o, (u, v, w) => [mix(x2, x, (v - 0.067) / (y1 - 0.067)) + w, v, u], -t, t, 0.0045, METAL);
    };
    fin(0.126, 0.132, 0.452, 2.485, 0.0125);
    fin(0.322, 0.405, 0.46, 2.505, 0.0145);
    fin(0.6, 0.6, 0.276, 2.45, 0.0115);
    C.plate(full([[0, 0.48], [0.318, 0.48], [0.345, 0.455], [0.326, 0.432], [0.3, 0.452], [0, 0.452]]), at(2.49), -0.12, 0.02, 0.005, (i) => (i === 2 ? METAL : TRIM));
    M.plate([[0.385, 0.294], [0.858, 0.294], [0.855, 0.274], [0.392, 0.274]], at(2.45), -0.12, 0.03, 0.005, (i) => (i === 2 ? METAL : TRIM));
    const satin = (x) => (abs(x) > 0.85 ? 30 : 74); // dark grey, lighter on the narrow edges
    M.tone(METAL, satin, from); C.tone(METAL, satin);
    // ---- front: light bars, grille, fins
    for (const [y, a, b] of [[0.728, 0.575, 0.832], [0.665, 0.57, 0.834], [0.602, 0.565, 0.832]]) M.sweep([[a, y], [(a + b) / 2, y], [b, y]].map(([x, v]) => [x, v, nose(x) + 0.045]), circle(0.0115, [8, 5, 4][lod]), HEAD, { up: [0, 1, 0] });
    for (const x of [0.17, 0.455]) M.plate([[-2.44, 0.41], [-2.47, 0.16], [-2.3, 0.14], [-2.1, 0.41]], (u, v, w) => [x + w, v, u], -0.013, 0.013, 0.004, TRIM);
    // ---- louvres over the rear window
    for (let i = 0; i < 5; i++) {
      const z0 = 1.25 + i * 0.13, y0 = 1.492 - (z0 - 1.15) / 2.057, h = 0.555 + (z0 - 1.25) * 0.16, z1 = z0 + 0.15, y1 = 1.492 - (z1 - 1.15) / 2.057 + 0.058;
      C.skin([-h, -h + 0.05, 0, h - 0.05, h].map((x, k) => { const e = k === 0 || k === 4 ? 0.035 : 0, b = -0.012 * (x / 0.7) ** 2; return [[x, y0 + 0.02 + b, z0], [x, y1 + b - e * 0.3, z1 - e], [x, y1 - 0.012 + b - e * 0.3, z1 - e - 0.004], [x, y0 + 0.006 + b, z0]]; }), TRIM, { soft: 0.8, flip: true });
    }
    for (const x of [0.2, 0.52]) M.plate([[1.24, 1.455], [1.38, 1.4], [1.88, 1.16], [1.87, 1.135]], (u, v, w) => [x + (u - 1.24) * (x > 0.5 ? 0.15 : 0) + w, v, u], -0.01, 0.01, 0.003, TRIM);
    // ---- fender vent: slats
    for (let i = 0; i < 4; i++) { const y = 0.7 - i * 0.087, z = -0.79 + (0.7 - y) * 0.31; M.skin([z - 0.11, z + 0.11].map((q) => [[0.93, y + 0.03, q], [1.006, y - 0.004, q], [1.003, y - 0.016, q], [0.93, y + 0.012, q]]), TRIM, { soft: 0.8, flip: true }); }
    // wipers
    if (lod < 2) for (const [x0, x1, y1] of [[-0.62, -0.06, 1.15], [0.04, 0.6, 1.15]]) {
      const p = [0, 0.25, 0.5, 0.75, 1].map((t) => { const x = mix(x0, x1, t), y = mix(1.105, y1, t); return [x, y, screen(x, y) - 0.03]; });
      C.sweep(p, [[-0.006, -0.006], [0.006, -0.006], [0.004, 0.008], [-0.004, 0.008]], TRIM, { up: [0, 0, -1] });
      C.sweep([[x0 - 0.02, 1.075, screen(x0, 1.08) - 0.03], K.add(p[1], [0, 0, -0.012]), K.add(p[2], [0, 0, -0.012])], circle(0.007, 5), TRIM, { up: [0, 0, -1] });
    }
    // door handle
    M.plate(soften([[0.49, 0.918], [0.735, 0.918], [0.735, 0.958], [0.49, 0.958]], 0.018, few), (u, v, w) => [1.07 + w, v, u], -0.01, 0.022, 0.006, PAINT);
    // liner beside the wheels, so that nothing shines through under the sills
    for (const w of [WB, -WB]) M.plate([[w - 0.52, 0.1], [w + 0.52, 0.1], [w + 0.52, 0.5], [w - 0.52, 0.5]], (u, v, t) => [0.64 + t, v, u], -0.004, 0.004, 0, UNDER);
    // ---- cabin
    if (lod < 2) {
      M.plate(soften([[0.2, 0.52], [0.72, 0.56], [0.95, 1.17], [0.86, 1.21], [0.6, 0.72], [0.18, 0.66]], 0.05, 2), (u, v, w) => [0.38 + w, v, u - 0.08], -0.22, 0.22, 0.03, TRIM);
      C.plate(soften([[-0.9, 0.6], [-0.45, 0.6], [-0.4, 0.95], [-0.55, 1.03], [-0.75, 1.02]], 0.04, 2), (u, v, w) => [w, v, u], -0.78, 0.78, 0.01, TRIM);
      C.plate(soften([[-0.5, 0.5], [1.0, 0.5], [1.0, 0.78], [-0.5, 0.75]], 0.05, 2), (u, v, w) => [w, v, u], -0.09, 0.09, 0.01, TRIM);
    }
    const out = [{ name: "body", mesh: M.both().merge(C) }];
    if (lod < 2) {
      const S = new Mesh(), r = circle(0.14, [14, 8][lod]).map(([a, b]) => [-0.38 + a, 0.97 + b * 0.95, -0.32 - b * 0.3]);
      S.sweep(r, circle(0.014, 5), TRIM, { closed: true, up: [0, 0.3, 0.95] });
      out.push({ name: "body", mesh: S });
    }
    return out;
  },
  wheels: [[-0.955, R, -WB, R, 0.4, true], [0.955, R, -WB, R, 0.4, true], [-0.96, R, WB, R, 0.46, false], [0.96, R, WB, R, 0.46, false]],
  points: {
    lamps: { tail: [0.674, 0.537, 0.4, -0.4, -0.537, -0.674].flatMap((x) => [[x, 0.838, 2.41], [x, 0.697, 2.41]]), brake: [[-0.537, 0.77, 2.41], [0.537, 0.77, 2.41]], head: [[-0.7, 0.665, -2.42], [0.7, 0.665, -2.42]] },
    flame: [[-0.692, 0.41, 2.47, 0.14], [-0.507, 0.41, 2.47, 0.14], [0.507, 0.41, 2.47, 0.14], [0.692, 0.41, 2.47, 0.14]],
    wing: { y: 1.11, z: 2.1, half: 1.05, foot: 0.45 },
  },
};
