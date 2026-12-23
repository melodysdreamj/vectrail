"use strict";
// From a solid given as a distance function to a light mesh.
//   mesh()      dual contouring: one corner in every cell the surface passes, set where the tangent planes meet, so that sharp edges stay sharp
//   thin()      takes away the edges that matter least (quadric error), keeps the borders between materials and the middle plane of the car
//   dress()     puts the corners exactly on the surface and asks the solid for the normals; corners at a crease get one normal for each side
// A solid is a function f(x, y, z), less than 0 inside, that leaves the material of the nearest wall in f.m. Only x >= 0 is meshed for half ones.
// Helpers load the shape by its file name, so functions never travel between threads.
const { Worker, isMainThread, parentPort, workerData } = require("node:worker_threads");
const os = require("node:os");
const { abs, min, max, sqrt, floor, ceil, hypot } = Math;
const B = 8; // cells along the side of one block

// ---- work in the helpers ---------------------------------------------------
// name!0.02: the same solid without its rounds up to this radius (see hard in kit.cjs)
const { hard } = require("./kit.cjs");
const loaded = new Map();
const solidOf = (file, name) => {
  const k = file + "|" + name;
  if (!loaded.has(k)) {
    const [plain, limit] = name.split("!"), s = require(file).solids[plain], on = +limit;
    if (!s) throw new Error("no solid " + name);
    const f = (x, y, z) => { hard.on = on; const d = s(x, y, z); hard.on = 0; f.m = s.m; return d; };
    f.lip = s.lip;
    loaded.set(k, limit ? f : s);
  }
  return loaded.get(k);
};
function gradient(f, x, y, z, e, o) {
  o[0] = f(x + e, y, z) - f(x - e, y, z);
  o[1] = f(x, y + e, z) - f(x, y - e, z);
  o[2] = f(x, y, z + e) - f(x, y, z - e);
  const l = hypot(o[0], o[1], o[2]) || 1;
  o[3] = l / (2 * e);
  o[0] /= l; o[1] /= l; o[2] /= l;
  return o;
}
// Place where the planes through q (normals) meet, near the middle of the points; only as far as the planes really fix it (low: share of the strongest direction
// that counts). Gives back the share of the second one: tan2 of half the angle between two planes
function meet(q, n, cx, cy, cz, out, low = 0.06) {
  let a = 0, b = 0, c = 0, d = 0, e = 0, f = 0, x = 0, y = 0, z = 0;
  for (let i = 0; i < n; i++) {
    const o = i * 6, nx = q[o + 3], ny = q[o + 4], nz = q[o + 5], r = nx * (q[o] - cx) + ny * (q[o + 1] - cy) + nz * (q[o + 2] - cz);
    a += nx * nx; b += nx * ny; c += nx * nz; d += ny * ny; e += ny * nz; f += nz * nz;
    x += nx * r; y += ny * r; z += nz * r;
  }
  // own values and vectors of the matrix, turning it step by step
  const A = [a, b, c, b, d, e, c, e, f], V = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  for (let s = 0; s < 12; s++) {
    let p = 0, r = 1, big = abs(A[1]);
    if (abs(A[2]) > big) (big = abs(A[2])), (p = 0), (r = 2);
    if (abs(A[5]) > big) (big = abs(A[5])), (p = 1), (r = 2);
    if (big < 1e-9) break;
    const t0 = (A[r * 4] - A[p * 4]) / (2 * A[p * 3 + r]), t = (t0 >= 0 ? 1 : -1) / (abs(t0) + sqrt(t0 * t0 + 1)), co = 1 / sqrt(t * t + 1), si = t * co;
    for (let k = 0; k < 3; k++) { const u = A[k * 3 + p], v = A[k * 3 + r]; A[k * 3 + p] = co * u - si * v; A[k * 3 + r] = si * u + co * v; }
    for (let k = 0; k < 3; k++) { const u = A[p * 3 + k], v = A[r * 3 + k]; A[p * 3 + k] = co * u - si * v; A[r * 3 + k] = si * u + co * v; }
    for (let k = 0; k < 3; k++) { const u = V[k * 3 + p], v = V[k * 3 + r]; V[k * 3 + p] = co * u - si * v; V[k * 3 + r] = si * u + co * v; }
  }
  const top = max(A[0], A[4], A[8]);
  out[0] = cx; out[1] = cy; out[2] = cz;
  for (let i = 0; i < 3; i++) {
    const l = A[i * 4];
    if (l < low * top) continue;
    const vx = V[i], vy = V[3 + i], vz = V[6 + i], g = (vx * x + vy * y + vz * z) / l;
    out[0] += vx * g; out[1] += vy * g; out[2] += vz * g;
  }
  return (A[0] + A[4] + A[8] - top - min(A[0], A[4], A[8])) / top;
}
const EDGE = [];
for (let a = 0; a < 3; a++) for (let u = 0; u < 2; u++) for (let v = 0; v < 2; v++) { const p = [0, 0, 0]; p[(a + 1) % 3] = u; p[(a + 2) % 3] = v; EDGE.push([a, ...p]); }
function cells({ file, name, o, n, h, next, half }) {
  const f = solidOf(file, name), nb = n.map((v) => ceil(v / B)), take = new Int32Array(next), S = B + 1, val = new Float64Array(S * S * S), lip = f.lip || 2, reach = B * h * 0.8661 * lip;
  const pos = [], keys = [], quads = [], q = new Float64Array(12 * 6), g = [0, 0, 0, 0], out = [0, 0, 0], eps = h * 0.02;
  const cut = new Map(), key = (i, j, k) => (k * (n[1] + 2) + j) * (n[0] + 2) + i;
  for (;;) {
    const id = Atomics.add(take, 0, 1);
    if (id >= nb[0] * nb[1] * nb[2]) break;
    const bi = (id % nb[0]) * B, bj = (floor(id / nb[0]) % nb[1]) * B, bk = floor(id / nb[0] / nb[1]) * B;
    if (abs(f(o[0] + (bi + B / 2) * h, o[1] + (bj + B / 2) * h, o[2] + (bk + B / 2) * h)) > reach) continue;
    let neg = 0;
    for (let k = 0, c = 0; k < S; k++) for (let j = 0; j < S; j++) for (let i = 0; i < S; i++, c++) if ((val[c] = f(o[0] + (bi + i) * h, o[1] + (bj + j) * h, o[2] + (bk + k) * h)) < 0) neg++;
    if (!neg || neg === S * S * S) continue;
    cut.clear();
    const at = (i, j, k) => (k * S + j) * S + i, D = [1, S, S * S];
    const hit = (a, i, j, k) => {
      const c = at(i, j, k), id2 = c * 3 + a;
      let r = cut.get(id2);
      if (r) return r;
      let lo = 0, hi = 1, fl = val[c], fh = val[c + D[a]], t = 0.5;
      const p = [o[0] + (bi + i) * h, o[1] + (bj + j) * h, o[2] + (bk + k) * h], b0 = p[a];
      for (let s = 0; s < 9; s++) {
        t = s % 3 === 2 ? (lo + hi) / 2 : lo + ((hi - lo) * fl) / (fl - fh);
        if (!(t > lo && t < hi)) t = (lo + hi) / 2;
        p[a] = b0 + t * h;
        const v = f(p[0], p[1], p[2]);
        if (abs(v) < 1e-7) break;
        if (v < 0 === fl < 0) (lo = t), (fl = v);
        else (hi = t), (fh = v);
      }
      gradient(f, p[0], p[1], p[2], eps, g);
      cut.set(id2, (r = [p[0], p[1], p[2], g[0], g[1], g[2]]));
      return r;
    };
    for (let k = 0; k < B; k++) for (let j = 0; j < B; j++) for (let i = 0; i < B; i++) {
      let m = 0;
      for (let e = 0; e < 12; e++) {
        const [a, u, v, w] = EDGE[e], c = at(i + u, j + v, k + w);
        if (val[c] < 0 === val[c + D[a]] < 0) continue;
        q.set(hit(a, i + u, j + v, k + w), m++ * 6);
      }
      if (m) {
        let cx = 0, cy = 0, cz = 0;
        for (let e = 0; e < m; e++) (cx += q[e * 6]), (cy += q[e * 6 + 1]), (cz += q[e * 6 + 2]);
        const c = [cx / m, cy / m, cz / m];
        meet(q, m, c[0], c[1], c[2], out);
        // a corner out of its cell counts only when it really lies on the surface (thin edges); else pull it towards the middle until it is inside
        const lo = [o[0] + (bi + i) * h, o[1] + (bj + j) * h, o[2] + (bk + k) * h];
        let t = 1;
        if (hypot(out[0] - c[0], out[1] - c[1], out[2] - c[2]) > 1.7 * h || abs(f(out[0], out[1], out[2])) > 0.02 * h) for (let a = 0; a < 3; a++) { const d = out[a] - c[a]; if (out[a] > lo[a] + h) t = min(t, (lo[a] + h - c[a]) / d); if (out[a] < lo[a]) t = min(t, (lo[a] - c[a]) / d); }
        if (t < 1) for (let a = 0; a < 3; a++) out[a] = c[a] + (out[a] - c[a]) * max(0, t);
        if (half && bi + i === 0) out[0] = 0;
        keys.push(key(bi + i, bj + j, bk + k));
        pos.push(out[0], out[1], out[2]);
      }
      // faces round the three edges that start here
      const c = at(i, j, k), s0 = val[c] < 0;
      for (let a = 0; a < 3; a++) {
        if (s0 === val[c + D[a]] < 0) continue;
        const I = [bi + i, bj + j, bk + k], u = (a + 1) % 3, v = (a + 2) % 3;
        if (I[u] < 1 || I[v] < 1 || (half && a === 0 && I[0] === 0)) continue;
        const K = (du, dv) => { const t = I.slice(); t[u] -= du; t[v] -= dv; return key(t[0], t[1], t[2]); };
        s0 ? quads.push(K(1, 1), K(0, 1), K(0, 0), K(1, 0)) : quads.push(K(1, 1), K(1, 0), K(0, 0), K(0, 1));
      }
    }
  }
  return { pos: Float64Array.from(pos), keys: Float64Array.from(keys), quads: Float64Array.from(quads) };
}
// material of every triangle: ask on the surface at its middle
function kinds({ file, name, pos, tri, from, to }) {
  const f = solidOf(file, name), P = new Float64Array(pos), T = new Uint32Array(tri), out = new Uint8Array(to - from), g = [0, 0, 0, 0];
  for (let t = from; t < to; t++) {
    const a = T[t * 3] * 3, b = T[t * 3 + 1] * 3, c = T[t * 3 + 2] * 3;
    let x = (P[a] + P[b] + P[c]) / 3, y = (P[a + 1] + P[b + 1] + P[c + 1]) / 3, z = (P[a + 2] + P[b + 2] + P[c + 2]) / 3;
    const d = f(x, y, z);
    if (abs(d) > 1e-5) {
      gradient(f, x, y, z, 1e-4, g);
      if (g[3] > 0.05) { const s = max(-0.02, min(0.02, d / g[3])); x -= g[0] * s; y -= g[1] * s; z -= g[2] * s; }
      f(x, y, z);
    }
    out[t - from] = f.m;
  }
  return out;
}
// one normal for every corner of every triangle, asked a hair inside of it: so both sides of a crease get their own
function normals({ file, name, pos, tri, from, to, half }) {
  const f = solidOf(file, name), P = new Float64Array(pos), T = new Uint32Array(tri), out = new Float32Array((to - from) * 9), g = [0, 0, 0, 0], far = [0, 0, 0];
  for (let t = from; t < to; t++) {
    const id = [T[t * 3] * 3, T[t * 3 + 1] * 3, T[t * 3 + 2] * 3], [a, b, c] = id;
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = hypot(nx, ny, nz) || 1, mx = (P[a] + P[b] + P[c]) / 3, my = (P[a + 1] + P[b + 1] + P[c + 1]) / 3, mz = (P[a + 2] + P[b + 2] + P[c + 2]) / 3;
    nx /= l; ny /= l; nz /= l;
    const probe = (q, s, g) => { const x = P[q] + (mx - P[q]) * s, y = P[q + 1] + (my - P[q + 1]) * s, z = P[q + 2] + (mz - P[q + 2]) * s; gradient(f, x, y, z, 2e-4, g); const d = f(x, y, z); if (abs(d) > 2e-5 && g[3] > 0.05) { const m = max(-0.01, min(0.01, d / g[3])); gradient(f, x - g[0] * m, y - g[1] * m, z - g[2] * m, 2e-4, g); } };
    for (let k = 0; k < 3; k++) {
      const q = id[k], w = hypot(mx - P[q], my - P[q + 1], mz - P[q + 2]) || 1, s = min(0.25, 0.0022 / w);
      let r = 0;
      if (s < 0.09) { probe(q, 0.1, g); const a = g[0], b = g[1], c = g[2]; probe(q, 0.22, g); const q2 = a * g[0] + b * g[1] + c * g[2]; if (q2 > 0.9985) { r = q2 > 0.99999 ? 2 : 1; far[0] = a; far[1] = b; far[2] = c; } }
      let x = P[q] + (mx - P[q]) * s, y = P[q + 1] + (my - P[q + 1]) * s, z = P[q + 2] + (mz - P[q + 2]) * s;
      gradient(f, x, y, z, 2e-4, g);
      const d = f(x, y, z);
      if (abs(d) > 2e-5 && g[3] > 0.05) { const m = max(-0.01, min(0.01, d / g[3])); x -= g[0] * m; y -= g[1] * m; z -= g[2] * m; gradient(f, x, y, z, 2e-4, g); }
      const o = (t - from) * 9 + k * 3;
      // a narrow round at the corner of a flat face: the face keeps its own normal, the round takes the turn
      if (r && far[0] * g[0] + far[1] * g[1] + far[2] * g[2] < (r === 2 ? 0.999995 : 0.996)) (g[0] = far[0]), (g[1] = far[1]), (g[2] = far[2]);
      if (g[0] * nx + g[1] * ny + g[2] * nz < 0.25) (out[o] = nx), (out[o + 1] = ny), (out[o + 2] = nz); // an edge finer than the mesh: the face knows better
      else (out[o] = g[0]), (out[o + 1] = g[1]), (out[o + 2] = g[2]);
      if (half && P[q] === 0 && abs(out[o]) < 0.5) { const m = hypot(out[o + 1], out[o + 2]) || 1; out[o] = 0; out[o + 1] /= m; out[o + 2] /= m; }
    }
  }
  return out;
}
// The directions of the surface at seven places inside of every triangle (see DOTS)
const DOTS = [[1 / 3, 1 / 3, 1 / 3], [0.66, 0.17, 0.17], [0.17, 0.66, 0.17], [0.17, 0.17, 0.66], [0.08, 0.46, 0.46], [0.46, 0.08, 0.46], [0.46, 0.46, 0.08]];
function inside({ file, name, pos, tri, from, to }) {
  const f = solidOf(file, name), P = new Float64Array(pos), T = new Uint32Array(tri), S = DOTS.length, out = new Float32Array((to - from) * S * 3), g = [0, 0, 0, 0];
  for (let t = from; t < to; t++) {
    const a = T[t * 3] * 3, b = T[t * 3 + 1] * 3, c = T[t * 3 + 2] * 3, at = (k, [u, v, w]) => P[a + k] * u + P[b + k] * v + P[c + k] * w;
    DOTS.forEach((q, s) => {
      const x = at(0, q), y = at(1, q), z = at(2, q), d = f(x, y, z);
      gradient(f, x, y, z, 6e-4, g);
      if (abs(d) > 2e-5 && g[3] > 0.05) { const m = max(-0.02, min(0.02, d / g[3])); gradient(f, x - g[0] * m, y - g[1] * m, z - g[2] * m, 6e-4, g); }
      out.set([g[0], g[1], g[2]], ((t - from) * S + s) * 3);
    });
  }
  return out;
}
// Corners at a sharp edge: the planes of the surface round them say where the edge really runs. flag: 1 for all that lie on one
function edges({ file, name, pos, list, flag, from, to, half, h, low, still }) {
  const f = solidOf(file, name), P = new Float64Array(pos), L = new Uint32Array(list), F = new Uint8Array(flag), g = [0, 0, 0, 0], q = new Float64Array(26 * 6), out = [0, 0, 0];
  for (let c = from; c < to; c++) {
    const i = L[c], mid = half && P[i * 3] === 0, home = [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]], p = home.slice();
    let ok = false, bent = 0;
    for (let turn = 0, r = 0.45 * h; turn < 3; turn++, r *= 0.55) {
      let m = 0, cx = 0, cy = 0, cz = 0;
      for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (let d = -1; d < 2; d++) {
        if (!a && !b && !d) continue;
        const l = r / hypot(a, b, d);
        let x = p[0] + a * l, y = p[1] + b * l, z = p[2] + d * l, v = f(x, y, z);
        gradient(f, x, y, z, 1e-4, g);
        if (g[3] < 0.3) continue;
        v /= g[3];
        if (abs(v) > r * 2.2) continue;
        x -= g[0] * v; y -= g[1] * v; z -= g[2] * v;
        v = f(x, y, z);
        if (abs(v) > 0.12 * r) continue;
        q[m * 6] = x; q[m * 6 + 1] = y; q[m * 6 + 2] = z; q[m * 6 + 3] = g[0]; q[m * 6 + 4] = g[1]; q[m * 6 + 5] = g[2];
        cx += x; cy += y; cz += z; m++;
      }
      if (m < 5) break;
      bent = meet(q, m, cx / m, cy / m, cz / m, out, low);
      if (mid) out[0] = 0;
      if (hypot(out[0] - home[0], out[1] - home[1], out[2] - home[2]) > 1.1 * h) break;
      p[0] = out[0]; p[1] = out[1]; p[2] = out[2];
      ok = true;
    }
    if (ok && abs(f(p[0], p[1], p[2])) < 0.03 * h) { if (!still) (P[i * 3] = p[0]), (P[i * 3 + 1] = p[1]), (P[i * 3 + 2] = p[2]); F[i] = bent > low ? 1 : 0; }
  }
  return 0;
}
function settle({ file, name, pos, from, to, half }) {
  const f = solidOf(file, name), P = new Float64Array(pos), g = [0, 0, 0, 0];
  for (let i = from; i < to; i++) {
    let x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2];
    for (let s = 0; s < 3; s++) {
      const d = f(x, y, z);
      if (abs(d) < 2e-6) break;
      gradient(f, x, y, z, 1e-4, g);
      if (g[3] < 0.05) break;
      const m = max(-0.004, min(0.004, d / g[3]));
      if (!(half && P[i * 3] === 0)) x -= g[0] * m;
      y -= g[1] * m; z -= g[2] * m;
    }
    P[i * 3] = x; P[i * 3 + 1] = y; P[i * 3 + 2] = z;
  }
  return 0;
}

