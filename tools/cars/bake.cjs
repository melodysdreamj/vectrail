"use strict";
// Relief and shade of a body as a picture. The skin is cut into pieces that lie nearly flat; each one is laid down along one of the six directions of space.
//   charts()  marks every triangle of a fine mesh with its piece: kind = material + 16 * piece. Piece 0 has no picture of its own
//   layout()  finds a place in the picture for every piece
//   paint()   asks the solid itself for the direction of every point: soft light edges, shut lines, honeycomb; and shoots rays for the shade
// The place of a corner in the picture follows from its place in space, so all steps of detail share one picture.
// Picture: red slope along the tangent, green slope along the other way, 128 is level; blue: how much light comes in.
const { tree, shooter } = require("./rays.cjs");
const { gradient, solidOf, share } = require("./solid.cjs");
const { abs, min, max, sqrt, floor, ceil, round, hypot, PI, cos, sin } = Math;
const { PATCH } = require("./kit.cjs"), { comb } = require("./marks.cjs");
const SIDE = PATCH.wide, HIGH = PATCH.high, CELL = 8, GRID = SIDE / CELL, ROWS = HIGH / CELL;
const DIRS = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]], AXES = [[2, 1], [2, 1], [2, 0], [2, 0], [0, 1], [0, 1]]; // axes of space that become across and down
const step = (a, b, v) => { const t = min(1, max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

// ---- pieces --------------------------------------------------------------------
// M: { pos, tri, kind }. skip(kind): materials without a picture. open(x, y, z, nx, ny, nz): 0 where nobody ever looks .. 1
function charts(M, first, { skip, open, small = 0.004 }) {
  const { pos: P, tri: T } = M, nt = T.length / 3, nv = P.length / 3, N = new Float64Array(nt * 3), A = new Float64Array(nt), side = new Map(), near = new Int32Array(nt * 3).fill(-1), long = new Float64Array(nt * 3);
  for (let t = 0; t < nt; t++) {
    const a = T[t * 3] * 3, b = T[t * 3 + 1] * 3, c = T[t * 3 + 2] * 3, ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2], x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, l = hypot(x, y, z) || 1e-12;
    N[t * 3] = x / l; N[t * 3 + 1] = y / l; N[t * 3 + 2] = z / l; A[t] = l / 2;
    for (let k = 0; k < 3; k++) {
      const p = T[t * 3 + k], q = T[t * 3 + ((k + 1) % 3)], key = p < q ? p * nv + q : q * nv + p, o = side.get(key);
      long[t * 3 + k] = hypot(P[p * 3] - P[q * 3], P[p * 3 + 1] - P[q * 3 + 1], P[p * 3 + 2] - P[q * 3 + 2]);
      if (o === undefined) side.set(key, t * 3 + k);
      else (near[t * 3 + k] = (o / 3) | 0), (near[o] = t);
    }
  }
  const mat = (t) => M.kind[t] & 15, dot = (t, d) => N[t * 3] * DIRS[d][0] + N[t * 3 + 1] * DIRS[d][1] + N[t * 3 + 2] * DIRS[d][2], L = new Int8Array(nt).fill(-1);
  for (let t = 0; t < nt; t++) { if (skip(mat(t))) continue; let b = -2; for (let d = 0; d < 6; d++) { const v = dot(t, d); if (v > b) (b = v), (L[t] = d); } }
  // neighbours pull towards one direction, so that the borders run short and smooth
  for (let turn = 0; turn < 14; turn++) for (let t = 0; t < nt; t++) {
    if (L[t] < 0) continue;
    const s = [0, 0, 0, 0, 0, 0], all = long[t * 3] + long[t * 3 + 1] + long[t * 3 + 2];
    for (let k = 0; k < 3; k++) { const o = near[t * 3 + k]; if (o >= 0 && L[o] >= 0) s[L[o]] += long[t * 3 + k] / all; }
    let b = -9, l = L[t];
    for (let d = 0; d < 6; d++) { const v = dot(t, d); if (v < 0.42) continue; const q = v + 0.55 * s[d]; if (q > b) (b = q), (l = d); }
    L[t] = l;
  }
  // pieces that hang together. A hard edge parts them (its corners are double anyway): the picture must not flow from one side to the other there
  const wall = (t, k, o) => { const E = M.crease; return E && E[T[t * 3 + k]] && E[T[t * 3 + ((k + 1) % 3)]] && N[t * 3] * N[o * 3] + N[t * 3 + 1] * N[o * 3 + 1] + N[t * 3 + 2] * N[o * 3 + 2] < 0.997; };
  const C = new Int32Array(nt).fill(-1), list = [];
  for (let t = 0; t < nt; t++) {
    if (L[t] < 0 || C[t] >= 0) continue;
    const id = list.length, stack = [t], all = [];
    C[t] = id;
    while (stack.length) { const q = stack.pop(); all.push(q); for (let k = 0; k < 3; k++) { const o = near[q * 3 + k]; if (o >= 0 && C[o] < 0 && L[o] === L[t] && !wall(q, k, o)) (C[o] = id), stack.push(o); } }
    list.push({ d: L[t], tris: all, area: all.reduce((s, q) => s + A[q], 0) });
  }
  // small ones go to the neighbour with the longest common border, if they do not stand too steep there
  for (let turn = 0; turn < 4; turn++) for (const c of list.slice().sort((a, b) => a.area - b.area)) {
    if (!c.tris.length || c.area > small) continue;
    const id = C[c.tris[0]], w = new Map();
    for (const t of c.tris) for (let k = 0; k < 3; k++) { const o = near[t * 3 + k]; if (o >= 0 && C[o] >= 0 && C[o] !== id) w.set(C[o], (w.get(C[o]) || 0) + long[t * 3 + k]); }
    for (const [o] of [...w].sort((a, b) => b[1] - a[1])) {
      const D = list[o];
      if (c.tris.some((t) => dot(t, D.d) < 0.2)) continue;
      for (const t of c.tris) (C[t] = o), D.tris.push(t);
      D.area += c.area; c.tris = []; c.area = 0;
      break;
    }
  }
  const out = [], kind = new Uint16Array(nt);
  for (let t = 0; t < nt; t++) kind[t] = mat(t);
  for (const c of list) {
    if (!c.tris.length || c.area < small * 0.12) continue;
    // is it ever seen?
    let s = 0, w = 0;
    for (let i = 0, e = max(1, floor(c.tris.length / 150)); i < c.tris.length; i += e) { const t = c.tris[i], m = [0, 1, 2].map((k) => (P[T[t * 3] * 3 + k] + P[T[t * 3 + 1] * 3 + k] + P[T[t * 3 + 2] * 3 + k]) / 3); s += open(...m, N[t * 3], N[t * 3 + 1], N[t * 3 + 2]) * A[t]; w += A[t]; }
    const seen = s / w;
    if (seen < 0.035) continue;
    const id = first + out.length;
    for (const t of c.tris) kind[t] += 16 * id;
    out.push({ id, d: c.d, area: c.area, seen, fine: c.d === 3 ? 0.35 : seen < 0.12 ? 0.6 : 1 });
  }
  M.kind = kind;
  return out;
}

// ---- places in the picture ---------------------------------------------------------
// pieces get lo, turn, scale and place: u = (x0 + (p[across] - lo[0]) * scale) / width and so on. meshes: [{ pos, tri, kind }]
function layout(pieces, meshes) {
  const by = new Map(pieces.map((c) => [c.id, Object.assign(c, { pts: [] })]));
  for (const { pos: P, tri: T, kind } of meshes) kind.forEach((v, t) => { const c = by.get(v >> 4); if (!c) return; const [a, b] = AXES[c.d]; for (let k = 0; k < 3; k++) { const i = T[t * 3 + k] * 3; c.pts.push(P[i + a], P[i + b]); } });
  const list = pieces.filter((c) => c.pts.length);
  for (const c of list) { c.lo = [1e9, 1e9]; c.hi = [-1e9, -1e9]; c.pts.forEach((v, i) => { c.lo[i & 1] = min(c.lo[i & 1], v); c.hi[i & 1] = max(c.hi[i & 1], v); }); }
  // cells of the grid a piece needs, with one cell round it
  const shape = (c, S, turn) => {
    const W = ceil(((c.hi[turn] - c.lo[turn]) * S) / CELL) + 3, H = ceil(((c.hi[1 - turn] - c.lo[1 - turn]) * S) / CELL) + 3, m = new Uint8Array(W * H), o = new Uint8Array(W * H);
    for (let i = 0; i < c.pts.length; i += 6) {
      const X = [0, 2, 4].map((k) => ((c.pts[i + k + turn] - c.lo[turn]) * S) / CELL + 1), Y = [0, 2, 4].map((k) => ((c.pts[i + k + 1 - turn] - c.lo[1 - turn]) * S) / CELL + 1);
      const x0 = floor(min(...X)), x1 = floor(max(...X)), y0 = floor(min(...Y)), y1 = floor(max(...Y));
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        if (m[y * W + x]) continue;
        // triangle against cell
        if (x1 > x0 && y1 > y0) {
          let out = false;
          const area = (X[1] - X[0]) * (Y[2] - Y[0]) - (Y[1] - Y[0]) * (X[2] - X[0]), g = area < 0 ? -1 : 1;
          for (let k = 0; k < 3 && !out; k++) { const j = (k + 1) % 3, ex = (X[j] - X[k]) * g, ey = (Y[j] - Y[k]) * g, cx = ey > 0 ? x : x + 1, cy = ex > 0 ? y + 1 : y; if (ex * (cy - Y[k]) - ey * (cx - X[k]) < 0) out = true; }
          if (out) continue;
        }
        m[y * W + x] = 1;
      }
    }
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (m[y * W + x]) for (let b = -1; b < 2; b++) for (let a = -1; a < 2; a++) { const X = x + a, Y = y + b; if (X >= 0 && Y >= 0 && X < W && Y < H) o[Y * W + X] = 1; }
    const cells = [];
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (o[y * W + x]) cells.push([x, y]);
    // the rim first: it finds a clash soonest
    const rim = cells.filter(([x, y]) => !(x && y && x < W - 1 && y < H - 1 && o[y * W + x - 1] && o[y * W + x + 1] && o[(y - 1) * W + x] && o[(y + 1) * W + x]));
    return { W, H, cells, rim };
  };
  const pack = (S) => {
    const full = new Uint8Array(GRID * ROWS), put = [];
    // the level corner for everything without a piece, and the honeycomb for the grilles
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) full[y * GRID + x] = 1;
    for (let y = 0; y < ceil((PATCH.y * 2 + PATCH.h) / CELL); y++) for (let x = 4; x < ceil((PATCH.x + PATCH.w + PATCH.y) / CELL); x++) full[y * GRID + x] = 1;
    for (const c of list.slice().sort((a, b) => b.area * b.fine ** 2 - a.area * a.fine ** 2)) {
      let best = null;
      for (const turn of [0, 1]) {
        const q = shape(c, S * c.fine, turn);
        if (q.W > GRID || q.H > ROWS) continue;
        find: for (let y = 0; y + q.H <= ROWS; y++) {
          if (best && y + q.H * 0.5 >= best.y + best.q.H * 0.5) break;
          for (let x = 0; x + q.W <= GRID; x++) if (q.rim.every(([a, b]) => !full[(y + b) * GRID + x + a]) && q.cells.every(([a, b]) => !full[(y + b) * GRID + x + a])) { best = { x, y, q, turn }; break find; }
        }
      }
      if (!best) return null;
      for (const [a, b] of best.q.cells) full[(best.y + b) * GRID + best.x + a] = 1;
      put.push([c, best]);
    }
    return { put, S, used: full.reduce((s, v) => s + v, 0) / full.length };
  };
  let lo = 150, hi = 620, got = null;
  for (let i = 0; i < 7; i++) { const S = (lo + hi) / 2, r = pack(S); if (r) (got = r), (lo = S); else hi = S; }
  if (!got) got = pack(lo);
  if (!got) throw new Error("the pieces do not fit into the picture");
  for (const [c, b] of got.put) {
    const [a0, a1] = AXES[c.d], ax = b.turn ? [a1, a0] : [a0, a1];
    c.scale = got.S * c.fine; c.ax = ax; c.x0 = (b.x + 1) * CELL; c.y0 = (b.y + 1) * CELL; c.lo2 = b.turn ? [c.lo[1], c.lo[0]] : c.lo; c.cells = b.q.cells.map(([x, y]) => [x + b.x, y + b.y]);
    const T = [0, 0, 0], V = [0, 0, 0], D = DIRS[c.d];
    T[ax[0]] = 1; V[ax[1]] = 1;
    c.tan = [...T, (D[1] * T[2] - D[2] * T[1]) * V[0] + (D[2] * T[0] - D[0] * T[2]) * V[1] + (D[0] * T[1] - D[1] * T[0]) * V[2] > 0 ? 1 : -1];
    delete c.pts;
  }
  return { scale: got.S, used: got.used };
}
const spot = (c, x, y, z) => { const p = [x, y, z]; return [c.x0 + (p[c.ax[0]] - c.lo2[0]) * c.scale, c.y0 + (p[c.ax[1]] - c.lo2[1]) * c.scale]; };
// gives the corners of a dressed mesh (with c: the piece of every corner) their place and tangent
function place(M, by) {
  M.tan = new Array((M.p.length / 3) * 4);
  for (let i = 0; i < M.p.length / 3; i++) {
    const c = by.get(M.c[i]);
    if (c) { const [u, v] = spot(c, M.p[i * 3], M.p[i * 3 + 1], M.p[i * 3 + 2]); M.uv[i * 2] = u / SIDE; M.uv[i * 2 + 1] = v / HIGH; }
    else (M.uv[i * 2] = 16 / SIDE), (M.uv[i * 2 + 1] = 16 / HIGH);
    const t = c ? c.tan : [1, 0, 0, 1];
    for (let k = 0; k < 4; k++) M.tan[i * 4 + k] = t[k];
  }
}

