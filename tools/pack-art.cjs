// Turns a drawn PNG into the WebP file the game loads. Needs the sharp package.
//   node tools/pack-art.cjs in.png ui/art/out.webp 1536 1024 [quality]
//   node tools/pack-art.cjs in.png ui/art/out.webp 1536 1024 90 alpha
// "alpha" stores the transparency as a grey picture below the colours, so
// that the browser never multiplies it into them before WebGL reads them.
const path = require('path');
let sharp;
try {
  sharp = require('sharp');
} catch {
  sharp = require(path.join(path.dirname(process.execPath), 'node_modules', 'sharp'));
}

// Colours bleed outwards below the transparent pixels: no dark edges later
function bleed(col, al, w, h) {
  const levels = [[w, h, col, Float32Array.from(al, (a) => (a > 0.6 ? 1 : 0))]];
  while (levels.at(-1)[0] > 2 && levels.at(-1)[1] > 2) {
    const [cw, ch, c, m] = levels.at(-1),
      nw = cw >> 1,
      nh = ch >> 1,
      nc = new Float32Array(nw * nh * 3),
      nm = new Float32Array(nw * nh);
    for (let y = 0; y < nh; y++)
      for (let x = 0; x < nw; x++) {
        const s = [0, 0, 0, 0];
        for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
          const j = (y * 2 + dy) * cw + x * 2 + dx;
          s[3] += m[j];
          for (let k = 0; k < 3; k++) s[k] += c[j * 3 + k] * m[j];
        }
        if (!s[3]) continue;
        for (let k = 0; k < 3; k++) nc[(y * nw + x) * 3 + k] = s[k] / s[3];
        nm[y * nw + x] = 1;
      }
    levels.push([nw, nh, nc, nm]);
  }
  for (let l = levels.length - 2; l >= 0; l--) {
    const [lw, lh, c, m] = levels[l],
      [uw, uh, u] = levels[l + 1];
    for (let y = 0; y < lh; y++)
      for (let x = 0; x < lw; x++) {
        const j = y * lw + x;
        if (m[j]) continue;
        const i = Math.min(uh - 1, y >> 1) * uw + Math.min(uw - 1, x >> 1);
        for (let k = 0; k < 3; k++) c[j * 3 + k] = u[i * 3 + k];
      }
  }
}
async function pack(input, output, W, H, quality = 86, alpha = false) {
  const picture = sharp(input).resize(W, H, { fit: 'fill', kernel: 'lanczos3' });
  if (!alpha) return picture.removeAlpha().webp({ quality, smartSubsample: quality > 84, effort: 6 }).toFile(output);
  const data = await picture.ensureAlpha().raw().toBuffer(),
    n = W * H,
    col = new Float32Array(n * 3),
    al = new Float32Array(n),
    out = Buffer.alloc(n * 6);
  for (let i = 0; i < n; i++) {
    al[i] = data[i * 4 + 3] / 255;
    for (let k = 0; k < 3; k++) col[i * 3 + k] = al[i] > 0.6 ? data[i * 4 + k] : 0;
  }
  bleed(col, al, W, H);
  for (let i = 0; i < n * 3; i++) out[i] = Math.max(0, Math.min(255, Math.round(col[i])));
  for (let i = 0; i < n; i++) out.fill(Math.round(Math.max(0, Math.min(1, (al[i] - 0.04) / 0.92)) * 255), (n + i) * 3, (n + i) * 3 + 3);
  return sharp(out, { raw: { width: W, height: H * 2, channels: 3 } }).webp({ quality, smartSubsample: true, effort: 6 }).toFile(output);
}
module.exports = { pack, sharp };
if (require.main === module) {
  const [input, output, w, h, q, a] = process.argv.slice(2);
  pack(input, output, +w, +h, +(q || 86), a === 'alpha').then((r) => console.log(output, r.size, 'bytes'));
}
