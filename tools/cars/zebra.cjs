"use strict";
// How true are the reflections in the paint? Zebra stripes at the left, wrong degrees at the right (blue 0, yellow 4, red 8 and more), against the solid itself.
//   node tools/cars/zebra.cjs car-1.bin b out.png [--rows true,0,1,1p --eye x,y,z --to x,y,z --fov 15 --w 760 --h 560 --pic relief.webp]
// rows: true = the solid, 0 and 1 = steps of detail, p = without the relief picture. Shut lines and glued-on parts are always red: the solid does not know them
const path = require("node:path");
const { read } = require("./pack.cjs"), { tree, shooter } = require("./rays.cjs"), { solidOf, gradient } = require("./solid.cjs");
const sharp = require(path.join(path.dirname(process.execPath), "node_modules", "sharp"));
const [, , file, shape, out, ...rest] = process.argv, opt = {};
for (let i = 0; i < rest.length; i += 2) opt[rest[i].replace(/^--/, "")] = rest[i + 1];
const V = (s) => s.split(",").map(Number), eye0 = V(opt.eye || "4.09,1.69,6.22"), to0 = V(opt.to || "0.9,0.62,1.75"), fov = +(opt.fov || 15), W = +(opt.w || 760), H = +(opt.h || 560), rows = (opt.rows || "true,0,1,1p").split(",");
const { hypot, min, max, floor, sqrt, acos, PI, tan, sin } = Math; // stripes: by the height and the length of the reflected ray
(async () => {
  const M = read(file), size = M.head.size, A = path.join(__dirname, "shape-" + shape + ".cjs"), name = "body", f = solidOf(A, require(A).plan.find((p) => p.name === "body").solid);
  const art = opt.pic || path.join(__dirname, "..", "..", "ui", "art", "car-" + "abc".indexOf(shape) + ".webp"), { data: pic, info } = await sharp(art).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const eye = eye0.map((v) => v * size), to = to0.map((v) => v * size), F = to.map((v, k) => v - eye[k]), l = hypot(...F), fw = F.map((v) => v / l), cr = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], r0 = cr(fw, [0, 1, 0]), rl = hypot(...r0), R = r0.map((v) => v / rl), U = cr(R, fw), kk = tan((fov * PI) / 360);
  const buf = Buffer.alloc(W * 2 * H * rows.length * 3), trees = {};
  for (let row = 0; row < rows.length; row++) {
    const what = rows[row], lod = what === "true" ? 0 : parseInt(what), plain = what.endsWith("p");
    if (!trees[lod]) { const t = []; for (const p of M.head.parts) if (p.lod === lod && p.name === "body") for (let i = p.first; i < p.first + p.count; i++) t.push(M.t[i]); trees[lod] = { t: Uint32Array.from(t), tr: tree(M.p, Uint32Array.from(t)) }; }
    const { t, tr } = trees[lod], { shoot, hit } = shooter(tr), g = [0, 0, 0, 0];
    let sum = 0, n = 0;
    const all = [];
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const sx = ((x + 0.5) / W) * 2 - 1, sy = 1 - ((y + 0.5) / H) * 2, d = [0, 1, 2].map((k) => fw[k] + R[k] * sx * kk * (W / H) + U[k] * sy * kk), dl = hypot(...d), D = d.map((v) => v / dl), id = shoot(...eye, ...D, 99);
      const at = ((row * H + y) * W * 2 + x) * 3, put = (a, r, g, b) => { buf[a] = r; buf[a + 1] = g; buf[a + 2] = b; };
      if (id < 0) { put(at, 60, 60, 60); put(at + W * 3, 60, 60, 60); continue; }
      const [a, b, c] = [t[id * 3], t[id * 3 + 1], t[id * 3 + 2]], u = hit.u, v = hit.v, w = 1 - u - v, mt = M.mat[a * 4];
      let N = [0, 1, 2].map((k) => M.n[a * 3 + k] * w + M.n[b * 3 + k] * u + M.n[c * 3 + k] * v), nl = hypot(...N); N = N.map((q) => q / nl);
      const P = [0, 1, 2].map((k) => (eye[k] + D[k] * hit.t) / size), mir = P[0] < 0 ? -1 : 1;
      let mark = 1;
      if (!plain && what !== "true") {
        const X = max(0, min(info.width - 1.001, (M.uv[a * 2] * w + M.uv[b * 2] * u + M.uv[c * 2] * v) * info.width - 0.5)), Y = max(0, min(info.height - 1.001, (M.uv[a * 2 + 1] * w + M.uv[b * 2 + 1] * u + M.uv[c * 2 + 1] * v) * info.height - 0.5)), i = floor(X), j = floor(Y), fx = X - i, fy = Y - j, q = (o) => { const e = (j * info.width + i) * 3 + o, s = info.width * 3; return (pic[e] * (1 - fx) + pic[e + 3] * fx) * (1 - fy) + (pic[e + s] * (1 - fx) + pic[e + s + 3] * fx) * fy; };
        const rx = (q(0) - 128) / 127, ry = (q(1) - 128) / 127, rz = sqrt(max(0.02, 1 - rx * rx - ry * ry)), ta = [0, 1, 2].map((k) => M.tan[a * 4 + k]), s = M.tan[a * 4 + 3] < 0 ? -1 : 1, B = cr(N, ta).map((e) => e * s), O = N.map((e, k) => ta[k] * rx + B[k] * ry + e * rz), ol = hypot(...O);
        N = O.map((e) => e / ol);
      }
      // the solid
      let [px, py, pz] = [P[0] * mir, P[1], P[2]];
      gradient(f, px, py, pz, 3e-4, g);
      if (g[3] > 0.05) { const s = max(-0.02, min(0.02, f(px, py, pz) / g[3])); px -= g[0] * s; py -= g[1] * s; pz -= g[2] * s; }
      gradient(f, px, py, pz, 0.0034, g);
      const G = [g[0] * mir, g[1], g[2]];
      if (what === "true") N = G;
      const dn = D[0] * N[0] + D[1] * N[1] + D[2] * N[2], r = D.map((e, k) => e - 2 * dn * N[k]);
      const z = sin(r[1] * 34) * 0.5 + 0.5, z2 = sin(r[2] * 22 + 1) * 0.5 + 0.5, k = min(1, max(0, (z - 0.5) * 4 + 0.5)), k2 = min(1, max(0, (z2 - 0.5) * 4 + 0.5));
      if (mt > 1) put(at, 40 + 40 * k, 40 + 40 * k, 48 + 40 * k);
      else put(at, 60 + 190 * k, 90 + 90 * k + 60 * k2, 90 + 150 * k2);
      const e = (acos(max(-1, min(1, N[0] * G[0] + N[1] * G[1] + N[2] * G[2]))) * 180) / PI, h = min(1, e / 8);
      if (mt > 1) put(at + W * 3, 25, 25, 30); else { put(at + W * 3, 255 * min(1, h * 2), 255 * min(1, max(0, 2 - 2 * h)) * (h > 0.5 ? 1 : h * 2 * 0.8 + 0.05), h < 0.12 ? 60 : 0); sum += e; n++; all.push(e); }
    }
    all.sort((a, b) => a - b);
    console.log(what.padEnd(5), "paint points", n, "mean", (sum / n).toFixed(2), "median", all[n >> 1].toFixed(2), "90 %", all[floor(n * 0.9)].toFixed(2), "97 %", all[floor(n * 0.97)].toFixed(2), "over 1.5:", ((all.filter((e) => e > 1.5).length / n) * 100).toFixed(1) + " %");
  }
  await sharp(buf, { raw: { width: W * 2, height: H * rows.length, channels: 3 } }).png().toFile(out);
})();
