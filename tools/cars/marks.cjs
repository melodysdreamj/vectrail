"use strict";
// Fine things on the skin that are no geometry of their own: shut lines, honeycomb, folds, bolts. bake.cjs draws them into the relief picture.
// Every mark gives [height over the skin, light that comes in]; lengths in units of the shapes. A shape collects its own in marks(x, y, z, material, nx, ny, nz).
const { smoothLine } = require("./kit.cjs");
const { abs, min, max, sqrt, hypot, round, cos, PI } = Math;
const step = (a, b, v) => { const t = min(1, max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

// A line drawn on the skin as it is seen from one side. view: "side" [z, y], "top" [z, x], "back" [x, y].
// Returns f(x, y, z, nx, ny, nz) -> distance along the skin; f.s: less than 0 on the left of the line, f.t: 0 at its start .. 1 at its end
const AXES = { side: [2, 1], top: [2, 0], back: [0, 1] };
function line(view, pts, { smooth = 6, closed = false } = {}) {
  const [a, b] = AXES[view], L = smooth ? smoothLine(pts, smooth, closed) : pts.slice();
  if (closed) L.push(L[0]);
  const n = L.length - 1, X = Float64Array.from(L, (p) => p[0]), Y = Float64Array.from(L, (p) => p[1]);
  const lo = [min(...X) - 0.05, min(...Y) - 0.05], hi = [max(...X) + 0.05, max(...Y) + 0.05], p = [0, 0, 0], N = [0, 0, 0];
  const f = (x, y, z, nx, ny, nz) => {
    p[0] = x; p[1] = y; p[2] = z; N[0] = nx; N[1] = ny; N[2] = nz;
    const u = p[a], v = p[b];
    if (u < lo[0] || v < lo[1] || u > hi[0] || v > hi[1]) return 1;
    let best = 1e9, gx = 0, gy = 0, side = 1, at = 0;
    for (let i = 0; i < n; i++) {
      const ex = X[i + 1] - X[i], ey = Y[i + 1] - Y[i], wx = u - X[i], wy = v - Y[i], t = min(1, max(0, (wx * ex + wy * ey) / (ex * ex + ey * ey))), dx = wx - ex * t, dy = wy - ey * t, q = dx * dx + dy * dy;
      if (q < best) (best = q), (gx = dx), (gy = dy), (side = ex * wy - ey * wx), (at = i + t);
    }
    const d = sqrt(best);
    f.s = side; f.t = at / n;
    if (d < 1e-9) return 0;
    // what looks near from this side can be further away on a slanting skin
    const k = (gx * N[a] + gy * N[b]) / d;
    return d / max(0.3, sqrt(max(0, 1 - k * k)));
  };
  return f;
}
const o = [0, 1];
// joint between two sheets of metal: rounded rims and a dark gap
function gap(d, w = 0.0028, deep = 0.005) {
  if (d > w + 0.006) return null;
  const q = 1 - step(w * 0.55, w + 0.0032, d);
  o[0] = -deep * q;
  o[1] = 1 - 0.93 * (1 - step(w * 0.5, w + 0.0012, d));
  return o;
}
// honeycomb: walls of a wire mesh with dark holes. u, v in the plane, cell: distance from hole to hole
function comb(u, v, cell = 0.028, wall = 0.17, deep = 0.35) {
  const x = u / cell, y = v / cell / 0.8660254, r = round(y);
  // the three rows round the place hold the nearest hole
  let best = 1e9, bx = 0, by = 0;
  for (let j = r - 1; j <= r + 1; j++) { const s = (j & 1) * 0.5, i = round(x - s) + s; for (let k = -1; k < 2; k++) { const dx = x - i - k, dy = (y - j) * 0.8660254, q = dx * dx + dy * dy; if (q < best) (best = q), (bx = dx), (by = dy); } }
  const e = max(abs(bx), abs(bx * 0.5 + by * 0.8660254), abs(bx * 0.5 - by * 0.8660254)), q = 1 - step(0.5 - wall * 1.25, 0.5 - wall * 0.35, e);
  o[0] = -deep * cell * q;
  // a little light still falls onto the lower wall of every hole
  o[1] = 1 - q * (0.93 - 0.16 * step(0.1, -0.4, by));
  return o;
}
// round head of a bolt
function bolt(du, dv, r = 0.011) {
  const d = hypot(du, dv);
  if (d > r * 1.6) return null;
  const a = Math.atan2(dv, du), hex = d * cos(((a + PI / 6) % (PI / 3) + PI / 3) % (PI / 3) - PI / 6), hole = 1 - step(r * 0.42, r * 0.55, hex);
  o[0] = 0.0035 * (1 - step(r * 0.8, r * 1.02, d)) - 0.004 * hole;
  o[1] = 1 - 0.8 * hole - 0.45 * step(r * 0.9, r * 1.05, d) * (1 - step(r * 1.1, r * 1.5, d));
  return o;
}
// a soft fold: the skin rises by h over the width w, seen along the line. s: signed distance
const fold = (s, w, h) => { o[0] = h * step(-w / 2, w / 2, s); o[1] = 1; return o; };
module.exports = { line, gap, comb, bolt, fold, step };