// ---- in the helpers -------------------------------------------------------------------
// Direction of every point: P place, N direction the mesh has there, K material and side of the tangent, T tangent axis; out: slopes, shade of the marks, true direction
function looks({ file, name, from, to, P, N, K, out, dir, wide, pixel }) {
  const A = require(file), f = solidOf(file, name), marks = A.marks, p = new Float32Array(P), n = new Float32Array(N), k = new Uint8Array(K), o = new Float32Array(out), D = new Float32Array(dir), g = [0, 0, 0, 0];
  for (let i = from; i < to; i++) {
    let x = p[i * 3], y = p[i * 3 + 1], z = p[i * 3 + 2], nx = n[i * 3], ny = n[i * 3 + 1], nz = n[i * 3 + 2], l = hypot(nx, ny, nz) || 1;
    nx /= l; ny /= l; nz /= l;
    gradient(f, x, y, z, 3e-4, g);
    if (g[3] > 0.05) { const s = max(-0.012, min(0.012, f(x, y, z) / g[3])); x -= g[0] * s; y -= g[1] * s; z -= g[2] * s; }
    p[i * 3] = x; p[i * 3 + 1] = y; p[i * 3 + 2] = z;
    gradient(f, x, y, z, wide, g);
    let a = g[0], b = g[1], c = g[2];
    if (a * nx + b * ny + c * nz < 0.25) (a = nx), (b = ny), (c = nz);
    let lit = 1;
    if (marks) {
      const m = k[i] & 15, s = c >= 0 ? 1 : -1, q = -1 / (s + c), w = a * b * q, tx = 1 + s * a * a * q, ty = s * w, tz = -s * a, bx = w, by = s + b * b * q, bz = -b, e = pixel * 0.6;
      const r = marks(x, y, z, m, a, b, c);
      if (r) {
        lit = r[1];
        const h = (u, v) => { const t = marks(x + tx * u + bx * v, y + ty * u + by * v, z + tz * u + bz * v, m, a, b, c); return t ? t[0] : 0; }, hu = (h(e, 0) - h(-e, 0)) / (2 * e), hv = (h(0, e) - h(0, -e)) / (2 * e);
        a -= hu * tx + hv * bx; b -= hu * ty + hv * by; c -= hu * tz + hv * bz;
        l = hypot(a, b, c); a /= l; b /= l; c /= l;
      }
    }
    D[i * 3] = g[0]; D[i * 3 + 1] = g[1]; D[i * 3 + 2] = g[2];
    // the same direction written with tangent, its partner and the direction of the mesh, as the shader puts it together
    const ax = (k[i] >> 4) & 3, sg = k[i] & 128 ? -1 : 1, T = ax === 0 ? [1, 0, 0] : ax === 1 ? [0, 1, 0] : [0, 0, 1], Bx = (ny * T[2] - nz * T[1]) * sg, By = (nz * T[0] - nx * T[2]) * sg, Bz = (nx * T[1] - ny * T[0]) * sg, BB = Bx * Bx + By * By + Bz * Bz || 1e-9;
    const v = (a * Bx + b * By + c * Bz) / BB, rx = a - v * Bx, ry = b - v * By, rz = c - v * Bz, d = T[0] * nx + T[1] * ny + T[2] * nz, u = (rx * T[0] + ry * T[1] + rz * T[2] - d * (rx * nx + ry * ny + rz * nz)) / max(1e-6, 1 - d * d), w = rx * nx + ry * ny + rz * nz - u * d;
    l = hypot(u, v, max(w, 0.05));
    let U = u / l, V = v / l;
    // small differences stay with the mesh: eight bits are too coarse for a mirror
    const t = hypot(U, V), q = lit < 1 ? 1 : (k[i] & 15) < 2 ? step(0.014, 0.03, t) : step(0.008, 0.02, t);
    o[i * 3] = U * q; o[i * 3 + 1] = V * q; o[i * 3 + 2] = lit;
  }
  return 0;
}
// How open places are. P, N: place and direction; out: 0..1
function light({ from, to, P, N, out, tr, rays, far, lift = 0.004 }) {
  const { shoot, hit } = shooter(tr), p = new Float32Array(P), n = new Float32Array(N), o = new Float32Array(out);
  for (let i = from; i < to; i++) {
    const nx = n[i * 3], ny = n[i * 3 + 1], nz = n[i * 3 + 2], s = nz >= 0 ? 1 : -1, a = -1 / (s + nz), b = nx * ny * a, ux = 1 + s * nx * nx * a, uy = s * b, uz = -s * nx, vx = b, vy = s + ny * ny * a, vz = -ny, x = p[i * 3] + nx * lift, y = p[i * 3 + 1] + ny * lift, z = p[i * 3 + 2] + nz * lift, turn = ((i * 0.754877666) % 1) * 2 * PI;
    let v = 0;
    for (let j = 0; j < rays; j++) {
      const q = (j + 0.5) / rays, r = sqrt(q), f = j * 2.39996323 + turn, cx = r * cos(f), cy = r * sin(f), cz = sqrt(1 - q);
      v += shoot(x, y, z, ux * cx + vx * cy + nx * cz, uy * cx + vy * cy + ny * cz, uz * cx + vz * cy + nz * cz, far) < 0 ? 1 : 0.55 * (hit.t / far) ** 1.2;
    }
    o[i] = v / rays;
  }
  return 0;
}
const jobs = { looks, light };

