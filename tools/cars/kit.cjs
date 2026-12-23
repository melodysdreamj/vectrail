"use strict";
// Small tools for modelling the cars: vectors, tense curves and skins, solids as signed distances, and hand made meshes.
// Lengths are those of the model sheets (a car is 2.40 wide); build.cjs scales to metres.
const { abs, min, max, sqrt, sin, cos, PI, hypot } = Math;

const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v),
  mix = (a, b, t) => a + (b - a) * t,
  step = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); },
  add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k],
  sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k],
  dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  len = (a) => hypot(a[0], a[1], a[2]),
  unit = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

// Rounds up to this radius are left away while it is above 0: the mesh is made of flat faces with hard edges between them, and the relief picture carries the rounds.
// So a light mesh and a fine one have the same directions, and one picture fits both (see solidOf in solid.cjs)
const hard = { on: 0 };

// ---- curves and skins ------------------------------------------------------
// One axis of a net: control places (rising) with one more at both ends, so that the curve starts and stops at the first and last one.
// at(v) finds the piece and the four weights of the cubic B-spline whose own place is v. Beyond the ends it runs on straight.
function axis(p) {
  const n = p.length, q = new Float64Array(n + 2);
  for (let i = 0; i < n; i++) q[i + 1] = p[i];
  q[0] = 2 * p[0] - p[1];
  q[n + 1] = 2 * p[n - 1] - p[n - 2];
  const knot = new Float64Array(n);
  for (let i = 0; i < n; i++) knot[i] = (q[i] + 4 * q[i + 1] + q[i + 2]) / 6;
  const w = new Float64Array(4), last = n - 2, o = { i: 0, w, n };
  o.at = (v) => {
    let i = 0;
    while (i < last && v > knot[i + 1]) i++;
    o.i = i;
    const a = q[i], b = q[i + 1], c = q[i + 2], d = q[i + 3];
    // place(t) = ((c3 t + c2) t + c1) t + c0
    const c0 = (a + 4 * b + c) / 6, c1 = (c - a) / 2, c2 = (a - 2 * b + c) / 2, c3 = (d - a + 3 * (b - c)) / 6;
    let t = (v - knot[i]) / (knot[i + 1] - knot[i]);
    if (t <= 0) {
      const k = (v - knot[i]) / c1;
      (w[0] = 1 / 6 - k / 2), (w[1] = 4 / 6), (w[2] = 1 / 6 + k / 2), (w[3] = 0);
      return o;
    }
    if (t >= 1) {
      const k = (v - knot[i + 1]) / (c1 + 2 * c2 + 3 * c3);
      (w[0] = 0), (w[1] = 1 / 6 - k / 2), (w[2] = 4 / 6), (w[3] = 1 / 6 + k / 2);
      return o;
    }
    for (let k = 0; k < 4; k++) t -= (((c3 * t + c2) * t + c1) * t + c0 - v) / ((3 * c3 * t + 2 * c2) * t + c1);
    const s = 1 - t;
    w[0] = (s * s * s) / 6;
    w[1] = (3 * t * t * t - 6 * t * t + 4) / 6;
    w[2] = (-3 * t * t * t + 3 * t * t + 3 * t + 1) / 6;
    w[3] = (t * t * t) / 6;
    return o;
  };
  return o;
}
// Control values so that the curve goes through the given ones
function through(v) {
  const n = v.length, a = Float64Array.from(v);
  for (let r = 0; r < 60; r++) for (let i = 1; i < n - 1; i++) a[i] = (6 * v[i] - a[i - 1] - a[i + 1]) / 4;
  return a;
}
// y(x) from [[x, y], ..]: a tense curve pulled by its points; exact: it goes through them
function curve(pts, exact = false) {
  const x = pts.map((p) => p[0]), y = pts.map((p) => p[1]), n = x.length;
  const X = axis(exact ? through(x) : x), v = exact ? through(y) : y, q = new Float64Array(n + 2);
  for (let i = 0; i < n; i++) q[i + 1] = v[i];
  q[0] = 2 * v[0] - v[1];
  q[n + 1] = 2 * v[n - 1] - v[n - 2];
  return (t) => { const o = X.at(t), i = o.i, w = o.w; return q[i] * w[0] + q[i + 1] * w[1] + q[i + 2] * w[2] + q[i + 3] * w[3]; };
}
// Straight pieces through the points with corners rounded over r on both sides: for bodies with flat faces
function bend(pts, r = 0.02) {
  const n = pts.length, X = Float64Array.from(pts, (p) => p[0]), Y = Float64Array.from(pts, (p) => p[1]), S = new Float64Array(n + 1), R = new Float64Array(n);
  for (let i = 0; i < n - 1; i++) S[i + 1] = (Y[i + 1] - Y[i]) / (X[i + 1] - X[i]);
  S[0] = S[1]; S[n] = S[n - 1];
  for (let i = 1; i < n - 1; i++) R[i] = min(pts[i][2] ?? r, (X[i] - X[i - 1]) / 2, (X[i + 1] - X[i]) / 2);
  return (v) => {
    let i = 0;
    while (i < n - 1 && v > X[i + 1]) i++;
    // between i and i + 1; the round of one of both may reach here
    const k = i < n - 1 && X[i + 1] - v < R[i + 1] ? i + 1 : i;
    if (R[k] > hard.on && abs(v - X[k]) < R[k]) { const t = v - X[k] + R[k]; return Y[k] + S[k] * (v - X[k]) + ((S[k + 1] - S[k]) * t * t) / (4 * R[k]); }
    return Y[k] + S[v < X[k] ? k : k + 1] * (v - X[k]);
  };
}
// value(u, v) from a table: rows[i][j] belongs to us[i], vs[j]
function net(us, vs, rows) {
  const U = axis(us), V = axis(vs), n = us.length, m = vs.length, M = m + 2, q = new Float64Array((n + 2) * M);
  for (let i = 0; i < n; i++) {
    const r = rows[i];
    if (r.length !== m) throw new Error("row " + i + " has " + r.length + " values, not " + m);
    for (let j = 0; j < m; j++) q[(i + 1) * M + j + 1] = r[j];
  }
  for (let i = 1; i <= n; i++) (q[i * M] = 2 * q[i * M + 1] - q[i * M + 2]), (q[i * M + m + 1] = 2 * q[i * M + m] - q[i * M + m - 1]);
  for (let j = 0; j < M; j++) (q[j] = 2 * q[M + j] - q[2 * M + j]), (q[(n + 1) * M + j] = 2 * q[n * M + j] - q[(n - 1) * M + j]);
  return (u, v) => {
    const a = U.at(u), b = V.at(v), w = a.w, z = b.w;
    let s = 0;
    for (let i = 0, k = a.i * M + b.i; i < 4; i++, k += M) s += w[i] * (q[k] * z[0] + q[k + 1] * z[1] + q[k + 2] * z[2] + q[k + 3] * z[3]);
    return s;
  };
}