// ---- fewer triangles -------------------------------------------------------
// goal: number of triangles; limit: largest error in length; longest: no edge above this
// weight: how much every triangle counts (all 1 without it)
// even: how much the turning of the normals counts, so that highlights stay clean on bent places; gloss times as much on paint, which is a mirror
function thin({ pos, tri, kind, goal, limit = 1e9, half = true, longest = 0.3, even = 1.2e-3, gloss = 4, weight = null, crease = null }) {
  const P = Float64Array.from(pos), T = Uint32Array.from(tri), M = Uint16Array.from(kind), nv = P.length / 3, nt = T.length / 3;
  const Q = new Float64Array(nv * 10), dead = new Uint8Array(nt), gone = new Uint8Array(nv), stamp = new Uint32Array(nv), N = new Float64Array(nt * 3), area = new Float64Array(nt), poor = new Uint8Array(nt);
  const face = (t) => {
    const a = T[t * 3] * 3, b = T[t * 3 + 1] * 3, c = T[t * 3 + 2] * 3, ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, l = hypot(x, y, z);
    area[t] = l / 2;
    poor[t] = l < 3e-3 * max(ux * ux + uy * uy + uz * uz, vx * vx + vy * vy + vz * vz) ? 1 : 0;
    N[t * 3] = l ? x / l : 0; N[t * 3 + 1] = l ? y / l : 0; N[t * 3 + 2] = l ? z / l : 0;
  };
  const plane = (v, a, b, c, d, w) => { const o = v * 10; Q[o] += w * a * a; Q[o + 1] += w * a * b; Q[o + 2] += w * a * c; Q[o + 3] += w * a * d; Q[o + 4] += w * b * b; Q[o + 5] += w * b * c; Q[o + 6] += w * b * d; Q[o + 7] += w * c * c; Q[o + 8] += w * c * d; Q[o + 9] += w * d * d; };
  // triangles round every corner, as chains
  const cap = nt * 3, nextC = new Int32Array(cap).fill(-1), headC = new Int32Array(nv).fill(-1);
  for (let c = 0; c < cap; c++) (nextC[c] = headC[T[c]]), (headC[T[c]] = c);
  for (let t = 0; t < nt; t++) {
    face(t);
    const a = T[t * 3] * 3, n = t * 3, d = -(N[n] * P[a] + N[n + 1] * P[a + 1] + N[n + 2] * P[a + 2]);
    for (let k = 0; k < 3; k++) plane(T[n + k], N[n], N[n + 1], N[n + 2], d, (area[t] / 3) * (weight ? weight[t] : 1) + 1e-9);
  }
  // borders: middle plane, open rims, change of material
  const edge = new Map();
  for (let t = 0; t < nt; t++) for (let k = 0; k < 3; k++) { const a = T[t * 3 + k], b = T[t * 3 + ((k + 1) % 3)], q = a < b ? a * nv + b : b * nv + a, e = edge.get(q); edge.set(q, e === undefined ? t : e < 0 ? e : M[e] === M[t] ? -1 : -2 - e); }
  for (const [q, e] of edge) {
    if (e === -1) continue;
    const a = floor(q / nv), b = q - a * nv, t = e >= 0 ? e : -2 - e, A = a * 3, C = b * 3, ex = P[C] - P[A], ey = P[C + 1] - P[A + 1], ez = P[C + 2] - P[A + 2], l = hypot(ex, ey, ez) || 1, n = t * 3;
    const x = (ey * N[n + 2] - ez * N[n + 1]) / l, y = (ez * N[n] - ex * N[n + 2]) / l, z = (ex * N[n + 1] - ey * N[n]) / l;
    const w = l * l * (e >= 0 ? 4 : 1.5), d = -(x * P[A] + y * P[A + 1] + z * P[A + 2]);
    plane(a, x, y, z, d, w);
    plane(b, x, y, z, d, w);
  }
  // hard edges between faces that turn only a little: they have to stay where they are, or the light jumps at the wrong place
  if (crease) {
    const first = new Map(), k4 = 0.3;
    for (let t = 0; t < nt; t++) for (let k = 0; k < 3; k++) {
      const a = T[t * 3 + k], b = T[t * 3 + ((k + 1) % 3)];
      if (!crease[a] || !crease[b]) continue;
      const q = a < b ? a * nv + b : b * nv + a, u = first.get(q);
      if (u === undefined) { first.set(q, t); continue; }
      if (N[u * 3] * N[t * 3] + N[u * 3 + 1] * N[t * 3 + 1] + N[u * 3 + 2] * N[t * 3 + 2] > 0.9985) continue;
      const A = a * 3, C = b * 3, ex = P[C] - P[A], ey = P[C + 1] - P[A + 1], ez = P[C + 2] - P[A + 2], l = hypot(ex, ey, ez) || 1;
      let mx = N[u * 3] + N[t * 3], my = N[u * 3 + 1] + N[t * 3 + 1], mz = N[u * 3 + 2] + N[t * 3 + 2];
      const x = ey * mz - ez * my, y = ez * mx - ex * mz, z = ex * my - ey * mx, r = hypot(x, y, z) || 1, d = -(x * P[A] + y * P[A + 1] + z * P[A + 2]) / r, w = l * l * k4 * (weight ? weight[t] : 1);
      plane(a, x / r, y / r, z / r, d, w); plane(b, x / r, y / r, z / r, d, w);
    }
  }
  // normals round every corner: their area and their sum; corners on a sharp edge have none
  const NA = new Float64Array(nv), NS = new Float64Array(nv * 3), sharp = new Uint8Array(nv), side = new Map();
  for (let t = 0; t < nt; t++) for (let k = 0; k < 3; k++) { const a = T[t * 3 + k], b = T[t * 3 + ((k + 1) % 3)], q = a < b ? a * nv + b : b * nv + a, u = side.get(q); if (u === undefined) side.set(q, t); else if (N[u * 3] * N[t * 3] + N[u * 3 + 1] * N[t * 3 + 1] + N[u * 3 + 2] * N[t * 3 + 2] < 0.94) sharp[a] = sharp[b] = 1; }
  side.clear();
  for (let t = 0; t < nt; t++) for (let k = 0; k < 3; k++) { const v = T[t * 3 + k], w = (area[t] / 3) * ((M[t] & 15) < 2 ? gloss : weight ? weight[t] : 1); if (sharp[v]) continue; NA[v] += w; for (let c = 0; c < 3; c++) NS[v * 3 + c] += N[t * 3 + c] * w; }
  const mid = (v) => half && P[v * 3] === 0;
  // heap of edges
  const HA = [], HB = [], HC = [], HS = [], HX = [], ALL = [HA, HB, HC, HS, HX];
  let size = 0;
  const swap = (i, j) => { for (const H of ALL) { const t = H[i]; H[i] = H[j]; H[j] = t; } };
  const push = (a, b, c, x) => { let i = size++; HA[i] = a; HB[i] = b; HC[i] = c; HS[i] = stamp[a] + stamp[b]; HX[i] = x; while (i) { const p = (i - 1) >> 1; if (HC[p] <= HC[i]) break; swap(p, i); i = p; } };
  const pop = () => {
    const r = [HA[0], HB[0], HC[0], HS[0], HX[0]];
    size--;
    if (size) { for (const H of ALL) H[0] = H[size]; for (let i = 0; ; ) { const l = 2 * i + 1; if (l >= size) break; const m = l + 1 < size && HC[l + 1] < HC[l] ? l + 1 : l; if (HC[i] <= HC[m]) break; swap(i, m); i = m; } }
    HX[size] = null;
    return r;
  };
  const q = new Float64Array(10);
  const err = (x, y, z) => q[0] * x * x + 2 * q[1] * x * y + 2 * q[2] * x * z + 2 * q[3] * x + q[4] * y * y + 2 * q[5] * y * z + 2 * q[6] * y + q[7] * z * z + 2 * q[8] * z + q[9];
  const weigh = (a, b) => {
    const A = a * 10, C = b * 10, pa = [P[a * 3], P[a * 3 + 1], P[a * 3 + 2]], pb = [P[b * 3], P[b * 3 + 1], P[b * 3 + 2]], ma = mid(a), mb = mid(b), L = hypot(pa[0] - pb[0], pa[1] - pb[1], pa[2] - pb[2]);
    if (L > longest) return;
    for (let k = 0; k < 10; k++) q[k] = Q[A + k] + Q[C + k];
    let best = null, c = Infinity;
    const tryAt = (p) => { const e = err(p[0], p[1], p[2]); if (e < c) (c = e), (best = p); };
    if (ma || mb) {
      // stay in the middle plane
      const det = q[4] * q[7] - q[5] * q[5];
      if (ma && mb && abs(det) > 1e-14) { const y = (-q[6] * q[7] + q[8] * q[5]) / det, z = (-q[8] * q[4] + q[6] * q[5]) / det; if (hypot(y - pa[1], z - pa[2]) < L * 1.5) tryAt([0, y, z]); }
      if (ma) tryAt(pa);
      if (mb) tryAt(pb);
      if (ma && mb) tryAt([0, (pa[1] + pb[1]) / 2, (pa[2] + pb[2]) / 2]);
    } else {
      const xx = q[0], xy = q[1], xz = q[2], xd = q[3], yy = q[4], yz = q[5], yd = q[6], zz = q[7], zd = q[8], c1 = yy * zz - yz * yz, c2 = xz * yz - xy * zz, c3 = xy * yz - xz * yy, det = xx * c1 + xy * c2 + xz * c3, tr = xx + yy + zz;
      if (abs(det) > 1e-7 * tr * tr * tr) {
        const x = -(xd * c1 + yd * c2 + zd * c3) / det, y = -(xd * c2 + yd * (xx * zz - xz * xz) + zd * (xy * xz - xx * yz)) / det, z = -(xd * c3 + yd * (xy * xz - xx * yz) + zd * (xx * yy - xy * xy)) / det;
        if (hypot(x - (pa[0] + pb[0]) / 2, y - (pa[1] + pb[1]) / 2, z - (pa[2] + pb[2]) / 2) < L * 1.2 && !(half && x < 0)) tryAt([x, y, z]);
      }
      tryAt([(pa[0] + pb[0]) / 2, (pa[1] + pb[1]) / 2, (pa[2] + pb[2]) / 2]);
      tryAt(pa);
      tryAt(pb);
    }
    const nx = NS[a * 3] + NS[b * 3], ny = NS[a * 3 + 1] + NS[b * 3 + 1], nz = NS[a * 3 + 2] + NS[b * 3 + 2];
    push(a, b, max(0, c) + 1e-10 * L * L + even * max(0, NA[a] + NA[b] - hypot(nx, ny, nz)), best);
  };
  const around = (v, f) => { for (let c = headC[v]; c >= 0; c = nextC[c]) { const t = (c / 3) | 0; if (!dead[t]) f(t); } };
  for (const k of edge.keys()) weigh(floor(k / nv), k % nv);
  edge.clear();
  let left = nt, turn = 0;
  const mark = new Uint32Array(nv);
  while (left > goal && size) {
    const [a, b, cost, s, p] = pop();
    if (gone[a] || gone[b] || s !== stamp[a] + stamp[b]) continue;
    if (cost > limit) break;
    // both rings may share exactly the corners of the triangles that vanish, otherwise the skin would fold
    turn++;
    around(a, (t) => { for (let k = 0; k < 3; k++) mark[T[t * 3 + k]] = turn; });
    let both = 0;
    const seen = new Set();
    around(b, (t) => { let has = false; for (let k = 0; k < 3; k++) { const v = T[t * 3 + k]; if (v === a) has = true; else if (v !== b && mark[v] === turn) seen.add(v); } if (has) both++; });
    if (!both || seen.size !== both) continue;
    if (mid(a) && mid(b) && both !== 1) continue;
    // no triangle may turn over or become a needle; what is a needle already has no say
    let ok = true;
    const test = (v, o) => around(v, (t) => {
      if (!ok) return;
      const i = T[t * 3], j = T[t * 3 + 1], k = T[t * 3 + 2];
      if (i === o || j === o || k === o || poor[t]) return;
      const at = (w, c) => (w === v ? p[c] : P[w * 3 + c]);
      const ax = at(i, 0), ay = at(i, 1), az = at(i, 2), ux = at(j, 0) - ax, uy = at(j, 1) - ay, uz = at(j, 2) - az, vx = at(k, 0) - ax, vy = at(k, 1) - ay, vz = at(k, 2) - az;
      const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, l = hypot(x, y, z), e2 = max(ux * ux + uy * uy + uz * uz, vx * vx + vy * vy + vz * vz);
      if (l < 2e-3 * e2 || (x * N[t * 3] + y * N[t * 3 + 1] + z * N[t * 3 + 2]) / l < 0.4) ok = false;
    });
    test(a, b);
    if (ok) test(b, a);
    if (!ok) continue;
    P[a * 3] = p[0]; P[a * 3 + 1] = p[1]; P[a * 3 + 2] = p[2];
    for (let k = 0; k < 10; k++) Q[a * 10 + k] += Q[b * 10 + k];
    NA[a] += NA[b];
    for (let k = 0; k < 3; k++) NS[a * 3 + k] += NS[b * 3 + k];
    gone[b] = 1;
    // hand the triangles of b to a
    let c = headC[b], tail = -1;
    while (c >= 0) { const n = nextC[c], t = (c / 3) | 0; if (!dead[t]) { if (T[t * 3] === a || T[t * 3 + 1] === a || T[t * 3 + 2] === a) (dead[t] = 1), left--; else (T[c] = a), (nextC[c] = tail), (tail = c); } c = n; }
    if (tail >= 0) { let e = tail; while (nextC[e] >= 0) e = nextC[e]; nextC[e] = headC[a]; headC[a] = tail; }
    let prev = -1;
    for (let e = headC[a]; e >= 0; e = nextC[e]) { if (dead[(e / 3) | 0]) { if (prev < 0) headC[a] = nextC[e]; else nextC[prev] = nextC[e]; } else prev = e; }
    stamp[a]++;
    const ring = new Set();
    around(a, (t) => { face(t); for (let k = 0; k < 3; k++) if (T[t * 3 + k] !== a) ring.add(T[t * 3 + k]); });
    for (const v of ring) weigh(a, v);
  }
  const map = new Int32Array(nv).fill(-1), oP = [], oT = [], oM = [];
  for (let t = 0; t < nt; t++) {
    if (dead[t]) continue;
    for (let k = 0; k < 3; k++) { const v = T[t * 3 + k]; if (map[v] < 0) (map[v] = oP.length / 3), oP.push(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]); oT.push(map[v]); }
    oM.push(M[t]);
  }
  return { pos: Float64Array.from(oP), tri: Uint32Array.from(oT), kind: Uint16Array.from(oM) };
}

