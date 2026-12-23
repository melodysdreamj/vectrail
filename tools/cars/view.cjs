"use strict";
// The studio: a picture of a car model, traced ray by ray, and the same beside its model sheet or beside the drawn car of today.
//   node tools/cars/view.cjs car-0.bin out.png --cam three [--w 1200 --h 700 --aa 3 --lod 0 --paint #d8d9e0 --stripe #ff6a00 --clay --plain --night --brake --no wing]
//   cams: side rear front top three front3 under wheel game chase now0..now5, or --eye x,y,z --to x,y,z --fov 30
//   --beside picture,x0,y0,x1,y1   puts that piece of a picture at the left
// Pictures of relief and shade are read from ui/art/car-<n>.webp when they are there (--plain leaves them away).
const { Worker, isMainThread, parentPort, workerData } = require("node:worker_threads");
const path = require("node:path"), fs = require("node:fs"), os = require("node:os");
const { tree, shooter } = require("./rays.cjs");
const { abs, min, max, sqrt, floor, sin, cos, PI, pow, exp, hypot } = Math;
const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v), mix = (a, b, t) => a + (b - a) * t, step = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };

// ---- light of the hall: rows of lamps under a dark roof, grey walls ----------
function sky(x, y, z, night, o) {
  if (night) {
    // a street at night: neon left and right, dark sky
    const a = Math.atan2(x, -z), up = clamp(y * 1.4), band = exp(-pow((y - 0.16) / 0.13, 2));
    let r = 0.025 + 0.02 * up, g = 0.022 + 0.02 * up, b = 0.05 + 0.03 * up;
    for (const [c, w, R, G, B, y0, h] of [[-1.35, 0.16, 7, 0.5, 3.2, 0.22, 0.1], [-0.8, 0.1, 0.3, 4.4, 6, 0.3, 0.16], [-0.35, 0.06, 6, 3, 0.4, 0.12, 0.05], [0.42, 0.07, 6, 0.4, 3.6, 0.2, 0.12], [0.9, 0.12, 0.4, 3, 6.6, 0.26, 0.1], [1.5, 0.2, 5.5, 1.2, 5.5, 0.18, 0.13], [2.4, 0.3, 1.2, 1.5, 4, 0.3, 0.2], [-2.4, 0.3, 3.5, 0.8, 2.2, 0.3, 0.2]]) {
      const k = step(1, 0.75, abs(a - c) / w) * step(1, 0.75, abs(y - y0) / h);
      r += R * k; g += G * k; b += B * k;
    }
    r += band * 0.25; g += band * 0.12; b += band * 0.32;
    if (y < 0) { const k = 1 + y * 0.6; r = r * 0.35 * k; g = g * 0.3 * k; b = b * 0.4 * k; }
    o[0] = r; o[1] = g; o[2] = b;
    return;
  }
  let v = mix(0.09, 0.2, step(-0.1, 0.5, y));
  if (y > 0.02) {
    // roof plane 4 above, lamps in rows along z
    const px = (x / y) * 4, pz = (z / y) * 4, fade = step(0.04, 0.2, y);
    v = mix(v, 0.2, step(0.1, 0.7, y));
    for (const [c, w, b] of [[-7.6, 0.3, 7], [-3.4, 0.24, 7], [-0.9, 0.2, 7], [0.9, 0.2, 7], [3.4, 0.24, 7], [7.6, 0.3, 7]]) {
      const k = step(w + 0.12, w - 0.12, abs(px - c)) * step(16, 14.5, abs(pz)) * step(1.42, 1.3, abs((((pz + 300) % 3.4) + 3.4) % 3.4 - 1.7));
      v += b * k * fade;
    }
  } else v = mix(v, 0.1, step(0, -0.5, y));
  // big soft walls left and right
  const side = step(0.55, 0.9, abs(x)) * step(-0.02, 0.1, y) * step(0.62, 0.4, y);
  v += 0.3 * side * (x > 0 ? 1.25 : 0.8);
  o[0] = v * 1.0; o[1] = v * 0.985; o[2] = v * 0.97;
}

