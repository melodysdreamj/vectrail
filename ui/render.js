'use strict';
const screenEl = document.querySelector('#world'),
  ctx = screenEl.getContext('2d', { alpha: false });
let W = 0,
  H = 0,
  D = 1,
  FX = 1,
  tex = [],
  art = {},
  readyArt = false,
  flatReady = null;
const createLayer = (w, h) => {
  let c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
};
// The WebGL view is preferred. Everything below also works without it, so a
// missing or lost context falls back to this Canvas 2D renderer.
const viewEl = document.querySelector('#gl'),
  namesEl = document.querySelector('#names');
function useGL(on) {
  viewEl.hidden = !on;
  screenEl.hidden = on;
  document.body.classList.toggle('deep', on);
  namesEl.textContent = '';
  fit();
}
function fit() {
  let w = innerWidth,
    h = innerHeight;
  if (gl3d.on) {
    const k = Math.min(devicePixelRatio || 1, 3840 / Math.max(w, h), 3);
    gl3d.resize(Math.round(w * k), Math.round(h * k));
    W = screenEl.width = H = screenEl.height = 16;
    return;
  }
  D = Math.min(devicePixelRatio || 1, (opts.low ? 1024 : 1770) / Math.max(w, h), 2);
  W = screenEl.width = Math.round(w * D);
  H = screenEl.height = Math.round(h * D);
  FX = Math.min(W / 1.4, H);
}
function path2(c, fill, ...xy) {
  c.beginPath();
  c.moveTo(xy[0], xy[1]);
  for (let i = 2; i < xy.length; i += 2) c.lineTo(xy[i], xy[i + 1]);
  c.closePath();
  c.fillStyle = fill;
  c.fill();
}
function line(c, col, size, ...xy) {
  c.beginPath();
  c.moveTo(xy[0], xy[1]);
  for (let i = 2; i < xy.length; i += 2) c.lineTo(xy[i], xy[i + 1]);
  c.strokeStyle = col;
  c.lineWidth = Math.max(size, 0.55);
  c.stroke();
}
function glow(c, x, y, w, h, col, opacity = 1) {
  if (w < 1 || h < 0.2) return;
  c.save();
  c.translate(x, y);
  c.scale(w, h);
  let a = c.createRadialGradient(0, 0, 0, 0, 0, 1);
  a.addColorStop(0, col);
  a.addColorStop(1, col + '00');
  c.globalAlpha *= opacity;
  c.fillStyle = a;
  c.fillRect(-1, -1, 2, 2);
  c.restore();
}
async function graphics() {
  try {
    // Pictures of a page opened from a folder cannot become WebGL textures
    const on = !assets.folder() && await gl3d.start(viewEl, {
      lost() {
        giveUp('VECTRAIL: WebGL context lost, using Canvas 2D.');
      },
      back() {
        useGL(true);
        if (stage === 'home' && !panel) home();
      },
      world: courses[track].world,
    });
    if (on) {
      await assets.load('title' + courses[track].world);
      useGL(true);
      readyArt = true;
      return;
    }
  } catch (error) {
    console.warn('VECTRAIL: WebGL2 renderer unavailable, using Canvas 2D.', error);
  }
  await flat();
  readyArt = true;
}
function flat() {
  return (flatReady = flatReady || flatArt());
}
async function flatArt() {
  await Promise.all(
    ['seoul', 'island', 'orbit', 'cars'].map(async (n) => (art[n] = (await assets.load('flat' + n)) || createLayer(1536, 1024))),
  );
  tex = [[], []];
  let dust = createLayer(384, 384),
    c = dust.getContext('2d'),
    img = c.createImageData(384, 384);
  for (let i = 0; i < img.data.length; i += 4) {
    let v = Math.random() * 220;
    img.data.set([v, v, v, Math.random() * 42], i);
  }
  c.putImageData(img, 0, 0);
  art.grit = ctx.createPattern(dust, 'repeat');
}
// Each paint is mixed once, when a car first shows it. Changing the angle of a
// car then costs only one picture.
function painted(side, k) {
  if (tex[side][k]) return tex[side][k];
  let [x, y, w, h] = side ? [277, 533, 940, 483] : [353, 17, 830, 465],
    layer = createLayer(w, h),
    c = layer.getContext('2d', { willReadFrequently: true });
  c.drawImage(art.cars, x, y, w, h, 0, 0, w, h);
  let o = layer;
  try {
    const orig = c.getImageData(0, 0, w, h);
    {
      o = createLayer(w, h);
      let g = o.getContext('2d'),
        rgb = paints[k]
          .slice(1)
          .match(/../g)
          .map((v) => parseInt(v, 16));
      let b = orig,
        a = b.data;
      for (let i = 0; i < a.length; i += 4) {
        let r = a[i],
          g1 = a[i + 1],
          b1 = a[i + 2],
          avg = (r + g1 + b1) / 3;
        if (k && avg > 35 && Math.max(r, b1, g1) - Math.min(r, b1, g1) < 75) {
          let f = cap((avg - 56) / 93) * 0.95;
          for (let q = 0; q < 3; q++)
            a[i + q] = lerp(a[i + q], (avg / 215) * rgb[q] + Math.max(0, avg - 222) * 2.2, f);
        }
        if (k && r > 172 && g1 > 48 && g1 < 160 && b1 < 65) {
          a[i] = 235;
          a[i + 1] = 237;
          a[i + 2] = 250;
        }
      }
      g.putImageData(b, 0, 0);
    }
  } catch {
    // A page opened from a folder may not read pictures; a wash of colour
    // over the drawn car needs no reading
    if (k) {
      c.globalCompositeOperation = 'multiply';
      c.fillStyle = paints[k];
      c.fillRect(0, 0, w, h);
      c.globalCompositeOperation = 'destination-in';
      c.drawImage(art.cars, x, y, w, h, 0, 0, w, h);
    }
  }
  return (tex[side][k] = o);
}
// Names float above the other human drivers
function nameTags(all) {
  const list = all.filter((v, i) => !all.some((o, j) => j !== i && (o.c.z < v.c.z || (o.c.z === v.c.z && j < i)) && Math.abs(o.x - v.x) * innerWidth < 62 && Math.abs(o.y - v.y) * innerHeight < 20));
  while (namesEl.children.length < list.length) namesEl.append(document.createElement('span'));
  [...namesEl.children].forEach((el, i) => {
    const v = list[i];
    el.hidden = !v;
    if (!v) return;
    const text = driver(v.c);
    if (el.textContent !== text) el.textContent = text;
    el.style.transform = `translate(${v.x * innerWidth}px,${v.y * innerHeight}px) translate(-50%,-100%)`;
  });
}
// Animated title picture and garage turntable
let menuFrame = 0;
function menuView(now) {
  if (!gl3d.on || document.hidden) return;
  try {
    if ($('preview')) {
      const [load, parts] = shown(),
        need = assets.BODIES[assets.bodyOf(load, parts && parts[4] != null)];
      if (assets.ready(need) || need.tried) gl3d.garage($('preview'), load, now, parts);
      else assets.all(need).then(() => (need.tried = true));
    }
    if (!$('bg').hidden) {
      const world = courses[track].world;
      if (!assets.pics['title' + world]) assets.load('title' + world);
      gl3d.title(world, now);
    }
    // Compiling can hold up a frame, so it waits for a panel over the picture
    if (++menuFrame % (panel && !$('preview') ? 8 : 40) === 0) gl3d.idle(track);
  } catch (error) {
    giveUp(error);
  }
}
// Any unexpected renderer error ends in the Canvas 2D view, never in a black page
function giveUp(error) {
  if (error instanceof Error) console.error(error);
  else console.warn(error);
  gl3d.stop();
  useGL(false);
  flat().then(() => {
    if (panel === 'garage') garage();
    else if (stage === 'home' && !panel) home();
    else if (stage === 'race') scene(active, idx);
  });
}
function sky(t, z, tilt, skyline) {
  const world = courses[t].world;
  let im = art[['seoul', 'island', 'orbit'][world]],
    orbit = world === 2;
  let sc = orbit
    ? Math.max((H * 1.05 + W * 0.42) / im.height, (W * 1.15) / im.width)
    : Math.max((W * 1.12) / im.width, (H * 0.64) / im.height);
  let w = im.width * sc,
    h = im.height * sc;
  let dx = 0.39 * (w - W) * Math.sin(((tau * z) / courses[t].len) * 2.0 + turn(t, z) * 0.4);
  ctx.save();
  if (orbit) {
    // The chase rig follows the banking, so the Earth rotates around the track.
    ctx.translate(W / 2, H / 2);
    ctx.rotate(tilt * 0.54);
    ctx.drawImage(im, -w * 0.5 - dx * 0.25, -h * 0.5, w, h);
  } else {
    let y = Math.min(-1, skyline - h * (world ? 0.66 : 0.7)),
      x = (W - w) / 2 - dx;
    let at = world ? 0.72 : 0.78;
    ctx.drawImage(im, 0, 0, im.width, im.height * at, x, y, w, h * at + 0.6);
    ctx.drawImage(
      im,
      0,
      im.height * at,
      im.width,
      im.height * (1 - at),
      x,
      y + h * at,
      w,
      H - y - h * at,
    );
  }
  ctx.restore();
}
function project(g, me) {
  const t = g.t,
    place = courses[t].world,
    z = me.z,
    world = [],
    bank = roll(t, z),
    split = fork(z, t);
  let yaw = 0,
    center = 0,
    prev = 0;
  let f = FX * (0.98 - me.v * 0.00018 - (me.boost ? 0.045 : 0));
  const base = height(t, z),
    slope = cap((height(t, z + 24) - base) / 24, -0.07, 0.07);
  let horizon = H * (place === 1 ? 0.355 : 0.37) + slope * f * 0.38;
  let eye = 2.66 + (FX / H < 0.7 ? 1.9 : 0) + me.air * 9;
  horizon -= me.air * H * 0.157;
  const behind = 5.85,
    camX = me.x * 0.87 + (me.lane || 0) * split * 14;
  for (let i = 0; i < 167; i++) {
    let d = i < 30 ? i * 1.02 - 4.65 : 26 + (i - 30) * 1.84 + (i - 30) ** 2 * 0.011;
    let s = d + z,
      k = f / (d * (d < 0 ? 1 : 1 - 0.62 * me.air) + behind),
      bend = turn(t, s),
      h = height(t, s);
    let delta = d - prev;
    prev = d;
    center += yaw * delta;
    yaw += bend * delta * (place === 2 ? 0.0061 : 0.0049) * cap(1 - d / 650);
    let y = horizon + (eye + base - h + slope * d * (1 - me.air) + (me.lane > 0 ? split * 4 : 0)) * k;
    if (place === 2) y -= FX * 0.18 * Math.sin(Math.PI * cap(d / 360)) ** 2 * Math.abs(bend);
    let x = W / 2 + (center - camX) * k;
    let tilt = (bank - roll(t, s)) * 0.76;
    let a = place === 1 ? island(s, t) : 0;
    world.push({ x, y, k, d, s, tilt, bend, split: fork(s, t), gap: place === 1 && a < 178, a });
  }
  return { world, horizon, bank };
}
function point(p, r, dy = 0, side = 0) {
  let y = p.y + (r * p.tilt - dy - (side > 0 ? p.split * 4 : 0)) * p.k;
  return [p.x + (r + side * p.split * 14) * p.k, y];
}
function strip(p, q, a, b, color, dy = 0, side = 0) {
  let off = side * p.split * 14,
    off2 = side * q.split * 14;
  let u = p.x + (a + off) * p.k,
    v = q.x + (a + off2) * q.k;
  if (Math.min(u, v) > W + 1 || Math.max(u + (b - a) * p.k, v + (b - a) * q.k) < -1) return;
  let y = p.y + (a * p.tilt - dy - (side > 0 ? p.split * 4 : 0)) * p.k,
    y2 = q.y + (a * q.tilt - dy - (side > 0 ? q.split * 4 : 0)) * q.k;
  const ww = (b - a) * p.k,
    ww2 = (b - a) * q.k;
  const overlap = y >= y2 ? 0.68 : -0.68;
  path2(
    ctx,
    color,
    u,
    y + overlap,
    u + ww,
    y + ww * p.tilt + overlap,
    v + ww2,
    y2 + ww2 * q.tilt - overlap,
    v,
    y2 - overlap,
  );
}
function rail(t, p, q, r, side, inside) {
  const a = point(p, r, 0, side),
    b = point(q, r, 0, side),
    h = t === 1 ? 0.65 : 0.84;
  if ((a[0] < -p.k && b[0] < -p.k) || (a[0] > W + p.k && b[0] > W + p.k)) return;
  let even = Math.floor(p.s / 6) % 2 === 0;
  path2(
    ctx,
    t === 1
      ? even
        ? '#f6faf7'
        : '#fd6f27'
      : t === 2
        ? even
          ? '#1d2938'
          : '#3f4b5c'
        : even
          ? '#172031'
          : '#20263b',
    ...a,
    ...b,
    b[0],
    b[1] - q.k * h,
    a[0],
    a[1] - p.k * h,
  );
  let col = t === 1 ? '#fffff0' : t === 2 ? '#49eeff' : r > 0 ? '#ff4885' : '#43d5fa';
  strip(p, q, r - 0.115, r + 0.115, col, h, side);
  if (t !== 1) {
    line(ctx, col, p.k * 0.05, a[0], a[1] - p.k * 0.17, b[0], b[1] - q.k * 0.17);
    if (p.d < 48 && !opts.low)
      line(ctx, col + '32', p.k * 0.28, a[0], a[1] - p.k * h, b[0], b[1] - q.k * h);
  }
  if (
    !inside &&
    Math.abs(p.bend) > 0.27 &&
    Math.sign(p.bend) !== Math.sign(r) &&
    Math.floor(p.s / 11) !== Math.floor(q.s / 11)
  ) {
    let k = p.k * 0.72,
      x = a[0],
      y = a[1] - k * 1.76,
      dir = Math.sign(p.bend);
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(k * dir, k);
    ctx.fillStyle = t === 1 ? '#f66a17' : '#141926';
    ctx.fillRect(-1.65, -0.75, 3.3, 1.5);
    for (let j = -1.45; j < 1; j += 1.03)
      path2(
        ctx,
        t === 2 ? '#60faff' : t === 1 ? '#fff' : '#ffb241',
        j,
        -0.58,
        j + 0.52,
        -0.58,
        j + 1.07,
        0,
        j + 0.52,
        0.58,
        j,
        0.58,
        j + 0.52,
        0,
      );
    ctx.restore();
  }
}
function roadside(t, p, q) {
  let k = p.k;
  if (p.split > 0.02 || p.gap || p.d > 310) return;
  let gap = t === 0 ? 54 : 94;
  if (Math.floor(p.s / gap) !== Math.floor(q.s / gap)) {
    let n = Math.round(p.s / gap);
    for (let side of [-1, 1]) {
      let [x, y] = point(p, 8.5 * side);
      if (x < -k * 2 || x > W + k * 2) continue;
      if (t === 0) {
        let c = side === -1 ? '#97efff' : '#ff91b8';
        line(
          ctx,
          '#273044',
          k * 0.16,
          x,
          y,
          x,
          y - 6.3 * k,
          x - k * side * 0.55,
          y - 7 * k,
          x - k * side * 1.8,
          y - 7 * k,
        );
        line(ctx, c, k * 0.09, x - k * side * 0.6, y - 7 * k, x - k * side * 1.82, y - 7 * k);
        glow(ctx, x - k * side * 1.46, y - 6.97 * k, k * 1.65, k * 0.79, c, 0.66);
      } else if (t === 2) {
        path2(
          ctx,
          '#293c55',
          x,
          y,
          x + side * k * 1.8,
          y - 6 * k,
          x + side * k * 2.9,
          y - 6 * k,
          x + side * k * 0.68,
          y,
        );
        line(ctx, '#66ebff', k * 0.16, x, y, x + side * k * 1.8, y - 6 * k);
        line(ctx, '#ffa358', k * 0.28, x + side * k * 1.8, y - 6 * k, x + side * k * 2.9, y - 6 * k);
      } else {
        line(ctx, '#f3f8ff', k * 0.09, x, y, x, y - k * 4.7);
        path2(
          ctx,
          n % 2 ? '#ff6736' : '#00bbff',
          x,
          y - 4.7 * k,
          x + k * side * 0.86,
          y - 4.6 * k,
          x + k * side * 0.8,
          y - k * 2.25,
          x,
          y - k * 2.65,
        );
      }
    }
  }
}
function beacon(C, p, q) {
  const t = courses[C].world;
  let gap = courses[C].len / 6,
    n = Math.floor(q.s / gap);
  if (n === Math.floor(p.s / gap) || mod(n, 6) === 0 || p.d > 265 || p.gap || p.split > 0) return;
  let k = p.k,
    mid = point(p, 0);
  ctx.save();
  ctx.translate(...mid);
  ctx.transform(k, p.tilt * k, 0, k, 0, 0);
  if (t === 2) {
    for (let i = 0; i < 12; i++) {
      const a = Math.PI + (i * Math.PI) / 12;
      ctx.beginPath();
      ctx.arc(0, 0, 8.65, a + 0.012, a + Math.PI / 12 - 0.012);
      ctx.strokeStyle = '#263a4f';
      ctx.lineWidth = 0.85;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, 8.27, a + 0.011, a + Math.PI / 12 - 0.011);
      ctx.strokeStyle = i === 5 || i === 6 ? '#ffad2b' : '#45faff';
      ctx.lineWidth = 0.12;
      ctx.stroke();
    }
  } else {
    let col = t ? '#ff8431' : '#ff3881';
    for (let s of [-1, 1]) {
      ctx.save();
      ctx.scale(s, 1);
      path2(
        ctx,
        t ? '#f7fbff' : '#17233b',
        7.85,
        0,
        7.85,
        -4.9,
        6.1,
        -6.15,
        3.45,
        -6.15,
        3.85,
        -6.92,
        6.65,
        -6.92,
        8.68,
        -5.37,
        8.68,
        0,
      );
      path2(
        ctx,
        col,
        8.15,
        -0.6,
        8.15,
        -5.04,
        6.28,
        -6.39,
        3.66,
        -6.39,
        3.74,
        -6.59,
        6.45,
        -6.59,
        8.4,
        -5.14,
        8.4,
        -0.6,
      );
      for (let j = 0; j < 3; j++)
        path2(
          ctx,
          col,
          7.83,
          -1.3 - j * 0.66,
          8.72,
          -1.5 - j * 0.66,
          8.72,
          -1.87 - j * 0.66,
          7.83,
          -1.67 - j * 0.66,
        );
      ctx.restore();
    }
    ctx.fillStyle = '#0a1527';
    ctx.fillRect(-3.52, -7.12, 7.04, 1.25);
    ctx.textAlign = 'center';
    ctx.fillStyle = t ? '#ffbb45' : '#56edff';
    ctx.font = 'italic 900 0.82px Arial';
    ctx.fillText('▶　0' + mod(n, 6) + '　◀', 0, -6.19);
  }
  ctx.restore();
}
function gate(t, p, q) {
  const finish = Math.floor(p.s / courses[t].len) !== Math.floor(q.s / courses[t].len);
  if (!finish || p.d > 300) return;
  const [x, y] = point(p, 0),
    k = p.k;
  ctx.save();
  ctx.translate(x, y);
  ctx.transform(k, k * p.tilt, 0, k, 0, 0);
  ctx.fillStyle = '#121921';
  ctx.fillRect(-8.3, -6.6, 0.52, 6.6);
  ctx.fillRect(7.78, -6.6, 0.52, 6.6);
  ctx.fillRect(-8.3, -7, 16.6, 1.75);
  ctx.fillStyle = '#c2fc23';
  ctx.fillRect(-8.3, -5.3, 16.6, 0.1);
  ctx.font = 'italic 1000 1.24px Arial';
  ctx.textAlign = 'center';
  ctx.fillText('V E C T R A I L', 0, -5.72);
  for (let s of [-1, 1])
    for (let j = 0; j < 8; j++)
      for (let m = 0; m < 4; m++)
        if ((j + m) % 2 === 0) ctx.fillRect(s * 5.1 + s * j * 0.36, -6.86 + m * 0.36, 0.36 * s, 0.36);
  ctx.restore();
}
// Choice gates and the next post of a checkpoint run
function choice(g, p, q) {
  const list = (g.gates || []).filter((v) => v.z >= p.s && v.z < q.s).map((v) => [v.set.map((id) => [PERKS[id].hue, PERKS[id].id]), (i) => laneX(v.set.length, i)]);
  const post = g.ev && g.ev.kind === 'check' ? g.ev.next * (courses[g.t].len / POSTS) : -1;
  if (post >= p.s && post < q.s) list.push([[['#a7ec1c', 'clock'], ['#a7ec1c', 'clock']], (i) => i * 12 - 6]);
  for (const [set, at] of list)
    set.forEach(([col, id], i) => {
      const [x, y] = point(p, at(i)),
        k = p.k;
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(k, k);
      ctx.fillStyle = col + '30';
      ctx.strokeStyle = col;
      ctx.lineWidth = 0.12;
      ctx.beginPath();
      ctx.rect(-1.7, -4, 3.4, 4);
      ctx.fill();
      ctx.stroke();
      ctx.translate(-1.2, -3.4);
      ctx.scale(0.1, 0.1);
      ctx.fillStyle = '#fff';
      ctx.fill(new Path2D(ICONS[id]), 'evenodd');
      ctx.restore();
    });
}
function roads(g, me, world, horizon) {
  // t: world, C: course
  const C = g.t;
  let t = courses[C].world;
  // Painter's algorithm, with a single open span over the strait.
  for (let i = world.length - 2; i >= 0; i--) {
    const p = world[i],
      q = world[i + 1];
    if (p.gap) continue;
    let two = p.split > 0 || q.split > 0;
    for (let side of two ? [-1, 1] : [0]) {
      let left = side === 1 ? 0 : -8,
        right = side === -1 ? 0 : 8;
      let col = t === 1 ? '#73788d' : t === 2 ? '#454e5d' : '#192536';
      strip(p, q, left, right, col, 0, side);
      if (p.d < 130 || i % 2) {
        if (!t) {
          strip(p, q, left, left + 1.1, '#213950', 0, side);
          strip(p, q, right - 1.1, right, '#352b41', 0, side);
        } else if (t === 2) {
          for (let x of [-6.3, -2, 2, 6.3]) {
            strip(p, q, x - 0.16, x + 0.17, '#323c48');
            strip(p, q, x - 0.16, x - 0.123, '#8e9aa6');
          }
          if (Math.floor(p.s / 10) !== Math.floor(q.s / 10))
            line(ctx, '#212b3b', p.k * 0.035, ...point(p, -8), ...point(p, 8));
        }
        for (let x of side ? [side * 4] : [-4, 0, 4])
          if (mod(p.s, 12) < 5.4)
            strip(p, q, x - 0.068, x + 0.068, t === 0 ? '#99acbc' : '#f1f3f9', 0, side);
        if (t !== 1 || !side || side === -1)
          strip(p, q, -7.26, -7.1, t === 2 ? '#ff9122' : '#e0ebf4', 0, side);
        if (t !== 1 || !side || side === 1)
          strip(p, q, 7.1, 7.26, t === 2 ? '#ff9122' : '#e0ebf4', 0, side);
        const n = pad(C, p.s);
        if (n != null && (!side || n * side > 0)) {
          strip(p, q, n - 1.56, n + 1.56, '#0dc9ee', 0, side);
          strip(p, q, n - 1.3, n + 1.3, '#0668bf', 0, side);
          if (Math.floor(p.s / 5) !== Math.floor(q.s / 5)) {
            const [x, y] = point(p, n, 0, side);
            let k = p.k;
            path2(
              ctx,
              '#baffff',
              x - 1.2 * k,
              y,
              x,
              y - 0.68 * k,
              x + 1.2 * k,
              y,
              x + 1.2 * k,
              y + 0.27 * k,
              x,
              y - 0.33 * k,
              x - 1.2 * k,
              y + 0.27 * k,
            );
          }
        }
        const r = courses[C].marks && mark(C, p.s);
        if (r && r[1] === 2) {
          strip(p, q, -3.4, 3.4, '#ffb02e', 0.9 * cap((mod(p.s, courses[C].len / courses[C].marks.length) - r[2]) / 24));
          strip(p, q, -2.6, 2.6, '#7a3a10', 0.9 * cap((mod(p.s, courses[C].len / courses[C].marks.length) - r[2]) / 24));
        }
        if (mod(p.s, courses[C].len) < 2)
          for (let n = -8; n < 8; n++)
            strip(p, q, n, n + 1, (Math.floor(p.s) + n) % 2 === 0 ? '#fbfbff' : '#111426', 0, side);
      }
      if (!t && !opts.low && p.d < 75) {
        // Fragmented specular pools stretch down the wet surface.
        for (let s of [-1, 1]) {
          let r = s * (5.2 + 1.18 * Math.cos(p.s * 0.11));
          strip(p, q, r - 0.5, r + 0.45, s < 0 ? '#17bdea22' : '#ff559424');
        }
      }
      if (!opts.low && t === 1 && side && Math.floor(p.s / 52) !== Math.floor(q.s / 52)) {
        let [u, b] = point(p, (left + right) * 0.5, 0, side),
          k = p.k;
        path2(
          ctx,
          '#678db0',
          u - 3.7 * k,
          b,
          u + 3.7 * k,
          b,
          u + k * 0.78,
          b + 2.4 * k,
          u + k * 0.78,
          b + 19 * k,
          u - k * 0.78,
          b + 19 * k,
          u - k * 0.78,
          b + 2.4 * k,
        );
        path2(
          ctx,
          '#c3dcee',
          u - 3.7 * k,
          b,
          u + 3.7 * k,
          b,
          u + k * 0.58,
          b + 2.15 * k,
          u + k * 0.58,
          b + 19 * k,
          u - k * 0.78,
          b + 19 * k,
          u - k * 0.78,
          b + 2.4 * k,
        );
      }
      if (t === 1 && p.a > courses[C].iso[1] - 38 && p.a < courses[C].iso[1] - 4 && Math.floor(p.s / 8) !== Math.floor(q.s / 8)) {
        for (let x of [-4, 0, 4]) {
          let [u, b] = point(p, x),
            k = p.k;
          path2(
            ctx,
            '#c2fbff',
            u - 1.4 * k,
            b,
            u,
            b - 0.31 * k,
            u + 1.4 * k,
            b,
            u + 1.4 * k,
            b + 0.13 * k,
            u,
            b - 0.14 * k,
            u - 1.4 * k,
            b + 0.13 * k,
          );
        }
      }
      rail(t, p, q, left, side, left === 0);
      rail(t, p, q, right, side, right === 0);
    }
    roadside(t, p, q);
    gate(C, p, q);
    beacon(C, p, q);
    choice(g, p, q);
  }
  if (!opts.low) {
    ctx.save();
    let top = cap(horizon + 0.07 * H, 0, H);
    ctx.beginPath();
    ctx.rect(0, top, W, H - top);
    ctx.clip();
    if (t === 0) {
      const im = art.seoul;
      ctx.globalCompositeOperation = 'screen';
      ctx.globalAlpha = 0.245;
      let dx = W * 0.15 * Math.sin(me.z * 0.006);
      for (let i = 0; i < 58; i++) {
        ctx.globalAlpha = 0.25 * cap(i / 9);
        let k = i / 58,
          s = cap(0.705 + k * 0.24, 0.69, 0.99);
        ctx.drawImage(
          im,
          0,
          im.height * s,
          im.width,
          3,
          -W * 0.26 + dx + Math.sin(i * 12.83 + me.z) * 5,
          top + (H - top) * k,
          W * 1.52,
          (H - top) / 58 + 0.6,
        );
      }
      ctx.globalCompositeOperation = 'source-over';
    }
    ctx.translate(0, mod(me.z * 10, 384));
    ctx.fillStyle = art.grit;
    ctx.globalAlpha = t === 0 ? 0.55 : 0.45;
    ctx.fillRect(0, -384, W, H + 384);
    ctx.restore();
  }
}
function drawVehicle(c, x, y, w, player, track, shadowY, time) {
  if (w < 1 || x < -w || x > W + w) return;
  const drift = Math.abs(c.drift) > 0.33,
    face = drift ? Math.sign(c.drift) : 1;
  let body = painted(+drift, c.load[1]),
    col = lights[c.load[3]];
  let h = w * (drift ? 0.47 : 0.53),
    speed = c.v / 500;
  if (drift) w *= 1.1;
  const contact = cap(1 - 3 * c.air);
  glow(ctx, x, shadowY, w * 0.78, w * 0.145, '#000007', 0.9 * contact);
  glow(ctx, x, shadowY, w * 0.6, w * 0.09, '#050509', contact);
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(face, 1);
  if (player) {
    ctx.rotate(c.steer * 0.019 * face);
    ctx.transform(1, 0, -c.steer * 0.095 * face, 1, 0, 0);
  }
  if (!track && !opts.low && !c.air) {
    ctx.save();
    ctx.scale(1, -0.47);
    ctx.globalAlpha = 0.21;
    ctx.drawImage(body, -w / 2, -h, w, h);
    ctx.restore();
  }
  if (track === 2 || c.boost || c.air) glow(ctx, 0, -h * 0.06, w * 0.69, h * 0.21, col, 0.78);
  ctx.drawImage(body, -w / 2, -h, w, h);
  if (track === 0) {
    glow(ctx, -w * 0.31, -h * 0.62, w * 0.19, w * 0.07, '#44caff', 0.22);
    glow(ctx, w * 0.25, -h * 0.69, w * 0.24, w * 0.06, '#f946a7', 0.21);
  }
  ctx.globalCompositeOperation = 'lighter';
  glow(
    ctx,
    drift ? -w * 0.14 : 0,
    -h * (drift ? 0.51 : 0.49),
    w * 0.58,
    h * 0.09,
    '#ff101e',
    track === 1 ? 0.26 : 0.54,
  );
  for (let s of [-1, 1]) {
    let x = w * s * 0.392,
      y = -h * 0.058;
    if (c.load[2]) {
      let rim = c.load[2] === 1 ? col : rims[c.load[2]];
      glow(ctx, x, y, w * 0.082, h * 0.058, rim, 0.98);
      if (drift && s > 0) {
        ctx.beginPath();
        ctx.ellipse(w * 0.29, -h * 0.266, w * 0.035, h * 0.204, 0.08, 0, tau);
        ctx.strokeStyle = rim;
        ctx.lineWidth = w * 0.006;
        ctx.stroke();
      }
    }
    if (track === 2) glow(ctx, x, -h * 0.012, w * 0.195, h * 0.068, col);
    if (c.boost || c.power > 0 || c.air) {
      let b = w * (s * 0.206 - (drift ? 0.128 : 0)),
        d = w * (0.63 + 0.04 * Math.sin(time * 72));
      let shade = ctx.createLinearGradient(b, y, b, y + d);
      shade.addColorStop(0, '#ffffff');
      shade.addColorStop(0.13, col);
      shade.addColorStop(1, col + '00');
      path2(
        ctx,
        shade,
        b - w * 0.044,
        y,
        b + w * 0.044,
        y,
        b + w * (s * 0.31 + 0.15),
        d,
        b + w * (s * 0.31 - 0.15),
        d,
      );
      glow(ctx, b, y, w * 0.14, h * 0.12, col);
    }
    if (player && c.v > 40 && !c.air && !opts.low && (drift || !track || c.bump > 0.24)) {
      let count = drift ? 39 : 16;
      for (let i = 0; i < count; i++) {
        let f = mod(i * 0.382 + time * 1.85, 1),
          dx = s * w * 0.46 * f + w * Math.sin(i * 15) * 0.15 * f,
          dy = w * f * (0.24 - Math.abs(Math.sin(i * 19)) * 0.31);
        let spark = (drift || c.bump > 0.24) && i % 3 === 0;
        ctx.globalAlpha = (1 - f) * 0.64;
        if (spark) line(ctx, '#ff9b32', 2, x + dx, y + dy, x + dx * 1.23, y + dy * 1.3);
        else glow(ctx, x + dx, y + dy, w * 0.12 * f, w * 0.082 * f, '#acc7dd', 0.39);
      }
    }
  }
  ctx.restore();
}
function scene(g, i) {
  if (gl3d.on) {
    try {
      if (gl3d.draw(g, i)) nameTags(gl3d.labels(g, i));
      return;
    } catch (error) {
      giveUp(error);
    }
  }
  if (!art.grit) return;
  let me = g.cars[i],
    C = g.t,
    t = courses[C].world,
    time = g.time,
    z = me.z;
  let { world, horizon, bank } = project(g, me);
  ctx.fillStyle = t === 1 ? '#39baef' : '#070f23';
  ctx.fillRect(0, 0, W, H);
  ctx.save();
  if (me.bump > 0.35) ctx.translate(Math.sin(time * 83) * 4, Math.cos(time * 91) * 3);
  sky(C, z, bank, horizon + me.air * H * 0.122);
  roads(g, me, world, horizon);
  const drawOrder = g.cars.slice().sort((a, b) => b.z - a.z);
  for (let v of drawOrder) {
    let d = v.z - z,
      own = i === v.i;
    if (d < -0.8 || d > 395) continue;
    let n = 1;
    while (n < world.length - 1 && world[n].d < d) n++;
    let p = world[n - 1],
      q = world[n],
      j = cap((d - p.d) / (q.d - p.d)),
      lane = v.lane || 0;
    let a = point(p, v.x, 0, lane),
      b = point(q, v.x, 0, lane),
      k = lerp(p.k, q.k, j);
    let x = lerp(a[0], b[0], j),
      sy = lerp(a[1], b[1], j);
    let y = sy - v.air * 8.25 * k;
    if (own) {
      y = H * (W / H < 1 ? 0.68 : 0.815) - v.air * FX * 0.032 + Math.sin(time * 36) * v.v * 0.0016;
      sy = y + v.air * FX * 0.62;
    }
    if (!own && v.done) continue;
    const w = own ? Math.min(W * 0.55, FX * (0.575 - me.v * 0.00019 - (me.boost ? 0.04 : 0))) : k * 2.84;
    if (own && t === 0 && !opts.low) {
      let ramp = ctx.createLinearGradient(x, y, x, H);
      ramp.addColorStop(0, '#ff204a66');
      ramp.addColorStop(1, '#ff415700');
      for (let s of [-1, 1])
        path2(
          ctx,
          ramp,
          x + s * w * 0.31,
          y,
          x + s * w * 0.41,
          y,
          x + s * w * 0.66,
          H,
          x + s * w * 0.37,
          H,
        );
    }
    if (!own && d < 5 && Math.abs(v.x - me.x) > 2.3) {
      const cx = W / 2 + (me.x * 0.13 * FX * 0.92) / 5.85;
      const margin = (w + Math.min(W * 0.55, FX * 0.56)) * 0.54;
      const shift = Math.max(0, margin - Math.abs(x - cx)) * cap(1 - Math.max(0, d - 2) / 3);
      x += Math.sign(v.x - me.x) * shift;
    }
    drawVehicle(v, x, y, w, own, t, sy, time);
    if (!own && d > 5 && d < 85 && (v.human || v.who != null)) {
      ctx.textAlign = 'center';
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold ' + Math.max(FX * 0.018, 10 * D) + 'px Arial';
      ctx.shadowColor = '#030519';
      ctx.shadowBlur = 5;
      ctx.fillText(driver(v), x, y - w * 0.61 - 6 * D);
      ctx.shadowBlur = 0;
    }
  }
  ctx.restore();
  if (!opts.low) {
    if (!t) {
      ctx.strokeStyle = '#a6e4ff43';
      ctx.lineWidth = 0.8 * D;
      ctx.beginPath();
      for (let k = 0; k < 96; k++) {
        let x = mod(k * 0.978 - time * 0.052, 1) * W,
          y = mod(k * 0.1817 + time * (0.55 + mod(k * 0.61, 1)), 1) * H;
        ctx.moveTo(x, y);
        ctx.lineTo(x + (x - W / 2) * me.v * 0.00009 - 2, y + H * 0.024);
      }
      ctx.stroke();
    }
    if (me.v > 280) {
      ctx.lineWidth = 1.35 * D;
      ctx.strokeStyle = me.boost ? lights[me.load[3]] + '89' : '#ffffff36';
      ctx.beginPath();
      for (let k = 0; k < 56; k++) {
        let a = k * 2.39,
          b = mod(k * 0.512 + time * 1.7, 1) * 0.42 + 0.32;
        let x = Math.cos(a) * W,
          y = Math.sin(a) * H;
        ctx.moveTo(W * 0.5 + x * b, H * 0.44 + y * b);
        ctx.lineTo(W * 0.5 + x * (b + 0.1), H * 0.44 + y * (b + 0.1));
      }
      ctx.stroke();
    }
  }
  let vignette = ctx.createRadialGradient(
    W * 0.5,
    H * 0.48,
    H * 0.3,
    W * 0.5,
    H * 0.48,
    Math.hypot(W, H) * 0.59,
  );
  vignette.addColorStop(0, '#00000000');
  vignette.addColorStop(1, me.boost ? '#01498895' : '#0206199c');
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, W, H);
}
