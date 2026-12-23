"use strict";
// Rays against triangles: a tree of boxes in shared memory. Used by the studio (view.cjs) and for baking shade (bake.cjs).
const { abs, min, max } = Math;

// P: corners, T: triangles. Returns shared buffers: boxes, nodes and the triangles in the order of the leaves (corner and two sides), with their old numbers
function tree(P, T) {
  const nt = T.length / 3, ids = new Int32Array(nt), lo = new Float32Array(nt * 3), hi = new Float32Array(nt * 3), mid = new Float32Array(nt * 3);
  for (let t = 0; t < nt; t++) {
    ids[t] = t;
    for (let k = 0; k < 3; k++) {
      const a = P[T[t * 3] * 3 + k], b = P[T[t * 3 + 1] * 3 + k], c = P[T[t * 3 + 2] * 3 + k];
      lo[t * 3 + k] = min(a, b, c); hi[t * 3 + k] = max(a, b, c); mid[t * 3 + k] = (a + b + c) / 3;
    }
  }
  const box = new Float32Array(new SharedArrayBuffer(nt * 2 * 6 * 4 + 24)), node = new Int32Array(new SharedArrayBuffer(nt * 2 * 2 * 4 + 8));
  let used = 0;
  const K = 16, cnt = new Int32Array(K), bl = new Float32Array(K * 6), acc = new Float32Array(K), tmp = new Float32Array(6);
  const area = (b, o) => { const x = b[o + 3] - b[o], y = b[o + 4] - b[o + 1], z = b[o + 5] - b[o + 2]; return x < 0 ? 0 : x * y + y * z + z * x; };
  const clear = (b, o) => { b[o] = b[o + 1] = b[o + 2] = 1e9; b[o + 3] = b[o + 4] = b[o + 5] = -1e9; };
  const grow = (b, o, c, i) => { for (let k = 0; k < 3; k++) { if (c[i + k] < b[o + k]) b[o + k] = c[i + k]; if (c[i + 3 + k] > b[o + 3 + k]) b[o + 3 + k] = c[i + 3 + k]; } };
  const build = (from, to) => {
    const me = used++, o = me * 6;
    let mx0 = 1e9, my0 = 1e9, mz0 = 1e9, mx1 = -1e9, my1 = -1e9, mz1 = -1e9;
    clear(box, o);
    for (let i = from; i < to; i++) {
      const t = ids[i] * 3;
      for (let k = 0; k < 3; k++) { if (lo[t + k] < box[o + k]) box[o + k] = lo[t + k]; if (hi[t + k] > box[o + 3 + k]) box[o + 3 + k] = hi[t + k]; }
      if (mid[t] < mx0) mx0 = mid[t]; if (mid[t] > mx1) mx1 = mid[t];
      if (mid[t + 1] < my0) my0 = mid[t + 1]; if (mid[t + 1] > my1) my1 = mid[t + 1];
      if (mid[t + 2] < mz0) mz0 = mid[t + 2]; if (mid[t + 2] > mz1) mz1 = mid[t + 2];
    }
    const wx = mx1 - mx0, wy = my1 - my0, wz = mz1 - mz0, n = to - from;
    if (n <= 3 || max(wx, wy, wz) < 1e-9) { node[me * 2] = -1 - from; node[me * 2 + 1] = n; return me; }
    const a = wx > wy ? (wx > wz ? 0 : 2) : wy > wz ? 1 : 2, m0 = a === 0 ? mx0 : a === 1 ? my0 : mz0, k = (K * 0.99999) / max(wx, wy, wz);
    cnt.fill(0);
    for (let i = 0; i < K; i++) clear(bl, i * 6);
    for (let i = from; i < to; i++) { const t = ids[i] * 3, b = ((mid[t + a] - m0) * k) | 0; cnt[b]++; for (let c = 0; c < 3; c++) { if (lo[t + c] < bl[b * 6 + c]) bl[b * 6 + c] = lo[t + c]; if (hi[t + c] > bl[b * 6 + 3 + c]) bl[b * 6 + 3 + c] = hi[t + c]; } }
    clear(tmp, 0);
    let c = 0;
    for (let i = K - 1; i > 0; i--) { grow(tmp, 0, bl, i * 6); c += cnt[i]; acc[i] = c * area(tmp, 0); }
    clear(tmp, 0);
    c = 0;
    let best = Infinity, cut = -1;
    for (let i = 1; i < K; i++) { grow(tmp, 0, bl, (i - 1) * 6); c += cnt[i - 1]; const s = c * area(tmp, 0) + acc[i]; if (c && c < n && s < best) (best = s), (cut = i); }
    let h = (from + to) >> 1;
    if (cut > 0) { let i = from, j = to - 1; while (i <= j) { if ((((mid[ids[i] * 3 + a] - m0) * k) | 0) < cut) i++; else { const t = ids[i]; ids[i] = ids[j]; ids[j--] = t; } } h = i; }
    build(from, h);
    node[me * 2] = build(h, to);
    node[me * 2 + 1] = a;
    return me;
  };
  build(0, nt);
  const tri = new Float32Array(new SharedArrayBuffer(nt * 36)), old = new Int32Array(new SharedArrayBuffer(nt * 4));
  for (let i = 0; i < nt; i++) {
    const t = ids[i] * 3, a = T[t] * 3, b = T[t + 1] * 3, c = T[t + 2] * 3;
    old[i] = ids[i];
    for (let k = 0; k < 3; k++) { tri[i * 9 + k] = P[a + k]; tri[i * 9 + 3 + k] = P[b + k] - P[a + k]; tri[i * 9 + 6 + k] = P[c + k] - P[a + k]; }
  }
  return { box: box.buffer, node: node.buffer, tri: tri.buffer, old: old.buffer };
}
// shoot(ox, oy, oz, dx, dy, dz, far, skip, two) -> number of the triangle or -1; hit.t, hit.u, hit.v tell where.
// two: faces seen from behind count as well. skip(t): this triangle lets the ray through
function shooter(tr) {
  const B = new Float32Array(tr.box), M = new Int32Array(tr.node), V = new Float32Array(tr.tri), O = new Int32Array(tr.old), stack = new Int32Array(128), hit = { t: 0, u: 0, v: 0 };
  const shoot = (ox, oy, oz, dx, dy, dz, far, skip = null, two = false) => {
    const ix = 1 / (abs(dx) < 1e-9 ? 1e-9 : dx), iy = 1 / (abs(dy) < 1e-9 ? 1e-9 : dy), iz = 1 / (abs(dz) < 1e-9 ? 1e-9 : dz);
    let sp = 0, best = far, id = -1;
    stack[sp++] = 0;
    while (sp) {
      const n = stack[--sp], b = n * 6, x0 = (B[b] - ox) * ix, x1 = (B[b + 3] - ox) * ix, y0 = (B[b + 1] - oy) * iy, y1 = (B[b + 4] - oy) * iy, z0 = (B[b + 2] - oz) * iz, z1 = (B[b + 5] - oz) * iz;
      const lo = max(x0 < x1 ? x0 : x1, y0 < y1 ? y0 : y1, z0 < z1 ? z0 : z1), hi = min(x0 < x1 ? x1 : x0, y0 < y1 ? y1 : y0, z0 < z1 ? z1 : z0);
      if (hi < 0 || lo > hi * 1.00001 || lo > best) continue;
      const l = M[n * 2];
      if (l >= 0) {
        const a = M[n * 2 + 1], d = a === 0 ? dx : a === 1 ? dy : dz;
        if (d > 0) (stack[sp++] = l), (stack[sp++] = n + 1);
        else (stack[sp++] = n + 1), (stack[sp++] = l);
        continue;
      }
      for (let i = -1 - l, e = i + M[n * 2 + 1]; i < e; i++) {
        const q = i * 9, ax = V[q + 3], ay = V[q + 4], az = V[q + 5], bx = V[q + 6], by = V[q + 7], bz = V[q + 8], px = dy * bz - dz * by, py = dz * bx - dx * bz, pz = dx * by - dy * bx, det = ax * px + ay * py + az * pz;
        if (two ? abs(det) < 1e-14 : det < 1e-14) continue;
        const inv = 1 / det, sx = ox - V[q], sy = oy - V[q + 1], sz = oz - V[q + 2], u = (sx * px + sy * py + sz * pz) * inv;
        if (u < -1e-6 || u > 1.000001) continue;
        const qx = sy * az - sz * ay, qy = sz * ax - sx * az, qz = sx * ay - sy * ax, v = (dx * qx + dy * qy + dz * qz) * inv;
        if (v < -1e-6 || u + v > 1.000001) continue;
        const t = (bx * qx + by * qy + bz * qz) * inv;
        if (t > 1e-4 && t < best && !(skip && skip(O[i]))) (best = t), (id = O[i]), (hit.t = t), (hit.u = u), (hit.v = v);
      }
    }
    return id;
  };
  return { shoot, hit };
}
module.exports = { tree, shooter };
