'use strict';
// Geometry and scenery placement for the WebGL renderer. Everything is stored
// in track space: s metres along the lap, x metres to the right, h metres up.
// The vertex shaders bend it along the centre line held in a float texture.
// `t` is a course; three worlds (courses[t].world) share their buildings.
const vtWorld = (() => {
  const STEP = 2,
    START = -240,
    LIFT = 6,
    SEA = -30,
    ROWS = 1024;
  const CURVE = [0.0049, 0.0049, 0.0061],
    HILL = [1.15, 1.25, 2];
  const TAU = Math.PI * 2;
  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  const smooth = (a, b, x) => {
    const k = clamp((x - a) / (b - a));
    return k * k * (3 - 2 * k);
  };
  const band = (s, a, b, soft = 24) => smooth(a, a + soft, s) * (1 - smooth(b - soft, b, s));
  function random(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const hex = (c, k = 1) =>
    [1, 3, 5].map((i) => Math.pow(parseInt(c.slice(i, i + 2), 16) / 255, 2.2) * k);

  // ---- centre line ---------------------------------------------------------
  const paths = [];
  function path(t) {
    if (paths[t]) return paths[t];
    const L = courses[t].len,
      wd = courses[t].world,
      n = Math.ceil((L * 3 + 1900 - START) / STEP);
    const X = new Float64Array(n),
      Y = new Float64Array(n),
      Z = new Float64Array(n),
      A = new Float64Array(n),
      B = new Float32Array(n);
    // Slightly smoothed bank angle: the raw curve has kinks between keys.
    for (let i = 0; i < n; i++) {
      const s = START + i * STEP;
      Y[i] = height(t, s) * HILL[wd];
      B[i] = (roll(t, s - 14) + roll(t, s) * 2 + roll(t, s + 14)) * 0.25 * (wd === 2 ? 0.92 : 1.15);
    }
    const o = Math.round(-START / STEP);
    const go = (from, to, d) => {
      for (let i = from; i !== to; i += d) {
        const s = START + i * STEP,
          a = A[i],
          w = turn(t, s + (d * STEP) / 2) * CURVE[wd] * STEP * d,
          m = a + w / 2;
        A[i + d] = a + w;
        X[i + d] = X[i] + Math.sin(m) * STEP * d;
        Z[i + d] = Z[i] + Math.cos(m) * STEP * d;
      }
    };
    go(o, n - 1, 1);
    go(o, 0, -1);
    const H = Math.ceil(n / ROWS) * 2,
      data = new Float32Array(ROWS * H * 4);
    for (let i = 0; i < n; i++) {
      const s = START + i * STEP,
        q = ((i >> 10) * 2 * ROWS + (i & 1023)) * 4,
        r = q + ROWS * 4;
      data.set([X[i], Y[i], Z[i], A[i]], q);
      data.set([B[i], wd === 1 ? fork(s, t) : 0, 0, turn(t, s)], r);
    }
    let lo = 1e9,
      hi = -1e9;
    for (let i = o; i < o + L / STEP; i++) {
      lo = Math.min(lo, A[i]);
      hi = Math.max(hi, A[i]);
    }
    return (paths[t] = { n, X, Y, Z, A, B, data, w: ROWS, h: H, mid: (lo + hi) / 2 });
  }
  function frame(t, s) {
    const p = path(t),
      q = clamp((s - START) / STEP, 0, p.n - 2),
      i = Math.floor(q),
      k = q - i,
      m = (a) => a[i] + (a[i + 1] - a[i]) * k;
    const a = m(p.A),
      b = m(p.B),
      ch = Math.cos(a),
      sh = Math.sin(a),
      cl = Math.cos(b),
      sl = Math.sin(b);
    return {
      c: [m(p.X), m(p.Y), m(p.Z)],
      f: [sh, 0, ch],
      r: [ch * cl, -sl, -sh * cl],
      u: [ch * sl, cl, -sh * sl],
      yaw: a,
      bank: b,
      split: courses[t].world === 1 ? fork(s, t) : 0,
    };
  }

  // ---- meshes --------------------------------------------------------------
  // position 3, normal 3, uv 2, colour 3, surface 1
  // surface: > 0 emissive strength, -1..0 gloss, -2..-5 hull atlas tile
  class Mesh {
    constructor() {
      this.v = [];
    }
    vert(p, n, uv, c, e) {
      this.v.push(p[0], p[1], p[2], n[0], n[1], n[2], uv[0], uv[1], c[0], c[1], c[2], e);
    }
    quad(a, b, c, d, col, e = 0, uv) {
      const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]],
        w = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
      let n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
      const l = Math.hypot(...n) || 1;
      n = n.map((v) => v / l);
      const lu = Math.hypot(...u),
        lw = Math.hypot(...w);
      uv = uv || [
        [0, 0],
        [lu, 0],
        [lu, lw],
        [0, lw],
      ];
      const P = [a, b, c, d];
      for (const i of [0, 1, 2, 0, 2, 3]) this.vert(P[i], n, uv[i], col, e);
      return this;
    }
    box(x, y, z, w, h, d, col, e = 0) {
      const a = x - w / 2,
        b = x + w / 2,
        c = y - h / 2,
        k = y + h / 2,
        f = z - d / 2,
        g = z + d / 2;
      this.quad([a, c, f], [a, k, f], [b, k, f], [b, c, f], col, e);
      this.quad([b, c, g], [b, k, g], [a, k, g], [a, c, g], col, e);
      this.quad([a, c, g], [a, k, g], [a, k, f], [a, c, f], col, e);
      this.quad([b, c, f], [b, k, f], [b, k, g], [b, c, g], col, e);
      this.quad([a, k, f], [a, k, g], [b, k, g], [b, k, f], col, e);
      this.quad([a, c, g], [a, c, f], [b, c, f], [b, c, g], col, e);
      return this;
    }
    // Tapered tube between two points
    tube(a, b, r0, r1, col, e = 0, n = 8, cap = true) {
      const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]],
        l = Math.hypot(...d) || 1,
        f = d.map((v) => v / l);
      let s = Math.abs(f[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
      let r = [f[1] * s[2] - f[2] * s[1], f[2] * s[0] - f[0] * s[2], f[0] * s[1] - f[1] * s[0]];
      const rl = Math.hypot(...r);
      r = r.map((v) => v / rl);
      s = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
      const at = (i) => {
        const g = (i / n) * TAU,
          c = Math.cos(g),
          q = Math.sin(g);
        return [0, 1, 2].map((k) => r[k] * c + s[k] * q);
      };
      for (let i = 0; i < n; i++) {
        const u = at(i),
          v = at(i + 1),
          p = (o, m, R) => [0, 1, 2].map((k) => o[k] + m[k] * R);
        const A = p(a, u, r0),
          B = p(b, u, r1),
          C = p(b, v, r1),
          E = p(a, v, r0),
          c0 = (i / n) * TAU * r0,
          c1 = ((i + 1) / n) * TAU * r0;
        const put = (q, m, x, y) => this.vert(q, m, [x, y], col, e);
        put(A, u, c0, 0);
        put(B, u, c0, l);
        put(C, v, c1, l);
        put(A, u, c0, 0);
        put(C, v, c1, l);
        put(E, v, c1, 0);
        if (cap) {
          const m = f.map((k) => -k);
          put(a, m, 0, 0);
          put(E, m, r0, 0);
          put(A, m, 0, r0);
          put(b, f, 0, 0);
          put(B, f, r1, 0);
          put(C, f, 0, r1);
        }
      }
      return this;
    }
    // Hoop round the z axis with a rectangular section, from angle a0 to a1
    hoop(R, w, d, a0, a1, n, col, e = 0, z = 0) {
      const p = (r, a, q) => [Math.cos(a) * r, Math.sin(a) * r, z + q];
      for (let i = 0; i < n; i++) {
        const a = a0 + ((a1 - a0) * i) / n,
          b = a0 + ((a1 - a0) * (i + 1)) / n,
          I = R - w / 2,
          O = R + w / 2,
          h = d / 2;
        this.quad(p(I, a, -h), p(O, a, -h), p(O, b, -h), p(I, b, -h), col, e);
        this.quad(p(I, b, h), p(O, b, h), p(O, a, h), p(I, a, h), col, e);
        this.quad(p(I, a, h), p(I, a, -h), p(I, b, -h), p(I, b, h), col, e);
        this.quad(p(O, a, -h), p(O, a, h), p(O, b, h), p(O, b, -h), col, e);
      }
      return this;
    }
    // Vertical plate with the outline of points [x, y], extruded along z
    plate(pts, z, d, col, e = 0) {
      const n = pts.length,
        f = z - d / 2,
        b = z + d / 2;
      for (let i = 1; i < n - 1; i++) {
        const t = [pts[0], pts[i], pts[i + 1]];
        for (const p of t) this.vert([p[0], p[1], f], [0, 0, -1], p, col, e);
        for (const p of t) this.vert([p[0], p[1], b], [0, 0, 1], p, col, e);
      }
      for (let i = 0; i < n; i++) {
        const p = pts[i],
          q = pts[(i + 1) % n];
        this.quad([p[0], p[1], f], [q[0], q[1], f], [q[0], q[1], b], [p[0], p[1], b], col, e);
      }
      return this;
    }
    data() {
      return new Float32Array(this.v);
    }
  }
  const mirror = (pts) => pts.map(([x, y]) => [-x, y]);

  // Radial height field used for islands. Returns the mesh and a height probe.
  function isle(seed, craggy) {
    const rnd = random(seed),
      lobes = Array.from({ length: 5 }, (_, i) => [rnd() * TAU, (0.2 / (i + 1)) * (0.5 + rnd())]);
    const rim = (a) => lobes.reduce((m, [p, k], i) => m + k * Math.sin(a * (i + 2) + p), 0.86);
    const px = rnd() * 9,
      pz = rnd() * 9;
    const bumps = (x, z) =>
      Math.sin(x * 3.1 + px) * Math.cos(z * 2.7 + pz) * 0.5 +
      Math.sin(x * 6.7 + pz * 2) * Math.sin(z * 7.3 + px) * 0.25;
    const high = (x, z) => {
      const r = Math.hypot(x, z),
        q = r / rim(Math.atan2(z, x)),
        top = 0.62 + 0.3 * bumps(x, z) + 0.22 * (1 - q),
        edge = Math.sin(Math.atan2(z, x) * 17 + px) * 0.018 + Math.sin(Math.atan2(z, x) * 31) * 0.01;
      const fall = 1 - smooth(0.74 + edge, 0.93 + edge * 2, q);
      const shelf = 0.13 * (1 - smooth(0.9, 1.06, q)) * craggy;
      return top * fall + shelf * (1 - fall) - 0.16 * smooth(0.95, 1.2, q);
    };
    const A = 60,
      radii = [0, 0.12, 0.25, 0.38, 0.5, 0.6, 0.68, 0.73, 0.77, 0.81, 0.85, 0.89, 0.93, 0.98, 1.06, 1.2];
    const m = new Mesh(),
      at = (i, j) => {
        const a = (j / A) * TAU,
          r = radii[i] * rim(a),
          x = Math.cos(a) * r,
          z = Math.sin(a) * r;
        return [x, high(x, z), z];
      };
    const nor = (p) => {
      const e = 0.012,
        n = [high(p[0] - e, p[2]) - high(p[0] + e, p[2]), 2 * e, high(p[0], p[2] - e) - high(p[0], p[2] + e)],
        l = Math.hypot(...n);
      return n.map((v) => v / l);
    };
    for (let i = 0; i < radii.length - 1; i++)
      for (let j = 0; j < A; j++) {
        const P = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)];
        for (const k of [0, 1, 2, 0, 2, 3])
          m.vert(P[k], nor(P[k]), [(j + (k > 1 ? 1 : 0)) / A, P[k][1]], [1, 1, 1], 0);
      }
    return { mesh: m, high, rim };
  }

  // ---- terrain beside the ocean road, shared with the shader --------------
  const land = (t, s, side) => {
    s = mod(s, courses[t].len);
    let r = 0;
    for (const [a, b, k, w] of layout(t).bands) if (k * side > 0) r = Math.max(r, band(s, a, b, w));
    return r;
  };
  const terrain = (t, s, x) => {
    const ax = Math.abs(x) - 8.4,
      side = Math.sign(x),
      l = land(t, s, side),
      w = 62 + 16 * Math.sin(s * 0.021 + side) + 8 * Math.sin(s * 0.057),
      q = ax / w;
    const n =
      0.5 +
      0.27 * Math.sin(s * 0.045 + Math.sin(x * 0.07) * 2) +
      0.23 * Math.sin(x * 0.11 + s * 0.024 + 1.7 * side);
    const hill = -0.55 + smooth(0.05, 0.5, q) * (3 + 17 * n);
    const cliff = smooth(0.8 + 0.05 * Math.sin(s * 0.21), 0.97, q);
    const y = hill * (1 - cliff) - 44 * cliff;
    return y * l + -44 * (1 - l) * (1 - 0);
  };
  // Open riverside stretches, always on the outside of a bend, so that the
  // skyline stands straight ahead. The shaders get the same bands.
  const river = (t, s, side) => {
    s = mod(s + 400, courses[t].len) - 400;
    let r = 0;
    for (const [a, b, k, w] of layout(t).bands) if (k * side > 0) r = Math.max(r, band(s, a, b, w));
    return r;
  };
  // Where the panorama is centred while driving through Seoul: [s, u]. The
  // bridge is painted at u 0.26 and the tower at 0.385.
  const PAN = [
    [0, 0.42], [130, 0.42], [520, 0.55], [760, 0.46], [1110, 0.28], [1300, 0.33], [1440, 0.36], [1660, 0.47],
    [1750, 0.45], [2040, 0.27], [2440, 0.4], [2570, 0.42], [2890, 0.56], [3180, 0.42], [3360, 0.42],
  ];
  const pan = (t, s) => {
    const P = layout(t).pan;
    s = mod(s, courses[t].len);
    let i = 1;
    while (P[i][0] < s) i++;
    const [a, u] = P[i - 1],
      [b, v] = P[i];
    return u + (v - u) * smooth(a, b, s);
  };
  const tunnel = (t, s) => {
    const q = courses[t].tunnel;
    if (!q) return false;
    s = mod(s, courses[t].len);
    return s > q[0] && s < q[1];
  };

  // ---- what stands where ---------------------------------------------------
  // bands: open river (Seoul) or land (ocean) as [from, to, side, soft edge].
  // The three first courses keep their hand-made places, the others follow
  // from their curves: water on the outside of long bends, land after forks.
  const layouts = [];
  function layout(t) {
    if (layouts[t]) return layouts[t];
    const C = courses[t],
      L = C.len,
      rnd = random(515 + t * 77),
      R = (a, b) => a + rnd() * (b - a);
    if (t === 0)
      return (layouts[t] = {
        bands: [[742, 1192, 1, 24], [1730, 2050, 1, 24], [-190, 470, -1, 24], [2440, 2900, -1, 24]],
        pan: PAN,
        gantry: [[630, 8, 9], [1172, 9, 11], [1640, 10, 8], [2190, 9, 9], [2370, 11, 9], [3010, 8, 10]],
        bridge: [540, 700, 1520, 2110, 2960, 3130],
        pink: [[60, 190], [1480, 1600], [2640, 2740]],
        koi: [
          { from: -170, to: 300, d: 92, d1: 88, az: 0.25, az1: 0.1, el: 0.265, size: 46, dir: 1 },
          { from: 560, to: 640, d: 96, d1: 84, az: 0.02, az1: 0.02, el: 0.25, size: 38, dir: -1 },
          { from: 800, to: 1090, d: 128, d1: 104, az: 0.42, az1: 0.36, el: 0.24, size: 60, dir: 1 },
          { from: 1500, to: 1600, d: 96, d1: 84, az: 0.02, az1: 0.02, el: 0.25, size: 38, dir: 1 },
          { from: 1790, to: 2010, d: 128, d1: 104, az: 0.46, az1: 0.4, el: 0.24, size: 58, dir: 1 },
          { from: 2230, to: 2340, d: 96, d1: 84, az: 0, az1: -0.02, el: 0.25, size: 38, dir: -1 },
          { from: 2520, to: 2800, d: 112, d1: 96, az: 0.24, az1: 0.08, el: 0.25, size: 52, dir: 1 },
        ],
      });
    if (t === 1)
      return (layouts[t] = {
        bands: [[1262, 1760, -1, 70], [3070, 3660, -1, 70], [-500, 400, -1, 100], [1420, 1660, 1, 60], [3070, 3470, 1, 70], [-500, 290, 1, 90]],
        homes: [[70, -33, 2, 34], [150, 38, 0, 44], [236, -40, 0, 40], [1345, -40, 2, 36], [1530, 36, 2, 32], [1610, -42, 1, 30], [3170, -38, 0, 42], [3270, 36, 2, 34], [3390, -36, 2, 34], [3525, -42, 1, 32]],
        span: [120, 1500, 3230],
        yard: [1012, 2812],
      });
    if (t === 2)
      return (layouts[t] = {
        bands: [],
        ring: [150, 215, 280, 345, 1240, 1300, 1360, 2290, 2350, 3390, 3440, 3490, 3540],
        wheel: [[760, 330, 120, -0.75, 170, 0.02], [1980, -360, 90, 0.7, 210, -0.018], [3480, 0, 30, 0, 92, 0.03]],
      });
    // Stored at once: the river below asks for its bands
    const o = (layouts[t] = { bands: [] }),
      taken = (s, d) => (C.marks ? [-d, 0, d].some((k) => mark(t, s + k)) : false) || [-d, 0, d].some((k) => tunnel(t, s + k));
    // Places spread over the lap that keep clear of ramps and tunnels
    const spread = (n, d, ok = () => true) => {
      const list = [];
      for (let i = 0; i < n; i++)
        for (let j = 0; j < 14; j++) {
          const s = Math.round((L * (i + 0.5)) / n + R(-0.42, 0.42) * (L / n));
          if (s < 60 || s > L - 60 || taken(s, d) || !ok(s) || list.some((q) => Math.abs(q - s) < 60)) continue;
          list.push(s);
          break;
        }
      return list;
    };
    if (C.world === 0) {
      let from = null;
      o.pan = [[0, 0.42]];
      o.koi = [];
      const T0 = C.tunnel[0] - 70,
        T1 = C.tunnel[1] + 60;
      for (let s = 40; s <= L - 40; s += 10) {
        const b = turn(t, s),
          on = Math.abs(b) > 0.36 && !(s > T0 && s < T1);
        if (on && !from) from = [s, Math.sign(b)];
        if (from && (!on || Math.sign(b) !== from[1] || s > L - 50)) {
          const [a, sign] = from,
            side = -sign;
          from = null;
          if (s - a < 150) continue;
          const A = Math.max(a - 40, (o.bands.at(-1)?.[1] ?? 0) + 90),
            Z = Math.min(s + 50, a < T0 ? T0 : 1e9);
          if (Z - A < 170 || o.bands.length > 7) continue;
          o.bands.push([A, Z, side, 24]);
          if (side > 0) o.pan.push([A + 14, 0.46], [Math.max(A + 60, Z - 70), 0.29], [Z + 60, 0.35]);
          else o.pan.push([A + 14, 0.42], [Math.max(A + 60, Z - 50), 0.55], [Z + 60, 0.44]);
          const len = Z - A;
          if (len > 200)
            o.koi.push(
              side > 0
                ? { from: A + 50, to: A + 50 + len * 0.6, d: 128, d1: 104, az: 0.44, az1: 0.38, el: 0.24, size: 58, dir: 1 }
                : { from: A + 60, to: A + 60 + len * 0.55, d: 112, d1: 96, az: 0.24, az1: 0.08, el: 0.25, size: 52, dir: rnd() < 0.5 ? 1 : -1 },
            );
        }
      }
      o.pan.push([L, 0.42]);
      // Straight stretches between the houses get a smaller fish overhead
      const straight = (s) => [0, 40, 80, 120].every((d) => Math.abs(turn(t, s + d)) < 0.3) && !o.koi.some((k) => s > k.from - 160 && s < k.to + 140);
      for (const s of spread(4, 120, straight)) o.koi.push({ from: s, to: s + 90, d: 96, d1: 84, az: 0.02, az1: 0.02, el: 0.25, size: 38, dir: rnd() < 0.5 ? 1 : -1 });
      const dry = (s) => !river(t, s, 1) && !river(t, s, -1);
      o.gantry = spread(6, 24).map((s) => [s, 8 + Math.floor(R(0, 4)), 8 + Math.floor(R(0, 4))]);
      o.bridge = spread(5, 30, (s) => dry(s) && !o.gantry.some((g) => Math.abs(g[0] - s) < 70));
      o.pink = spread(4, 0, (s) => dry(s) && dry(s + 100) && ![-30, 40, 130].some((d) => tunnel(t, s + d))).map((s) => [s, s + 110]);
    } else if (C.world === 1) {
      let side = rnd() < 0.5 ? -1 : 1;
      const [first, per] = C.iso;
      o.yard = [];
      for (let base = first - per; base < L; base += per) {
        if (base >= 0) o.yard.push(base + 372);
        const end = base + per - 260;
        for (let a = base + 622; a < end - 210; ) {
          const b = Math.min(end, a + R(300, 540));
          for (const lap of [-L, 0, L])
            if (b + lap > 0 && a + lap < L && o.bands.length < 8) o.bands.push([a + lap, b + lap, side, 70]);
          side = -side;
          a = b + R(90, 260);
        }
      }
      o.homes = [];
      for (const [a, b, k] of o.bands)
        for (let s = Math.max(a, 0) + 80; s < Math.min(b, L) - 60; s += R(90, 130)) o.homes.push([s, k * R(33, 42), Math.floor(R(0, 3)), R(31, 43)]);
      o.span = spread(3, 20, (s) => island(s, t) > 640 && island(s, t) < per - 130);
    } else {
      const free = (s) => !taken(s, 30);
      o.ring = [];
      for (const s of spread(4, 0)) for (let i = 0; i < 4; i++) if (free(s + i * 56)) o.ring.push(s + i * 56);
      o.wheel = spread(3, 0).map((s, i) => (i === 1 ? [s, 0, 30, 0, 92, 0.03] : [s, (i ? -1 : 1) * R(300, 370), R(70, 130), (i ? 1 : -1) * 0.72, R(150, 215), i ? -0.018 : 0.02]));
    }
    return o;
  }

  // ---- scenery -------------------------------------------------------------
  // Instances of generic props are 12 floats:
  //   s x h yaw | sx sy sz mode | r g b seed
  // mode bits: 1 upright, 2 follows the forked lane, 4 rotor, 8 tumbling,
  //            16 stands on the sea, 32 blinks, 64 hidden from reflections
  const list = () => {
    const a = [];
    a.add = (s, x, h, yaw, sx, sy, sz, mode, c = [1, 1, 1], seed = 0) =>
      a.push([s, x, h, yaw, sx, sy, sz, mode, c[0], c[1], c[2], seed]);
    return a;
  };
  function pack(rows, stride, len) {
    rows.sort((a, b) => a[0] - b[0]);
    const d = new Float32Array(rows.length * stride);
    rows.forEach((r, i) => d.set(r, i * stride));
    return { data: d, stride, count: rows.length, keys: Float32Array.from(rows, (r) => r[0]), len };
  }

  // Low kicker in front of the jump zones, 7 m long, with a lit lip
  function ramps(t, make, col, lit, bright) {
    const C = courses[t];
    if (!C.marks || !C.marks.some((m) => m[1] === 2)) return;
    const m = new Mesh(),
      H = 0.92,
      W = 3.5;
    m.quad([-W, 0.02, -7], [-W, H, 0], [W, H, 0], [W, 0.02, -7], col, -0.35);
    for (const x of [-W, W]) m.quad([x, 0, -7], [x, H, 0], [x, 0, 0], [x, -0.1, 0], lit, bright * 0.4);
    m.quad([W, 0, 0], [W, H, 0], [-W, H, 0], [-W, 0, 0], [0.04, 0.04, 0.05], 0);
    m.box(0, H + 0.03, -0.12, W * 2, 0.07, 0.2, lit, bright);
    for (let i = 0; i < 3; i++) {
      const z = -6 + i * 1.9,
        y = (q) => 0.045 + ((q + 7) / 7) * (H - 0.02);
      for (const k of [-1, 1]) m.quad([k * 2.5, y(z), z], [0, y(z + 1.1), z + 1.1], [0, y(z + 1.75), z + 1.75], [k * 2.5, y(z + 0.65), z + 0.65], lit, bright * 0.8);
    }
    const p = make('ramp', m, 700);
    const cell = C.len / C.marks.length;
    C.marks.forEach((q, i) => q[1] === 2 && p.list.add(i * cell + q[2] + 1, 0, 0, 0, 1, 1, 1, 0));
  }
  // Height of the kicker below a car
  function ramp(t, z, x) {
    const C = courses[t];
    if (!C.marks || Math.abs(x) > 3.6) return 0;
    const cell = C.len / C.marks.length,
      a = mod(z, C.len),
      q = C.marks[Math.floor(a / cell)],
      d = (a % cell) - q[2] - 1;
    return q[1] === 2 && d > -7 && d < 0 ? ((d + 7) / 7) * 0.92 : 0;
  }

  // Finish line: two towers and a beam that carries the name board
  function finishGate(col, lit, bar, atlas) {
    const m = new Mesh();
    for (const x of [-9.3, 9.3]) {
      const k = Math.sign(x);
      m.plate([[x - 0.65, -1], [x + 0.65, -1], [x + 0.45, 9.8], [x - 0.45, 9.8]], 0, 1.5, col, atlas ? -3 : -0.25);
      m.box(x - k * 0.62, 4.4, -0.55, 0.1, 6.6, 0.1, lit, bar);
      for (let i = 0; i < 4; i++) m.box(x, 1.4 + i * 1.7, -0.78, 0.8, 0.9, 0.06, i % 2 ? [0.85, 0.85, 0.85] : [0.02, 0.02, 0.03], 0);
    }
    m.box(0, 9.55, 0.15, 19.4, 0.4, 1.1, col, atlas ? -3 : -0.25);
    m.box(0, 6.72, 0.15, 19.4, 0.3, 0.8, col, atlas ? -3 : -0.25);
    m.box(0, 8.1, 0.2, 17.8, 2.9, 0.3, [0.01, 0.012, 0.018], 0);
    m.box(0, 6.54, -0.2, 17.6, 0.08, 0.12, lit, bar);
    return m;
  }
  const LIME = [0.52, 1, 0.01];

  const NEON = ['#ff2f7d', '#22d8ff', '#a04bff', '#ffb02e', '#3d7bff', '#ff4fd0'];

  function seoul(t) {
    const L = courses[t].len,
      O = layout(t),
      rnd = random(7071 + t * 131),
      R = (a, b) => a + rnd() * (b - a),
      pick = (a) => a[Math.floor(rnd() * a.length)];
    const blocks = [],
      signs = [],
      trees = [];
    const props = {};
    const make = (name, mesh, far = 520, extra = {}) => (props[name] = { mesh, list: list(), far, ...extra });
    const steel = hex('#39424f'),
      dark = hex('#161b24'),
      warm = [1, 0.66, 0.34];
    // Street lamp with a curved arm towards the road (x < 0 side is mirrored by scale)
    const lamp = new Mesh();
    lamp.tube([0, 0, 0], [0, 7.4, 0], 0.11, 0.07, steel, -0.5, 7);
    lamp.tube([0, 7.4, 0], [-0.5, 8.2, 0], 0.07, 0.06, steel, -0.5, 6);
    lamp.tube([-0.5, 8.2, 0], [-2.5, 8.5, 0], 0.06, 0.05, steel, -0.5, 6);
    lamp.box(-2.7, 8.48, 0, 1.5, 0.12, 0.42, steel, -0.4);
    lamp.quad([-3.4, 8.41, -0.17], [-2, 8.41, -0.17], [-2, 8.41, 0.17], [-3.4, 8.41, 0.17], warm, 26);
    lamp.box(0, 0.3, 0, 0.42, 0.6, 0.42, dark, -0.2);
    lamp.box(0.0, 3.2, -0.14, 0.09, 2.2, 0.05, [0.13, 0.85, 1], 3.4);
    make('lamp', lamp, 620);
    for (let k = 0; k * 40 < L; k++)
      for (const side of [-1, 1]) {
        const s = k * 40 + (side > 0 ? 20 : 0);
        if (!tunnel(t, s) && !tunnel(t, s + 14) && !tunnel(t, s - 14))
          props.lamp.list.add(s, side * 9.1, 0, 0, side, 1, 1, 1);
      }
    // Overhead gantries carry LED boards
    const gantry = new Mesh();
    for (const x of [-10, 10]) {
      gantry.box(x, 3.9, 0, 0.55, 7.8, 0.8, steel, -0.5);
      gantry.box(x - Math.sign(x) * 0.29, 3.9, 0, 0.05, 6.8, 0.16, hex('#ff3b86'), 5);
    }
    gantry.box(0, 7.55, 0.42, 20.4, 0.3, 0.22, steel, -0.5);
    gantry.box(0, 8.85, 0.42, 20.4, 0.3, 0.22, steel, -0.5);
    for (let i = -9; i < 10; i++)
      gantry.tube([i, i % 2 ? 7.6 : 8.8, 0.42], [i + 1, i % 2 ? 8.8 : 7.6, 0.42], 0.05, 0.05, steel, -0.5, 4, false);
    gantry.box(0, 7.34, 0.4, 20, 0.07, 0.1, hex('#29dcff'), 7);
    make('gantry', gantry, 900);
    // Elevated walkway with glass sides
    const bridge = new Mesh();
    bridge.box(0, 8.1, 0, 46, 0.55, 4.6, hex('#262d39'), -0.3);
    bridge.box(0, 11.2, 0, 46, 0.3, 5, hex('#1b212c'), -0.3);
    for (let x = -22; x <= 22; x += 4) bridge.box(x, 9.7, -2.3, 0.16, 2.9, 0.16, steel, -0.5);
    bridge.box(0, 11.0, -2.42, 46, 0.12, 0.08, hex('#ff3f9b'), 9);
    bridge.box(0, 8.0, -2.42, 46, 0.1, 0.08, hex('#3adfff'), 8);
    bridge.quad([-22, 8.4, -2.2], [22, 8.4, -2.2], [22, 11, -2.2], [-22, 11, -2.2], [0.5, 0.66, 0.9], 0.34);
    for (const x of [-12.6, 12.6]) bridge.box(x, 4, 0, 1.3, 8, 2.2, hex('#2c333f'), -0.2);
    make('bridge', bridge, 900);
    // Mouth of the underpass
    const portal = new Mesh(),
      con = hex('#2d333e');
    portal.box(-21.5, 7, 0, 21, 17, 3, con, -0.12);
    portal.box(21.5, 7, 0, 21, 17, 3, con, -0.12);
    portal.box(0, 11.9, 0, 22, 7.2, 3, con, -0.12);
    portal.box(0, 8.12, -1.6, 22.2, 0.24, 0.3, hex('#27d9ff'), 10);
    for (const x of [-11, 11]) portal.box(x, 4, -1.6, 0.24, 8, 0.3, hex('#27d9ff'), 10);
    for (let i = 0; i < 5; i++) portal.box(0, 14.9 - i * 0.62, -1.55, 34 - i * 5, 0.1, 0.1, hex('#ff3b8d'), 5);
    make('portal', portal, 900);
    const [in0, out0] = courses[t].tunnel;
    props.portal.list.add(in0 - 2, 0, 0, 0, 1, 1, 1, 1);
    const ring = new Mesh();
    for (const x of [-10.6, 10.6]) ring.box(x, 3.5, 0, 0.16, 7, 0.5, [0.45, 0.85, 1], 7);
    ring.box(0, 7.55, 0, 19.4, 0.14, 0.5, [0.75, 0.93, 1], 9);
    make('ring', ring, 420);
    for (let s = in0 + 10; s < out0 - 4; s += 16) props.ring.list.add(s, 0, 0, 0, 1, 1, 1, 1);
    // Checkpoint gates keep the arrowed arches of the original circuit
    const gate = new Mesh(),
      arch = [
        [7.9, 0], [7.9, 4.9], [6.2, 6.2], [3.4, 6.2], [3.9, 7], [6.7, 7], [8.8, 5.4], [8.8, 0],
      ];
    for (const m of [(p) => p, mirror]) {
      const a = m(arch);
      gate.plate([a[0], a[1], a[6], a[7]], 0, 0.7, dark, -0.5);
      gate.plate([a[1], a[2], a[5], a[6]], 0, 0.7, dark, -0.5);
      gate.plate([a[2], a[3], a[4], a[5]], 0, 0.7, dark, -0.5);
      const g = m([[8.2, 0.3], [8.2, 5.05], [6.35, 6.45], [3.7, 6.45], [3.75, 6.62], [6.5, 6.62], [8.42, 5.15], [8.42, 0.3]]);
      gate.plate([g[0], g[1], g[6], g[7]], -0.36, 0.06, hex('#ff2f78'), 12);
      gate.plate([g[1], g[2], g[5], g[6]], -0.36, 0.06, hex('#ff2f78'), 12);
      gate.plate([g[2], g[3], g[4], g[5]], -0.36, 0.06, hex('#ff2f78'), 12);
    }
    gate.box(0, 6.6, 0, 7.4, 1.4, 0.6, dark, -0.4);
    for (let i = -2; i <= 2; i++)
      gate.plate([[i * 1.25 - 0.4, 6.1], [i * 1.25 + 0.4, 6.1], [i * 1.25, 7.05]], -0.33, 0.05, hex('#35e0ff'), 9);
    make('gate', gate, 700);
    for (let k = 1; k < 6; k++) if (!tunnel(t, (k * L) / 6)) props.gate.list.add((k * L) / 6, 0, 0, 0, 1, 1, 1, 0);
    make('finish', finishGate(dark, LIME, 9), 900);
    props.finish.list.add(0.6, 0, 0, 0, 1, 1, 1, 0);
    // Rooftop furniture
    const mast = new Mesh();
    mast.tube([0, 0, 0], [0, 14, 0], 0.25, 0.06, steel, -0.4, 5);
    for (let y = 2; y < 12; y += 2.6) mast.box(0, y, 0, 1.9 - y * 0.12, 0.1, 0.1, steel, -0.4);
    mast.box(0, 14.1, 0, 0.55, 0.55, 0.55, [1, 0.06, 0.05], 26);
    make('mast', mast, 1000);

    // View corridors: from every open stretch the bridge and the tower must
    // stay in sight, so blocks standing in that line are cut down or left out
    const views = [];
    for (let s = -180; s < L - 180; s += 20) {
      if (!Math.max(river(t, s, 1), river(t, s, -1)) || !Math.max(river(t, s + 70, 1), river(t, s + 70, -1))) continue;
      const f = frame(t, s),
        a = (f.yaw + frame(t, s + 34).yaw) / 2,
        at = (u) => a + 1.9 * (u - pan(t, s));
      views.push([s, f.c[0], f.c[2], [[at(0.225), at(0.285)], [at(0.35), at(0.415)]]]);
    }
    const clearance = (s, x, w, deep) => {
      // Greatest height that leaves the corridors open
      let top = 1e9;
      for (const lap of [0, L]) {
        const f = frame(t, s + lap),
          P = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => {
            const X = x + (i * deep) / 2,
              Z = (j * w) / 2;
            return [f.c[0] + Math.cos(f.yaw) * X + Math.sin(f.yaw) * Z, f.c[2] - Math.sin(f.yaw) * X + Math.cos(f.yaw) * Z];
          });
        for (const [v, ex, ez, wins] of views) {
          const d = s + lap - v;
          if (d < 20 || d > 900) continue;
          const mid = wins[0][0],
            A = P.map(([X, Z]) => {
              const q = Math.atan2(X - ex, Z - ez) - mid;
              return q - TAU * Math.round(q / TAU);
            }),
            near = Math.min(...P.map(([X, Z]) => Math.hypot(X - ex, Z - ez))),
            lo = Math.min(...A) + mid,
            hi = Math.max(...A) + mid;
          if (near > 70 && hi - lo < 2 && wins.some(([a, b]) => hi > a && lo < b)) top = Math.min(top, 3 + near * 0.055);
        }
      }
      return top;
    };
    const sign = (s, x, h, yaw, w, tall, id, gain = 1) =>
      signs.push([s, x, h, yaw, w, tall, id, gain * R(0.85, 1.15), rnd(), 0, 0, 0]);
    for (const side of [-1, 1]) {
      let s = -6;
      while (s < L - 8) {
        const w = R(17, 31),
          mid = s + w / 2,
          open = Math.max(river(t, s, side), river(t, s + w, side)),
          under = tunnel(t, s) || tunnel(t, s + w) || tunnel(t, mid) || (s < in0 && s + w > in0 - 16);
        if (!open && !under) {
          const deep = R(13, 21),
            // Low roofs opposite the water leave room for the koi, and the
            // first blocks behind an open stretch do not cut the view off
            flat = Math.max(river(t, mid, -side), river(t, mid - 90, side)) > 0,
            front = 15.6 + R(0, 1.6),
            tall = Math.max(10.5, Math.min(clearance(mid, side * (front + deep / 2), w, deep), flat ? R(11, 17) : rnd() < 0.22 ? R(52, 96) : R(17, 42))),
            col = hex(pick(NEON));
          blocks.push([mid, side * (front + deep / 2), 0, tall, w - R(0.1, 1.4), deep, Math.floor(R(0, 4)), rnd(), ...col, 1 + Math.floor(R(0, 3))]);
          // Blade signs hang over the pavement and face the traffic
          const n = 1 + Math.floor(R(0, 2.6));
          for (let i = 0; i < n; i++) {
            const h = tall < 18 ? R(4.6, 6.6) : R(6.4, 9.6);
            sign(s + ((i + 0.3 + R(0, 0.3)) * w) / n, side * (front - 1.25), 5.2 + R(0, 3) + (rnd() < 0.25 && tall > 34 ? 9 : 0) + h / 2, side * -0.16, h * 0.27, h, Math.floor(R(0, 8)));
          }
          if (tall < 40 && rnd() < (flat ? 0.2 : 0.62)) {
            const wide = R(11, 16);
            sign(mid - w * 0.3, side * (front + deep * 0.42), tall + wide * 0.26, side * -0.3, wide, wide * 0.47, 8 + Math.floor(R(0, 4)), 0.9);
          }
          if (tall > 50) props.mast.list.add(mid, side * (front + deep / 2), tall, 0, 1, R(0.8, 1.5), 1, 33, [1, 1, 1], rnd());
        } else if (open && !under) {
          // Small groups of cherry trees with a free view between them
          for (let q = s + 4; q < s + w; q += R(6, 9))
            if (mod(q - 62, 118) < 24) trees.push([q, side * R(11.2, 12.2), -0.3, R(-0.3, 0.3), R(4.4, 5.6), R(4.4, 5.6), 5, R(0.85, 1.2), rnd(), 0, 0, 0]);
        }
        s += w + (rnd() < 0.16 ? R(5, 11) : 0);
      }
      for (let q = 0; q < L; q += R(30, 44)) {
        const w = R(24, 36),
          x = side * R(50, 62),
          deep = R(20, 30);
        if (river(t, q - w / 2, side) + river(t, q + w / 2, side) + river(t, q - 130, side) + river(t, q - 60, side) > 0) continue;
        if (clearance(q, x, w, deep) < 60) continue;
        blocks.push([q, x, 0, R(62, 158), w, deep, Math.floor(R(0, 4)), rnd(), ...hex(pick(NEON)), Math.floor(R(0, 3)) * 4]);
        if (rnd() < 0.4) sign(q - w * 0.5 - 1, side * R(46, 56), R(36, 52), side * -0.24, 7.4, 26, Math.floor(R(0, 8)), 0.8);
      }
      for (let q = 12; q < L; q += R(48, 74)) {
        const w = R(28, 44);
        if (river(t, q - w, side) + river(t, q + w, side) + river(t, q - 200, side) + river(t, q - 110, side) > 0) continue;
        const h = R(120, 262),
          x = side * R(98, 128),
          deep = R(26, 40);
        if (clearance(q, x, w, deep) < 90) continue;
        blocks.push([q, x, 0, h, w, deep, rnd() < 0.55 ? 2 : 0, rnd(), ...hex(pick(NEON)), 4 + Math.floor(R(0, 2)) * 4]);
        if (rnd() < 0.5) props.mast.list.add(q, x, h, 0, 1.6, 2.4, 1.6, 33, [1, 1, 1], rnd());
      }
    }
    for (const [s, a, b] of O.gantry) {
      props.gantry.list.add(s, 0, 0, 0, 1, 1, 1, 1);
      sign(s - 0.1, -4.6, 9.2, 0, 7.4, 3.3, a, 1.05);
      sign(s - 0.1, 4.6, 9.2, 0, 7.4, 3.3, b, 1.05);
    }
    for (const s of O.bridge) props.bridge.list.add(s, 0, 0, 0, 1, 1, 1, 1);
    // Pink trees also break up the dense blocks
    for (const [a, b] of O.pink)
      for (let s = a; s < b; s += 13)
        for (const side of [-1, 1]) if (!river(t, s + side * 3, side)) trees.push([s + side * 3, side * 12.4, -0.3, 0, R(5.4, 7), R(5.4, 7), 5, 0.95, rnd(), 0, 0, 0]);
    // The hologram koi swims ahead of the camera from `from` to `to` and is
    // overtaken afterwards. az: angle from the course, el: height over distance
    ramps(t, make, dark, hex('#ffb02e'), 12);
    return {
      props,
      blocks: pack(blocks, 12, L),
      signs: pack(signs, 12, L),
      trees: pack(trees, 12, L),
      koi: O.koi,
    };
  }

  function ocean(t) {
    const L = courses[t].len,
      [first, per] = courses[t].iso,
      O = layout(t),
      rnd = random(4242 + t * 131),
      R = (a, b) => a + rnd() * (b - a);
    const props = {},
      trees = [],
      town = [],
      foam = [];
    const make = (name, mesh, far = 700, extra = {}) => (props[name] = { mesh, list: list(), far, ...extra });
    const white = hex('#f3f1ea'),
      orange = hex('#ff6a1f'),
      grey = hex('#c9ced6'),
      sky = hex('#1fb7f0');
    const gap = (s) => island(s, t) < 178;
    // Deck piers: a flared head, one tall leg and a round footing in the water
    const pier = new Mesh();
    pier.plate([[-4.4, -1.5], [-3.4, -1.7], [-1.5, -5], [-1.5, -60], [1.5, -60], [1.5, -5], [3.4, -1.7], [4.4, -1.5]], 0, 2.4, white, 0);
    pier.box(0, -6.4, 0, 3.4, 0.5, 2.8, grey, 0);
    make('pier', pier, 900);
    const foot = new Mesh();
    foot.tube([0, -3, 0], [0, 1.6, 0], 3.4, 3, grey, 0, 14);
    make('foot', foot, 900);
    for (let s = 24; s < L; s += 48) {
      const f = fork(s, t);
      if (gap(s) || gap(s + 6) || gap(s - 6)) continue;
      for (const side of f > 0.02 ? [-1, 1] : [0]) {
        if (land(t, s, -1) > 0.5 && land(t, s, 1) > 0.5) continue;
        const sc = f > 0.02 ? 0.9 : 1.55;
        props.pier.list.add(s, side * 4, 0, 0, sc, 1, sc, side ? 2 : 0);
        props.foot.list.add(s, side * 4, 0, 0, sc, 1, sc, side ? 18 : 16);
        foam.push([s, side * 4, 0, 0, 9 * sc, 9 * sc, side ? 2 : 0, 1, rnd(), 0, 0, 0]);
      }
    }
    // Flag masts
    const flag = new Mesh();
    flag.tube([0, 0, 0], [0, 5.4, 0], 0.07, 0.05, grey, -0.5, 6);
    flag.box(0, 0.25, 0, 0.4, 0.5, 0.4, white, 0);
    make('flag', flag, 420);
    const cloth = new Mesh();
    for (let i = 0; i < 10; i++) {
      const a = i / 10,
        b = (i + 1) / 10;
      cloth.quad([a, -a * 0.12, 0], [b, -b * 0.12, 0], [b, 1 - b * 0.2, 0], [a, 1 - a * 0.2, 0], [1, 1, 1], -6, [[a, 0], [b, 0], [b, 1], [a, 1]]);
    }
    make('cloth', cloth, 420, { wave: true });
    for (let k = 0; k * 36 < L; k++) {
      const s = k * 36 + 8;
      if (gap(s) || fork(s, t) > 0.02) continue;
      for (const side of [-1, 1]) {
        props.flag.list.add(s, side * 9, 0, 0, 1, 1, 1, 0);
        props.cloth.list.add(s, side * 9, 3.6, 0, 2.3, 1.7, 1, 0, k % 2 ? orange : sky, rnd());
      }
    }
    // Checkpoint arches
    const gate = new Mesh(),
      arch = [[7.9, 0], [7.9, 4.9], [6.2, 6.2], [3.4, 6.2], [3.9, 7], [6.7, 7], [8.8, 5.4], [8.8, 0]];
    for (const m of [(p) => p, mirror]) {
      const a = m(arch);
      gate.plate([a[0], a[1], a[6], a[7]], 0, 0.8, white, 0);
      gate.plate([a[1], a[2], a[5], a[6]], 0, 0.8, white, 0);
      gate.plate([a[2], a[3], a[4], a[5]], 0, 0.8, white, 0);
      const g = m([[8.15, 0.3], [8.15, 5.05], [6.3, 6.42], [3.7, 6.42], [3.75, 6.68], [6.5, 6.68], [8.5, 5.15], [8.5, 0.3]]);
      gate.plate([g[0], g[1], g[6], g[7]], -0.42, 0.06, orange, 0.5);
      gate.plate([g[1], g[2], g[5], g[6]], -0.42, 0.06, orange, 0.5);
      gate.plate([g[2], g[3], g[4], g[5]], -0.42, 0.06, orange, 0.5);
    }
    gate.box(0, 6.6, 0, 7.4, 1.4, 0.7, hex('#0c2740'), -0.3);
    for (let i = -2; i <= 2; i++)
      gate.plate([[i * 1.25 - 0.4, 6.1], [i * 1.25 + 0.4, 6.1], [i * 1.25, 7.05]], -0.38, 0.05, hex('#ffb53a'), 3);
    make('gate', gate, 800);
    for (let k = 1; k < 6; k++) if (!gap((k * L) / 6) && fork((k * L) / 6, t) < 0.02) props.gate.list.add((k * L) / 6, 0, 0, 0, 1, 1, 1, 0);
    make('finish', finishGate(white, LIME, 4), 900);
    props.finish.list.add(0.6, 0, 0, 0, 1, 1, 1, 0);
    // Launch towers and floating rings over the strait
    const tower = new Mesh();
    tower.plate([[-0.9, -2], [0.9, -2], [0.35, 12], [-0.35, 12]], 0, 1.1, white, 0);
    tower.box(0, 9.4, -0.6, 0.24, 4.2, 0.1, hex('#2fe2ff'), 5);
    tower.box(0, 12.2, 0, 0.8, 0.5, 1.3, orange, 0);
    make('tower', tower, 900);
    const hoop = new Mesh();
    hoop.hoop(1, 0.03, 0.05, 0, TAU, 56, hex('#35e6ff'), 5);
    hoop.hoop(1.07, 0.02, 0.03, 0, TAU, 56, [1, 1, 1], 1.6, 0.02);
    for (let i = 0; i < 12; i++) hoop.hoop(1.14, 0.05, 0.03, (i / 12) * TAU, ((i + 0.55) / 12) * TAU, 4, hex('#ffb12e'), 3.4);
    make('hoop', hoop, 900);
    for (let base = first; base < L; base += per) {
      for (const [d, x] of [[-6, 9.9], [184, 9.9]])
        for (const side of [-1, 1]) props.tower.list.add(base + d, side * x, 0, 0, 1, 1, 1, 0);
      for (const d of [36, 74, 112]) {
        const a = Math.sin((Math.PI * d) / 178);
        props.hoop.list.add(base + d, 0, a * 9 + 3, 0, 10.5, 10.5, 10.5, 4, [1, 1, 1], 0.12);
      }
    }
    // Wind turbines
    const mast = new Mesh();
    mast.tube([0, -4, 0], [0, 46, 0], 1.3, 0.75, white, 0, 12);
    mast.box(0, 46.4, 0.6, 1.8, 1.8, 4.6, white, 0);
    make('turbine', mast, 1700);
    const rotor = new Mesh();
    rotor.tube([0, 0, -0.9], [0, 0, 0.3], 0.5, 0.9, white, 0, 10);
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * TAU,
        c = Math.cos(a),
        s = Math.sin(a),
        p = (x, y) => [x * c - y * s, x * s + y * c, -0.4];
      rotor.quad(p(-0.45, 0.6), p(0.75, 2.6), p(0.2, 21), p(-0.1, 21), white, 0);
    }
    make('rotor', rotor, 1700);
    // Islands
    const forms = [isle(11, 1), isle(23, 1), isle(37, 0.7), isle(58, 1)];
    forms.forEach((f, i) => make('isle' + i, f.mesh, 1900, { terrain: true }));
    const dots = [];
    const clear = (s0, x0, z0, rad) => {
      const f = frame(t, s0),
        X = f.c[0] + f.r[0] * x0 + f.f[0] * z0,
        Z = f.c[2] + f.r[2] * x0 + f.f[2] * z0;
      for (let s = s0 - 900; s < s0 + 900; s += 12) {
        const g = frame(t, s);
        if (Math.hypot(g.c[0] - X, g.c[2] - Z) < rad + 13 + (fork(s, t) > 0 ? 16 : 0)) return false;
      }
      return true;
    };
    const plant = (form, s0, x0, yaw, r, hgt, n, sea = 16) => {
      const cy = Math.cos(yaw),
        sy = Math.sin(yaw);
      for (let i = 0; i < n; i++) {
        const a = rnd() * TAU,
          q = Math.sqrt(rnd()) * 0.74 * form.rim(a),
          x = Math.cos(a) * q,
          z = Math.sin(a) * q,
          h = form.high(x, z) * hgt - 0.7;
        if (h < 3) continue;
        const k = [0, 2, 0, 4, 3, 4][Math.floor(rnd() * 6)],
          size = (k === 4 ? R(5, 8) : R(8, 13)) * Math.min(1.25, 0.55 + r / 90);
        trees.push([s0, x0 + (x * cy + z * sy) * r, h, 0, size, size * (k === 4 ? 0.62 : 1), k, R(0.9, 1.15), rnd(), sea, (z * cy - x * sy) * r, 0]);
      }
    };
    const put = (s0, x0, r, hgt, i, n) => {
      const yaw = rnd() * TAU;
      props['isle' + i].list.add(s0, x0, 0, yaw, r, hgt, r, 17, [1, 1, 1], rnd());
      dots.push([s0, x0, r]);
      plant(forms[i], s0, x0, yaw, r, hgt, n);
      return yaw;
    };
    let tries = 0,
      made = 0;
    while (made < 34 && tries++ < 900) {
      const s0 = rnd() * L,
        side = rnd() < 0.5 ? -1 : 1,
        r = rnd() < 0.35 ? R(12, 24) : R(34, 88),
        x0 = side * (r + R(20, 70) + (rnd() < 0.4 ? R(60, 330) : 0));
      if (land(t, s0, side) > 0.02 && Math.abs(x0) < r + 90) continue;
      if (!clear(s0, x0, 0, r * 1.05)) continue;
      if (dots.some(([s, x, q]) => Math.hypot(Math.min(Math.abs(s - s0), L - Math.abs(s - s0)), x - x0) < q + r + 8)) continue;
      const i = Math.floor(rnd() * 4),
        hgt = r * R(0.42, 0.62) + 5;
      put(s0, x0, r, hgt, i, Math.round(10 + r * 0.75));
      const top = forms[i].high(0, 0) * hgt;
      // 0 resort, 1 lighthouse, 2 village
      if (r > 34 && made % 5 !== 4)
        town.push([s0, x0, top - 2.5, 0, r * 0.85, r * 0.85 * 0.78, [0, 1, 2, 0, 2][made % 5], 1, rnd(), 16, 0, 0]);
      if (r > 50 && rnd() < 0.7)
        for (let j = 0; j < 2; j++) {
          const a = R(-0.5, 0.5) * r,
            b = R(-0.4, 0.4) * r,
            h = forms[i].high(0.35, 0.35) * hgt - 3;
          props.turbine.list.add(s0, x0 + a, h, 0, 1, 1, 1, 17);
          const spot = props.turbine.list[props.turbine.list.length - 1];
          spot[2] = h;
          props.rotor.list.add(s0, x0 + a, h + 46.4, 0, 1, 1, 1, 21, [1, 1, 1], R(0.9, 1.4));
        }
      made++;
    }
    // Garden islands between the forked lanes
    for (const s0 of O.yard) {
      put(s0, 0, 11.5, 27, 0, 0);
      const it = props.isle0.list[props.isle0.list.length - 1];
      it[4] = 12.2;
      it[6] = 74;
      it[3] = 0;
      for (let i = 0; i < 54; i++) {
        const a = rnd() * TAU,
          q = Math.sqrt(rnd()) * 0.7,
          x = Math.cos(a) * q,
          z = Math.sin(a) * q,
          k = [1, 1, 7, 4, 6, 6, 0][Math.floor(rnd() * 7)],
          size = k === 1 ? R(8, 11) : R(3.6, 5.6);
        trees.push([s0, x * 12.2, forms[0].high(x, z) * 27 - 0.6, 0, size, size * ([4, 6].includes(k) ? 0.66 : 1), k, 1, rnd(), 16, z * 74, 0]);
      }
    }
    // Sea arches, stacks and yachts
    for (let i = 0; i < 46; i++) {
      const s0 = rnd() * L,
        side = rnd() < 0.5 ? -1 : 1,
        x0 = side * R(34, 330),
        k = [5, 5, 5, 3, 4][i % 5],
        w = k === 5 ? R(9, 13) : R(20, 38);
      if (land(t, s0, side) > 0.01 && Math.abs(x0) < 110) continue;
      if (!clear(s0, x0, 0, w * 0.6) || dots.some(([s, x, q]) => Math.hypot(s - s0, x - x0) < q + w)) continue;
      town.push([s0, x0, k === 5 ? -0.7 : -2.2, 0, w, w * (k === 5 ? 1 : 0.8), k, 1, rnd(), 16, 0, 0]);
      foam.push([s0, x0, 0, 0, w * 0.62, w * 0.5, 0, k === 5 ? 0.5 : 1, rnd(), 0, 0, 0]);
    }
    // Trees, palms and houses along the coast road
    for (let s = 0; s < L; s += 2.6)
      for (const side of [-1, 1]) {
        const l = land(t, s, side);
        if (l < 0.93) continue;
        const near = rnd() < 0.36,
          x = side * (near ? R(11.5, 15) : R(17, 56)),
          y = terrain(t, s, x);
        if (y < -2) continue;
        const k = near ? [1, 6, 4, 7, 6, 1][Math.floor(rnd() * 6)] : [0, 2, 0, 2, 3, 4][Math.floor(rnd() * 6)],
          size = k === 1 ? R(7.5, 10.5) : [4, 6, 7].includes(k) ? R(2.6, 4.2) : R(7, 12);
        trees.push([s, x, y - 0.35, 0, size, size * ([4, 6].includes(k) ? 0.64 : 1), k, R(0.92, 1.12), rnd(), 1, 0, 0]);
      }
    for (const [s, x, k, w] of O.homes)
      town.push([s, x, terrain(t, s, x) - 1.8, 0, w, w * 0.78, k, 1, rnd(), 1, 0, 0]);
    // Overhead footbridge of the resort
    const span = new Mesh();
    span.box(0, 8.6, 0, 30, 0.7, 4.2, white, 0);
    span.box(0, 9.5, -2.1, 30, 1.1, 0.12, [0.45, 0.8, 0.95], -0.8);
    span.box(0, 10.1, -2.1, 30, 0.12, 0.2, orange, 0);
    for (const x of [-12, 12]) span.plate([[x - 0.9, -1], [x + 0.9, -1], [x + 0.5, 8.4], [x - 0.5, 8.4]], 0, 1.6, white, 0);
    make('span', span, 900);
    for (const s of O.span) props.span.list.add(s, 0, 0, 0, 1, 1, 1, 0);
    return {
      props,
      trees: pack(trees, 12, L),
      town: pack(town, 12, L),
      foam: pack(foam, 12, L),
      dots: dots.map(([s, x, r]) => {
        return { s, x, r, at: frame(t, s) };
      }),
    };
  }

  function orbit(t) {
    const L = courses[t].len,
      O = layout(t),
      rnd = random(909 + (t - 2) * 131),
      R = (a, b) => a + rnd() * (b - a);
    const props = {};
    const make = (name, mesh, far = 1100, extra = {}) => (props[name] = { mesh, list: list(), far, ...extra });
    const w = [1, 1, 1],
      cyan = hex('#2fe6ff'),
      amber = hex('#ff9a24'),
      metal = hex('#8f9aa8');
    // Full ring around the track with an inner light band
    const ring = new Mesh();
    ring.hoop(13.6, 1.5, 3.2, 0, TAU, 40, w, -3);
    for (let i = 0; i < 20; i++) ring.hoop(12.78, 0.12, 0.5, ((i + 0.1) / 20) * TAU, ((i + 0.9) / 20) * TAU, 2, i > 2 && i < 7 ? amber : cyan, 4.6);
    for (let i = 0; i < 8; i++) {
      const a = ((i + 0.5) / 8) * TAU;
      ring.box(Math.cos(a) * 14.7, Math.sin(a) * 14.7, 0, 2.2, 2.2, 4.2, w, -2);
    }
    make('ring', ring, 1500);
    // Half arch that marks a checkpoint
    const arch = new Mesh();
    arch.hoop(9.7, 1.1, 1.3, 0, Math.PI, 26, w, -3);
    for (let i = 0; i < 12; i++) arch.hoop(9.08, 0.1, 0.8, ((i + 0.08) / 12) * Math.PI, ((i + 0.92) / 12) * Math.PI, 2, i === 5 || i === 6 ? amber : cyan, 12);
    for (let i = 0; i < 12; i++) arch.hoop(9.7, 0.5, 0.1, ((i + 0.15) / 12) * Math.PI, ((i + 0.85) / 12) * Math.PI, 2, i === 5 || i === 6 ? amber : cyan, 5, -0.7);
    make('arch', arch, 1200);
    make('finish', finishGate(w, LIME, 9, true), 1200);
    // Leaning pylons
    const fin = new Mesh();
    fin.plate([[0, -1.6], [1.5, -1.6], [3.7, 6.6], [2.7, 7.4], [1.9, 7.2]], 0, 0.9, w, -3);
    fin.plate([[0.05, 0.2], [0.28, 0.2], [2.12, 7.05], [1.9, 7.05]], -0.48, 0.06, cyan, 9);
    fin.box(2.9, 7.3, 0, 1.1, 0.3, 1, amber, 7);
    make('fin', fin, 800);
    // Pressurised module, 22 m long, lying along the track
    const pod = new Mesh();
    pod.tube([0, 0, -11], [0, 0, 11], 4.6, 4.6, w, -2, 20);
    pod.tube([0, 0, 11], [0, 0, 14], 4.6, 2.2, w, -3, 20);
    pod.tube([0, 0, -14], [0, 0, -11], 2.2, 4.6, w, -3, 20);
    for (const z of [-8, 0, 8]) pod.hoop(4.75, 0.4, 0.7, 0, TAU, 20, metal, -0.7, z);
    for (let i = 0; i < 10; i++) pod.box(-4.68, 0.6, -9 + i * 2, 0.12, 0.7, 1.1, i % 3 ? [1, 0.82, 0.5] : [0.5, 0.9, 1], i % 4 ? 5 : 1);
    for (let i = 0; i < 10; i++) pod.box(4.68, 0.6, -9 + i * 2, 0.12, 0.7, 1.1, i % 3 ? [1, 0.82, 0.5] : [0.5, 0.9, 1], i % 4 ? 5 : 1);
    pod.box(0, 5.6, 2, 1.4, 1.8, 3, w, -3);
    pod.tube([0, 6, 2], [0, 12, 2], 0.12, 0.05, metal, -0.6, 6);
    make('pod', pod, 1500);
    // Solar wing, 34 m by 9 m, standing upright
    const wing = new Mesh();
    for (const x of [-8.8, 8.8]) {
      wing.quad([x - 8, 0, -0.1], [x - 8, 9, -0.1], [x + 8, 9, -0.1], [x + 8, 0, -0.1], [1, 1, 1], -4, [[0, 0], [0, 9], [16, 9], [16, 0]]);
      wing.quad([x + 8, 0, 0.1], [x + 8, 9, 0.1], [x - 8, 9, 0.1], [x - 8, 0, 0.1], [1, 1, 1], -4, [[0, 0], [0, 9], [16, 9], [16, 0]]);
      wing.box(x, 0, 0, 16.4, 0.3, 0.3, metal, -0.7);
      wing.box(x, 9, 0, 16.4, 0.3, 0.3, metal, -0.7);
    }
    wing.box(0, 4.5, 0, 0.9, 12, 0.9, w, -3);
    make('wing', wing, 1600);
    // Lattice boom, 30 m long along x
    const boom = new Mesh();
    for (const [y, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) boom.tube([-15, y, z], [15, y, z], 0.13, 0.13, metal, -0.7, 5, false);
    for (let i = -7; i < 8; i++) {
      const x = i * 2,
        o = i % 2 ? 1 : -1;
      boom.tube([x, -1, -1], [x, 1, -1], 0.07, 0.07, metal, -0.6, 4, false);
      boom.tube([x, o, -1], [x + 2, -o, -1], 0.07, 0.07, metal, -0.6, 4, false);
      boom.tube([x, 1, -o], [x + 2, 1, o], 0.07, 0.07, metal, -0.6, 4, false);
      boom.tube([x, o, 1], [x + 2, -o, 1], 0.07, 0.07, metal, -0.6, 4, false);
    }
    make('boom', boom, 900);
    // Tower block built from machinery
    const stack = new Mesh();
    stack.box(0, 0, 0, 7, 46, 7, w, -3);
    for (let i = 0; i < 6; i++) {
      const y = -20 + i * 8;
      stack.box(0, y, 0, 9.4, 3, 9.4, w, -2);
      stack.box(0, y + 1.9, -4.75, 7, 0.24, 0.12, i % 2 ? amber : cyan, 7);
    }
    for (const [x, z] of [[-4, -4], [4, -4], [4, 4], [-4, 4]]) stack.tube([x, -25, z], [x, 25, z], 0.5, 0.5, metal, -0.7, 8);
    stack.tube([0, 23, 0], [0, 37, 0], 0.5, 0.1, metal, -0.7, 8);
    stack.box(0, 37, 0, 0.8, 0.8, 0.8, [1, 0.1, 0.06], 20);
    make('stack', stack, 1800);
    // Radio dish
    const dish = new Mesh();
    dish.tube([0, 0, 0], [0, 0, 1.6], 5.6, 0.9, w, -2, 24, false);
    dish.tube([0, 0, 1.6], [0, 0, 5], 0.5, 0.5, metal, -0.6, 8);
    dish.tube([0, 0, -3.6], [0, 0, 1.4], 0.08, 0.2, metal, -0.6, 6);
    dish.box(0, 0, -3.7, 0.7, 0.7, 0.7, [1, 0.2, 0.1], 5);
    make('dish', dish, 900);
    // The great wheel, radius 1, scaled by its instances
    const wheel = new Mesh();
    wheel.hoop(1, 0.09, 0.11, 0, TAU, 96, w, -2);
    wheel.hoop(0.93, 0.02, 0.07, 0, TAU, 96, w, -3);
    for (let i = 0; i < 96; i++) if (i % 3) wheel.hoop(0.951, 0.006, 0.022, ((i + 0.1) / 96) * TAU, ((i + 0.8) / 96) * TAU, 1, [1, 0.78, 0.42], 5);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU;
      wheel.tube([0, 0, 0], [Math.cos(a) * 0.96, Math.sin(a) * 0.96, 0], 0.03, 0.022, w, -3, 10);
    }
    wheel.tube([0, 0, -0.22], [0, 0, 0.22], 0.15, 0.15, w, -2, 28);
    wheel.tube([0, 0, -0.5], [0, 0, -0.22], 0.04, 0.1, w, -3, 16);
    wheel.hoop(0.158, 0.012, 0.02, 0, TAU, 28, cyan, 8, -0.1);
    make('wheel', wheel, 2600);
    // Debris
    const rock = new Mesh();
    rock.box(0, 0, 0, 1, 0.6, 0.8, w, -3);
    rock.box(0.4, 0.3, 0.1, 0.5, 0.4, 0.5, metal, -0.6);
    rock.quad([-0.5, 0.31, -0.4], [-0.5, 0.31, 0.4], [-1.8, 0.31, 0.5], [-1.7, 0.31, -0.3], w, -4);
    make('scrap', rock, 520);
    const add = (n, ...a) => props[n].list.add(...a);

    add('finish', 0.6, 0, 0, 0, 1, 1, 1, 0);
    for (let k = 1; k < 6; k++) add('arch', (k * L) / 6, 0, 0, 0, 1, 1, 1, 0);
    for (let s = 47; s < L; s += 94) for (const side of [-1, 1]) add('fin', s, side * 8.9, 0, 0, side, 1, 1, 0);
    // A docking corridor at the start, ring sections later in the lap
    for (const s of O.ring) add('ring', s, 0, 0.5, R(0, 1) > 2 ? 0 : 0, 1, 1, 1, 0);
    for (let i = 0; i < 44; i++) {
      const s = (i / 44) * L + R(-20, 20),
        side = i % 2 ? 1 : -1,
        near = R(24, 46);
      const kind = i % 4;
      if (kind === 0) {
        add('pod', s, side * near, R(-6, 9), R(-0.15, 0.15), 1, 1, 1, 0);
        add('boom', s, side * (near - 15), R(-3, -2), 0, 1.0, 1, 1, 64);
        add('wing', s + 20, side * (near + 14), R(4, 12), side * 0.5, 1, 1.2, 1, 0);
      } else if (kind === 1) {
        add('stack', s, side * (near + 12), R(-8, 12), R(0, 1), 1, 1, 1, 0);
        add('dish', s - 3, side * (near + 5), R(8, 18), side * 0.5 + 0.3, 1, 1, 1, 0);
        add('boom', s, side * (near - 5), -2.6, 0, 1.2, 1.2, 1.2, 64);
      } else if (kind === 2) {
        for (let j = 0; j < 3; j++) add('wing', s + j * 15, side * (near + 16), R(5, 7) + j * 2, side * 0.62, 1.1, 1.9, 1, 0);
        add('boom', s + 15, side * (near + 2), 1, 0, 1.6, 1, 1, 0);
        add('pod', s + 15, side * (near + 34), 2, 0.4, 1.4, 1.4, 1.4, 0);
      } else {
        add('stack', s, side * (near + 60), R(-10, 30), R(0, 1), 1.9, 2.4, 1.9, 0);
        add('pod', s - 10, side * (near + 8), R(12, 20), 1.2, 0.8, 0.8, 0.8, 0);
      }
    }
    for (let i = 0; i < 170; i++) {
      const side = rnd() < 0.5 ? -1 : 1,
        k = R(0.4, 2.4);
      add('scrap', rnd() * L, side * R(13, 90), R(-22, 34), R(0, 6), k, k, k, 8, w, rnd());
    }
    for (const [s, x, h, yaw, r, spin] of O.wheel) add('wheel', s, x, h, yaw, r, r, r, 5, w, spin);
    ramps(t, make, [0.75, 0.8, 0.9], amber, 7);
    return { props };
  }

  // The two last built courses stay in memory
  let worlds = {};
  function build(t) {
    if (worlds[t]) return worlds[t];
    const old = Object.keys(worlds);
    if (old.length > 1) delete worlds[old.find((k) => +k !== t)];
    const w = [seoul, ocean, orbit][courses[t].world](t),
      L = courses[t].len;
    for (const k in w.props) {
      const p = w.props[k];
      p.data = p.mesh.data();
      p.verts = p.data.length / 12;
      p.inst = pack(p.list, 12, L);
      delete p.mesh;
      delete p.list;
    }
    return (worlds[t] = w);
  }

  // Cross sections swept along the track: x, h, normal, position on the
  // outline, end of the segment, material and lane side.
  function sweep(t) {
    t = courses[t].world;
    const v = [];
    const run = (pts, mat, side = 0, flip = 1) => {
      let d = 0;
      for (let i = 0; i < pts.length - 1; i++) {
        const [x0, y0] = pts[i],
          [x1, y1] = pts[i + 1],
          l = Math.hypot(x1 - x0, y1 - y0),
          n = [(-(y1 - y0) / l) * flip, ((x1 - x0) / l) * flip];
        const a = [x0, y0, d],
          b = [x1, y1, d + l];
        for (const [p, e] of [[a, 0], [b, 0], [b, 1], [a, 0], [b, 1], [a, 1]]) v.push(p[0], p[1], n[0], n[1], p[2], e, mat, side);
        d += l;
      }
    };
    const both = (pts, mat, flip = 1) => {
      run(mirror(pts), mat, -1, -flip);
      run(pts, mat, 1, flip);
    };
    if (t === 0) {
      // Concrete barrier, light line, LED chevron wall, underpass
      both([[7.75, 0], [7.9, 0.28], [8.08, 0.9], [8.36, 0.9], [8.5, 0.25], [8.62, -0.35]], 0);
      both([[8.1, 0.9], [8.1, 1.0], [8.34, 1.0], [8.34, 0.9]], 1);
      both([[8.12, 1.02], [8.12, 2.5]], 2);
      run([[-10.9, -0.35], [-10.9, 7.0], [-9.7, 7.9], [9.7, 7.9], [10.9, 7.0], [10.9, -0.35]], 3, 0, -1);
    } else if (t === 1) {
      both([[7.72, 0], [7.8, 0.7], [8.12, 0.76], [8.3, 0.7], [8.34, -0.2]], 0);
      both([[7.86, 1.12], [7.96, 1.2], [8.06, 1.12], [7.96, 1.04], [7.86, 1.12]], 1);
      both([[8.34, -0.2], [8.6, -0.3], [8.6, -0.95], [5.9, -1.5], [0, -1.7]], 4);
      both([[7.96, 1.22], [7.96, 2.5]], 2);
      // Inner rails of the forked lanes
      run([[0.28, 0], [0.2, 0.7], [-0.12, 0.76], [-0.3, 0.7], [-0.34, -0.2], [-0.6, -0.95], [0.6, -1.5]], 5, 1, -1);
      run(mirror([[0.28, 0], [0.2, 0.7], [-0.12, 0.76], [-0.3, 0.7], [-0.34, -0.2], [-0.6, -0.95], [0.6, -1.5]]), 5, -1, 1);
    } else {
      both([[7.55, 0], [7.95, 0.12], [8.5, 0.75], [9.0, 1.75], [9.25, 2.6], [9.5, 2.6], [9.3, 1.4], [8.7, 0.1], [8.2, -0.7]], 0);
      both([[9.16, 2.62], [9.28, 2.78], [9.46, 2.78], [9.56, 2.62]], 1);
      both([[8.02, 0.18], [8.44, 0.68]], 2);
      both([[9.7, 3.1], [9.8, 3.2], [9.9, 3.1], [9.8, 3.0], [9.7, 3.1]], 5);
      both([[8.2, -0.7], [5.5, -1.1], [3.2, -2.5], [0, -2.5]], 4);
    }
    return { data: new Float32Array(v), verts: v.length / 8 };
  }

  return { STEP, START, LIFT, SEA, path, frame, build, sweep, terrain, land, layout, river, pan, tunnel, ramp, random, hex, smooth, clamp, CURVE };
})();
