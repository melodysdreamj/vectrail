"use strict";
// Picture of the tyre: slope (red to the right, green down, 128 is level) and shade (blue). Once round the wheel from left to right,
// along the profile from the outer bead over the tread to the inner bead from top to bottom (see wheel.cjs).
//   node tools/cars/tread.cjs [out.webp]      writes ui/art/car-wheel.webp
const path = require("node:path"), fs = require("node:fs");
const wheel = require("./wheel.cjs"), { clamp, step } = require("./kit.cjs");
const { abs, min, max, PI, hypot, round, floor } = Math;
const WIDE = 1920, HIGH = 512, BLOCKS = 40; // forty blocks: the shader of the game has ten strong ones that fit to them

// ---- letters as strokes in a box 0..1 -----------------------------------------
const FONT = {
  V: [[0, 1, 0.5, 0], [0.5, 0, 1, 1]], E: [[0, 0, 0, 1], [0, 1, 0.9, 1], [0, 0.5, 0.75, 0.5], [0, 0, 0.9, 0]], C: [[0.95, 1, 0.2, 1], [0.2, 1, 0, 0.8], [0, 0.8, 0, 0.2], [0, 0.2, 0.2, 0], [0.2, 0, 0.95, 0]], T: [[0, 1, 1, 1], [0.5, 1, 0.5, 0]],
  R: [[0, 0, 0, 1], [0, 1, 0.8, 1], [0.8, 1, 0.95, 0.85], [0.95, 0.85, 0.95, 0.6], [0.95, 0.6, 0.8, 0.45], [0.8, 0.45, 0, 0.45], [0.5, 0.45, 0.95, 0]], A: [[0, 0, 0.5, 1], [0.5, 1, 1, 0], [0.22, 0.32, 0.78, 0.32]], I: [[0.5, 0, 0.5, 1]], L: [[0, 1, 0, 0], [0, 0, 0.85, 0]],
  Z: [[0, 1, 0.9, 1], [0.9, 1, 0, 0], [0, 0, 0.9, 0]], "/": [[0.2, 0, 0.8, 1]], 0: [[0.2, 0, 0.8, 0], [0.8, 0, 1, 0.2], [1, 0.2, 1, 0.8], [1, 0.8, 0.8, 1], [0.8, 1, 0.2, 1], [0.2, 1, 0, 0.8], [0, 0.8, 0, 0.2], [0, 0.2, 0.2, 0]], 1: [[0.2, 0.8, 0.5, 1], [0.5, 1, 0.5, 0]],
  2: [[0, 0.85, 0.2, 1], [0.2, 1, 0.8, 1], [0.8, 1, 0.95, 0.8], [0.95, 0.8, 0.9, 0.55], [0.9, 0.55, 0, 0], [0, 0, 1, 0]], 3: [[0, 1, 0.8, 1], [0.8, 1, 0.95, 0.8], [0.95, 0.8, 0.8, 0.52], [0.25, 0.52, 0.8, 0.52], [0.8, 0.52, 0.95, 0.25], [0.95, 0.25, 0.8, 0], [0.8, 0, 0, 0]], 5: [[0.9, 1, 0.1, 1], [0.1, 1, 0.05, 0.55], [0.05, 0.55, 0.75, 0.6], [0.75, 0.6, 0.95, 0.35], [0.95, 0.35, 0.75, 0], [0.75, 0, 0, 0]], " ": [],
};
// distance to a line of text; s along, t up from its foot, both in lengths; h: height of a letter
function text(word, h, wide, gap, lean = 0) {
  const L = [];
  [...word].forEach((c, i) => { for (const [a, b, d, e] of FONT[c]) { const x = i * (wide + gap); L.push([x + a * wide + b * lean * h, b * h, x + d * wide + e * lean * h, e * h]); } });
  const long = word.length * (wide + gap) - gap;
  return { long, d: (s, t) => { let m = 1e9; for (const [a, b, c, d] of L) { const ex = c - a, ey = d - b, k = clamp(((s - a) * ex + (t - b) * ey) / (ex * ex + ey * ey)), q = hypot(s - a - ex * k, t - b - ey * k); if (q < m) m = q; } return m; } };
}
const BIG = text("VECTRAIL", 0.0245, 0.0215, 0.0085, 0.18), SMALL = text("325/30 ZR21", 0.0115, 0.0075, 0.0042);