// ---- solids ----------------------------------------------------------------
// less than 0 is inside. k is about the width over which two surfaces flow into each other, without a jump in curvature
const smin = (a, b, k) => { if (k <= hard.on) return min(a, b); const h = max(k - abs(a - b), 0) / k; return min(a, b) - h * h * h * k * (1 / 6); },
  smax = (a, b, k) => { if (k <= hard.on) return max(a, b); const h = max(k - abs(a - b), 0) / k; return max(a, b) + h * h * h * k * (1 / 6); },
  // a small rise from 0 at a to 1 at b: round at both ends, or straight
  rise = (a, b, v) => (hard.on ? clamp((v - a) / (b - a)) : step(a, b, v)),
  // corner with a true round of radius r
  rmax = (a, b, r) => { if (r <= hard.on) r = 0; const u = max(r + a, 0), v = max(r + b, 0); return min(-r, max(a, b)) + sqrt(u * u + v * v); },
  rmin = (a, b, r) => -rmax(-a, -b, r),
  // corner cut off at 45 degrees
  cmax = (a, b, r) => max(max(a, b), (a + b + r) * Math.SQRT1_2);
const box = (x, y, z, a, b, c, r = 0) => {
  const u = abs(x) - a + r, v = abs(y) - b + r, w = abs(z) - c + r;
  return hypot(max(u, 0), max(v, 0), max(w, 0)) + min(max(u, v, w), 0) - r;
};
// distance to a polygon in the plane, less than 0 inside. pts [[x, y], ..]
function poly(pts) {
  const n = pts.length, P = Float64Array.from(pts.flat());
  return (x, y) => {
    let d = 1e9, s = 1;
    for (let i = 0, j = n - 1; i < n; j = i++) {
      const ax = P[i * 2], ay = P[i * 2 + 1], ex = P[j * 2] - ax, ey = P[j * 2 + 1] - ay, wx = x - ax, wy = y - ay, t = clamp((wx * ex + wy * ey) / (ex * ex + ey * ey)), bx = wx - ex * t, by = wy - ey * t, q = bx * bx + by * by;
      if (q < d) d = q;
      const a = y >= ay, b = y < P[j * 2 + 1], c = ex * wy > ey * wx;
      if ((a && b && c) || (!a && !b && !c)) s = -s;
    }
    return s * sqrt(d);
  };
}
// distance to an open line in the plane
function line(pts) {
  const n = pts.length, P = Float64Array.from(pts.flat());
  return (x, y) => {
    let d = 1e9;
    for (let i = 0; i < n - 1; i++) {
      const ax = P[i * 2], ay = P[i * 2 + 1], ex = P[i * 2 + 2] - ax, ey = P[i * 2 + 3] - ay, wx = x - ax, wy = y - ay, t = clamp((wx * ex + wy * ey) / (ex * ex + ey * ey)), bx = wx - ex * t, by = wy - ey * t, q = bx * bx + by * by;
      if (q < d) d = q;
    }
    return sqrt(d);
  };
}
// Points of a smooth line through the given ones (any dimension), n steps for each piece. closed joins the ends
function smoothLine(pts, n = 8, closed = false) {
  const N = pts.length, dim = pts[0].length, at = (i) => (closed ? pts[(i + N) % N] : i < 0 ? pts[0].map((v, k) => 2 * v - pts[1][k]) : i >= N ? pts[N - 1].map((v, k) => 2 * v - pts[N - 2][k]) : pts[i]), out = [];
  for (let i = 0; i < (closed ? N : N - 1); i++) {
    const a = at(i - 1), b = at(i), c = at(i + 1), d = at(i + 2), g = (p, q) => sqrt(max(1e-6, hypot(...p.map((v, k) => v - q[k])))), t0 = 0, t1 = g(a, b), t2 = t1 + g(b, c), t3 = t2 + g(c, d);
    for (let s = 0; s < n; s++) {
      const t = t1 + ((t2 - t1) * s) / n;
      out.push(Array.from({ length: dim }, (_, k) => {
        const l = (p, q, u, v) => (p * (v - t) + q * (t - u)) / (v - u), A1 = l(a[k], b[k], t0, t1), A2 = l(b[k], c[k], t1, t2), A3 = l(c[k], d[k], t2, t3), B1 = l(A1, A2, t0, t2), B2 = l(A2, A3, t1, t3);
        return l(B1, B2, t1, t2);
      }));
    }
  }
  if (!closed) out.push(pts[N - 1].slice());
  return out;
}
// Polygon with rounded corners; r one number or one for each corner
function soften(pts, r, n = 5) {
  return pts.flatMap((p, i) => {
    const a = pts[(i + pts.length - 1) % pts.length], b = pts[(i + 1) % pts.length], R = Array.isArray(r) ? r[i] : r;
    if (!R) return [p.slice()];
    const to = (q) => { const l = hypot(q[0] - p[0], q[1] - p[1]), k = min(0.49, R / l); return [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k]; }, u = to(a), v = to(b);
    return Array.from({ length: n + 1 }, (_, k) => { const t = k / n; return [0, 1].map((d) => u[d] * (1 - t) ** 2 + 2 * p[d] * t * (1 - t) + v[d] * t * t); });
  });
}
// Outline moved inwards by d (counter-clockwise ones)
function shrink(o, d) {
  const N = o.length;
  return o.map((p, i) => {
    const a = o[(i + N - 1) % N], b = o[(i + 1) % N], u = [p[0] - a[0], p[1] - a[1]], v = [b[0] - p[0], b[1] - p[1]], lu = hypot(...u) || 1, lv = hypot(...v) || 1, n1 = [-u[1] / lu, u[0] / lu], n2 = [-v[1] / lv, v[0] / lv], s = [n1[0] + n2[0], n1[1] + n2[1]], k = 1 / max(0.35, 1 + n1[0] * n2[0] + n1[1] * n2[1]);
    return [p[0] + s[0] * d * k, p[1] + s[1] * d * k];
  });
}

