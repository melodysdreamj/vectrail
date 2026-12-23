"use strict";
// Builds a car: node tools/cars/build.cjs a|b|c [out.bin] [--quick]
//   quick: coarse and without pictures, for looking at the shape
//   --no-pic: all three steps, the relief picture left as it is
// The relief picture goes to ui/art/car-<n>.webp, or beside the model when that is written elsewhere
const path = require("node:path"), fs = require("node:fs");
const S = require("./solid.cjs"), { write } = require("./pack.cjs"), wheel = require("./wheel.cjs"), { tree, shooter } = require("./rays.cjs"), bake = require("./bake.cjs");
const SIZE = 2.7 / 2.4; // metres for one unit of the shapes
const WHEELS = ["tyre", "rim", "disc", "caliper"];
const UNDER = 8, GLASS = 3, LAMPS = [4, 5, 9];
const ART = path.join(__dirname, "..", "..", "ui", "art");
const MODELS = path.join(__dirname, "..", "..", "..", "cars-work", "models");

// Shade in the corners of the wheel: how much of the sky each one sees past the other parts
function corners(list) {
  const P = [], T = [];
  for (const { mesh: M } of list) { const b = P.length / 3; for (const v of M.p) P.push(v); for (const v of M.t) T.push(v + b); }
  if (!T.length) return;
  const { shoot, hit } = shooter(tree(P, T)), N = 40;
  for (const { name, mesh: M } of list) {
    if (name === "tyre") continue;
    M.set("shade", 1, M.p.length / 3);
    for (let i = 0; i < M.p.length / 3; i++) {
      if (!M.shade[i]) continue;
      const n = M.n.slice(i * 3, i * 3 + 3), o = [0, 1, 2].map((k) => M.p[i * 3 + k] + n[k] * 1.5e-3);
      let open = 0;
      for (let j = 0; j < N; j++) {
        const q = (j + 0.5) / N, r = Math.sqrt(q), f = j * 2.39996323, c = [r * Math.cos(f), r * Math.sin(f), Math.sqrt(1 - q)], s = n[2] >= 0 ? 1 : -1, a = -1 / (s + n[2]), b = n[0] * n[1] * a;
        const d = [(1 + s * n[0] * n[0] * a) * c[0] + b * c[1] + n[0] * c[2], s * b * c[0] + (s + n[1] * n[1] * a) * c[1] + n[1] * c[2], -s * n[0] * c[0] - n[1] * c[1] + n[2] * c[2]];
        open += shoot(...o, ...d, 0.4, null, true) < 0 ? 1 : 0.6 * (hit.t / 0.4);
      }
      M.shade[i] *= open / N;
    }
  }
}
// How often a place is seen: from all sides and from above, seldom from below
const VIEWS = [];
for (const [y, n, w] of [[-0.12, 12, 0.3], [0.08, 16, 1], [0.3, 14, 1], [0.6, 8, 0.7], [0.95, 1, 0.5]]) for (let i = 0; i < n; i++) { const a = ((i + 0.5) / n) * 2 * Math.PI, r = Math.sqrt(1 - y * y); VIEWS.push([r * Math.cos(a), y, r * Math.sin(a), w]); }
function watcher(list, hidden = () => false) {
  // all solids so far, both halves
  const P = new Float32Array(list.reduce((s, M) => s + M.pos.length * 2, 0)), T = new Uint32Array(list.reduce((s, M) => s + M.tri.length * 2, 0));
  let b = 0, c = 0;
  for (const M of list) for (const s of [1, -1]) {
    for (let i = 0; i < M.pos.length; i++) P[b * 3 + i] = i % 3 ? M.pos[i] : s * M.pos[i];
    for (let t = 0; t < M.tri.length; t += 3) (T[c + t] = M.tri[t] + b), (T[c + t + 1] = M.tri[t + (s > 0 ? 1 : 2)] + b), (T[c + t + 2] = M.tri[t + (s > 0 ? 2 : 1)] + b);
    b += M.pos.length / 3; c += M.tri.length;
  }
  const { shoot } = shooter(tree(P, T));
  return (x, y, z, nx, ny, nz) => { if (hidden(x, y, z)) return 0; let s = 0, all = 0; for (const [a, b, c, w] of VIEWS) { const d = a * nx + b * ny + c * nz; all += w * 0.25; if (d > 0.05 && shoot(x + nx * 2e-3, y + ny * 2e-3, z + nz * 2e-3, a, b, c, 9, null, true) < 0) s += d * w; } return Math.min(1, s / all); };
}
async function build(which, out, { quick = false, pic = !quick } = {}) {
  const file = path.join(__dirname, "shape-" + which + ".cjs"), A = require(file), t0 = Date.now(), log = (...a) => console.log(((Date.now() - t0) / 1000).toFixed(1).padStart(6) + " s", ...a), crew = new S.Crew(), list = [], pieces = [], name = "car-" + "abc".indexOf(which) + ".webp";
  const home = path.resolve(path.dirname(out)) === path.resolve(MODELS), art = home ? path.join(ART, name) : path.resolve(out).replace(/[.]bin$/, ".webp");
  try {
    return await work();
  } finally { await crew.close(); }
  async function work() {
    const jobs = [], solid = [];
    for (const p of A.plan) {
      const M = await S.mesh(crew, file, S.nameOf(p), { h: p.h * (quick ? 1.3 : 1), box: p.box, half: p.half !== false, split: p.split || [] }), fine = !quick && A.marks && p.name === "body" && p.goal[0] > 1000;
      log(p.solid, M.tri.length / 3, "triangles");
      if (p.name === "body") solid.push(M);
      if (fine) { pieces.push(...bake.charts(M, pieces.length + 1, { skip: (k) => k === UNDER || k === GLASS || LAMPS.includes(k), open: watcher(solid, A.hidden) })); log("  " + pieces.length + " pieces for the picture"); }
      jobs.push((async () => {
        const lods = await S.steps(crew, { file, plan: p, mesh: M, fine, count: quick ? 1 : 3 });
        log(p.solid, "thinned to", lods.map((v) => v[1].m.length).join(", "));
        return lods.map(([l, m]) => ({ name: p.name, lod: l, half: p.half !== false, mesh: m, solid: l === 2 && p.far ? p.far : p.solid, fine: fine && l < 2 }));
      })());
    }
    for (const j of jobs) list.push(...(await j));
  const { Mesh } = require("./kit.cjs");
  const all = [], fine = list.filter((e) => e.fine);
  let sheet = null;
  if (fine.length) {
    sheet = bake.layout(pieces, fine.map(({ mesh: m }) => ({ pos: m.p, tri: m.t, kind: m.m.map((v, t) => v + 16 * m.c[m.t[t * 3]]) })));
    log("picture: " + Math.round(sheet.scale) + " points a unit, " + Math.round(sheet.used * 100) + " % used");
    const by = new Map(pieces.map((c) => [c.id, c]));
    for (const e of fine) bake.place(e.mesh, by);
  }
  // corners that take their shade from the picture have none of their own
  for (const e of list) { const M = Object.assign(new Mesh(), e.mesh); if (sheet) M.shade = Array.from({ length: M.p.length / 3 }, (_, i) => (e.fine && M.c[i] ? 1 : -1)); all.push({ name: e.name, lod: e.lod, mesh: e.half ? M.both() : M }); }
  for (let l = 0; l < (quick ? 1 : 3); l++) {
    for (const h of A.hand(l)) { if (sheet) h.mesh.set("shade", -1); all.push({ ...h, lod: l }); }
    for (const h of wheel.parts(l, which)) all.push({ ...h, lod: l });
  }
  // one list of corners for each name and step
  const by = new Map();
  for (const e of all) { const k = e.name + e.lod; if (!by.has(k)) by.set(k, { name: e.name, lod: e.lod, mesh: new Mesh() }); by.get(k).mesh.merge(e.mesh); }
  for (let l = 0; l < 3; l++) corners([...by.values()].filter((v) => v.lod === l && WHEELS.includes(v.name)));
  if (sheet) {
    // everything that keeps light away from the skin
    const P = [], T = [], add = (M, f = (p) => p, turn = false) => { const b = P.length / 3; for (let i = 0; i < M.p.length; i += 3) P.push(...f([M.p[i], M.p[i + 1], M.p[i + 2]])); for (let i = 0; i < M.t.length; i += 3) turn ? T.push(M.t[i] + b, M.t[i + 2] + b, M.t[i + 1] + b) : T.push(M.t[i] + b, M.t[i + 1] + b, M.t[i + 2] + b); };
    for (const v of by.values()) if (v.lod === 0 && (v.name === "body" || v.name === "glass")) add(v.mesh);
    for (const [x, y, z, r, w] of A.wheels) for (const n of ["tyre", "rim"]) { const s = x < 0 ? -1 : 1, v = by.get(n + 1); add(v.mesh, ([a, b, c]) => [x + (s * a * w) / wheel.W, y + (b * r) / wheel.R, z + (c * r) / wheel.R], s < 0); }
    const tr = tree(P, T);
    // corners without a picture
    for (const { name: n, mesh: M, lod } of by.values()) {
      if (WHEELS.includes(n) || !M.shade) continue;
      const id = [], count = M.p.length / 3, mat = new Uint8Array(count);
      M.m.forEach((v, t) => { for (let k = 0; k < 3; k++) mat[M.t[t * 3 + k]] = v; });
      for (let i = 0; i < count; i++) if (M.shade[i] < 0) (M.shade[i] = 1), mat[i] !== GLASS && !LAMPS.includes(mat[i]) && id.push(i);
      const p = S.share(Float32Array.from(id.flatMap((i) => [M.p[i * 3], M.p[i * 3 + 1], M.p[i * 3 + 2]]))), q = S.share(Float32Array.from(id.flatMap((i) => [M.n[i * 3], M.n[i * 3 + 1], M.n[i * 3 + 2]]))), o = S.share(new Float32Array(id.length));
      await crew.each("light", id.length, { P: p, N: q, out: o, tr, rays: 48, far: 0.9, lift: lod === 2 ? 0.02 : 0.004 });
      const v = new Float32Array(o);
      id.forEach((i, k) => { const s = Math.max(0.12, Math.min(1, v[k] * 1.06)), o = i * 3; M.shade[i] = A.shade ? A.shade(mat[i], s, M.p[o], M.p[o + 1], M.n[o], M.n[o + 1]) : s; });
    }
    log("shade of the corners");
    if (pic) {
      const r = await bake.paint(crew, list.filter((e) => e.fine && e.lod === 0).map((e) => ({ file, name: e.solid, mesh: Object.assign(new Mesh(), e.mesh) })), pieces, sheet, tr, art, log);
      log(art, Math.round(fs.statSync(art).size / 1024) + " KB, " + (r.points / 1e6).toFixed(2) + " million points");
    }
  }
  // lamps: 0 in the middle of the car .. 1 at the outer end
  for (const { name, mesh: M } of by.values()) {
    if (WHEELS.includes(name)) continue;
    M.along = new Float32Array(M.p.length / 3);
    for (const q of [4, 9]) {
      const id = [];
      M.m.forEach((v, i) => v === q && id.push(M.t[i * 3], M.t[i * 3 + 1], M.t[i * 3 + 2]));
      if (!id.length) continue;
      const xs = id.map((i) => Math.abs(M.p[i * 3])), a = q === 4 ? 0 : xs.reduce((s, v) => Math.min(s, v), 9), b = xs.reduce((s, v) => Math.max(s, v), 0);
      id.forEach((i, k) => (M.along[i] = (xs[k] - a) / (b - a || 1)));
    }
  }
  const m = (v) => v * SIZE, pt = (p) => p.map((v) => +m(v).toFixed(4)), Q = A.points;
  const head = {
    name: which, size: SIZE, wheelbase: m(A.wheels[2][2] - A.wheels[0][2]), wheel: { r: m(wheel.R), w: m(wheel.W) },
    wheels: A.wheels.map(([x, y, z, r, w, front]) => ({ x: m(x), y: m(y), z: m(z), r: m(r), w: m(w), front })),
    lamps: Object.fromEntries(Object.entries(Q.lamps).map(([k, v]) => [k, v.map(pt)])), flame: Q.flame.map(pt), wing: Object.fromEntries(Object.entries(Q.wing).map(([k, v]) => [k, m(v)])), number: Q.number || null,
    ...(sheet ? { relief: { body: home ? name : art, wheel: "car-wheel.webp" } } : {}),
  };
  fs.mkdirSync(path.dirname(out), { recursive: true });
  const r = write(out, [...by.values()].sort((a, b) => a.lod - b.lod), SIZE, head);
  for (const l of [0, 1, 2]) { const e = [...by.values()].filter((v) => v.lod === l); if (e.length) log("step " + l + ":", e.map((v) => v.name + " " + v.mesh.count).join(", ")); }
  log(out, r.vert + " corners", r.tri + " triangles", Math.round(r.bytes / 1024) + " KB");
  }
}
module.exports = { build, SIZE };
if (require.main === module) {
  const a = process.argv.slice(2), which = a[0], quick = a.includes("--quick"), pic = !quick && !a.includes("--no-pic"), out = a.slice(1).find((v) => !v.startsWith("--")) || path.join(MODELS, "car-" + "abc".indexOf(which) + ".bin");
  build(which, path.resolve(out), { quick, pic }).catch((e) => { console.error(e); process.exit(1); });
}