// ---- painting -------------------------------------------------------------------------
// list: [{ file, name, mesh }] with dressed meshes of the first step (right half); tr: tree of everything that keeps light away
async function paint(crew, list, pieces, S, tr, file, log) {
  const by = new Map(pieces.map((c) => [c.id, c])), own = new Int32Array(SIDE * HIGH).fill(-1), who = [], sheet = new Uint16Array(SIDE * HIGH), deep = new Float32Array(SIDE * HIGH);
  for (const c of pieces) for (const [x, y] of c.cells || []) for (let j = 0; j < CELL; j++) sheet.fill(c.id, (y * CELL + j) * SIDE + x * CELL, (y * CELL + j) * SIDE + x * CELL + CELL);
  let twice = 0;
  list.forEach((e, l) => {
    const M = e.mesh;
    for (let t = 0; t < M.t.length; t += 3) {
      const id = M.c[M.t[t]], c = by.get(id);
      if (!c) continue;
      const me = who.push([l, t]) - 1, d = DIRS[c.d], q = [0, 1, 2].map((k) => { const i = M.t[t + k]; return [M.uv[i * 2] * SIDE - 0.5, M.uv[i * 2 + 1] * HIGH - 0.5, M.p[i * 3] * d[0] + M.p[i * 3 + 1] * d[1] + M.p[i * 3 + 2] * d[2]]; }), [A, B, C] = q, area = (B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0]);
      if (abs(area) < 1e-9) continue;
      const y0 = max(0, ceil(min(A[1], B[1], C[1]))), y1 = min(HIGH - 1, floor(max(A[1], B[1], C[1]))), x0 = max(0, ceil(min(A[0], B[0], C[0]))), x1 = min(SIDE - 1, floor(max(A[0], B[0], C[0])));
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const u = ((x - A[0]) * (C[1] - A[1]) - (y - A[1]) * (C[0] - A[0])) / area, v = ((B[0] - A[0]) * (y - A[1]) - (B[1] - A[1]) * (x - A[0])) / area;
        if (u < -1e-6 || v < -1e-6 || u + v > 1.000001) continue;
        const i = y * SIDE + x, z = A[2] + (B[2] - A[2]) * u + (C[2] - A[2]) * v;
        if (own[i] >= 0 && abs(deep[i] - z) > 0.02) { twice++; if (deep[i] > z) continue; }
        own[i] = me; deep[i] = z;
      }
    }
  });
  if (twice) log("  " + twice + " points of the picture are used twice");
  // the rims: the nearest triangle reaches on for a few points
  let edge = [];
  for (let i = 0; i < own.length; i++) if (own[i] >= 0) edge.push(i);
  const core = edge.length;
  for (let r = 0; r < 12; r++) {
    const next = [];
    for (const i of edge) for (const o of [i - 1, i + 1, i - SIDE, i + SIDE]) if (o >= 0 && o < own.length && own[o] < 0 && sheet[o] && sheet[o] === sheet[i]) (own[o] = own[i]), next.push(o);
    edge = next;
  }
  const px = Buffer.alloc(SIDE * HIGH * 3);
  for (let i = 0; i < SIDE * HIGH; i++) (px[i * 3] = px[i * 3 + 1] = 128), (px[i * 3 + 2] = 255);
  for (let y = 0; y < PATCH.y * 2 + PATCH.h; y++) for (let x = PATCH.x - 8; x < PATCH.x + PATCH.w + PATCH.y; x++) {
    const e = 0.7, f = (a, b) => comb(a - PATCH.x, PATCH.y - b, PATCH.cell), l = f(x + 0.5, y + 0.5)[1], u = -(f(x + 0.5 + e, y + 0.5)[0] - f(x + 0.5 - e, y + 0.5)[0]) / (2 * e), v = -(f(x + 0.5, y + 0.5 + e)[0] - f(x + 0.5, y + 0.5 - e)[0]) / (2 * e), q = hypot(u, v, 1), i = (y * SIDE + x) * 3;
    px[i] = 128 + 2 * round((63 * u) / q); px[i + 1] = 128 + 2 * round((63 * v) / q); px[i + 2] = round(l * 42) * 6 + 3;
  }
  const shade = new Float32Array(SIDE * HIGH).fill(-1), H = SIDE / 2, V2 = HIGH / 2;
  const half = new Float32Array(H * V2).fill(-1);
  for (let l = 0; l < list.length; l++) {
    const at = [];
    for (let i = 0; i < own.length; i++) if (own[i] >= 0 && who[own[i]][0] === l) at.push(i);
    if (!at.length) continue;
    const n = at.length, P = share(new Float32Array(n * 3)), N = share(new Float32Array(n * 3)), K = share(new Uint8Array(n)), out = share(new Float32Array(n * 3)), dir = share(new Float32Array(n * 3)), p = new Float32Array(P), q = new Float32Array(N), kk = new Uint8Array(K), M = list[l].mesh;
    at.forEach((i, j) => {
      const t = who[own[i]][1], a = M.t[t], b = M.t[t + 1], c = M.t[t + 2], x = i % SIDE, y = floor(i / SIDE), ax = M.uv[a * 2] * SIDE - 0.5, ay = M.uv[a * 2 + 1] * HIGH - 0.5, bx = M.uv[b * 2] * SIDE - 0.5 - ax, by2 = M.uv[b * 2 + 1] * HIGH - 0.5 - ay, cx = M.uv[c * 2] * SIDE - 0.5 - ax, cy = M.uv[c * 2 + 1] * HIGH - 0.5 - ay, area = bx * cy - by2 * cx || 1e-9, u = ((x - ax) * cy - (y - ay) * cx) / area, v = (bx * (y - ay) - by2 * (x - ax)) / area, w = 1 - u - v;
      // directions are never carried far beyond the triangle
      const cu = max(-0.2, min(1.2, u)), cv = max(-0.2, min(1.2, v)), cw = 1 - cu - cv;
      for (let k = 0; k < 3; k++) { p[j * 3 + k] = M.p[a * 3 + k] * w + M.p[b * 3 + k] * u + M.p[c * 3 + k] * v; q[j * 3 + k] = M.n[a * 3 + k] * cw + M.n[b * 3 + k] * cu + M.n[c * 3 + k] * cv; }
      const T = M.tan.slice(a * 4, a * 4 + 4);
      kk[j] = M.m[t / 3] | ((T[0] ? 0 : T[1] ? 1 : 2) << 4) | (T[3] < 0 ? 128 : 0);
    });
    await crew.each("looks", n, { file: list[l].file, name: list[l].name, P, N, K, out, dir, wide: 0.0034, pixel: 1 / S.scale });
    const o = new Float32Array(out), D = new Float32Array(dir);
    // shade at every second point
    const some = [], seen = new Uint8Array(H * V2);
    at.forEach((i, j) => { const h = floor(floor(i / SIDE) / 2) * H + floor((i % SIDE) / 2); if (!seen[h]) (seen[h] = 1), some.push(j, h); });
    const m = some.length / 2, P2 = share(new Float32Array(m * 3)), N2 = share(new Float32Array(m * 3)), O2 = share(new Float32Array(m)), a2 = new Float32Array(P2), b2 = new Float32Array(N2), c2 = new Float32Array(O2);
    for (let i = 0; i < m; i++) for (let k = 0; k < 3; k++) (a2[i * 3 + k] = p[some[i * 2] * 3 + k]), (b2[i * 3 + k] = D[some[i * 2] * 3 + k]);
    await crew.each("light", m, { P: P2, N: N2, out: O2, tr, rays: 40, far: 0.9 });
    for (let i = 0; i < m; i++) half[some[i * 2 + 1]] = c2[i];
    at.forEach((i, j) => { const Q = (v) => 128 + 2 * round((127 * max(-0.94, min(0.94, v))) / 2); px[i * 3] = Q(o[j * 3]); px[i * 3 + 1] = Q(o[j * 3 + 1]); shade[i] = o[j * 3 + 2]; });
  }
  // the shade is smoothed inside of its piece and brought to full size
  const soft = new Float32Array(H * V2), name = (h) => sheet[floor(h / H) * 2 * SIDE + (h % H) * 2] || sheet[(floor(h / H) * 2 + 1) * SIDE + (h % H) * 2 + 1];
  for (let turn = 0; turn < 2; turn++) {
    for (let y = 0; y < V2; y++) for (let x = 0; x < H; x++) {
      const h = y * H + x;
      if (half[h] < 0) { soft[h] = -1; continue; }
      const id = name(h);
      let s = 0, w = 0;
      for (let b = -1; b < 2; b++) for (let a = -1; a < 2; a++) { const X = x + a, Y = y + b, o = Y * H + X; if (X < 0 || Y < 0 || X >= H || Y >= V2 || half[o] < 0 || name(o) !== id || abs(half[o] - half[h]) > 0.3) continue; const k = (a ? 1 : 2) * (b ? 1 : 2); s += half[o] * k; w += k; }
      soft[h] = s / w;
    }
    half.set(soft);
  }
  for (let i = 0; i < SIDE * HIGH; i++) {
    if (shade[i] < 0) continue;
    const X = (i % SIDE) / 2 - 0.25, Y = floor(i / SIDE) / 2 - 0.25, x = floor(X), y = floor(Y), fx = X - x, fy = Y - y, id = sheet[i];
    let s = 0, w = 0;
    for (let b = 0; b < 2; b++) for (let a = 0; a < 2; a++) { const o = (y + b) * H + x + a; if (x + a < 0 || y + b < 0 || x + a >= H || y + b >= V2 || half[o] < 0 || name(o) !== id) continue; const k = (a ? fx : 1 - fx) * (b ? fy : 1 - fy) + 1e-4; s += half[o] * k; w += k; }
    // open skin is fully lit; five bits are enough and pack well
    const v = min(1, (w ? s / w : 1) * 1.06) * shade[i];
    px[i * 3 + 2] = min(255, round(v * 42) * 6 + 3);
  }
  const path = require("node:path"), sharp = require(path.join(path.dirname(process.execPath), "node_modules", "sharp"));
  await sharp(px, { raw: { width: SIDE, height: HIGH, channels: 3 } }).webp({ lossless: true, effort: 5 }).toFile(file);
  return { points: core };
}
module.exports = { charts, layout, place, paint, jobs };