// ---- helpers: one row of the picture after the other -------------------------
const MAT = { stripe: 1, trim: 2, glass: 3, tail: 4, brake: 5, metal: 6, rubber: 7, under: 8, head: 9, pipe: 10, number: 11 };
function trace(D) {
  const { P, N, U, TA, K, T, W, H, aa, cam, next, out, opt, irr, tex } = D, p = new Float32Array(P), n = new Float32Array(N), uv = new Float32Array(U), ta = new Float32Array(TA), mt = new Uint8Array(K), t = new Uint32Array(T), { shoot, hit } = shooter(D.tree), nextRow = new Int32Array(next), O = new Float32Array(out), I = new Float32Array(irr), owner = new Uint8Array(D.owner);
  const pics = tex.map((q) => q && { w: q.w, h: q.h, d: new Uint8Array(q.d) });
  const E = [0, 0, 0], night = !!opt.night;
  const irrad = (x, y, z, o) => { const v = clamp(Math.acos(clamp(y, -1, 1)) / PI) * 31, u = ((Math.atan2(z, x) / (2 * PI) + 1) % 1) * 64, i = floor(u) % 64, j = min(30, floor(v)), a = u - floor(u), b = v - j; for (let c = 0; c < 3; c++) o[c] = mix(mix(I[(j * 64 + i) * 3 + c], I[(j * 64 + ((i + 1) % 64)) * 3 + c], a), mix(I[((j + 1) * 64 + i) * 3 + c], I[((j + 1) * 64 + ((i + 1) % 64)) * 3 + c], a), b); };
  let seed = 1;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const GL = MAT.glass;
  // surface at the last hit
  const at = (id, o) => {
    const a = t[id * 3], b = t[id * 3 + 1], c = t[id * 3 + 2], u = hit.u, v = hit.v, w = 1 - u - v;
    for (let k = 0; k < 3; k++) { o.n[k] = n[a * 3 + k] * w + n[b * 3 + k] * u + n[c * 3 + k] * v; o.p[k] = p[a * 3 + k] * w + p[b * 3 + k] * u + p[c * 3 + k] * v; }
    let l = hypot(...o.n) || 1;
    for (let k = 0; k < 3; k++) o.n[k] /= l;
    o.m = mt[a * 4]; o.who = owner[id];
    o.shade = (mt[a * 4 + 1] * w + mt[b * 4 + 1] * u + mt[c * 4 + 1] * v) / 255;
    o.tint = mt[a * 4 + 2] / 255;
    o.along = (mt[a * 4 + 3] * w + mt[b * 4 + 3] * u + mt[c * 4 + 3] * v) / 255;
    o.u = uv[a * 2] * w + uv[b * 2] * u + uv[c * 2] * v;
    o.v = uv[a * 2 + 1] * w + uv[b * 2 + 1] * u + uv[c * 2 + 1] * v;
    const pic = pics[owner[id]];
    if (pic && !opt.plain) {
      // relief: x to the right of the picture, y down
      const x = clamp(o.u * pic.w - 0.5, 0, pic.w - 1.001), y = clamp(o.v * pic.h - 0.5, 0, pic.h - 1.001), i = floor(x), j = floor(y), fx = x - i, fy = y - j, g = (q) => { const k = (j * pic.w + i) * 3 + q; return mix(mix(pic.d[k], pic.d[k + 3], fx), mix(pic.d[k + pic.w * 3], pic.d[k + pic.w * 3 + 3], fx), fy); };
      const rx = (g(0) - 128) / 127, ry = (g(1) - 128) / 127, rz = sqrt(max(0.02, 1 - rx * rx - ry * ry)), T3 = [0, 1, 2].map((k) => ta[a * 4 + k] * w + ta[b * 4 + k] * u + ta[c * 4 + k] * v), s = ta[a * 4 + 3] < 0 ? -1 : 1;
      // put together exactly as the game does it (ui/gl-cars.js)
      const l2 = hypot(...T3) || 1, tx = T3[0] / l2, ty = T3[1] / l2, tz = T3[2] / l2, [nx, ny, nz] = o.n, bx = (ny * tz - nz * ty) * s, by = (nz * tx - nx * tz) * s, bz = (nx * ty - ny * tx) * s;
      o.n[0] = tx * rx + bx * ry + nx * rz; o.n[1] = ty * rx + by * ry + ny * rz; o.n[2] = tz * rx + bz * ry + nz * rz;
      l = hypot(...o.n) || 1;
      for (let k = 0; k < 3; k++) o.n[k] /= l;
      o.shade *= g(2) / 255;
    }
  };
  const S = { n: [0, 0, 0], p: [0, 0, 0] }, R = { n: [0, 0, 0], p: [0, 0, 0] };
  const lin = (h) => [1, 3, 5].map((i) => pow(parseInt(h.slice(i, i + 2), 16) / 255, 2.2)), paint = lin(opt.paint), stripe = lin(opt.stripe);
  const looks = (s, face = 1) => {
    const m = s.m;
    if (opt.clay) return m === 3 ? [[0.12, 0.13, 0.15], 0.05, 0.1, null] : [m === 2 || m === 8 ? [0.2, 0.2, 0.21] : m === 7 ? [0.12, 0.12, 0.12] : [0.5, 0.5, 0.51], 0.03, 0.35, null];
    if (s.who === 3) return [[0.9, 0.17, 0.012], 0.05, 0.08, null]; // calliper and rim as in the game
    if (s.who === 2) { const v = 0.4 * s.tint + 0.01; return [[v, v * 1.01, v * 1.04], 0.45, 0.2, null]; }
    if (m === 0) return [paint, 0.055, 0.02, null];
    if (m === 1) return [stripe, 0.05, 0.02, [stripe[0] * 0.22, stripe[1] * 0.22, stripe[2] * 0.22]];
    if (m === 2) return [[0.02, 0.021, 0.023], 0.045, 0.24, null];
    if (m === 3) return [[0.004, 0.005, 0.006], 0.06, 0.0, null];
    if (m === 5 && !opt.brake) return [[0.12, 0.006, 0.006], 0.05, 0.05, [0.12, 0.002, 0.002]];
    if (m === 4 || m === 5) { const q = pow(clamp(face), 14) * mix(1, 0.75, s.along); return [[0.1, 0.004, 0.004], 0.05, 0.05, [2.2 + 3 * q, 0.03 + 1.9 * q, 0.03 + 1.5 * q]]; }
    if (m === 6) return [s.tint < 0.99 ? [0.09 + 0.5 * s.tint * 0.2, 0.09 + 0.1 * s.tint, 0.1 + 0.1 * s.tint] : [0.5, 0.5, 0.52], 0.45, 0.22, null];
    if (m === 7) return [[0.018, 0.018, 0.019], 0.03, 0.55, null];
    if (m === 8) return [[0.008, 0.008, 0.009], 0.02, 0.6, null];
    if (m === 9) return [[0.6, 0.62, 0.65], 0.06, 0.05, [mix(5, 1, s.along), mix(5.2, 1, s.along), mix(5.6, 1.05, s.along)]];
    if (m === 10) return [[0.5, 0.5, 0.52], 0.7, 0.14, null];
    if (m === 11) return [[0.01, 0.01, 0.01], 0.04, 0.1, null];
    return [[0.8, 0, 0.8], 0, 1, null];
  };
  const G3 = [0, 0, 0], Q = [0, 0, 0];
  // how open a place is, by a few rays
  const open = (x, y, z, nx, ny, nz, count, far) => {
    if (!count) return 1;
    const s = nz >= 0 ? 1 : -1, a = -1 / (s + nz), b = nx * ny * a, ux = 1 + s * nx * nx * a, uy = s * b, uz = -s * nx, vx = b, vy = s + ny * ny * a, vz = -ny;
    let v = 0;
    for (let i = 0; i < count; i++) {
      const q = (i + rnd()) / count, r = sqrt(q), f = rnd() * 2 * PI, cx = r * cos(f), cy = r * sin(f), cz = sqrt(1 - q), dx = ux * cx + vx * cy + nx * cz, dy = uy * cx + vy * cy + ny * cz, dz = uz * cx + vz * cy + nz * cz;
      const id = shoot(x, y, z, dx, dy, dz, far, (k) => mt[t[k * 3] * 4] === GL);
      const f2 = dy < 0 ? -y / dy : 1e9; // the floor
      if (id < 0) v += f2 < far ? 0.35 + 0.5 * min(1, f2 / far) : 1;
      else v += 0.5 * pow(hit.t / far, 1.2) * (hit.t < f2 ? 1 : 1);
    }
    return v / count;
  };
  const col = [0, 0, 0];
  const surface = (s, dx, dy, dz, depth, o) => {
    if (s.n[0] * dx + s.n[1] * dy + s.n[2] * dz > 0) { // the smooth normal looks away: bend it back
      const d = s.n[0] * dx + s.n[1] * dy + s.n[2] * dz;
      for (let k = 0, D3 = [dx, dy, dz]; k < 3; k++) s.n[k] -= D3[k] * d * 1.02;
      const l = hypot(...s.n) || 1;
      for (let k = 0; k < 3; k++) s.n[k] /= l;
    }
    const [nx, ny, nz] = s.n, [x, y, z] = s.p, [al, f0, rough, glow] = looks(s, -(nx * dx + ny * dy + nz * dz));
    const ao = opt.ao === false || (s.who === 0 && pics[0] && !opt.plain) ? s.shade : s.shade * open(x + nx * 1e-3, y + ny * 1e-3, z + nz * 1e-3, nx, ny, nz, depth ? 2 : opt.rays, opt.far);
    irrad(nx, ny, nz, G3);
    const metal = f0 > 0.3;
    for (let k = 0; k < 3; k++) o[k] = (metal ? 0.15 : 0.74) * al[k] * G3[k] * ao;
    const d = -(nx * dx + ny * dy + nz * dz), F = f0 + (1 - f0) * pow(1 - clamp(d), 5) * (1 - rough);
    if (depth < 2) {
      let rx = dx + 2 * d * nx, ry = dy + 2 * d * ny, rz = dz + 2 * d * nz;
      if (rough > 0.03) { const k = rough * rough * 0.9; rx += (rnd() + rnd() - 1) * k * 1.4; ry += (rnd() + rnd() - 1) * k * 1.4; rz += (rnd() + rnd() - 1) * k * 1.4; const l = hypot(rx, ry, rz); rx /= l; ry /= l; rz /= l; }
      const c = [0, 0, 0];
      look(x + nx * 1e-3, y + ny * 1e-3, z + nz * 1e-3, rx, ry, rz, depth + 1, c, s.m === GL);
      for (let k = 0; k < 3; k++) o[k] += c[k] * F * (metal ? al[k] / 0.55 : 1) * (0.35 + 0.65 * min(1, ao * 1.3));
      // flakes under the clear coat: a wide, soft second mirror
      if (s.m === 0 && !opt.clay) { irrad(rx * 0.8 + nx * 0.2, ry * 0.8 + ny * 0.2, rz * 0.8 + nz * 0.2, G3); for (let k = 0; k < 3; k++) o[k] += al[k] * 0.35 * G3[k] * ao; }
    }
    if (glow) for (let k = 0; k < 3; k++) o[k] += glow[k];
  };
  function look(x, y, z, dx, dy, dz, depth, o, through) {
    const id = shoot(x, y, z, dx, dy, dz, 200, depth && through ? (k) => mt[t[k * 3] * 4] === GL : null);
    const ft = dy < -1e-4 ? (opt.floor - y) / dy : 1e9;
    if (id >= 0 && hit.t < ft) {
      const s = depth ? { n: [0, 0, 0], p: [0, 0, 0] } : S;
      at(id, s);
      if (s.m === GL && !opt.clay) {
        surface(s, dx, dy, dz, depth, o);
        const c = [0, 0, 0];
        if (depth < 2) look(s.p[0] + dx * 2e-3, s.p[1] + dy * 2e-3, s.p[2] + dz * 2e-3, dx, dy, dz, depth + 1, c, true);
        for (let k = 0; k < 3; k++) o[k] += c[k] * 0.14;
        return;
      }
      surface(s, dx, dy, dz, depth, o);
      return;
    }
    if (ft < 60) {
      // floor: grey, darker under the car
      const X = x + dx * ft, Z = z + dz * ft;
      if (depth < 2) {
        const a = open(X, opt.floor + 1e-3, Z, 0, 1, 0, depth ? 2 : opt.rays * 2, 1.6), v = (night ? 0.02 : 0.18) * a;
        o[0] = o[1] = o[2] = v;
        if (night && !depth) { const c = [0, 0, 0]; look(X, opt.floor + 1e-3, Z, dx, -dy, dz, 1, c, false); const F = 0.05 + 0.75 * pow(1 - abs(dy), 5); for (let k = 0; k < 3; k++) o[k] += c[k] * F; }
      } else o[0] = o[1] = o[2] = night ? 0.01 : 0.14;
      return;
    }
    if (!depth && !night) { o[0] = o[1] = o[2] = 0.18; return; }
    sky(dx, dy, dz, night, E);
    o[0] = E[0]; o[1] = E[1]; o[2] = E[2];
  }
  for (;;) {
    const y = Atomics.add(nextRow, 0, 1);
    if (y >= H) break;
    seed = (y * 7919 + 13) >>> 0;
    for (let x = 0; x < W; x++) {
      let r = 0, g = 0, b = 0;
      for (let s = 0; s < aa * aa; s++) {
        const sx = ((x + ((s % aa) + rnd()) / aa) / W) * 2 - 1 + cam.sx, sy = 1 - ((y + (floor(s / aa) + rnd()) / aa) / H) * 2 + cam.sy, k = cam.k;
        let dx = cam.f[0] + cam.r[0] * sx * k * (W / H) + cam.u[0] * sy * k, dy = cam.f[1] + cam.r[1] * sx * k * (W / H) + cam.u[1] * sy * k, dz = cam.f[2] + cam.r[2] * sx * k * (W / H) + cam.u[2] * sy * k;
        const l = hypot(dx, dy, dz);
        look(cam.eye[0], cam.eye[1], cam.eye[2], dx / l, dy / l, dz / l, 0, col, false);
        // soft top of the range, for every sample: bright lamps keep smooth rims
        r += col[0] / (1 + col[0] * 0.25); g += col[1] / (1 + col[1] * 0.25); b += col[2] / (1 + col[2] * 0.25);
      }
      const i = (y * W + x) * 3, q = 1 / (aa * aa);
      O[i] = r * q; O[i + 1] = g * q; O[i + 2] = b * q;
    }
  }
}
if (!isMainThread && workerData?.studio) { trace(workerData); parentPort.postMessage("done"); }

