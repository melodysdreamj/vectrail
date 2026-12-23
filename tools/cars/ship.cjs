'use strict';
// Car models as pictures. Inside Leafen a page may not fetch files, but it may
// show pictures and read them back. So every cars-work/models/car-<n>.bin turns
// into ui/art/car-<n>-m.webp without loss: vertices sorted by byte and stored as
// differences, deflated, then two shades of sixteen a byte. The reader is in
// ui/gl-cars.js and checks the sum before it believes a model.
//   node tools/cars/ship.cjs            packs every model that is newer than its picture
//   node tools/cars/ship.cjs --all      packs all of them
//   node tools/cars/ship.cjs --from dir takes the models from another folder
const fs = require('node:fs'),
  path = require('node:path'),
  zlib = require('node:zlib');
const root = path.join(__dirname, '..', '..'),
  argv = process.argv.slice(2),
  from = argv.includes('--from') ? path.resolve(argv[argv.indexOf('--from') + 1]) : path.join(root, '..', 'cars-work', 'models'),
  art = path.join(root, 'ui', 'art');
let sharp;
try {
  sharp = require('sharp');
} catch {
  sharp = require(path.join(path.dirname(process.execPath), 'node_modules', 'sharp'));
}
const headOf = (bin) => JSON.parse(bin.subarray(4, 4 + bin.readUInt32LE(0)).toString('utf8'));
function planes(bin, out, at, bytes, stride) {
  const n = Math.floor(bytes / stride);
  for (let j = 0, o = at; j < stride; j++)
    for (let e = 0, v = 0; e < n; e++) {
      const now = bin[at + e * stride + j];
      out[o++] = now - v;
      v = now;
    }
}
function spread(bin) {
  const h = headOf(bin),
    out = Buffer.from(bin);
  planes(bin, out, h.data.at, h.data.bytes, h.stride);
  planes(bin, out, h.index.at, h.index.bytes, h.index.type === 'u32' ? 4 : 2);
  return out;
}
function sum(b) {
  let h = 2166136261;
  for (const v of b) h = Math.imul(h ^ v, 16777619);
  return h >>> 0;
}
// The graphics chip keeps the last few corners it has worked out. Triangles that
// share corners therefore follow each other, and corners lie in the order of use.
// The shape stays the same; the file gets smaller as well.
function tidy(bin) {
  const h = headOf(bin),
    out = Buffer.from(bin),
    wide = h.index.type === 'u32',
    step = wide ? 4 : 2,
    count = h.index.bytes / step,
    total = Math.floor(h.data.bytes / h.stride),
    at = (i) => h.index.at + i * step,
    ix = Uint32Array.from({ length: count }, (_, i) => (wide ? bin.readUInt32LE(at(i)) : bin.readUInt16LE(at(i)))),
    KEEP = 16,
    seen = new Int32Array(total).fill(-1e6);
  let clock = 0;
  for (const p of h.parts) {
    const tris = p.count / 3,
      of = new Map(),
      done = new Uint8Array(tris),
      live = new Map(),
      line = [],
      stack = [];
    for (let t = 0; t < tris; t++)
      for (let k = 0; k < 3; k++) {
        const v = ix[p.first + t * 3 + k];
        of.has(v) ? of.get(v).push(t) : of.set(v, [t]);
        live.set(v, (live.get(v) || 0) + 1);
      }
    let next = 0,
      fan = ix[p.first];
    while (fan !== undefined) {
      const near = [];
      for (const t of of.get(fan)) {
        if (done[t]) continue;
        done[t] = 1;
        for (let k = 0; k < 3; k++) {
          const v = ix[p.first + t * 3 + k];
          line.push(v);
          near.push(v);
          stack.push(v);
          live.set(v, live.get(v) - 1);
          if (clock - seen[v] > KEEP) seen[v] = clock++;
        }
      }
      // Go on at the corner that will stay in memory longest and still has work
      let best = -1;
      fan = undefined;
      for (const v of near) {
        if (!(live.get(v) > 0)) continue;
        const age = clock - seen[v],
          rank = age + 2 * live.get(v) <= KEEP ? age : 0;
        if (rank > best) (best = rank), (fan = v);
      }
      while (fan === undefined && stack.length) {
        const v = stack.pop();
        if (live.get(v) > 0) fan = v;
      }
      while (fan === undefined && next < tris) {
        if (!done[next]) fan = ix[p.first + next * 3];
        next++;
      }
    }
    if (line.length !== p.count) throw new Error('triangles lost in ' + p.name);
    ix.set(line, p.first);
  }
  const to = new Int32Array(total).fill(-1);
  let used = 0;
  for (const v of ix) if (to[v] < 0) to[v] = used++;
  for (let v = 0; v < total; v++) if (to[v] < 0) to[v] = used++;
  for (let v = 0; v < total; v++) bin.copy(out, h.data.at + to[v] * h.stride, h.data.at + v * h.stride, h.data.at + (v + 1) * h.stride);
  ix.forEach((v, i) => (wide ? out.writeUInt32LE(to[v], at(i)) : out.writeUInt16LE(to[v], at(i))));
  return out;
}
async function pack(raw) {
  const bin = tidy(raw);
  // The reader finds the blocks by the same head, which stays as it is
  const small = zlib.deflateRawSync(spread(bin), { level: 9, memLevel: 9 }),
    head = Buffer.alloc(8);
  head.writeUInt32LE(small.length, 0);
  head.writeUInt32LE(sum(small), 4);
  const all = Buffer.concat([head, small]),
    width = Math.max(4, Math.ceil(Math.sqrt((all.length * 2) / 3) / 4) * 4),
    height = Math.ceil((all.length * 2) / 3 / width),
    px = Buffer.alloc(width * height * 3);
  all.forEach((v, i) => {
    px[i * 2] = (v >> 4) * 17;
    px[i * 2 + 1] = (v & 15) * 17;
  });
  return sharp(px, { raw: { width, height, channels: 3 } }).webp({ lossless: true, effort: 4 }).toBuffer();
}
async function ship(all = false, dir = from) {
  const done = [];
  if (!fs.existsSync(dir)) return done;
  for (const f of fs.readdirSync(dir).filter((v) => /^car-[\w]+\.bin$/.test(v))) {
    const a = path.join(dir, f),
      b = path.join(art, f.replace('.bin', '-m.webp'));
    if (!all && fs.existsSync(b) && fs.statSync(b).mtimeMs > fs.statSync(a).mtimeMs) continue;
    const bin = fs.readFileSync(a),
      out = await pack(bin);
    fs.writeFileSync(b, out);
    done.push(`${f} ${(bin.length / 1024).toFixed(0)} kB -> ${path.basename(b)} ${(out.length / 1024).toFixed(0)} kB`);
  }
  return done;
}
module.exports = { ship, pack, tidy, headOf };
if (require.main === module) ship(argv.includes('--all')).then((d) => console.log(d.length ? d.join('\n') : 'nothing new'));