// Triangles for a flat outline of any form (counter-clockwise, [[x, y], ..]) with holes (clockwise): returns the ring with the ways to the holes in it, as numbers
// into outline.concat(...holes), and the triangles
function fill(outline, holes = []) {
  const P = outline.concat(...holes), near = (a, b) => abs(a[0] - b[0]) + abs(a[1] - b[1]) < 1e-9, turn = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  let ring = outline.map((_, i) => i), at = outline.length;
  const rest = holes.map((h) => { const l = h.map((_, i) => at + i); at += h.length; return l; }), cross2 = (a, b, c, d) => !near(a, c) && !near(a, d) && !near(b, c) && !near(b, d) && turn(a, b, c) * turn(a, b, d) < 0 && turn(c, d, a) * turn(c, d, b) < 0;
  while (rest.length) {
    let best = null, d = 1e9;
    rest.forEach((h, k) => ring.forEach((o, i) => h.forEach((q, j) => {
      const l = hypot(P[o][0] - P[q][0], P[o][1] - P[q][1]);
      if (l >= d) return;
      const free = (r) => r.every((a, n) => !cross2(P[o], P[q], P[a], P[r[(n + 1) % r.length]]));
      if (free(ring) && rest.every(free)) (d = l), (best = [k, i, j]);
    })));
    if (!best) throw new Error("no way to a hole");
    const [k, i, j] = best, h = rest.splice(k, 1)[0];
    ring = ring.slice(0, i + 1).concat(h.slice(j), h.slice(0, j + 1), ring.slice(i));
  }
  const left = ring.slice(), tri = [];
  while (left.length > 2) {
    let best = -1, score = -9;
    for (let k = 0; k < left.length; k++) {
      const L = left.length, a = P[left[(k + L - 1) % L]], b = P[left[k]], c = P[left[(k + 1) % L]];
      if (turn(a, b, c) <= 1e-12) continue;
      if (left.some((o) => { const q = P[o]; return !near(q, a) && !near(q, b) && !near(q, c) && turn(a, b, q) > -1e-12 && turn(b, c, q) > -1e-12 && turn(c, a, q) > -1e-12; })) continue;
      // short cuts first: long edges make needles
      const q = -hypot(c[0] - a[0], c[1] - a[1]);
      if (q > score) (score = q), (best = k);
    }
    if (best < 0) break;
    const L = left.length;
    tri.push([left[(best + L - 1) % L], left[best], left[(best + 1) % L]]);
    left.splice(best, 1);
  }
  return { points: P, tri };
}