// ---- the scene -------------------------------------------------------------
// All parts of one step of detail, wheels put to their places. turn: rolling angle, steer: angle of the front wheels
function scene(M, { lod = 0, no = [], steer = 0, turn = 0.3 } = {}) {
  const H = M.head, P = [], N = [], U = [], TA = [], K = [], T = [], O = [];
  const put = (part, f, fn, mirror, who) => {
    const at = new Map();
    for (let i = part.first; i < part.first + part.count; i += 3) {
      const id = [0, 1, 2].map((k) => {
        const v = M.t[i + k];
        if (!at.has(v)) {
          at.set(v, P.length / 3);
          P.push(...f([M.p[v * 3], M.p[v * 3 + 1], M.p[v * 3 + 2]])); N.push(...fn([M.n[v * 3], M.n[v * 3 + 1], M.n[v * 3 + 2]]));
          TA.push(...fn([M.tan[v * 4], M.tan[v * 4 + 1], M.tan[v * 4 + 2]]), M.tan[v * 4 + 3] * (mirror ? -1 : 1));
          U.push(M.uv[v * 2], M.uv[v * 2 + 1]);
          for (let k2 = 0; k2 < 4; k2++) K.push(M.mat[v * 4 + k2]);
        }
        return at.get(v);
      });
      mirror ? T.push(id[0], id[2], id[1]) : T.push(...id);
      O.push(who);
    }
  };
  const same = (p) => p, base = H.wheel || { r: 1, w: 1 };
  for (const part of H.parts) {
    if (part.lod !== lod || no.includes(part.name)) continue;
    if (!["tyre", "rim", "disc", "caliper"].includes(part.name)) { put(part, same, same, false, 0); continue; }
    H.wheels.forEach((w, i) => {
      const left = i % 2 === 0, a = part.name === "caliper" ? 0 : turn * (left ? 1 : 1), ca = cos(a), sa = sin(a), st = w.front ? steer : 0, cs = cos(st), ss = sin(st), sr = w.r / base.r, sw = part.name === "caliper" ? sr : w.w / base.w;
      const rot = ([x, y, z]) => { const y1 = y * ca - z * sa, z1 = y * sa + z * ca, x1 = left ? -x : x; return [x1 * cs + z1 * ss, y1, -x1 * ss + z1 * cs]; };
      const calZ = part.name === "caliper" && w.front && H.caliperFlip ? -1 : 1;
      put(part, ([x, y, z]) => { const q = rot([x * sw, y * sr, z * sr * calZ]); return [q[0] + w.x, q[1] + w.y, q[2] + w.z]; }, ([x, y, z]) => rot([x, y, z * calZ]), left !== (calZ < 0), part.name === "tyre" ? 1 : part.name === "caliper" ? 3 : 2);
    });
  }
  return { P: Float32Array.from(P), N: Float32Array.from(N), U: Float32Array.from(U), TA: Float32Array.from(TA), K: Uint8Array.from(K), T: Uint32Array.from(T), O: Uint8Array.from(O) };
}
const share = (a) => { const s = new SharedArrayBuffer(a.byteLength); new a.constructor(s).set(a); return s; };
const CAMS = {
  // eye, looked at, height of the picture as an angle in degrees; lengths in units of 2.40 wide cars
  side: [[-34, 1.6, 0], [0, 0.72, 0], 3.1], rear: [[0, 1.7, 15], [0, 0.7, 0], 7.4], front: [[0, 1.7, -15], [0, 0.7, 0], 7.4], top: [[0, 36, 0.001], [0, 0.5, 0], 4.6],
  three: [[4.4, 2.0, 8.6], [0.12, 0.7, 0.1], 11.6], front3: [[5.2, 2.0, -8.0], [0.05, 0.7, -0.1], 11.6], under: [[2, -3.5, 5], [0, 0.4, 0], 30], wheel: [[5, 0.6, 1.64], [0, 0.5, 1.64], 13],
  chase: [[0, 2.3, 5.4], [0, 0.98, 0], 44], game: [[0, 2.3, 5.4], [0, 0.98, 0], 44], tail: [[0.9, 1.5, 5.2], [0, 0.6, 1.9], 26], nose: [[-1.7, 1.2, -5.2], [-0.1, 0.5, -1.6], 24], flank: [[4.6, 1.5, 2.2], [0.6, 0.6, 0.2], 34], over: [[2.4, 4.6, 4.6], [0, 0.5, 0], 34],
};
for (let i = 0; i < 6; i++) { const a = (i * 7 * PI) / 180, d = 8.6; CAMS["now" + i] = [[sin(a) * d, 1.66, cos(a) * d], [0, 0.66, 0], 17.6]; }
async function picture(file, opt = {}) {
  const { read } = require("./pack.cjs"), M = typeof file === "string" ? read(file) : file, unitLen = M.head.size || 1;
  const o = { w: 1200, h: 700, aa: 2, lod: 0, paint: "#cbccd4", stripe: "#ff6a00", rays: 6, far: 0.7, cam: "three", no: [], ...opt };
  const S = scene(M, o), tr = tree(S.P, S.T), C = o.eye ? [o.eye, o.to, o.fov] : CAMS[o.cam];
  const eye = C[0].map((v) => v * unitLen), to = C[1].map((v) => v * unitLen), F = [0, 1, 2].map((k) => to[k] - eye[k]), l = hypot(...F), f = F.map((v) => v / l);
  let sx = 0, sy = 0, kk = Math.tan((C[2] * PI) / 360);
  if (o.fit) {
    const [az, el, d, foc, ox, oy] = o.fit, a = (az * PI) / 180, e = (el * PI) / 180, [x0, y0, x1, y1] = o.rect;
    [sin(a) * cos(e) * d, sin(e) * d + 0.7, cos(a) * cos(e) * d].forEach((v, k) => (eye[k] = v * unitLen));
    [-sin(a) * cos(e), -sin(e), -cos(a) * cos(e)].forEach((v, k) => (f[k] = v));
    kk = (y1 - y0) / 2 / foc;
    sx = ((x0 + x1) / 2 - ox) / ((x1 - x0) / 2);
    sy = -((y0 + y1) / 2 - oy) / ((y1 - y0) / 2);
  }
  let up = abs(f[1]) > 0.99 ? [1, 0, 0] : [0, 1, 0];
  if (o.cam === "top") up = [1, 0, 0];
  const cr = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], r0 = cr(f, up), rl = hypot(...r0), r = r0.map((v) => v / rl), u = cr(r, f);
  // light from all sides for every direction
  const irr = new Float32Array(32 * 64 * 3), dirs = [], E = [0, 0, 0];
  for (let j = 0; j < 40; j++) for (let i = 0; i < 80; i++) { const a = ((j + 0.5) / 40) * PI, b = ((i + 0.5) / 80) * 2 * PI, d = [sin(a) * cos(b), cos(a), sin(a) * sin(b)]; sky(d[0], d[1], d[2], !!o.night, E); dirs.push([...d, ...E, sin(a) * (PI / 40) * ((2 * PI) / 80)]); }
  for (let j = 0; j < 32; j++) for (let i = 0; i < 64; i++) { const a = (j / 31) * PI, b = (i / 64) * 2 * PI, x = sin(a) * cos(b), y = cos(a), z = sin(a) * sin(b); let R = 0, G = 0, B = 0; for (const d of dirs) { const c = (x * d[0] + y * d[1] + z * d[2]) * d[6]; if (c > 0) (R += d[3] * c), (G += d[4] * c), (B += d[5] * c); } irr.set([R / PI, G / PI, B / PI], (j * 64 + i) * 3); }
  const tex = [];
  const art = path.join(__dirname, "..", "..", "ui", "art"), sharp = require(path.join(path.dirname(process.execPath), "node_modules", "sharp"));
  for (const name of [o.pic || (M.head.relief && M.head.relief.body), M.head.relief && M.head.relief.wheel]) {
    const q = name && (path.isAbsolute(name) ? name : path.join(art, name));
    if (!q || !fs.existsSync(q) || o.plain) { tex.push(null); continue; }
    const { data, info } = await sharp(q).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    tex.push({ w: info.width, h: info.height, d: share(new Uint8Array(data)) });
  }
  const W = o.w, H = o.h, out = new SharedArrayBuffer(W * H * 12), next = new SharedArrayBuffer(4);
  const D = { studio: true, P: share(S.P), N: share(S.N), U: share(S.U), TA: share(S.TA), K: share(S.K), T: share(S.T), owner: share(S.O), tree: tr, W, H, aa: o.aa, next, out, irr: share(irr), tex, cam: { eye, f, r, u, k: kk, sx, sy }, opt: { night: o.night, plain: o.plain, clay: o.clay, brake: o.brake, paint: o.paint, stripe: o.stripe, rays: o.rays, far: o.far * unitLen, floor: o.cam === "under" ? -50 : 0, ao: o.ao } };
  await Promise.all(Array.from({ length: max(2, min(14, os.cpus().length - 3)) }, () => new Promise((yes, no) => { const w = new Worker(__filename, { workerData: D }); w.once("message", () => { yes(); w.terminate(); }); w.once("error", no); })));
  const O = new Float32Array(out), px = Buffer.alloc(W * H * 3), ex = o.night ? 1.25 : 1.12;
  // a little glow round the lamps
  if (!o.clay) {
    const g = new Float32Array(W * H * 3), rad = max(2, floor(H / 90));
    for (let i = 0; i < W * H; i++) { const v = max(O[i * 3], O[i * 3 + 1], O[i * 3 + 2]), k = max(0, v - 1.25) / max(v, 1e-6); for (let c = 0; c < 3; c++) g[i * 3 + c] = O[i * 3 + c] * k; }
    const blur = (a, dx, dy) => { const b = new Float32Array(a.length); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) for (let s = -rad; s <= rad; s++) { const X = x + dx * s, Y = y + dy * s; if (X < 0 || Y < 0 || X >= W || Y >= H) continue; const w = (1 - abs(s) / (rad + 1)) / (rad + 1), i = (y * W + x) * 3, j = (Y * W + X) * 3; b[i] += a[j] * w; b[i + 1] += a[j + 1] * w; b[i + 2] += a[j + 2] * w; } return b; };
    const b = blur(blur(g, 1, 0), 0, 1);
    for (let i = 0; i < O.length; i++) O[i] += b[i] * 0.55;
  }
  for (let i = 0; i < O.length; i++) { const v = O[i] * ex; px[i] = 255 * clamp(pow(clamp(v / (1 + v * 0.12)), 1 / 2.2)); }
  return { data: px, w: W, h: H, sharp, tri: S.T.length / 3 };
}
// The pieces of the sheets that belong to a camera: x0, y0, x1, y1
// Cameras of the pictures themselves, found from pairs of points: angle, height, distance, focal length and middle in pixels. They look at 0, 0.7, 0
const FIT = {
  a: {
    side: [-90, 0, 60, 60 / 0.00783, 393.5, 151.1], top: [0, 90, 60, 60 / 0.00783, 393.5, 457], rear: [0, 3.1, 9.45, 1090, 1333.5, 130], front: [180, 3.1, 9.45, 1090, 923.5, 128],
    three: [16.7, 2.8, 18.29, 3221, 392.6, 812.1], front3: [200.5, 0.8, 13.3, 2366, 1205.8, 449.2],
    now0: [0, 3.1, 9.45, 1598, 386.3, 149.2], now1: [3.6, 3, 9.98, 1712, 1142.2, 150.4], now2: [7.3, 2.7, 14.83, 2691, 395.1, 497.1], now3: [12.2, 3.5, 12.92, 2276, 1159, 491.6], now4: [16.4, 4.5, 12.26, 2081, 403.5, 831], now5: [22.2, 4.5, 12.6, 2227, 1172.7, 831.9],
  },
  b: {
    side: [-90, 0, 60, 60 / 0.00725, 391.5, 164.9], top: [0, 90, 60, 60 / 0.00764, 403, 461], rear: [0, 1.4, 14.69, 1882, 1341.6, 158.9],
    now0: [0, 1.7, 9.92, 1659, 383.7, 180.3], now1: [6.3, 1.6, 11.1, 1907, 1148, 181.2], now2: [9.9, 1.5, 13, 2266, 404.7, 520.8], now3: [15.8, 3.2, 12.79, 2210, 1172.7, 510.1], now4: [18.8, 3.7, 13.73, 2315, 413.7, 849.6], now5: [26.2, 3.3, 11.61, 1951, 1184.5, 853],
    three: [20.1, 0.7, 12.85, 2234, 422.6, 830], front: [180, 1.2, 14.49, 2999, 354.3, 208.4], front3: [199.4, 0.3, 13.26, 4468, 829.1, 716],
  },
  c: {
    side: [-90, 0, 60, 60 / 0.0077, 367.5, 170.6], top: [0, 90, 60, 60 / 0.0086, 377, 452.5], rear: [0.2, -1, 12.11, 1658, 1321.2, 155.1],
    now0: [0.2, 2.5, 13.79, 2814, 386.3, 133.7], now1: [2, 2.2, 13.33, 2665, 1144.2, 138.1], now2: [6.6, 1.5, 14.34, 2882, 399.5, 486.5], now3: [11.3, 1.8, 15.7, 3159, 1166.5, 485.1], now4: [15.3, 2, 14.42, 2833, 403.9, 832.9], now5: [22.7, 2.6, 11.96, 2230, 1179.9, 832.4],
    three: [18.3, 2, 13.85, 2590, 396.2, 791.7], front: [180, 0.6, 6.34, 1087, 346.4, 204.5], front3: [194.2, 2, 19.81, 7710, 803.3, 663],
  },
};
const REF = path.join(__dirname, "..", "..", "..", "cars-work", "refs");
// pieces of the pictures: x0, y0, x1, y1 and the file, when it is not sheet-<shape>.png
const SHEET = {
  a: { side: [20, 20, 725, 260], rear: [1140, 20, 1525, 260], front: [735, 20, 1110, 260], top: [40, 290, 730, 625], front3: [820, 300, 1520, 610], three: [50, 660, 700, 980] },
  b: { side: [20, 20, 760, 270], rear: [1160, 20, 1524, 268], front: [70, 5, 636, 380, "front-b.png"], top: [70, 296, 740, 628], front3: [130, 400, 1420, 985, "front-b.png"], three: [55, 645, 715, 975] },
  c: { side: [20, 30, 760, 275], rear: [1125, 25, 1520, 268], front: [65, 10, 630, 385, "front-c.png"], top: [40, 300, 740, 605], front3: [130, 395, 1430, 980, "front-c.png"], three: [30, 640, 710, 970] },
};
const NOW = [[60, 0, 710, 340], [800, 0, 1450, 340], [40, 343, 690, 683], [800, 343, 1450, 683], [40, 684, 690, 1024], [800, 684, 1480, 1024]];
async function besides(p, ref, rect, file, below = false) {
  const { sharp } = p, [x0, y0, x1, y1] = rect, w = below ? p.w : Math.round(((x1 - x0) / (y1 - y0)) * p.h), h = below ? Math.round(((y1 - y0) / (x1 - x0)) * p.w) : p.h;
  const left = await sharp(ref).removeAlpha().extract({ left: x0, top: y0, width: x1 - x0, height: y1 - y0 }).resize(w, h, { kernel: "lanczos3", fit: "fill" }).raw().toBuffer();
  await sharp({ create: { width: below ? p.w : w + p.w, height: below ? h + p.h : p.h, channels: 3, background: "#777" } }).composite([{ input: left, raw: { width: w, height: h, channels: 3 }, left: 0, top: 0 }, { input: p.data, raw: { width: p.w, height: p.h, channels: 3 }, left: below ? 0 : w, top: below ? h : 0 }]).png().toFile(file);
}
// where a place (units) lies in the picture of a fitted camera
function project(fit, p) {
  const [az, el, d, foc, ox, oy] = fit, a = (az * PI) / 180, e = (el * PI) / 180, f = [-sin(a) * cos(e), -sin(e), -cos(a) * cos(e)], q = [p[0] - sin(a) * cos(e) * d, p[1] - sin(e) * d - 0.7, p[2] - cos(a) * cos(e) * d], up = el > 80 ? [1, 0, 0] : [0, 1, 0];
  const cr = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], r0 = cr(f, up), l = hypot(...r0), r = r0.map((v) => v / l), u = cr(r, f), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], w = dot(q, f);
  return [ox + (foc * dot(q, r)) / w, oy - (foc * dot(q, u)) / w];
}
module.exports = { picture, besides, project, FIT, SHEET, NOW, REF, CAMS };