// height of the rubber over the plain shape and how much light reaches it; a: turn 0..1
function rubber(a, r, x) {
  const ax = abs(x), pitch = (2 * PI * wheel.R) / BLOCKS, b = a * BLOCKS + (x < 0 ? 0.5 : 0), frac = (v) => v - floor(v);
  let h = 0, lit = 1;
  const cut = (d, w, deep, soft, k = 1) => { const q = step(w + soft, w - soft * 0.4, d) * k; h -= deep * q; lit = min(lit, 1 - 0.78 * q * clamp(deep / 0.004, 0.45, 1)); };
  if (r > 0.452) {
    const edge = wheel.GROOVES[0] + wheel.GW; // where the shoulder begins
    if (ax > edge - 0.002) {
      const out = ax - edge, off = 0.55 * out / 0.1 + 0.25 * (out / 0.1) ** 2, d = abs(frac(b - off) - 0.5) * pitch, fade = step(0.452, 0.462, r);
      cut(d, 0.0016 + 0.002 * step(0.004, 0.03, out), 0.0055, 0.0018, fade);
      // fine cut in the middle of the block
      cut(abs(frac(b - off + 0.5) - 0.5) * pitch, 0.0006, 0.0016, 0.0013, step(0.02, 0.03, out) * step(0.085, 0.07, out));
    } else if (ax > wheel.GROOVES[1] + wheel.GW - 0.001) {
      // ribs: kinked cuts that end inside
      const q = (ax - wheel.GROOVES[1] - wheel.GW) / (edge - 2 * wheel.GW - wheel.GROOVES[1]), z = 0.3 * abs(q - 0.45) + 0.2 * q;
      cut(abs(frac(b - z) - 0.5) * pitch, 0.0007, 0.0022, 0.0013, step(0.98, 0.8, q));
      cut(abs(frac(b - z + 0.5) - 0.5) * pitch, 0.0007, 0.0022, 0.0013, step(0.45, 0.6, q));
    } else if (ax < wheel.GROOVES[1] - wheel.GW + 0.001) {
      const q = ax / (wheel.GROOVES[1] - wheel.GW);
      cut(abs(frac(b + 0.12 * q) - 0.5) * pitch, 0.0007, 0.0022, 0.0013, step(0.45, 0.65, q));
    }
    for (const g of wheel.GROOVES) { const d = abs(x - g); lit = min(lit, 1 - 0.8 * step(wheel.GW * 1.25, wheel.GW * 0.6, d)); }
    return [h, lit];
  }
  // ---- side wall: rings, ticks and letters
  const ring = (at, w, up) => { h += up * step(w, w * 0.25, abs(r - at)); };
  ring(0.3965, 0.0028, 0.0022); ring(0.4025, 0.0012, 0.0008); ring(0.4365, 0.0012, 0.0008);
  if (r > 0.438 && r < 0.452) h += 0.0007 * step(0.25, 0.75, 2 * abs(frac(a * 240) - 0.5)) * step(0.438, 0.4395, r) * step(0.452, 0.4505, r);
  if (x > 0 && r > 0.4 && r < 0.44) {
    const s = -a * 2 * PI * 0.42, whole = 2 * PI * 0.42; // read from outside the letters run against the picture
    for (let i = 0; i < 4; i++) {
      const T = i & 1 ? SMALL : BIG, foot = i & 1 ? 0.4135 : 0.4075, w = i & 1 ? 0.0009 : 0.0021;
      let u = s + ((i + 0.5) / 4) * whole + T.long / 2;
      u -= round((u - T.long / 2) / whole) * whole;
      if (u < -0.01 || u > T.long + 0.01) continue;
      const q = step(w + 0.0011, w - 0.0005, T.d(u, r - foot));
      h += 0.0013 * q;
      lit = min(lit, 0.8 + 0.2 * q);
    }
  }
  return [h, lit];
}
async function picture(file) {
  const H = new Float32Array(WIDE * HIGH), L = new Float32Array(WIDE * HIGH), R = new Float32Array(HIGH), px = Buffer.alloc(WIDE * HIGH * 3), dt = wheel.long / HIGH;
  for (let j = 0; j < HIGH; j++) { const [r, x] = wheel.onTrack((j + 0.5) / HIGH); R[j] = r; for (let i = 0; i < WIDE; i++) { const [h, l] = rubber((i + 0.5) / WIDE, r, x); H[j * WIDE + i] = h; L[j * WIDE + i] = l; } }
  for (let j = 0; j < HIGH; j++) for (let i = 0; i < WIDE; i++) {
    const ds = (2 * PI * R[j]) / WIDE, at = (a, b) => H[clamp(b, 0, HIGH - 1) * WIDE + ((a + WIDE) % WIDE)], x = -(at(i + 1, j) - at(i - 1, j)) / (2 * ds), y = -(at(i, j + 1) - at(i, j - 1)) / (2 * dt), l = hypot(x, y, 1), k = (j * WIDE + i) * 3, q = (v) => 128 + 2 * round((127 * clamp(v / l, -0.9, 0.9)) / 2);
    px[k] = q(x); px[k + 1] = q(y); px[k + 2] = round(L[j * WIDE + i] * 63) * 4 + 3;
  }
  const sharp = require(path.join(path.dirname(process.execPath), "node_modules", "sharp"));
  await sharp(px, { raw: { width: WIDE, height: HIGH, channels: 3 } }).webp({ lossless: true, effort: 6 }).toFile(file);
  return fs.statSync(file).size;
}
module.exports = { picture, rubber };
if (require.main === module) { const out = path.resolve(process.argv[2] || path.join(__dirname, "..", "..", "ui", "art", "car-wheel.webp")); picture(out).then((n) => console.log(out, Math.round(n / 1024) + " KB")); }