// ---- meshes by hand --------------------------------------------------------
// Triangles with a normal at every corner, counter-clockwise seen from outside
// Piece of the relief picture that holds honeycomb for all grilles (see bake.cjs): place, size and distance of the holes in points; size of the whole picture
const PATCH = { x: 40, y: 8, w: 496, h: 240, cell: 16, wide: 2048, high: 1536 };
const EXTRA = { tan: [4, [1, 0, 0, 1]], shade: [1, 1], tint: [1, 255], along: [1, 0] };
class Mesh {
  constructor() { this.p = []; this.n = []; this.uv = []; this.t = []; this.m = []; }
  get count() { return this.t.length / 3; }
  vert(p, n, uv = [0, 0]) { this.p.push(p[0], p[1], p[2]); this.n.push(n[0], n[1], n[2]); this.uv.push(uv[0], uv[1]); return this.p.length / 3 - 1; }
  tri(a, b, c, m) { this.t.push(a, b, c); this.m.push(m); }
  // flat polygon (convex) with its own normal
  flat(pts, m, uvs = null) {
    let n = [0, 0, 0];
    for (let i = 0; i < pts.length; i++) n = add(n, cross(sub(pts[i], pts[0]), sub(pts[(i + 1) % pts.length], pts[0])));
    n = unit(n);
    const id = pts.map((p, i) => this.vert(p, n, uvs ? uvs[i] : [0, 0]));
    for (let i = 1; i < id.length - 1; i++) this.tri(id[0], id[i], id[i + 1], m);
    return this;
  }
  // Flat grille with honeycomb from the relief picture; at(u, v) gives the place in space, cell: distance from hole to hole
  grille(pts, at, cell = 0.028, m = 2) {
    const u0 = min(...pts.map((p) => p[0])), v1 = max(...pts.map((p) => p[1])), k = PATCH.cell / cell, a = at(0, 0), T = unit(sub(at(1, 0), a)), U = unit(sub(at(0, 1), a)), b = this.p.length / 3, P = pts.map(([u, v]) => at(u, v));
    this.flat(P, m, pts.map(([u, v]) => [(PATCH.x + min(PATCH.w, (u - u0) * k)) / PATCH.wide, (PATCH.y + min(PATCH.h, (v1 - v) * k)) / PATCH.high]));
    const n = this.n.slice(b * 3, b * 3 + 3), w = dot(cross(n, T), U) < 0 ? 1 : -1; // the picture runs down
    this.set("shade", 1, b);
    if (!this.tan) this.tan = Array.from({ length: b * 4 }, (_, i) => (i % 4 === 0 || i % 4 === 3 ? 1 : 0));
    while (this.tan.length < (this.p.length / 3) * 4) this.tan.push(...T, w);
    return this;
  }
  // Rings of the same number of points joined to a skin. soft: cosine above which neighbours share a normal
  skin(rings, m, { closed = true, lids = [true, true], soft = 0.6, loop = false, flip = false } = {}) {
    const R = rings.length, N = rings[0].length, quads = [], near = new Map(), key = (i, j) => i * N + j;
    for (let i = 0; i < (loop ? R : R - 1); i++)
      for (let j = 0; j < (closed ? N : N - 1); j++) {
        const i2 = (i + 1) % R, j2 = (j + 1) % N, a = rings[i][j], b = rings[i2][j], c = rings[i2][j2], d = rings[i][j2];
        let n = cross(sub(c, a), sub(d, b));
        if (flip) n = mul(n, -1);
        const k = quads.push([i, j, i2, j2, unit(n), len(n)]) - 1;
        for (const id of [key(i, j), key(i2, j), key(i2, j2), key(i, j2)]) { if (!near.has(id)) near.set(id, []); near.get(id).push(k); }
      }
    const cache = new Map();
    const corner = (i, j, k) => {
      const id = key(i, j);
      let n = [0, 0, 0];
      for (const o of near.get(id)) if (dot(quads[o][4], quads[k][4]) >= soft) n = add(n, quads[o][4], max(1e-9, quads[o][5]));
      n = unit(n);
      const s = id + ":" + n.map((v) => v.toFixed(2)).join();
      if (!cache.has(s)) cache.set(s, this.vert(rings[i][j], n));
      return cache.get(s);
    };
    const mat = typeof m === "function" ? m : () => m, same = (u, v) => len(sub(u, v)) < 1e-9;
    quads.forEach(([i, j, i2, j2, , area], k) => {
      if (area < 1e-13) return;
      const a = corner(i, j, k), b = corner(i2, j, k), c = corner(i2, j2, k), d = corner(i, j2, k), q = mat(i, j), A = rings[i][j], B = rings[i2][j], C = rings[i2][j2], D = rings[i][j2];
      const put = (u, v, w) => (flip ? this.tri(u, w, v, q) : this.tri(u, v, w, q));
      if (!same(A, B) && !same(B, C)) put(a, b, c);
      if (!same(C, D) && !same(D, A)) put(a, c, d);
    });
    if (closed && !loop) {
      if (lids[0]) this.lid(flip ? rings[0].slice().reverse() : rings[0], mat(0, 0));
      if (lids[1]) this.lid(flip ? rings[R - 1] : rings[R - 1].slice().reverse(), mat(R - 2, 0));
    }
    return this;
  }
  // Closed plane outline of any form, cut into triangles (ears)
  lid(ring, m) {
    const N = ring.length;
    let n = [0, 0, 0];
    for (let i = 0; i < N; i++) n = add(n, cross(sub(ring[i], ring[0]), sub(ring[(i + 1) % N], ring[0])));
    if (len(n) < 1e-14) return this;
    n = unit(n);
    const id = ring.map((p) => this.vert(p, n)), left = id.map((_, i) => i), side = (a, b, q) => dot(cross(sub(ring[b], ring[a]), sub(q, ring[a])), n);
    while (left.length > 3) {
      let best = -1, score = -2;
      for (let k = 0; k < left.length; k++) {
        const L = left.length, a = left[(k + L - 1) % L], b = left[k], c = left[(k + 1) % L];
        if (side(a, b, ring[c]) < -1e-14) continue;
        let clear = true;
        for (const o of left) if (o !== a && o !== b && o !== c && side(a, b, ring[o]) > -1e-13 && side(b, c, ring[o]) > -1e-13 && side(c, a, ring[o]) > -1e-13) { clear = false; break; }
        if (!clear) continue;
        const g = unit(sub(ring[c], ring[a])), q = min(dot(unit(sub(ring[b], ring[a])), g), dot(unit(sub(ring[c], ring[b])), g)) * -1;
        if (q > score) (score = q), (best = k);
      }
      if (best < 0) break;
      const L = left.length;
      this.tri(id[left[(best + L - 1) % L]], id[left[best]], id[left[(best + 1) % L]], m);
      left.splice(best, 1);
    }
    if (left.length === 3) this.tri(id[left[0]], id[left[1]], id[left[2]], m);
    return this;
  }
  // Outline in a plane pushed along an axis, with bevelled rims. at(u, v, w) gives the place in space
  plate(outline, at, w0, w1, bevel, m) {
    let area = 0;
    for (let i = 0; i < outline.length; i++) { const a = outline[i], b = outline[(i + 1) % outline.length]; area += a[0] * b[1] - a[1] * b[0]; }
    const O = area > 0 ? outline : outline.slice().reverse(), inset = shrink(O, bevel);
    const rings = [[inset, w0], [O, w0 + bevel], [O, w1 - bevel], [inset, w1]].map(([o, w]) => o.map(([u, v]) => at(u, v, w)));
    const a = at(0, 0, 0), h = dot(cross(sub(at(1, 0, 0), a), sub(at(0, 1, 0), a)), sub(at(0, 0, 1), a)) > 0;
    return this.skin(rings, m, { flip: h, soft: 0.8 });
  }
  // Pipe along a line of points with a cross-section [[across, up], ..] (counter-clockwise); size(t, i) scales it
  sweep(path, section, m, { up = [0, 1, 0], size = () => 1, closed = false, lids = [true, true], soft = 0.6 } = {}) {
    const N = path.length, rings = path.map((p, i) => {
      const a = closed ? path[(i + N - 1) % N] : path[max(0, i - 1)], b = closed ? path[(i + 1) % N] : path[min(N - 1, i + 1)], d = unit(sub(b, a)), U = typeof up === "function" ? up(i / (N - 1), i) : up, s = unit(cross(U, d)), u = cross(d, s), k = size(i / (N - 1), i), kk = Array.isArray(k) ? k : [k, k];
      const e = closed || (i && i < N - 1) ? 1 / max(0.5, sqrt(max(0, (1 + dot(unit(sub(p, a)), unit(sub(b, p)))) / 2))) : 1; // keeps its width in bends
      return section.map(([x, y]) => add(add(p, s, x * kk[0] * e), u, y * kk[1]));
    });
    return this.skin(rings, m, { loop: closed, lids, soft, flip: true });
  }
  // profile [[radius, along], ..] turned round an axis through o along d
  lathe(profile, o, d, steps, m, { soft = 0.75, from = 0, to = 2 * PI, flip = false } = {}) {
    d = unit(d);
    const u = unit(abs(d[1]) < 0.9 ? cross(d, [0, 1, 0]) : cross(d, [1, 0, 0])), v = cross(d, u), full = to - from > 6.283;
    const rings = Array.from({ length: full ? steps : steps + 1 }, (_, i) => { const a = from + ((to - from) * i) / steps, c = cos(a), s = sin(a); return profile.map(([r, h]) => add(add(add(o, d, h), u, r * c), v, r * s)); });
    return this.skin(rings, typeof m === "function" ? (i, j) => m(j, i) : m, { closed: false, loop: full, soft, flip });
  }
  // Further values of a corner: tan (4), shade 0..1, tint 0..255, along 0..1 (along a lamp; at a rim 1 for what is round about the axle)
  set(k, v, from = 0) { const n = this.p.length / 3, a = (this[k] = this[k] || new Array(n).fill(EXTRA[k][1])); for (let i = from; i < n; i++) a[i] = typeof v === "function" ? v(i) : v; return this; }
  // brightness (0..255) of the corners of one material, from a triangle on: how light the bare edges of dark parts are. v: number or function of the direction
  tone(m, v, from = 0) { this.full("tint", this.p.length / 3); this.m.forEach((k, t) => { if (k === m && t >= from) for (let i = 0; i < 3; i++) { const c = this.t[t * 3 + i]; this.tint[c] = typeof v === "function" ? v(this.n[c * 3], this.n[c * 3 + 1], this.n[c * 3 + 2]) : v; } }); return this; }
  // corners made after an extra was set have none yet: they get the usual value, or all that follow would slip
  full(k, n) { const [w, v] = EXTRA[k], a = (this[k] = Array.from(this[k] || [])); for (let i = a.length; i < n * w; i++) a[i] = w === 1 ? v : v[i % w]; for (let i = 0; i < a.length; i++) if (a[i] === undefined) a[i] = w === 1 ? v : v[i % w]; return a; }
  merge(o, f = null, fn = null, m = null) {
    const b = this.p.length / 3, c = o.p.length / 3;
    for (const k in EXTRA) {
      if (!this[k] && !o[k]) continue;
      const add = Mesh.prototype.full.call({ [k]: o[k] }, k, c), a = this.full(k, b);
      for (const q of add) a.push(q);
    }
    for (let i = 0; i < o.p.length; i += 3) {
      let p = [o.p[i], o.p[i + 1], o.p[i + 2]], n = [o.n[i], o.n[i + 1], o.n[i + 2]];
      if (f) p = f(p);
      if (fn) n = fn(n);
      this.p.push(p[0], p[1], p[2]);
      this.n.push(n[0], n[1], n[2]);
    }
    for (const v of o.uv) this.uv.push(v);
    for (const v of o.t) this.t.push(v + b);
    for (const v of o.m) this.m.push(m == null ? v : m);
    return this;
  }
  // the same on the other side of the car
  mirror() {
    const o = new Mesh();
    o.p = this.p.map((v, i) => (i % 3 ? v : -v));
    o.n = this.n.map((v, i) => (i % 3 ? v : -v));
    o.uv = this.uv.slice();
    o.m = this.m.slice();
    for (const k in EXTRA) if (this[k]) o[k] = Array.from(this[k], k === "tan" ? (v, i) => (i % 4 === 0 || i % 4 === 3 ? -v : v) : (v) => v);
    for (let i = 0; i < this.t.length; i += 3) o.t.push(this.t[i], this.t[i + 2], this.t[i + 1]);
    return o;
  }
  both() { return this.merge(this.mirror()); }
}
const circle = (r, n, a0 = 0) => Array.from({ length: n }, (_, i) => { const a = a0 + (i / n) * 2 * PI; return [r * cos(a), r * sin(a)]; });
module.exports = { hard, rise, clamp, mix, step, add, sub, mul, dot, cross, len, unit, axis, curve, bend, net, through, smin, smax, rmax, rmin, cmax, box, poly, line, smoothLine, soften, shrink, fill, circle, Mesh, PATCH };
