'use strict';
// Meshes of the eight bolted wings, one per trait, after their pictures on
// the part cards. Metres round the middle of the wing: x right, y up, z
// backwards. drop is the height of the wing above the tail of the car, close
// brings the stays nearer to each other.
//
// A vertex holds position, normal and four values: shade, two coordinates
// and the kind. For solid kinds the coordinates measure the distance to the
// next part, so that joints get darker towards each other. Shadows and lamps
// are flat quads that fade out to zero at their own edge.
const vtWing = (() => {
  const CARBON = 0,
    PAINT = 1,
    DARK = 2,
    SILVER = 3,
    SHADOW = 4,
    STRIP = 5;
  const FAR = [1, 9, 9];
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
    dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
    cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
    unit = (a) => {
      const l = Math.hypot(...a) || 1;
      return [a[0] / l, a[1] / l, a[2] / l];
    },
    mean = (r) => [0, 1, 2].map((k) => r.reduce((s, p) => s + p[k], 0) / r.length),
    steps = (n, f) => Array.from({ length: n + 1 }, (_, i) => f(i / n));

  function build(t, drop, close = 1) {
    const flat = [],
      body = [],
      glow = [];
    const put = (to, p, n, c, kind) => to.push(p[0], p[1], p[2], n[0], n[1], n[2], c[0], c[1], c[2], kind);
    // Closed rings joined to a smooth skin, with a lid at both ends
    function skin(rings, kind, near = () => FAR, lids = true) {
      const m = rings[0].length,
        mid = rings.map(mean),
        norm = rings.map((r, i) =>
          r.map((p, j) => {
            const a = rings[Math.max(0, i - 1)][j],
              b = rings[Math.min(rings.length - 1, i + 1)][j],
              n = unit(cross(sub(b, a), sub(r[(j + 1) % m], r[(j + m - 1) % m])));
            return dot(n, sub(p, mid[i])) < 0 ? [-n[0], -n[1], -n[2]] : n;
          }),
        );
      for (let i = 0; i + 1 < rings.length; i++)
        for (let j = 0; j < m; j++) {
          const k = (j + 1) % m;
          for (const [a, b] of [[i, j], [i + 1, j], [i + 1, k], [i, j], [i + 1, k], [i, k]]) put(body, rings[a][b], norm[a][b], near(rings[a][b]), kind);
        }
      if (!lids) return;
      for (const [i, o] of [[0, 1], [rings.length - 1, rings.length - 2]]) {
        const n = unit(sub(mid[i], mid[o]));
        for (let j = 0; j < m; j++) for (const p of [mid[i], rings[i][j], rings[i][(j + 1) % m]]) put(body, p, n, near(p), kind);
      }
    }
    // Wing profile: round at the front, thin at the back, hollow above.
    // x, y, z of the middle, chord, thickness, tilt, how square it is
    const ring = ([x, y, z, c, h, tilt = 0, square = 0]) =>
      steps(17, (k) => k * 2 * Math.PI)
        .slice(0, -1)
        .map((a) => {
          const pow = (v) => Math.sign(v) * Math.abs(v) ** (1 - square * 0.72),
            e = pow(Math.cos(a)),
            f = e * c * 0.5,
            g = pow(Math.sin(a)) * h * 0.5 * (square ? 1 : 0.68 - 0.32 * e) - (square ? 0 : h * 0.35 * (1 - e * e));
          return [x, y + g * Math.cos(tilt) + f * Math.sin(tilt), z + f * Math.cos(tilt) - g * Math.sin(tilt)];
        });
    const blade = (n, f, kind, near) => skin(steps(n, (k) => ring(f(k))), kind, near);
    // Outline with rounded corners, in z and y
    const outline = (pts, r) =>
      pts.flatMap((p, i) => {
        const a = pts[(i + pts.length - 1) % pts.length],
          b = pts[(i + 1) % pts.length],
          to = (q) => {
            const l = Math.hypot(q[0] - p[0], q[1] - p[1]),
              k = Math.min(0.45, r / l);
            return [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k];
          },
          u = to(a),
          v = to(b);
        return steps(4, (k) => [0, 1].map((d) => u[d] * (1 - k) ** 2 + 2 * p[d] * k * (1 - k) + v[d] * k * k));
      });
    // End plate on both sides. lean moves it outwards with height, at is the
    // place where the blade meets it: z, y, half chord
    function plates(x, pts, w, kind, at, lean = 0, r = 0.05) {
      const loop = outline(pts, r),
        cz = loop.reduce((s, p) => s + p[0], 0) / loop.length,
        cy = loop.reduce((s, p) => s + p[1], 0) / loop.length;
      const edge = (o, k) => (s) => loop.map(([z, y]) => [s * (x + o + lean * y), cy + (y - cy) * k, cz + (z - cz) * k]);
      const near = (p) => [1, (p[2] - at[0]) / at[2], (p[1] - at[1]) / 0.06];
      for (const s of [-1, 1]) skin([edge(-w, 0.955), edge(-w * 0.45, 1), edge(w * 0.45, 1), edge(w, 0.955)].map((f) => f(s)), kind, near);
    }
    // Stay from the blade down to a flat foot on the tail, both sides.
    // top: height where it meets the blade, out: how far the foot stands out
    function stays(x0, top, out = 0.05, bow = 0.06, wide = 1) {
      const x = x0 * close,
        deep = (k) => 0.07 + 0.045 * k * k,
        at = (k) => [x + out * k, top + 0.012 - (top + 0.012 + drop) * k, 0.05 - 0.13 * k + bow * Math.sin(k * Math.PI)],
        loop = ([px, y, z], w, d, sh) => Object.assign(steps(14, (q) => q * 2 * Math.PI).slice(0, -1).map((a) => [px + Math.cos(a) * w, y, z + Math.sin(a) * d]), { sh });
      for (const s of [-1, 1]) {
        const rings = steps(9, (k) => loop(at(k * 0.93), 0.017 * wide, deep(k * 0.93), 0.4 + 0.6 * Math.min(1, k * 2.6)));
        const f = at(1);
        // The foot widens in a small curve and ends on the paint
        for (const [y, w, d, sh] of [[0.03, 0.026, 0.13, 0.95], [0.016, 0.05, 0.155, 0.9], [0.004, 0.06, 0.168, 0.7], [-0.012, 0.062, 0.17, 0.45]]) rings.push(loop([f[0], f[1] + y, f[2]], w * wide, d, sh));
        const shade = new Map(rings.flatMap((r) => r.map((p) => [p, [r.sh, 9, 9]])));
        for (const r of rings) for (const p of r) p[0] *= s;
        skin(rings, DARK, (p) => shade.get(p) || FAR);
        // Soft contact shadow, a tight one and a wide one, on the falling tail
        for (const [w, d, a, up] of [[0.14, 0.27, 0.92, 0.006], [0.28, 0.44, 0.58, 0]]) shadow([s * (f[0] + 0.012), f[1] + up - 0.008, f[2]], [w * wide, 0, 0], [0, -d * 0.34, d], a);
      }
    }
    function shadow(c, u, v, a) {
      for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) put(flat, [0, 1, 2].map((k) => c[k] + u[k] * i + v[k] * j), [0, 1, 0], [a, i, j], SHADOW);
    }
    // Thin light along a line. f gives a point for 0 to 1, up the direction
    // across it; the glow reaches wide to both sides and the ends fade out
    function strip(f, n = 1, bright = 1, wide = 0.046, up = [0, 1, 0]) {
      const row = steps(n, (k) => [f(k), k * 2 - 1]);
      for (let i = 0; i < n; i++)
        for (const [a, e] of [[i, -1], [i + 1, -1], [i + 1, 1], [i, -1], [i + 1, 1], [i, 1]]) {
          const [p, s] = row[a];
          put(glow, [0, 1, 2].map((k) => p[k] + up[k] * e * wide + (k === 2 ? 0.014 : 0)), [0, 0, 1], [bright, s, e], STRIP);
        }
    }
    // Back edge of a profile
    const back = ([x, y, z, c, , tilt = 0]) => [x, y + Math.sin(tilt) * c * 0.5, z + Math.cos(tilt) * c * 0.5];
    const line = (f, a, b, n, ...rest) => strip((k) => back(f(a + (b - a) * k)), n, ...rest);
    // The whole wing darkens the tail and the rear window a little
    const below = (w, a = 0.42, d = 0.34) => shadow([0, -drop * 0.72, -0.1], [w, 0, 0], [0, -d * 0.42, d], a);
    const meet = (x) => (p) => [1, (Math.abs(p[0]) - x) / 0.05, 0];

    if (t === 0) {
      // Slip: one long thin blade between tall slim fins
      const f = (k) => [(k * 2 - 1) * 1.19, 0, 0, 0.35, 0.05, 0.1];
      blade(8, f, CARBON, meet(1.19));
      // A narrow lip in the colour of the car along the back edge
      const g = (k) => [(k * 2 - 1) * 1.18, 0.03, 0.155, 0.085, 0.028, 0.5];
      blade(8, g, PAINT, meet(1.19));
      line(g, 0.12, 0.88, 6);
      plates(1.2, [[-0.21, -0.1], [-0.16, 0.05], [0.12, 0.12], [0.26, 0.25], [0.31, 0.24], [0.27, -0.07], [0.2, -0.12]], 0.016, PAINT, [0, 0, 0.19], 0.18);
      stays(0.52, -0.02);
      below(1.1);
    } else if (t === 1) {
      // Drift: two halves that sweep up and out, joined by a slim bar
      for (const s of [-1, 1]) {
        const f = (k) => [s * (0.17 + k * 1.09), 0.02 + 0.27 * k ** 1.25, -0.02 + 0.07 * k, 0.24 + 0.13 * k - 0.25 * Math.max(0, k - 0.86), 0.05 - 0.014 * k, 0.16];
        blade(10, f, PAINT, (p) => [1, (Math.abs(p[0]) - 0.17) / 0.07, 0]);
        line(f, 0.1, 0.94, 7, 1, 0.06);
      }
      blade(4, (k) => [(k * 2 - 1) * 0.21, 0.018, 0, 0.17, 0.045, 0.1], DARK);
      stays(0.44, 0.05, 0.07);
      below(1);
    } else if (t === 2) {
      // Air: a light metal blade that tapers to small upturned tips
      const f = (k) => {
        const u = k * 2 - 1,
          a = Math.abs(u),
          tip = Math.max(0, a - 0.8) / 0.2;
        return [u * 1.24 - Math.sign(u) * 0.035 * tip * tip, 0.02 * a + 0.13 * tip ** 2, 0.05 * a, 0.37 - 0.15 * a * a - 0.08 * tip, 0.052 - 0.02 * a, 0.12];
      };
      blade(26, f, SILVER);
      for (const a of [0.2, 0.52]) line(f, a, a + 0.28, 5, 0.9);
      stays(0.42, -0.02);
      below(0.95);
    } else if (t === 3) {
      // Burst: one plank with both ends curling up
      const f = (k) => {
        const u = k * 2 - 1,
          a = Math.abs(u);
        return [u * 1.22 - Math.sign(u) * 0.05 * a ** 6, -0.03 + 0.24 * a ** 3, 0.03 * a, 0.36 - 0.13 * a ** 4, 0.066 - 0.026 * a, 0.14];
      };
      blade(24, f, CARBON);
      const g = (k) => {
        const [x, y, , c] = f(0.03 + k * 0.94);
        return [x, y + 0.045, c * 0.43, 0.075, 0.026, 0.55];
      };
      blade(20, g, PAINT);
      line(f, 0.06, 0.94, 16, 1, 0.06);
      stays(0.46, -0.05, 0.05, 0.05, 1.2);
      below(0.95);
    } else if (t === 4) {
      // Guard: a thick beam between two solid blocks
      const f = (k) => [(k * 2 - 1) * 1.12, 0.01, 0.02, 0.33, 0.12, 0.04, 0.75];
      blade(4, f, CARBON, meet(1.12));
      const g = (k) => [(k * 2 - 1) * 0.94, 0.07, 0.03, 0.26, 0.04, 0.04, 0.6];
      blade(4, g, PAINT);
      for (const s of [-1, 1]) {
        skin([[1.09, 0.9], [1.115, 1], [1.235, 1], [1.26, 0.9]].map(([x, k]) => ring([s * x, 0.015, 0.03, 0.45 * k, 0.25 * k, 0, 0.8])), PAINT, (p) => [1, (p[2] - 0.02) / 0.2, (p[1] - 0.01) / 0.09 + (Math.abs(p[0]) > 1.2 ? 9 : 0)]);
        strip((k) => [s * (0.52 + 0.36 * k), 0.008, 0.188], 1, 1, 0.05);
        strip((k) => [s * 1.176, 0.075 - 0.12 * k, 0.257], 1, 0.9, 0.042, [1, 0, 0]);
      }
      stays(0.5, -0.04, 0.06, 0.04, 1.7);
      below(1.05, 0.5);
    } else if (t === 5) {
      // Flow: a crescent that bends down to thin tips
      const f = (k) => {
        const a = (k * 2 - 1) * 1.32,
          u = Math.abs(k * 2 - 1);
        return [(1.24 * Math.sin(a)) / Math.sin(1.32), 0.14 - 0.3 * ((1 - Math.cos(a)) / (1 - Math.cos(1.32))), 0.05 * u, 0.36 - 0.24 * u ** 3, 0.056 - 0.03 * u, 0.16];
      };
      blade(28, f, PAINT);
      line(f, 0.03, 0.97, 24, 1, 0.055);
      stays(0.55, 0.075, 0.05, 0.09);
      below(0.9);
    } else if (t === 6) {
      // Pulse: two coils between a middle block and the outer blades
      for (const s of [-1, 1]) {
        const f = (k) => [s * (0.62 + 0.57 * k), 0.01, 0.01, 0.32, 0.055, 0.1];
        blade(4, f, CARBON, (p) => [1, Math.min(Math.abs(p[0]) - 0.62, 1.19 - Math.abs(p[0])) / 0.05, 0]);
        // Winding with six thin bright turns
        const coil = (x, r) => steps(14, (q) => q * 2 * Math.PI).slice(0, -1).map((a) => [s * x, 0.01 + Math.sin(a) * r, 0.03 + Math.cos(a) * r]);
        const rings = [[0.24, 0.05], [0.26, 0.078], [0.29, 0.078], [0.3, 0.058]];
        for (let i = 0; i < 6; i++) rings.push([0.315 + i * 0.042, 0.052], [0.325 + i * 0.042, 0.066], [0.34 + i * 0.042, 0.066], [0.35 + i * 0.042, 0.052]);
        rings.push([0.575, 0.058], [0.585, 0.078], [0.62, 0.078], [0.635, 0.05]);
        skin(rings.map(([x, r]) => coil(x, r)), DARK, (p) => [Math.hypot(p[1] - 0.01, p[2] - 0.03) < 0.056 ? 0.45 : 1, 9, 9]);
        for (let i = 0; i < 5; i++) strip((k) => [s * (0.3535 + i * 0.042), 0.062 - 0.104 * k, 0.082 + 0.02 * Math.sin(k * Math.PI)], 4, 0.9, 0.019, [1, 0, 0]);
      }
      skin([[-0.25, 0.9], [-0.23, 1], [0.23, 1], [0.25, 0.9]].map(([x, k]) => ring([x, 0.012, 0.02, 0.28 * k, 0.12 * k, 0, 0.75])), PAINT);
      plates(1.2, [[-0.18, -0.09], [-0.19, 0.03], [0.1, 0.13], [0.24, 0.26], [0.29, 0.25], [0.25, -0.04], [0.19, -0.1]], 0.02, PAINT, [0.01, 0.01, 0.18], 0.2);
      stays(0.44, -0.05, 0.05, 0.05);
      below(1.05);
    } else {
      // Rush: two blades one above the other in tall frames
      const f = (k) => [(k * 2 - 1) * 1.17, 0, 0.02, 0.36, 0.055, 0.14],
        g = (k) => [(k * 2 - 1) * 1.17, 0.245, 0.06, 0.25, 0.045, 0.3];
      blade(8, f, CARBON, meet(1.17));
      blade(8, g, PAINT, meet(1.17));
      line(f, 0.1, 0.9, 6, 0.85);
      line(g, 0.1, 0.9, 6);
      plates(1.185, [[-0.2, -0.1], [-0.19, 0.17], [-0.08, 0.33], [0.23, 0.36], [0.27, 0.3], [0.24, -0.08], [0.18, -0.12]], 0.018, DARK, [0.03, 0.02, 0.19], 0.03);
      stays(0.5, -0.025, 0.06);
      below(1.1, 0.48);
    }
    const all = [flat, body, glow];
    return { data: new Float32Array(all.flat()), n: all.map((v) => v.length / 10) };
  }
  return { build };
})();
