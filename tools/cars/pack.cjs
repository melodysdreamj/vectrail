"use strict";
// Writes and reads car-<n>.bin. Layout: cars-work/CARS.md, "Model file as wheels reads it".
const fs = require("node:fs");
const { min, max, round, hypot } = Math;
const STRIDE = 24;

// list: [{ name, lod, mesh: { p, n, uv, t, m, tan?, shade?, along? } }], size: metres for one unit of the shapes. head: further fields, already in metres
function write(file, list, size, head) {
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  for (const { mesh } of list) for (let i = 0; i < mesh.p.length; i++) { const v = mesh.p[i] * size; if (v < lo[i % 3]) lo[i % 3] = v; if (v > hi[i % 3]) hi[i % 3] = v; }
  const add = [0, 1, 2].map((k) => (k ? (lo[k] + hi[k]) / 2 : 0)), scale = [0, 1, 2].map((k) => (k ? (hi[k] - lo[k]) / 2 : max(-lo[0], hi[0])) / 32760);
  const parts = [], vert = [], index = [], q8 = (v) => max(-127, min(127, round(v * 127))), q16 = (v) => max(-1023, min(1023, round(v * 1023))) * 32, q14 = (v) => round(v / 4) * 4, u13 = (v) => max(0, min(65535, round((v * 65536) / 8) * 8)); // a tenth of a millimetre, a twentieth of a degree, a quarter of a point of the picture: what is finer only makes the packed file larger
  let nv = 0;
  const bytes = [];
  for (const { name, lod, mesh: M } of list) {
    // one corner for every pair of corner and material
    const nt = M.t.length / 3, order = Array.from({ length: nt }, (_, t) => t).sort((a, b) => M.m[a] - M.m[b] || a - b), at = new Map();
    let part = null;
    for (const t of order) {
      if (!part || part.mat !== M.m[t]) parts.push((part = { name, mat: M.m[t], first: index.length, count: 0, lod }));
      for (let k = 0; k < 3; k++) {
        const v = M.t[t * 3 + k], key = v * 16 + M.m[t];
        let id = at.get(key);
        if (id === undefined) {
          at.set(key, (id = nv++));
          const b = Buffer.alloc(STRIDE);
          for (let c = 0; c < 3; c++) { b.writeInt16LE(q14((M.p[v * 3 + c] * size - add[c]) / scale[c]), c * 2); b.writeInt16LE(q16(M.n[v * 3 + c]), 6 + c * 2); }
          if (M.tan) for (let c = 0; c < 4; c++) b.writeInt8(q8(M.tan[v * 4 + c]), 12 + c);
          for (let c = 0; c < 2; c++) b.writeUInt16LE(u13(M.uv[v * 2 + c]), 16 + c * 2);
          b[20] = M.m[t]; b[21] = M.shade ? round(255 * max(0, min(1, M.shade[v]))) : 255; b[22] = M.tint ? M.tint[v] : 255; b[23] = M.along ? round(255 * max(0, min(1, M.along[v]))) : 0;
          bytes.push(b);
        }
        index.push(id);
      }
      part.count += 3;
    }
  }
  const data = Buffer.concat(bytes), wide = nv > 65535, ix = wide ? Buffer.from(Uint32Array.from(index).buffer) : Buffer.from(Uint16Array.from(index).buffer);
  const H = { v: 1, ...head, vert: nv, stride: STRIDE, attrs: { pos: { at: 0, type: "i16", n: 3, scale, add }, nor: { at: 6, type: "i16n", n: 3 }, tan: { at: 12, type: "i8n", n: 4 }, uv: { at: 16, type: "u16n", n: 2 }, mat: { at: 20, type: "u8", n: 4 } }, parts, data: { at: 0, bytes: data.length }, index: { at: 0, bytes: ix.length, type: wide ? "u32" : "u16" } };
  const text = () => { const s = Buffer.from(JSON.stringify(H)); return Buffer.concat([s, Buffer.alloc((4 - (s.length % 4)) % 4, 32)]); };
  let t = text();
  for (let i = 0; i < 4; i++) { H.data.at = 4 + t.length; H.index.at = H.data.at + data.length; t = text(); }
  const n4 = Buffer.alloc(4);
  n4.writeUInt32LE(t.length);
  fs.writeFileSync(file, Buffer.concat([n4, t, data, ix, Buffer.alloc((4 - (ix.length % 4)) % 4)]));
  return { vert: nv, tri: index.length / 3, bytes: fs.statSync(file).size };
}
function read(file) {
  const b = fs.readFileSync(file), n = b.readUInt32LE(0), H = JSON.parse(b.subarray(4, 4 + n).toString("utf8")), S = H.stride, A = H.attrs, D = H.data.at, nv = H.vert;
  const o = { head: H, p: new Float32Array(nv * 3), n: new Float32Array(nv * 3), tan: new Float32Array(nv * 4), uv: new Float32Array(nv * 2), mat: new Uint8Array(nv * 4) };
  for (let i = 0; i < nv; i++) {
    const at = D + i * S;
    for (let k = 0; k < 3; k++) { o.p[i * 3 + k] = b.readInt16LE(at + k * 2) * A.pos.scale[k] + A.pos.add[k]; o.n[i * 3 + k] = b.readInt16LE(at + A.nor.at + k * 2) / 32767; }
    const l = hypot(o.n[i * 3], o.n[i * 3 + 1], o.n[i * 3 + 2]) || 1;
    for (let k = 0; k < 3; k++) o.n[i * 3 + k] /= l;
    for (let k = 0; k < 4; k++) { o.tan[i * 4 + k] = b.readInt8(at + A.tan.at + k) / 127; o.mat[i * 4 + k] = b[at + A.mat.at + k]; }
    for (let k = 0; k < 2; k++) o.uv[i * 2 + k] = b.readUInt16LE(at + A.uv.at + k * 2) / 65535;
  }
  const c = H.index.bytes / (H.index.type === "u32" ? 4 : 2);
  o.t = new Uint32Array(c);
  for (let i = 0; i < c; i++) o.t[i] = H.index.type === "u32" ? b.readUInt32LE(H.index.at + i * 4) : b.readUInt16LE(H.index.at + i * 2);
  return o;
}
module.exports = { write, read };