const JOBS = { cells, kinds, normals, inside, edges, settle, thin };
if (!isMainThread && workerData?.solid) {
  parentPort.on("message", ({ job, id, args }) => {
    try { parentPort.postMessage({ id, out: (JOBS[job] || require("./bake.cjs").jobs[job])(args) }); } catch (e) { parentPort.postMessage({ id, bad: e.stack }); }
  });
}

// ---- in the main thread ----------------------------------------------------
class Crew {
  constructor(n = max(2, min(12, os.cpus().length - 4))) {
    this.n = n; this.wait = new Map(); this.idle = []; this.queue = []; this.id = 0;
    this.men = Array.from({ length: n }, () => {
      const w = new Worker(__filename, { workerData: { solid: true } });
      w.on("message", ({ id, out, bad }) => { const [yes, no] = this.wait.get(id); this.wait.delete(id); this.idle.push(w); this.next(); bad ? no(new Error(bad)) : yes(out); });
      w.on("error", (e) => { for (const [, no] of this.wait.values()) no(e); });
      this.idle.push(w);
      return w;
    });
  }
  next() { while (this.queue.length && this.idle.length) this.idle.pop().postMessage(this.queue.shift()); }
  run(job, args) { return new Promise((yes, no) => { const id = this.id++; this.wait.set(id, [yes, no]); this.queue.push({ job, id, args }); this.next(); }); }
  each(job, count, args) { const s = ceil(count / this.n) || 1, l = []; for (let a = 0; a < count; a += s) l.push(this.run(job, { ...args, from: a, to: min(count, a + s) })); return Promise.all(l); }
  close() { return Promise.all(this.men.map((w) => w.terminate())); }
}
const share = (a) => { const s = new SharedArrayBuffer(a.byteLength); new a.constructor(s).set(a); return s; };
// Cuts triangles along the lines where g(x, y, z) = 0, so that a change of material can run there
function slice(M, g) {
  const pos = Array.from(M.pos), n = pos.length / 3, v = new Float64Array(n), tri = [], made = new Map();
  for (let i = 0; i < n; i++) { v[i] = g(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]); if (abs(v[i]) < 6e-4) v[i] = 0; }
  const cut = (a, b) => {
    const k = a < b ? a * n + b : b * n + a;
    let id = made.get(k);
    if (id === undefined) {
      let lo = 0, hi = 1, t = v[a] / (v[a] - v[b]);
      const at = (t) => [0, 1, 2].map((c) => pos[a * 3 + c] + (pos[b * 3 + c] - pos[a * 3 + c]) * t);
      for (let s = 0; s < 6; s++) { const q = g(...at(t)); if (q === 0) break; if (q > 0 === v[a] > 0) lo = t; else hi = t; t = (lo + hi) / 2; }
      made.set(k, (id = pos.length / 3));
      pos.push(...at(t));
    }
    return id;
  };
  for (let t = 0; t < M.tri.length; t += 3) {
    const q = [M.tri[t], M.tri[t + 1], M.tri[t + 2]], s = q.map((i) => Math.sign(v[i]));
    if (!(s.includes(1) && s.includes(-1))) { tri.push(...q); continue; }
    if (s.includes(0)) { const o = s.indexOf(0), a = q[o], b = q[(o + 1) % 3], c = q[(o + 2) % 3], m = cut(b, c); tri.push(a, b, m, a, m, c); continue; }
    const o = s[0] === s[1] ? 2 : s[1] === s[2] ? 0 : 1, a = q[o], b = q[(o + 1) % 3], c = q[(o + 2) % 3], m = cut(a, b), k = cut(a, c);
    tri.push(a, m, k, m, b, c, m, c, k);
  }
  return { pos: Float64Array.from(pos), tri: Uint32Array.from(tri) };
}
// All corners where the faces round them turn by more than 25 degrees go to the edge; at a solid without rounds all from 4 degrees on. M.crease tells which ones lie on one.
// still: nothing moves
async function crisp(crew, file, name, M, h, half, still = false) {
  const hard = name.includes("!"), turn = hard ? 0.9976 : 0.9, low = hard ? 0.0015 : 0.06;
  const nt = M.tri.length / 3, T = M.tri, P = M.pos, nv = P.length / 3, side = new Map(), sharp = new Uint8Array(nv), N = new Float64Array(nt * 3);
  for (let t = 0; t < nt; t++) {
    const a = T[t * 3] * 3, b = T[t * 3 + 1] * 3, c = T[t * 3 + 2] * 3, ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2], x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, l = hypot(x, y, z) || 1;
    N[t * 3] = x / l; N[t * 3 + 1] = y / l; N[t * 3 + 2] = z / l;
  }
  for (let t = 0; t < nt; t++) for (let k = 0; k < 3; k++) { const a = T[t * 3 + k], b = T[t * 3 + ((k + 1) % 3)], q = a < b ? a * nv + b : b * nv + a, u = side.get(q); if (u === undefined) side.set(q, t); else if (N[u * 3] * N[t * 3] + N[u * 3 + 1] * N[t * 3 + 1] + N[u * 3 + 2] * N[t * 3 + 2] < turn) sharp[a] = sharp[b] = 1; }
  const list = [];
  for (let i = 0; i < nv; i++) if (sharp[i]) list.push(i);
  const pos = share(M.pos), flag = share(new Uint8Array(nv));
  await crew.each("edges", list.length, { file, name, pos, list: share(Uint32Array.from(list)), flag, half, h, low, still });
  M.pos = new Float64Array(pos);
  M.crease = hard ? new Uint8Array(flag) : null;
}
async function mesh(crew, file, name, { h, box, half = true, split = [] }) {
  const o = [half ? -h / 2 : box[0], box[1], box[2]], n = [0, 1, 2].map((k) => ceil((box[k + 3] - o[k]) / h));
  const next = new SharedArrayBuffer(4), got = await Promise.all(Array.from({ length: crew.n }, () => crew.run("cells", { file, name, o, n, h, next, half })));
  const at = new Map(), pos = [], tri = [];
  for (const g of got) g.keys.forEach((k, i) => { at.set(k, pos.length / 3); pos.push(g.pos[i * 3], g.pos[i * 3 + 1], g.pos[i * 3 + 2]); });
  let lost = 0;
  const N = (a, b, c) => { const u = [0, 1, 2].map((k) => pos[b * 3 + k] - pos[a * 3 + k]), v = [0, 1, 2].map((k) => pos[c * 3 + k] - pos[a * 3 + k]), x = u[1] * v[2] - u[2] * v[1], y = u[2] * v[0] - u[0] * v[2], z = u[0] * v[1] - u[1] * v[0], l = hypot(x, y, z) || 1e-12; return [x / l, y / l, z / l]; }, dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  for (const g of got) for (let i = 0; i < g.quads.length; i += 4) {
    const a = at.get(g.quads[i]), b = at.get(g.quads[i + 1]), c = at.get(g.quads[i + 2]), d = at.get(g.quads[i + 3]);
    if (a === undefined || b === undefined || c === undefined || d === undefined) { lost++; continue; }
    // the flatter of the two ways to cut the face
    if (dot(N(a, b, c), N(a, c, d)) >= dot(N(a, b, d), N(b, c, d))) tri.push(a, b, c, a, c, d);
    else tri.push(a, b, d, b, c, d);
  }
  if (lost) console.log("  " + name + ": " + lost + " faces reach out of the box or were missed");
  let M = { pos: Float64Array.from(pos), tri: Uint32Array.from(tri) };
  await crisp(crew, file, name, M, h, half);
  if (split.length) {
    for (const s of split) M = slice(M, require(file).splits[s]);
    if (name.includes("!")) await crisp(crew, file, name, M, h, half, true);
  }
  const k = await crew.each("kinds", M.tri.length / 3, { file, name, pos: share(M.pos), tri: share(M.tri) });
  M.kind = new Uint8Array(M.tri.length / 3);
  let e = 0;
  for (const v of k) M.kind.set(v, e), (e += v.length);
  // material 99: a wall nobody sees
  if (M.kind.includes(99)) { const keep = []; M.kind.forEach((v, i) => v === 99 || keep.push(i)); M.tri = Uint32Array.from(keep.flatMap((i) => [M.tri[i * 3], M.tri[i * 3 + 1], M.tri[i * 3 + 2]])); M.kind = Uint8Array.from(keep, (i) => M.kind[i]); }
  return M;
}
// near: cosine above which the normals of neighbouring faces become one (their mean).
// Corners on the surface with their normals: { p, n, uv, t, m } like Mesh in kit.cjs, and c: the piece of the relief picture each one belongs to
async function dress(crew, file, name, M, half = true, near = 0.9985) {
  const E = M.crease;
  const pos = share(M.pos), tri = share(M.tri), nt = M.tri.length / 3;
  await crew.each("settle", M.pos.length / 3, { file, name, pos, half });
  const P = new Float64Array(pos), parts = await crew.each("normals", nt, { file, name, pos, tri, half }), seven = await crew.each("inside", nt, { file, name, pos, tri });
  if (E) agree(parts, seven);
  const o = { p: [], n: [], uv: [], t: [], c: [], m: Array.from(M.kind, (v) => v & 15) }, seen = Array.from({ length: P.length / 3 }, () => null), sum = [];
  let base = 0;
  for (const part of parts) {
    for (let c = 0; c < part.length / 3; c++) {
      const v = M.tri[base + c], piece = M.kind[((base + c) / 3) | 0] >> 4, x = part[c * 3], y = part[c * 3 + 1], z = part[c * 3 + 2], l = (seen[v] = seen[v] || []);
      let id = -1;
      for (const e of l) if (o.c[e] === piece && o.n[e * 3] * x + o.n[e * 3 + 1] * y + o.n[e * 3 + 2] * z > (E && !E[v] ? 0.9 : near)) { id = e; break; }
      if (id < 0) (id = o.p.length / 3), o.p.push(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]), o.n.push(x, y, z), o.uv.push(0, 0), o.c.push(piece), l.push(id), sum.push(0, 0, 0);
      sum[id * 3] += x; sum[id * 3 + 1] += y; sum[id * 3 + 2] += z;
      o.t.push(id);
    }
    base += part.length / 3;
  }
  for (let i = 0; i < sum.length; i += 3) { const l = hypot(sum[i], sum[i + 1], sum[i + 2]) || 1; for (let k = 0; k < 3; k++) o.n[i + k] = sum[i + k] / l; }
  fit(o, seven, half);
  return o;
}
// A corner at a hard edge that lies a hair beside it may be told the direction of the wrong side. The seven places inside of the triangle know better:
// a plane through them (most of them, see fit) gives the direction at the corner
function agree(parts, seven) {
  const S = DOTS.length;
  parts.forEach((part, j) => {
    const r = seven[j];
    for (let t = 0; t < part.length / 9; t++) {
      const q = (s) => (t * S + s) * 3, dot = (a, b) => r[a] * r[b] + r[a + 1] * r[b + 1] + r[a + 2] * r[b + 2];
      let best = -9, mid = 0;
      for (let s = 0; s < S; s++) { let v = 0; for (let k = 0; k < S; k++) v += max(0.97, dot(q(s), q(k))); if (v > best) (best = v), (mid = q(s)); }
      const A = [0.03, 0, 0, 0, 0.03, 0, 0, 0, 0.03], B = [0, 1, 2].map(() => [0.03 * r[mid], 0.03 * r[mid + 1], 0.03 * r[mid + 2]]);
      for (let s = 0; s < S; s++) { const far = (1 - dot(q(s), mid)) / 0.012, w = 1 / (1 + far * far), d = DOTS[s]; for (let a = 0; a < 3; a++) { for (let b = 0; b < 3; b++) A[a * 3 + b] += w * d[a] * d[b]; for (let c = 0; c < 3; c++) B[a][c] += w * d[a] * r[q(s) + c]; } }
      const C = (a, b) => { const [i, k] = [(a + 1) % 3, (a + 2) % 3], [m, n] = [(b + 1) % 3, (b + 2) % 3]; return A[i * 3 + m] * A[k * 3 + n] - A[i * 3 + n] * A[k * 3 + m]; }, det = A[0] * C(0, 0) + A[1] * C(0, 1) + A[2] * C(0, 2);
      for (let k = 0; k < 3; k++) {
        const n = [0, 1, 2].map((c) => (C(0, k) * B[0][c] + C(1, k) * B[1][c] + C(2, k) * B[2][c]) / det), l = hypot(...n) || 1, o = t * 9 + k * 3;
        if ((n[0] * part[o] + n[1] * part[o + 1] + n[2] * part[o + 2]) / l < 0.99) for (let c = 0; c < 3; c++) part[o + c] = n[c] / l;
      }
    }
  });
}
// Turns the directions at the corners so that what lies between them comes as near as possible to the real surface (least squares):
// a mirror shows every wrong degree. Places that differ much from the rest of their triangle, as at a narrow round, hardly count; the picture takes care of them.
function fit(o, parts, half) {
  const nt = o.t.length / 3, n = o.n.length / 3, S = DOTS.length, W = new Float64Array(nt * 6), B = new Float64Array(n * 3), D = new Float64Array(n), all = new Float32Array(nt * S * 3), cap = nt * 3, next = new Int32Array(cap).fill(-1), head = new Int32Array(n).fill(-1);
  let e = 0;
  for (const p of parts) all.set(p, e), (e += p.length);
  for (let t = 0; t < nt; t++) {
    const id = [o.t[t * 3], o.t[t * 3 + 1], o.t[t * 3 + 2]], [a, b, c] = id.map((i) => i * 3), u = [0, 1, 2].map((k) => o.p[b + k] - o.p[a + k]), v = [0, 1, 2].map((k) => o.p[c + k] - o.p[a + k]), F = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = hypot(...F) || 1e-12, area = l / 2 + 1e-9, q = (s) => all.subarray((t * S + s) * 3, (t * S + s) * 3 + 3), dot = (x, y) => x[0] * y[0] + x[1] * y[1] + x[2] * y[2];
    // the direction most of the places agree on
    let best = -9, mid = null;
    for (let s = 0; s < S; s++) { let r = 0; for (let k = 0; k < S; k++) r += max(0.97, dot(q(s), q(k))); if (r > best) (best = r), (mid = q(s)); }
    if (dot(mid, F) / l < 0.3) mid = null;
    for (let k = 0; k < 3; k++) (next[t * 3 + k] = head[id[k]]), (head[id[k]] = t * 3 + k);
    // a little of what the corners were before
    for (let k = 0; k < 3; k++) { const w = area * (mid ? 0.012 : 0.3); D[id[k]] += w; for (let c = 0; c < 3; c++) B[id[k] * 3 + c] += w * o.n[id[k] * 3 + c]; }
    if (!mid) continue;
    for (let s = 0; s < S; s++) {
      const r = q(s), far = (1 - dot(r, mid)) / 0.012, w = area / S / (1 + far * far), d = DOTS[s];
      for (let k = 0; k < 3; k++) { D[id[k]] += w * d[k] * d[k]; for (let c = 0; c < 3; c++) B[id[k] * 3 + c] += w * d[k] * r[c]; W[t * 6 + k] += w * d[(k + 1) % 3] * d[(k + 2) % 3]; }
    }
  }
  const N = Float64Array.from(o.n);
  for (let turn = 0; turn < 40; turn++) for (let i = 0; i < n; i++) {
    let x = B[i * 3], y = B[i * 3 + 1], z = B[i * 3 + 2];
    for (let c = head[i]; c >= 0; c = next[c]) { const t = floor(c / 3), k = c % 3; for (const j of [1, 2]) { const m = (k + j) % 3, i2 = o.t[t * 3 + m] * 3, w = W[t * 6 + (3 - k - m)]; x -= w * N[i2]; y -= w * N[i2 + 1]; z -= w * N[i2 + 2]; } }
    N[i * 3] = x / D[i]; N[i * 3 + 1] = y / D[i]; N[i * 3 + 2] = z / D[i];
  }
  for (let i = 0; i < n; i++) {
    let x = N[i * 3], y = N[i * 3 + 1], z = N[i * 3 + 2], l = hypot(x, y, z) || 1;
    x /= l; y /= l; z /= l;
    // never far away from the old one
    const q = x * o.n[i * 3] + y * o.n[i * 3 + 1] + z * o.n[i * 3 + 2], s = q > 0.94 ? 1 : q > 0.8 ? (q - 0.8) / 0.14 : 0;
    x = o.n[i * 3] + (x - o.n[i * 3]) * s; y = o.n[i * 3 + 1] + (y - o.n[i * 3 + 1]) * s; z = o.n[i * 3 + 2] + (z - o.n[i * 3 + 2]) * s;
    if (half && o.p[i * 3] === 0 && abs(o.n[i * 3]) < 1e-9) x = 0;
    l = hypot(x, y, z) || 1;
    o.n[i * 3] = x / l; o.n[i * 3 + 1] = y / l; o.n[i * 3 + 2] = z / l;
  }
}
const nameOf = (p) => p.solid + (p.hard ? "!" + p.hard : "");
// The steps of detail of one solid, each thinned from the one before: [[step, dressed mesh], ..]. plan: entry of the shape's list; fine: with pieces for the relief picture
async function steps(crew, { file, plan: p, mesh: M, fine, count = 3 }) {
  const lods = [], half = p.half !== false, name = nameOf(p), more = +(process.env.MORE || 1), { hidden } = require(file);
  // what lies behind dark glass counts little
  const seen = ({ pos: P, tri: T }) => Float32Array.from({ length: T.length / 3 }, (_, t) => (hidden(...[0, 1, 2].map((k) => (P[T[t * 3] * 3 + k] + P[T[t * 3 + 1] * 3 + k] + P[T[t * 3 + 2] * 3 + k]) / 3)) ? 0.02 : 1));
  let from = M;
  for (let l = 0; l < count; l++) {
    if (!p.goal[l]) continue;
    const far = l === 2 && p.far;
    // the last step has a simpler solid of its own: no cabin, shallow openings
    if (far) from = await mesh(crew, file, p.far, { h: p.h * 2.3, box: p.box, half, split: p.split || [] });
    else if (l === 2 && fine) from = { ...from, kind: from.kind.map((v) => v & 15) };
    from = await crew.run("thin", { ...from, goal: p.goal[l] * more, half, longest: [0.25, 0.5, 1][l], even: [1.2e-3, 1.2e-3, 4e-5][l], weight: hidden && l < 2 ? seen(from) : null });
    if (p.hard && l < 2) await crisp(crew, file, name, from, p.h, half);
    lods.push([l, await dress(crew, file, far || name, from, half, p.hard && l < 2 ? 0.997 : fine || l === 2 ? 0.992 : 0.9985)]);
  }
  return lods;
}
module.exports = { Crew, mesh, nameOf, steps, thin, dress, share, gradient, solidOf };