if (isMainThread && require.main === module) {
  const [, , file, out, ...rest] = process.argv, o = {};
  for (let i = 0; i < rest.length; i++) { const k = rest[i].replace(/^--/, ""), v = rest[i + 1]; if (v === undefined || v.startsWith("--")) o[k] = true; else (o[k] = /^-?[\d.]+$/.test(v) ? +v : v), i++; }
  for (const k of ["eye", "to"]) if (o[k]) o[k] = o[k].split(",").map(Number);
  o.no = o.no ? String(o.no).split(",") : [];
  (async () => {
    const t0 = Date.now(), cams = String(o.cam || "three").split(","), shape = o.sheet;
    for (const cam of cams) {
      const name = cams.length > 1 ? out.replace(/(\.\w+)$/, "-" + cam + "$1") : out, q = { ...o, cam };
      let ref = null, rect = null;
      if (shape && SHEET[shape][cam]) (rect = SHEET[shape][cam].slice(0, 4)), (ref = path.join(REF, SHEET[shape][cam][4] || "sheet-" + shape + ".png"));
      if (shape && /^now\d/.test(cam)) (ref = path.join(REF, "now-" + shape + ".png")), (rect = NOW[+cam[3]]);
      if (o.beside) { const l = String(o.beside).split(","); ref = l[0]; rect = l.slice(1).map(Number); }
      const under = cam === "side" || cam === "top";
      if (rect) { const a = (rect[2] - rect[0]) / (rect[3] - rect[1]); if (under) (q.w = o.w || 1500), (q.h = Math.round(q.w / a)); else (q.h = o.h || 620), (q.w = Math.round(q.h * a)); if (shape && FIT[shape][cam] && !o.eye && !o.beside) (q.fit = FIT[shape][cam]), (q.rect = rect); }
      const p = await picture(file, q);
      rect ? await besides(p, ref, rect, name, under) : await p.sharp(p.data, { raw: { width: p.w, height: p.h, channels: 3 } }).png().toFile(name);
      console.log(name, p.tri + " triangles", Date.now() - t0 + " ms");
    }
  })();
}
