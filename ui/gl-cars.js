'use strict';
// Cars as real models for the WebGL2 renderer: the model files, how a car
// stands on the road (wheels, springs, contact) and how it is painted.
// Everything here is worked out from the state the simulation gives; nothing
// flows back into it.
//
// Space of a model: metres, x to the right, y up, z towards the rear, origin on
// the road half way between the axles. See tools/cars/ship.cjs for the file.
const GLCars = (() => {
  const W3 = vtWorld,
    { LIFT, clamp, smooth } = W3;
  const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k],
    dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
    cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
    mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k],
    unit = (a) => {
      const l = Math.hypot(a[0], a[1], a[2]) || 1;
      return [a[0] / l, a[1] / l, a[2] / l];
    },
    TURN = Math.PI * 2;

  // ---- model files ---------------------------------------------------------
  // Drawn body 0 is model a with its big wing, 1 the same without, 2 and 3 are b and c
  const MODEL = [0, 0, 1, 2],
    file = (b) => assets.body[b][0];
  // A model comes as a picture without loss: two shades of sixteen a byte, see
  // tools/cars/ship.cjs. Unpacked in short pieces, so that no frame waits.
  const rest = () => new Promise((y) => setTimeout(y, 0));
  async function unpack(img) {
    const w = img.naturalWidth,
      h = img.naturalHeight,
      c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const x = c.getContext('2d', { willReadFrequently: true });
    x.drawImage(img, 0, 0);
    const all = new Uint8Array(Math.floor((w * h * 3) / 2));
    let hold = -1,
      o = 0;
    for (let y = 0; y < h; y += 128) {
      const px = x.getImageData(0, y, w, Math.min(128, h - y)).data;
      for (let i = 0; i < px.length; i++) {
        if ((i & 3) === 3) continue;
        const v = ((px[i] + 8) / 17) & 15;
        if (hold < 0) hold = v;
        else {
          all[o++] = (hold << 4) | v;
          hold = -1;
        }
      }
      await rest();
    }
    c.width = c.height = 1;
    const head = new DataView(all.buffer),
      small = all.subarray(8, 8 + head.getUint32(0, true));
    let sum = 2166136261;
    for (let i = 0; i < small.length; i++) sum = Math.imul(sum ^ small[i], 16777619);
    if (sum >>> 0 !== head.getUint32(4, true)) throw Error('A car model came broken');
    await rest();
    const b = new Uint8Array(await new Response(new Blob([small]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer()),
      info = JSON.parse(new TextDecoder().decode(b.subarray(4, 4 + new DataView(b.buffer).getUint32(0, true))));
    for (const [at, bytes, stride] of [[info.data.at, info.data.bytes, info.stride], [info.index.at, info.index.bytes, info.index.type === 'u32' ? 4 : 2]]) {
      const k = Math.floor(bytes / stride),
        was = b.slice(at, at + bytes);
      for (let j = 0, p = 0; j < stride; j++) {
        for (let e = 0, v = 0, q = at + j; e < k; e++, q += stride) b[q] = v = (v + was[p++]) & 255;
        if (j % 6 === 5) await rest();
      }
    }
    // In pieces as well: what the graphics chip gets
    const work = native(info, b);
    let s = work.next();
    while (!s.done) {
      await rest();
      s = work.next();
    }
    return { info, bytes: b, ready: s.value };
  }

  let gl = null,
    kit = null,
    meshes = [],
    tex = {},
    ring = null;
  const cars = [];
  // Called with the tools of gl.js for every new context
  function link(tools) {
    kit = tools;
    gl = tools.gl;
    meshes = [];
    tex = {};
    ring = null;
    cars.length = 0;
  }
  // The file is small, the graphics chip wants to be fast: three values of 16 bits
  // or plain bytes it cannot read, a driver would turn them round at every draw
  const NATIVE = [['pos', 3, 5126, 0], ['nor', 4, 5122, 12], ['tan', 4, 5120, 20], ['uv', 2, 5123, 24], ['mat', 4, 5121, 28]];
  function* native(h, bytes) {
    const A = h.attrs,
      n = h.data.bytes / h.stride,
      from = new DataView(bytes.buffer, bytes.byteOffset + h.data.at),
      out = new ArrayBuffer(n * 32),
      F = new Float32Array(out),
      S = new Int16Array(out),
      B = new Uint8Array(out),
      read = { f32: (o) => from.getFloat32(o, true), i16: (o) => from.getInt16(o, true), i16n: (o) => from.getInt16(o, true) / 32767, i8n: (o) => from.getInt8(o) / 127, u16n: (o) => from.getUint16(o, true) / 65535, u8: (o) => from.getUint8(o), u8n: (o) => from.getUint8(o) },
      size = { f32: 4, i16: 2, i16n: 2, i8n: 1, u16n: 2, u8: 1, u8n: 1 };
    const take = (k, count, put) => {
      const a = A[k];
      if (!a) return;
      const get = read[a.type],
        w = size[a.type];
      for (let i = 0; i < n; i++) for (let j = 0; j < Math.min(count, a.n); j++) put(i * 32, j, get(i * h.stride + a.at + j * w));
    };
    take('pos', 3, (o, j, v) => (F[o / 4 + j] = v));
    yield;
    take('nor', 3, (o, j, v) => (S[o / 2 + 6 + j] = Math.round(v * 32767)));
    yield;
    take('tan', 4, (o, j, v) => (B[o + 20 + j] = Math.round(v * 127)));
    yield;
    take('uv', 2, (o, j, v) => (S[o / 2 + 12 + j] = Math.round(v * 65535)));
    yield;
    take('mat', 4, (o, j, v) => (B[o + 28 + j] = v));
    return new Uint8Array(out);
  }
  function model(b) {
    const n = MODEL[b];
    if (meshes[n]) return meshes[n];
    const f = assets.pics[file(b)];
    if (!gl || !f || !f.info) return null;
    if (!f.ready) {
      const work = native(f.info, f.bytes);
      let s = work.next();
      while (!s.done) s = work.next();
      f.ready = s.value;
    }
    const { info: h, bytes, ready } = f,
      vb = gl.createBuffer(),
      ib = gl.createBuffer(),
      A = h.attrs,
      v = gl.createVertexArray();
    gl.bindVertexArray(v);
    gl.bindBuffer(gl.ARRAY_BUFFER, vb);
    gl.bufferData(gl.ARRAY_BUFFER, ready, gl.STATIC_DRAW);
    f.ready = null;
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, bytes.subarray(h.index.at, h.index.at + h.index.bytes), gl.STATIC_DRAW);
    NATIVE.forEach(([k, n, type, at], loc) => {
      if (!A[k]) return;
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, n, type, loc > 0, 32, at);
    });
    gl.bindVertexArray(null);
    const steps = [0, 1, 2].map((lod) => {
      const pick = (names) => runs(h.parts.filter((p) => (p.lod || 0) === lod && names.test(p.name)));
      return { body: pick(/^body/), glass: pick(/^glass/), wing: pick(/^wing/), tyre: pick(/^tyre/), rim: pick(/^rim/), disc: pick(/^disc/), caliper: pick(/^caliper/) };
    });
    // A step that is not in the file is the next finer one
    for (const l of [1, 2]) if (!steps[l].body.length) steps[l] = steps[l - 1];
    const m = { n, v, h, wide: h.index.type === 'u32', steps, scale: A.pos.scale || [1, 1, 1], shift: A.pos.add || [0, 0, 0], relief: h.relief || {} };
    measure(m, bytes);
    return (meshes[n] = m);
  }
  // Neighbouring parts are drawn in one go
  function runs(parts) {
    const out = [];
    for (const p of parts.sort((a, b) => a.first - b.first)) {
      const l = out[out.length - 1];
      if (l && l[0] + l[1] === p.first) l[1] += p.count;
      else out.push([p.first, p.count]);
    }
    return out;
  }
  // Facts about a model that are easier to measure than to write down
  function measure(m, bytes) {
    const h = m.h,
      dv = new DataView(bytes.buffer, bytes.byteOffset),
      A = h.attrs,
      at = (i) => {
        const o = h.data.at + i * h.stride + A.pos.at;
        return [0, 1, 2].map((k) => (A.pos.type === 'f32' ? dv.getFloat32(o + k * 4, true) : dv.getInt16(o + k * 2, true)) * m.scale[k] + m.shift[k]);
      },
      round = (i) => (A.uv.type === 'f32' ? dv.getFloat32(h.data.at + i * h.stride + A.uv.at, true) : dv.getUint16(h.data.at + i * h.stride + A.uv.at, true) / 65535),
      index = (i) => (m.wide ? dv.getUint32(h.index.at + i * 4, true) : dv.getUint16(h.index.at + i * 2, true));
    let rear = 0,
      nose = 0,
      top = 0,
      wide = 0;
    // Outline from above in slices of 40 centimetres: place, half width, height
    const plan = h.wheels.flatMap((w) => [-w.r, w.r].map((z) => [w.z + z, Math.abs(w.x) + w.w / 2, w.r])),
      cut = {};
    for (const p of h.parts)
      if (/^body/.test(p.name) && !p.lod)
        for (let i = 0; i < p.count; i += 5) {
          const q = at(index(p.first + i));
          rear = Math.max(rear, q[2]);
          nose = Math.min(nose, q[2]);
          top = Math.max(top, q[1]);
          wide = Math.max(wide, Math.abs(q[0]));
          const k = Math.round(q[2] / 0.4),
            s = (cut[k] = cut[k] || [q[2], 0, 0]);
          if (Math.abs(q[2]) > Math.abs(s[0])) s[0] = q[2];
          s[1] = Math.max(s[1], Math.abs(q[0]));
          s[2] = Math.max(s[2], q[1]);
        }
    Object.assign(m, { rear, nose, top, plan: [...plan, ...Object.values(cut)], half: Math.max(wide, ...h.wheels.map((w) => Math.abs(w.x) + w.w / 2)) });
    const tyre = h.parts.find((p) => /^tyre/.test(p.name)),
      rim = h.parts.filter((p) => /^rim/.test(p.name) && !p.lod);
    m.tyreR = h.wheel ? h.wheel.r : 0;
    m.tyreW = h.wheel ? h.wheel.w : 0;
    // Which way the picture of the tyre runs round the wheel
    let sense = 0;
    if (tyre)
      for (let i = 0; i < tyre.count; i += 3) {
        const a = index(tyre.first + i),
          b = index(tyre.first + i + 1),
          p = at(a),
          q = at(b),
          da = Math.atan2(p[1] * q[2] - p[2] * q[1], p[1] * q[1] + p[2] * q[2]),
          du = round(b) - round(a);
        if (Math.abs(du) < 0.3 && Math.abs(da) > 0.01) sense += Math.sign(da * du) * Math.min(Math.abs(du / da), 1);
        if (!h.wheel) {
          m.tyreR = Math.max(m.tyreR, Math.hypot(p[1], p[2]));
          m.tyreW = Math.max(m.tyreW, Math.abs(p[0]) * 2);
        }
      }
    m.sense = sense < 0 ? -1 : 1;
    // Is it marked what is round about the axle (the last value of the material)?
    m.round = rim.some((p) => {
      for (let i = 0; i < p.count; i += 3) if (bytes[h.data.at + index(p.first + i) * h.stride + A.mat.at + 3] > 127) return true;
      return false;
    });
    // How far the spokes stand out along the radius, for the rim that turns
    // too fast to be seen
    const N = 24,
      face = new Float64Array(N).fill(-9);
    m.rimR = 0;
    const list = [];
    for (const r of rim) for (let i = 0; i < r.count; i++) list.push(at(index(r.first + i)));
    for (const p of list) m.rimR = Math.max(m.rimR, Math.hypot(p[1], p[2]));
    m.rimR = m.rimR || m.tyreR * 0.7;
    for (const p of list) {
      const k = Math.min(N - 1, Math.floor((Math.hypot(p[1], p[2]) / m.rimR) * N));
      face[k] = Math.max(face[k], p[0]);
    }
    for (let k = N - 2; k >= 0; k--) if (face[k] < -8) face[k] = face[k + 1];
    for (let k = 1; k < N; k++) if (face[k] < -8) face[k] = face[k - 1];
    m.dish = Array.from(face, (v) => (v < -8 ? m.tyreW * 0.4 : v));
  }
  const flat = (() => {
    const c = document.createElement('canvas');
    c.width = c.height = 4;
    const x = c.getContext('2d');
    x.fillStyle = 'rgb(128,128,255)';
    x.fillRect(0, 0, 4, 4);
    return c;
  })();
  const bare = (name) => name && name.replace(/\.\w+$/, ''),
    maps = {};
  // One small step of preparation while a menu is open, so that a race finds its cars
  // on the graphics chip: true if there was something to do
  function ahead() {
    if (!gl) return false;
    for (const b of [0, 2, 3]) {
      if (!assets.pics[file(b)]?.info) continue;
      if (!meshes[MODEL[b]]) return !!model(b);
      const m = meshes[MODEL[b]];
      for (const name of [m.relief.body, m.relief.wheel]) {
        const img = name && assets.pics[bare(name)];
        if (!img || tex[name] || maps[name] === 0) continue;
        if (maps[name] || !window.createImageBitmap) return !!relief(name);
        // Unfolded beside the page, as numbers and not as colours
        maps[name] = 0;
        createImageBitmap(img, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }).then(
          (i) => (tex[name] ? i.close() : (maps[name] = i)),
          () => (maps[name] = img),
        );
        return true;
      }
      if (!m.rimPic) return !!rimPicture(m);
    }
    return false;
  }
  function relief(name) {
    const img = name && assets.pics[bare(name)],
      key = img ? name : '-';
    if (tex[key]) return tex[key];
    const t = gl.createTexture();
    kit.bind(11, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, (img && maps[key]) || img || flat);
    maps[key]?.close?.();
    delete maps[key];
    gl.generateMipmap(gl.TEXTURE_2D);
    const e = gl.getExtension('EXT_texture_filter_anisotropic'),
      S = gl.texParameteri.bind(gl, gl.TEXTURE_2D);
    S(gl.TEXTURE_WRAP_S, gl.REPEAT);
    S(gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    S(gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    S(gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    if (e) gl.texParameterf(gl.TEXTURE_2D, e.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, (tex.finest = tex.finest || gl.getParameter(e.MAX_TEXTURE_MAX_ANISOTROPY_EXT))));
    return (tex[key] = t);
  }

  // ---- standing on the road ------------------------------------------------
  // The place that the simulation calls z lies this far behind the middle of
  // the car: the tail ends a little behind z, where the drawn car stood. In a
  // slide it turns about a point somewhat behind the middle.
  const OFF = 2.4,
    PIVOT = 0.7,
    AIR = 8.6,
    KERB = 0.05; // as in S.road
  let table = [];
  const curveAt = (t, s) => turn(t, s) * W3.CURVE[courses[t].world];
  // A point of the road from its place in track space
  function ground(t, s, x, h, wide = 0) {
    const f = W3.frame(t, s),
      k = h + W3.ramp(t, s, x) + (wide && !h && courses[t].world === 1 ? KERB * smooth(7.31, 7.4, Math.abs(x) + wide / 2 - 0.05) * (1 - smooth(0.3, 0.9, f.split)) * (1 + 0.12 * Math.sin(s * 9)) : 0);
    return { f, p: [f.c[0] + f.r[0] * x + f.u[0] * k, f.c[1] + f.r[1] * x + f.u[1] * k, f.c[2] + f.r[2] * x + f.u[2] * k], h: k };
  }
  const soft = (x) => x / (1 + Math.abs(x));
  // A damped spring that is pulled towards `to`
  function spring(q, k, to, w, z, dt) {
    const n = Math.max(1, Math.ceil(dt * 240)),
      d = dt / n;
    for (let i = 0; i < n; i++) {
      q.d[k] += (w * w * (to - q[k]) - 2 * z * w * q.d[k]) * d;
      q[k] += q.d[k] * d;
    }
  }
  const fresh = (c) => ({
    z: c.z, x: c.x, v: c.v / 3.6, dx: c.dx || 0, acc: 0, side: 0, heave: 0, nose: 0, lean: 0, d: { heave: 0, nose: 0, lean: 0 },
    turn: [0, 1.3, 2.2, 0.7], show: [0, 1.3, 2.2, 0.7], rate: [0, 0, 0, 0], drop: [0, 0, 0, 0], down: [true, true, true, true],
    fly: 0, vy: 0, heat: 0, steer: 0, shift: null, seam: null,
  });
  // Cars that touch are closer in the simulation than their bodies are long:
  // the one in front is shown a little further ahead, the one behind further back
  function spread(list, me) {
    const L = 5.9,
      at = list.map((c) => ({ c, z: c.z, x: c.x + (c.lane || 0) * 20 })),
      done = [];
    for (const v of at.sort((a, b) => (a.c === me ? -1 : b.c === me ? 1 : Math.abs(a.z - me.z) - Math.abs(b.z - me.z)))) {
      for (const o of done) {
        const d = v.z - o.z,
          w = 1 - smooth(1.9, 2.75, Math.abs(v.x - o.x));
        if (w > 0 && Math.abs(d) < L && Math.abs(d) > 1.5) v.z = o.z + Math.sign(d) * (Math.abs(d) + (L - Math.abs(d)) * w);
      }
      done.push(v);
    }
    return new Map(at.map((v) => [v.c, v.z - v.c.z]));
  }
  // Poses and contacts of all cars of this picture. brakes: smoothed brake
  // lamps by car number, from gl.js
  function stand(t, list, me, dt, time, brakes) {
    const T = courses[t].world,
      shifts = spread(list, me),
      out = [];
    table = [];
    for (const c of list) {
      const has = cars[c.i],
        way = has ? c.z - has.z : 0;
      if (!has || way < -3 || way > 14) cars[c.i] = fresh(c);
      const q = cars[c.i],
        b = assets.bodyOf(c.load, (c.m ? c.m.parts[4] : c.parts ? c.parts[4] : null) != null),
        m = model(b),
        v = c.v / 3.6,
        go = 1 - Math.exp(-dt * 9),
        want = shifts.get(c) || 0;
      q.shift = q.shift == null ? want : q.shift + (want - q.shift) * (1 - Math.exp(-dt * 7));
      if (dt > 0) {
        q.acc += (clamp((v - q.v) / dt, -60, 60) - q.acc) * go;
        q.side += (clamp(((c.dx || 0) - q.dx) / dt, -70, 70) - q.side) * go;
      }
      const S = c.z + q.shift + OFF,
        f = W3.frame(t, S),
        lane = (c.lane || 0) * f.split,
        lift = c.lane > 0 ? f.split * LIFT : 0,
        curve = curveAt(t, S),
        yaw = c.steer * 0.075 + c.drift * 0.47,
        cy = Math.cos(yaw),
        sy = Math.sin(yaw);
      // The simulation lets a car come a little into the wall, the picture does not
      const reach = (m ? m.half : 1.35) * cy + 2.5 * Math.abs(sy),
        edge = 7.66 - reach;
      let x0 = c.x;
      if (Math.abs(x0) > edge && !c.lane) x0 = Math.sign(x0) * (edge + (Math.abs(x0) - edge) * 0.12);
      const X = x0 + lane * 14,
        s0 = S - PIVOT * (1 - cy),
        xm = X + PIVOT * sy;
      const hop = c.hop > 0 ? 0.9 * Math.max(0, 1 - (c.hops - c.hop) * 7) : 0,
        fly = c.air * AIR + hop,
        holeAt = (s) => T === 1 && island(s, t) < 178,
        gap = holeAt(S);
      const wheels = (m ? m.h.wheels : STAND_IN).map((w) => {
        const ds = (-w.x * sy - w.z * cy) / (1 - curve * xm),
          dx = w.x * cy - w.z * sy - 0.5 * curve * ds * ds;
        return { w, s: s0 + ds, x: xm + dx, ...ground(t, s0 + ds, xm + dx, lift, w.w) };
      });
      // The plane through the four contacts carries the body
      const P = wheels.map((w) => w.p),
        mid = (i, k) => mul(add(P[i], P[k]), 0.5),
        F0 = unit(add(mid(0, 1), mid(2, 3), -1)),
        U = unit(cross(F0, add(mid(1, 3), mid(0, 2), -1))),
        R = cross(U, F0),
        zm = wheels.reduce((a, w) => a + w.w.z, 0) / 4,
        o = add(mul(add(add(P[0], P[1]), add(P[2], P[3])), 0.25), F0, zm);
      // ---- what the road and the pedals do to the body
      const h = 9,
        c1 = W3.frame(t, S - h).c,
        c2 = W3.frame(t, S + h).c,
        bow = (v * v * (dot(add(c1, c2), f.u) - 2 * dot(f.c, f.u))) / (h * h),
        across = v * v * curve * (T === 2 ? 0.45 : 1) + q.side * 0.5,
        flying = fly > 0.02 || gap,
        press = flying ? 0 : clamp(1 + 1.3 * soft(bow / 22) + 0.35 * smooth(40, 150, v), 0.2, 2.6),
        brake = brakes[c.i] || 0,
        push = c.boost || c.power > 0 ? 1 : 0;
      if (dt > 0) {
        const vy = (fly - q.fly) / dt;
        q.fell = 0;
        if (q.fly > 0.05 && fly <= 0.02) {
          // Touching down: the springs take what is left of the fall
          q.fell = Math.min(14, Math.abs(q.vy));
          q.d.heave -= Math.min(1.6, q.fell * 0.2);
          q.d.nose += 0.5 * Math.min(1, q.fell / 9);
        }
        q.vy = vy;
        q.fly = fly;
        // Seams and small bumps, first under the front axle, then the rear one
        const pitch = T === 1 ? 24 : T === 2 ? 12 : 17,
          cell = Math.floor((S + 1.8) / pitch),
          back = Math.floor((S - 1.8) / pitch),
          k = Math.min(1, v / 70) * (T === 1 ? 1 : T === 2 ? 0.4 : 0.8);
        if (!flying && v > 5 && q.seam != null) {
          if (cell !== q.seam) (q.d.heave += 0.1 * k), (q.d.nose += 0.08 * k);
          if (back !== q.seam2) (q.d.heave += 0.08 * k), (q.d.nose -= 0.09 * k);
          q.d.heave += Math.sin(S * 0.83 + c.i) * Math.sin(S * 0.31) * k * 3 * dt;
          q.d.lean += Math.sin(S * 0.53 + c.i * 2) * Math.sin(S * 0.21) * k * 1.6 * dt;
        }
        q.seam = cell;
        q.seam2 = back;
        const slope = clamp(vy / Math.max(20, v), -0.3, 0.3);
        spring(q, 'heave', flying ? 0.045 : -0.017 * (press - 1) - 0.02 * smooth(30, 140, v), flying ? 9 : 15, flying ? 0.7 : 0.36, dt);
        spring(q, 'nose', flying ? slope * 0.75 : 0.056 * soft(q.acc / 14) + push * 0.01, flying ? 7 : 12.5, flying ? 0.8 : 0.34, dt);
        spring(q, 'lean', flying ? Math.sin(time * 2.1 + c.i) * 0.05 * Math.min(1, c.air * 2) + c.steer * 0.05 : -0.066 * soft(across / 26) - c.drift * 0.012, 12, 0.4, dt);
        q.heave = clamp(q.heave, -0.085, 0.07);
        q.nose = clamp(q.nose, -0.2, 0.2);
        // Front wheels: in a slide they point to where the car goes
        const slide = Math.min(1, Math.abs(c.drift) * 1.7),
          aim = (c.steer * (0.3 - 0.16 * smooth(20, 90, v)) + clamp(curve * 1.8, -0.05, 0.05)) * (1 - slide) - yaw * 0.95 * slide;
        q.steer += (clamp(aim, -0.5, 0.5) - q.steer) * (1 - Math.exp(-dt * 14));
        q.heat += (brake * smooth(12, 60, v) - q.heat) * (1 - Math.exp(-dt * (brake > 0.3 ? 2.2 : 0.7)));
      }
      const F1 = add(mul(F0, Math.cos(q.nose)), U, Math.sin(q.nose)),
        U1 = add(mul(U, Math.cos(q.nose)), F0, -Math.sin(q.nose)),
        Rb = add(mul(R, Math.cos(q.lean)), U1, -Math.sin(q.lean)),
        Ub = add(mul(U1, Math.cos(q.lean)), R, Math.sin(q.lean)),
        buzz = v < 1 ? Math.sin(time * 170 + c.i) * 0.0008 : Math.sin(time * 41 + c.i * 2) * v * 0.00003,
        base = add(o, U, fly + q.heave + buzz),
        back = mul(F1, -1);
      // ---- the four wheels
      const dz = dt > 0 ? c.z - q.z : 0,
        dX = dt > 0 ? c.x - q.x : 0,
        vz = dt > 0 ? dz / dt : v,
        vx = c.dx || 0;
      wheels.forEach((w, i) => {
        const front = w.w.z < 0,
          left = w.w.x < 0,
          a = yaw + (front ? q.steer : 0),
          ca = Math.cos(a),
          sa = Math.sin(a),
          along = 1 - curve * w.x,
          r = w.w.r,
          road = !holeAt(w.s);
        // The corner of the body above this contact, and how far the spring lets the wheel hang
        const corner = fly + q.heave - w.w.z * q.nose - w.w.x * q.lean,
          low = road ? Math.max(0, corner - 0.085) : corner - 0.085;
        const drop = clamp(dt > 0 ? q.drop[i] - 3.2 * dt : low, low, Math.max(low, corner + 0.02));
        q.drop[i] = road && drop < 0.004 ? 0 : drop;
        const down = road && !q.drop[i],
          hit = down && !q.down[i] ? Math.max(1, Math.abs(q.vy || q.fell || 0)) : 0;
        q.down[i] = down;
        const slip = vx * ca - vz * along * sa,
          rear = !front;
        let extra = 0;
        if (rear && c.boost && v < 60) extra = (1 - v / 60) * 14 * (0.75 + 0.25 * Math.sin(time * 23));
        if (brake > 0.4 && v > 9) extra = -v * (front ? 0.16 : 0.3) * (0.7 + 0.3 * Math.sin(time * 31 + i * 1.7));
        if (Math.abs(c.drift) > 0.3 && rear) extra += v * 0.16 * Math.abs(c.drift);
        if (down) {
          q.rate[i] = (vz * along * ca + vx * sa + extra) / r;
          q.turn[i] = (q.turn[i] + (dz * along * ca + dX * sa + extra * dt) / r) % TURN;
        } else {
          // Hanging in the air they keep turning, the driven ones a little faster
          q.rate[i] = Math.max(0, q.rate[i] + (rear ? 9 : -7) * dt);
          q.turn[i] = (q.turn[i] + q.rate[i] * dt) % TURN;
        }
        // What the eye can follow: up to a quarter turn of the pattern a
        // picture is shown as it is, beyond that the blur tells the speed and
        // the pattern moves on without ever seeming to stand or run backwards
        const step = Math.abs(q.rate[i]) * Math.min(dt, 0.05),
          seen = step < 0.16 ? step : 0.16 + 0.1 * soft((step - 0.16) * 2);
        q.show[i] = (q.show[i] + Math.sign(q.rate[i]) * seen) % TURN;
        const shift = soft(q.acc / 25) * (rear ? 0.4 : -0.4) + soft(across / 30) * (left ? 0.45 : -0.45);
        w.load = down ? clamp(press * (1 + shift) + hit * 0.1 + Math.max(0, -q.d.heave) * 0.35, 0.1, 2.6) : 0;
        const n = w.f.u,
          side = unit(cross(n, unit(add(mul(w.f.f, ca), w.f.r, sa)))),
          fw = unit(cross(side, n));
        Object.assign(w, {
          at: add(w.p, U, q.drop[i]), fw, side, n, rel: a, r, down,
          squash: down ? 0.008 + 0.011 * w.load : 0,
          rate: q.rate[i], turn: q.show[i], slip: down ? slip : 0,
        });
        w.info = { p: w.p, s: w.s, x: w.x, h: w.h, n, f: fw, side, v: Math.hypot(vz * along, vx), slip: w.slip, spin: down ? extra : q.rate[i] * r - v, load: w.load, down, hit, r, w: w.w.w };
      });
      q.z = c.z;
      q.x = c.x;
      q.v = v;
      q.dx = c.dx || 0;
      const air = Math.max(0, Math.min(...q.drop));
      out.push({ c, m, b, f, s: s0, x: xm, H: fly + lift, rel: yaw, o, U, base, r: Rb, u: Ub, n: back, wheels, q, brake, air, lift });
      table.push({ i: c.i, own: c === me, z: c.z, v, air, drift: c.drift, boost: push, brake, wheels: wheels.map((w) => w.info) });
    }
    return out;
  }
  const STAND_IN = [[-1.1, -1.8], [1.1, -1.8], [-1.09, 1.8], [1.09, 1.8]].map(([x, z]) => ({ x, y: 0.52, z, r: 0.52, w: 0.46, front: z < 0 }));
  // Values for the end of the block Frame: cw[16], cm[4]
  function block(U, at, poses) {
    for (let k = 0; k < 4; k++) {
      const p = poses[k];
      for (let i = 0; i < 4; i++) U.set(p ? [p.wheels[i].s, p.wheels[i].x, p.wheels[i].load, p.wheels[i].rel] : [-1e6, 0, 0, 0], at + (k * 4 + i) * 4);
      U.set(p ? [p.c.v / 3.6, p.wheels[2].slip, p.air + (p.seen < 1 ? (1 - p.seen) * 9 : 0), p.wheels[2].w.w / 2] : [0, 0, 9, 0.2], at + 64 + k * 4);
    }
  }

  // ---- shaders -------------------------------------------------------------
  // Materials: 0 paint 1 stripe 2 trim and carbon 3 glass 4 tail lamp 5 brake lamp
  // 6 metal 7 rubber 8 underside 9 front lamp 10 exhaust 11 race number
  const VS_HEAD = `layout(location=0) in vec3 aP;layout(location=1) in vec3 aN;layout(location=2) in vec4 aT;layout(location=3) in vec2 aU;layout(location=4) in vec4 aMat;
#define aM (aMat*255.)
uniform mat4 uM;uniform vec3 uScale,uShift;
`;
  // Light that falls on a car, and what its lacquer mirrors. All directions and
  // places here are those of the road: right, up, along; places: x, height, s
  const LIGHT = `
uniform vec4 uSt;uniform mat3 uRd;uniform vec3 uBase,uEye;uniform float uSoak;
#define AT(P) vec3(uSt.y+dot(P-uBase,uRd[0]),uSt.z+dot(P-uBase,uRd[1]),uSt.x+dot(P-uBase,uRd[2]))
vec3 onRoad(vec3 d){return vec3(dot(d,uRd[0]),dot(d,uRd[1]),dot(d,uRd[2]));}
#if T==0
uniform sampler2DArray uFac,uShop;
vec3 tone(float sg){return sg<0.?vec3(.04,.72,1.):vec3(1.,.09,.3);}
// The street as a corridor: wall with its light line, shops, signs, houses, sky.
// q: place, d: direction, w: the same in the world, wide: opening of the cone that this pixel sees
// Lamps and signs that hang over the road: seen from behind they run over the
// glass, the roof and the tail, one after another
vec3 bars(vec3 q,vec3 d,float wide){
 if(d.y<.04)return vec3(0.);float t=(8.8-q.y)/d.y,s=q.z+t*d.z+7.,x=q.x+t*d.x,i=floor(s/22.),p=s-i*22.-11.,b=.42+wide*t,n=h11(i*1.31+.7),m=(h11(i*2.17)-.5)*7.;
 vec3 hue=n<.4?vec3(1.,.62,.28):n<.62?vec3(1.,.12,.5):n<.84?vec3(.10,.72,1.):vec3(.65,.3,1.);
 return hue*7.*(.42/b)*exp(-p*p/(b*b))*smoothstep(4.6+b,2.6-min(b,1.),abs(x-m))*exp(-t*.016);}
vec3 street(vec3 q,vec3 d,vec3 w,float wide,float lod){
 float dn=step(d.y,0.),h0=mix(q.y,-q.y,dn),sg=d.x<0.?-1.:1.,ax=max(abs(d.x),2e-3),up=abs(d.y)+.004;vec3 c;
 if(under(q.z)){
  float t=min((10.-sg*q.x)/ax,(7.4-h0)/up),h=h0+t*up,s=q.z+t*d.z,r=mod(s-cTun.x-2.,16.)-8.,b=.2+wide*t;
  c=vec3(.05,.07,.09)*(.6+.8*exp(-r*r*.05))+vec3(.6,.84,1.)*5.5*(.3/b)*exp(-r*r/(b*b))*step(.9,h);
  c+=tone(sg)*6.*(.09/b)*exp(-pow((h-1.35)/b,2.))+vec3(1.,.55,.18)*3.*(.07/b)*exp(-pow((h-5.4)/b,2.));
 }else{
  float t=(7.98-sg*q.x)/ax,h=h0+t*up,s=q.z+t*d.z,b=.055+wide*t;
  float strip=(.055/b)*exp(-pow((h-.96)/b,2.));
  if(h<.92)c=vec3(.028,.03,.04)+tone(sg)*.035*smoothstep(.2,.9,h);
  else{
   t=(15.5-sg*q.x)/ax;h=h0+t*up;s=q.z+t*d.z;float px=wide*t,l=log2(1.+px*36./sqrt(max(ax,.02)))+lod,id=floor(s/27.),k=h11(id+sg*7.);
   vec3 sky=skyCol(normalize(vec3(w.x,abs(w.y)+.01,w.z)),2.+lod+log2(1.+wide*40.));
   float top=mix(15.,60.,h11(id*1.7+sg*3.)),open=river(s,sg);
   if(h<7.8){vec3 e=textureLod(uShop,vec3(s/27.+k*5.,1.-(h+.4)/8.2,step(.5,k)),l).rgb;c=e*e*4.4+e*.12;}
   else{vec3 e=textureLod(uFac,vec3(s/25.+k,-(h-7.4)/61.,floor(k*3.99)),l).rgb;c=e*e*2.6+e*.1;
    // Upright neon signs above the shops
    vec2 g=vec2(fract(s/11.+k)*11.-5.5,h-10.5);float n=h11(floor(s/11.+k)*3.1+sg),e2=.12+px;
    vec3 hue=n<.3?vec3(1.,.1,.5):n<.55?vec3(.08,.75,1.):n<.75?vec3(1.,.5,.08):n<.9?vec3(.6,.2,1.):vec3(.2,1.,.4);
    c+=hue*8.5/(1.+px*.5/max(ax,.05))*step(.35,h11(n*91.))*(1.-smoothstep(.75-e2,.75+e2,abs(g.x)))*(1.-smoothstep(2.6-e2,2.6+e2,abs(g.y)));}
   c=mix(c,sky,max(open,smoothstep(top-1.-px,top+px,h)));
   c=mix(c,sky*.5+vec3(.13,.07,.20)*exp(-abs(d.y)*4.),smoothstep(45.,150.,abs(s-q.z)));
  }
  c+=tone(sg)*5.6*strip;
  c+=bars(q,d,wide);
 }
 return c*mix(vec3(1.),vec3(.26,.28,.33)*mix(.55,1.,uSoak),dn);}
// Street lamps: evenly spread light, a sharp highlight and a wide one
void lamps(vec3 q,vec3 n,vec3 r,float fine,out vec3 dif,out vec3 hi,out vec3 lo){
 dif=hi=lo=vec3(0.);
 if(under(q.z)){float d=mod(q.z-cTun.x-2.,16.)-8.;for(int i=-1;i<2;i++){vec3 l=vec3(-q.x*.3,7.-q.y,float(i)*16.-d);float r2=dot(l,l);l/=sqrt(r2);
   vec3 k=vec3(.6,.84,1.)*70./(r2+10.);dif+=k*max(dot(n,l)*.8+.2,0.)*.5;lo+=k*pow(max(dot(r,l),0.),24.)*.5;hi+=k*pow(max(dot(r,l),0.),fine)*2.;}return;}
#ifdef FINE
 const int LAMPS=4;
#else
 const int LAMPS=2;
#endif
 for(int i=0;i<LAMPS;i++){float side=(i&1)==0?-1.:1.,d=mod(q.z-((i&1)==0?0.:20.)+20.,40.)-20.;if(i>1)d-=40.*(d<0.?-1.:1.);
  float zr=r.y>.05?clamp(r.z*(8.4-q.y)/r.y,-d-2.2,-d+2.2):-d;vec3 l=vec3(side*6.4-q.x,8.4-q.y,zr);float r2=dot(l,l);l/=sqrt(r2);vec3 k=vec3(1.,.6,.27)*95./(r2+14.);float m=max(dot(r,l),0.);
  dif+=k*max(dot(n,l)*.9+.1,0.);lo+=k*pow(m,22.);hi+=k*pow(m,fine);}}
#elif T==1||T==2
// Road, wall and rail around the car in daylight or in orbit
vec3 around(vec3 q,vec3 d,vec3 w,float wide,float lod){
 float sg=d.x<0.?-1.:1.,ax=max(abs(d.x),2e-3);
#if T==1
 wide=max(wide,.016);lod+=log2(1.+wide*22.);
 vec3 c=skyCol(normalize(vec3(w.x,max(w.y,.02),w.z)),lod+2.2);
 float t=(7.8-sg*q.x)/ax,h=q.y+t*d.y,s=q.z+t*d.z;
 float tr=d.y<-.001?q.y/-d.y:1e4;
 if(tr<t){float far=smoothstep(0.,40.,tr);c=vec3(.12,.134,.165)*(1.-.6*exp(-tr*.9))*(sunC.rgb*max(dot(uRd[1],sun.xyz),0.)+ambU.rgb);c=mix(c,fog.rgb*.8,far*.6);}
 else{float b=.02+wide*t,wall=1.-smoothstep(.72-b,.72+b,h);vec3 sea=mix(cSky[5].rgb*.9+.02,cSky[7].rgb,.45);
  float e=d.y/ax,wood=textureLod(uNoise,vec2(s*.013,sg*.3),2.).r;
  c=mix(sea,c,smoothstep(-.10-wide,.06+wide,d.y));
  c=mix(c,vec3(.075,.13,.04)*(sunC.rgb*.6+ambU.rgb),(1.-smoothstep(.02+wood*.35-wide,.16+wood*.6+wide,e))*.62*smoothstep(.15,.6,ax));
  // the painted blocks run into each other: a hard edge looks like a patch on white paint
  float p=mix(smoothstep(-.55,.55,1.-abs(fract(s/12.-.25)-.5)*4.)*.6+.2,.5,sat(smoothstep(12.,60.,abs(s-q.z))+b/ax*.12));vec3 a=mix(vec3(.9,.92,.92),vec3(.98,.19,.03),p);
  float lit=max(dot(uRd[0]*-sg,sun.xyz),0.);c=mix(c,a*(sunC.rgb*lit+ambU.rgb*.8),wall);}
#else
 lod+=log2(1.+wide*22.);vec3 c=skyCol(w,lod);
 float t=(8.6-sg*q.x)/ax,h=q.y+t*d.y,s=q.z+t*d.z,tr=d.y<-.001?q.y/-d.y:1e4,b=.05+wide*t;vec3 cy=cSky[7].rgb;
 if(tr<t){c=vec3(.10,.115,.14)*(sunC.rgb*.35+ambU.rgb)+vec3(1.,.36,.04)*1.6*(.12/(.12+wide*tr))*exp(-pow((abs(q.x+tr*d.x)-7.18)/(.1+wide*tr),2.));}
 else{float wall=1.-smoothstep(2.6-b,2.6+b,h);vec3 a=vec3(.13,.14,.17)*(sunC.rgb*max(dot(uRd[0]*-sg,sun.xyz),0.)+ambU.rgb);c=mix(c,a,wall);
  c+=cy*5.*(.07/b)*exp(-pow((h-2.72)/b,2.))+cy*2.4*(.05/b)*exp(-pow((h-2.1)/b,2.))+vec3(1.,.34,.03)*2.4*(.12/b)*exp(-pow((h-.42)/b,2.));}
#endif
 return c;}
#else
vec3 around(vec3 q,vec3 d,vec3 w,float wide,float lod){
 // Studio: three long soft boxes above, a light wall at the sides, a dark floor
 float b=.03+wide*.6+lod*.05;vec3 c=mix(vec3(.02,.028,.045),vec3(.055,.075,.11),smoothstep(-.1,.7,d.y));
 if(d.y>.03){vec2 p=vec2(d.x,d.z)/max(d.y,.03);
  for(int i=0;i<3;i++){float x=(float(i)-1.)*1.15+.12,k=(1.-smoothstep(.16-b,.16+b,abs(p.x-x)))*(1.-smoothstep(1.5-b,1.5+b,abs(p.y-.1)));c+=(i==1?vec3(1.,.985,.95):vec3(.62,.82,1.))*k*(i==1?3.4:2.2);}
  float e=(1.-smoothstep(.05,.05+b,abs(d.y-.24)))*smoothstep(.2,.7,abs(d.x));c+=vec3(.5,.72,1.)*e*.9;}
 else c+=vec3(.02,.03,.045)*smoothstep(0.,-.4,d.y);
 return c;}
#endif
// Drops of rain that stand on the lacquer or run over it: slope of the surface, and how wet
vec2 beads(vec2 p,float px,float t,vec2 flow,out float k){
 k=0.;vec2 g=vec2(0.);
 float a=1.-smoothstep(.0016,.0055,px);
 if(a>0.){vec2 q=p*62.,i=floor(q),f=fract(q)-.5;float h=h21(i),r=.16+.26*h21(i+7.);vec2 v=f-(vec2(h21(i+3.),h21(i+11.))-.5)*.5;float l=length(v)/r;
  if(h>.5&&l<1.){g+=v/r*sqrt(l)*1.1*a;k+=a*(1.-l*l);}}
 // Trickles: narrow, wandering, pushed along by the wind
 float b=1.-smoothstep(.004,.011,px);
 if(b>0.){vec2 q=vec2(dot(p,vec2(-flow.y,flow.x)),dot(p,flow));q.x+=sin(q.y*5.)*.006+sin(q.y*17.+q.x*8.)*.0018;float i=floor(q.x*30.),h=h11(i+3.7),y=q.y*(1.6+h)-t*(2.2+5.*h)+h*17.,d=fract(y);
  float w=(fract(q.x*30.)-.5)/(.07+.10*d*d),tail=smoothstep(.25,.9,d)*smoothstep(1.,.95,d)*step(.78,h11(floor(y)+i*13.));
  if(abs(w)<1.){float m=tail*b*(1.-w*w);g+=vec2(-flow.y,flow.x)*w*tail*b*.7;k+=m;}}
 return g;}
`;
  const FS_SHADE = `
uniform vec4 uPaint,uLight,uState,uGlow;uniform vec3 uBand;uniform float uFin,uAway,uRelief;uniform sampler2D uCarN;
// uBand: the stripe   uPaint: rgb, 1 when repainted   uLight: colour under the car, strength   uState: brake, boost, speed 0..1, heat of the brakes
#if T==0
// Light of signs and shop fronts that sweeps along the flanks, the shoulders and the tail
vec3 wash(vec3 q,vec3 n){
 if(under(q.z))return vec3(0.);vec3 c=vec3(0.);
 for(int i=0;i<2;i++){float sg=i==0?-1.:1.;vec4 h=textureLod(uNoise,vec2((q.z+n.z*6.)*.027,.13+sg*.31),0.);h=smoothstep(.50,.72,h);
  c+=(vec3(1.,.12,.45)*h.r+vec3(.10,.55,1.)*h.g+vec3(1.,.50,.12)*h.b)*max(n.x*sg*.72+n.y*.18+.16,0.)*(1.-river(q.z,sg)*.85);}
 return c*1.05;}
#endif
#ifndef FINE
#if T==1||T==2
// Sun or no sun, one look at the large shadow map
float shadeOne(vec3 P){if(fx.y>.5)return 1.;vec4 q=SVP*vec4(P,1.);vec3 p=q.xyz*.5+.5;if(max(abs(p.x-.5),abs(p.y-.5))>.49)return 1.;return textureLod(uShadow,vec3(p.x,p.y*2./3.,p.z-.0011),0.);}
#endif
#endif
// The same surroundings far out of focus, for the base coat below the clear one
vec3 dusk(vec3 q,vec3 d){
#if T==0
 float sg=d.x<0.?-1.:1.,ax=abs(d.x);if(under(q.z))return vec3(.24,.32,.40)*(.5+.7*smoothstep(-.2,.7,d.y))+tone(sg)*.35*ax;
 float shop=textureLod(uNoise,vec2((q.z+d.z/max(ax,.3)*9.)/52.,sg*.27),2.).g;
 return vec3(.045,.05,.10)+cSky[0].rgb*.6+(tone(sg)*.55*exp(-abs(d.y-.05)*5.)+vec3(.50,.34,.36)*smoothstep(.35,.75,shop)*exp(-abs(d.y-.28)*3.5))*smoothstep(.05,.7,ax);
#elif T==1
 return mix(vec3(.12,.135,.165)*(sunC.rgb*.7+ambU.rgb),mix(cSky[3].rgb,cSky[1].rgb*1.4+.05,sat(d.y*1.5)),smoothstep(-.12,.10,d.y));
#elif T==2
 return mix(ambD.rgb,ambU.rgb,d.y*.5+.5)*1.7+cSky[7].rgb*.35*exp(-abs(d.y-.12)*5.)*abs(d.x);
#else
 return mix(vec3(.02,.028,.045),vec3(.62,.68,.76),smoothstep(-.1,.95,d.y));
#endif
}
// Paint with a base coat and a clear coat above it. This is the costly part of
// the program: every material goes through it exactly once.
// ao: baked shade, shade: the same for mirrored light, wide: how far apart the
// mirrored rays of neighbouring pixels point, chrome: mirror instead of paint
#ifdef FINE
#define WASH wash(q,n)
#else
#define WASH env*.5
#endif
// The lowest quality has no shadow of the sun: hollows and what lies under the tail are kept dark by hand
float open=1.;
vec3 lacquer(vec3 P,vec3 N,vec3 G,vec3 V,vec3 alb,float metal,float base,float coat,float chrome,float ao,float shade,float wide){
 // Lacquer is never quite flat: the mirrored lines waver a little along the body
#ifdef FINE
 vec2 wave=textureLod(uNoise,vec2(dot(P-uBase,uRd[2])*.21,dot(P-uBase,uRd[1])*.55+dot(P-uBase,uRd[0])*.3),3.).rg-.5;
#else
 const vec2 wave=vec2(0.);
#endif
 vec3 q=AT(P),n=onRoad(N),R=normalize(reflect(-V,N)+uRd[1]*wave.x*.07+uRd[2]*wave.y*.10),r=onRoad(R),env=dusk(q,r),c;
 float top=max(alb.r,max(alb.g,alb.b));vec3 hue=mix(vec3(1.),alb/max(top,.02),.72*smoothstep(.04,.2,top)*smoothstep(.2,.8,1.-min(alb.r,min(alb.g,alb.b))/max(top,.02)));
 float nv=sat(dot(N,V)),fr=.055+.76*pow(1.-nv,4.6);
#if T==0
 vec3 dif,hi,lo,mir;
#ifdef FINE
 mir=street(q,r,R,wide,0.);
#else
 // In the mirror of the road and far ahead: light lines and lamps, no pictures
 {float t=(7.98-abs(q.x))/max(abs(r.x),.02),b=.055+wide*t,h=abs(q.y+t*r.y);mir=env*1.2+tone(r.x)*5.6*(.055/b)*exp(-pow((h-.96)/b,2.))+bars(q,r,wide);}
#endif
 lamps(q,n,r,900.,dif,hi,lo);
 // Light lines of both walls and the shops wash over the flanks
 vec3 neon=tone(-1.)*max(-n.x*.8+.2,0.)*1.5/(1.5+max(7.9+q.x,0.))+tone(1.)*max(n.x*.8+.2,0.)*1.5/(1.5+max(7.9-q.x,0.));
 vec3 amb=mix(vec3(.05,.04,.07),vec3(.12,.13,.22),n.y*.5+.5)+cSky[0].rgb*.6;if(under(q.z))amb*=1.6;
 mir=mix(mir,env,smoothstep(.16,.42,wide));
 c=alb*(amb*1.05+dif*.74+neon*.95+WASH)*ao*(1.-.45*metal)+alb*metal*(env*1.5+lo*1.5)*base*shade+coat*shade*(mir*hue*(fr*1.7+.055)+hi*(1.1+3.*fr)*7.+lo*.035);
 c=mix(c,alb*(mir*.92+hi*22.+lo*.2+dif*.03)*shade,chrome);
#else
#if T==1
 // Paint shows the clouds softly, only glass and chrome show them sharp
 float blur=1.6*step(coat,1.2)*(1.-chrome);
#else
 const float blur=0.;
#endif
 vec3 mir=mix(around(q,r,R,wide,blur),env,smoothstep(.08,.34,wide));
#if T==3
 vec3 L=normalize(vec3(.25,.9,-.3)),L2=normalize(vec3(-.8,.35,-.5));
 vec3 irr=mix(vec3(.05,.065,.09),vec3(.40,.43,.48),n.y*.5+.5)+vec3(1.)*max(dot(n,L),0.)*.62+vec3(.5,.66,.95)*max(dot(n,L2),0.)*.3;
 c=alb*irr*ao*(1.-.4*metal)+alb*metal*env*base*1.1*shade+coat*shade*mir*(fr*1.1+.02);
#else
#ifdef FINE
 float sh=shadowNear(P+mix(G*.10+sun.xyz*.16,G*.045+sun.xyz*.05,uSt.w),.0011);
#else
 float sh=shadeOne(P+G*.25+sun.xyz*.3);
#endif
 if(fx.y>.5)sh*=open*smoothstep(.2,.6,ao);
 float nl=max(dot(N,sun.xyz),0.),nh=max(dot(N,normalize(sun.xyz+V)),0.);
#if T==1
 vec3 irr=sunC.rgb*nl*.46*sh+mix(ambD.rgb*.42,ambU.rgb*.74,n.y*.5+.5)*ao;
#else
 vec3 irr=sunC.rgb*nl*.72*sh+(mix(ambD.rgb,ambU.rgb,n.y*.5+.5)*1.35+vec3(.40,.43,.5)*max(dot(n,normalize(vec3(-.35,.5,-.79))),0.)*.6+cSky[7].rgb*.16*max(abs(n.x)-.2,0.))*ao;
#endif
 c=alb*irr*(1.-.4*metal)+alb*metal*(env*1.1+sunC.rgb*sh*pow(nh,14.)*.2)*base*shade+coat*(shade*mir*hue*(fr*1.1+.02)+sunC.rgb*sh*(pow(nh,1400.)*16.+pow(nh,160.)*.35));
#endif
 c=mix(c,alb*mir*.9*shade,chrome);
#endif
 return c;}
`;
  const AUTO = {
    vs: VS_HEAD + `uniform vec3 uX,uY,uZ,uBase,uEye;uniform float uThin,uLift;out vec4 vA,vB;
#ifdef RELIEF
out vec4 vT;out vec2 vU;
#endif
// Every value handed from the corners to the pixels costs more than what is computed from it.
// So only two go over: place and material (whole part) with tint, slope and baked shade.
// uThin: size of a pixel one metre away, uLift: how far lamps are lifted out of their housing in the coarse shapes
void main(){vec3 p=aP*uScale+uShift,vP=uBase+uX*p.x+uY*p.y+uZ*p.z;vA=vec4(p,floor(aM.x+.5)+.25+.5*aM.z/255.);vB=vec4(aN,aM.y/255.);
 // The thread of a lamp is never thinner than a pixel
 if(aM.x>3.5&&aM.x<5.5){vec3 e=uEye-vP;float d=length(e);vP+=(uX*aN.x+uY*aN.y+uZ*aN.z)*max(d*uThin*.8-.010,0.)+e/d*uLift;}

#ifdef RELIEF
 vT=aT;vU=aU;
#endif
 gl_Position=uM*vec4(vP,1.);}`,
    fs: `in vec4 vA,vB;out vec4 o;uniform vec3 uX,uY,uZ;uniform float uGlass;
#ifdef RELIEF
in vec4 vT;in vec2 vU;
#endif
` + LIGHT + FS_SHADE + `
void main(){
 int k=int(vA.w);vec3 vO=vA.xyz,vP=uBase+uX*vO.x+uY*vO.y+uZ*vO.z,l=normalize(vB.xyz),G=normalize(uX*l.x+uY*l.y+uZ*l.z),V=normalize(uEye-vP);vec2 vM=vec2(vB.w,sat(fract(vA.w)*2.-.5));float ao=vM.x;vec3 vDx=dFdx(vO),vDy=dFdy(vO);float px=length(abs(vDx)+abs(vDy)),even=1.4*sqrt(min(dot(vDx,vDx),dot(vDy,vDy)));// even: size of a dot from the distance alone, however the paint slants
#ifdef RELIEF
 vec4 t=texture(uCarN,vU);// slope and shade of the fine surface
 if(k!=3){vec3 m=vec3(t.xy*2.-1.,0.);m.z=sqrt(max(1.-dot(m.xy,m.xy),.05));vec3 b=cross(l,vT.xyz)*vT.w;l=normalize(mix(l,normalize(vT.xyz*m.x+b*m.y+l*m.z),uRelief));ao*=mix(1.,t.z,uRelief);}
#endif
 float shade=mix(.18,1.,ao);vec3 n=l,al=abs(l);
 int up=al.y>al.x&&al.y>al.z*.8?0:al.x>al.z?1:2;vec2 flat2=up==0?vO.xz:up==1?vO.zy:vO.xy;
 float dirt=smoothstep(.62,.16,vO.y)*(.35+.65*textureLod(uNoise,vO.zy*vec2(.5,.8)+vO.x*.4,1.).r)*step(.1,uState.z+uSoak);
#ifdef FINE
 // Rain on everything that shines
 if(uSoak>.01&&(k<4||k>8)&&px<.011){float w;vec2 fl=up==0?vec2(0.,1.):up==1?normalize(vec2(1.,-.25-.8*(1.-uState.z))):vec2(0.,-1.);
  vec2 g=beads(flat2,px,eye.w*(.12+.9*uState.z),fl,w)*uSoak*.55;l=normalize(l+(up==0?vec3(g.x,0.,g.y):up==1?vec3(0.,g.y,g.x):vec3(g.x,g.y,0.)));}
#endif
 vec3 N=normalize(uX*l.x+uY*l.y+uZ*l.z);float wide=max(length(fwidth(reflect(-V,N)))*.55,.0015),a=0.,nv=sat(dot(N,V));
 // What the material is made of
 vec3 own=pow(uPaint.rgb,vec3(2.2)),alb=own*.78*vM.y,lit=vec3(0.);float metal=.32,base=1.,coat=1.,chrome=0.,keep=1.;int fin=int(uFin+.5);
 vec2 w=floor(flat2*62.);float weave=mix(.5,mod(w.x+w.y,2.),smoothstep(.018,.005,px));
 if(k<2||k==11){
  if(k==1){own=pow(uBand,vec3(2.2));alb=own*.86;coat=.45;}
  if(fin==1){coat=0.;metal=.5;base=.42;}
  else if(fin==2){metal=.72;base=1.25;float s=smoothstep(.02,.004,px),h=h21(floor(flat2*230.)),h2=h21(floor(flat2*75.));alb*=mix(1.,.55+2.6*h*h*h*h,s)*mix(1.,.8+.5*h2*h2,smoothstep(.05,.02,px));}
  else if(fin==3){vec3 q=mix(alb.gbr,alb.brg,smoothstep(-.4,.7,l.x+l.y*.4))+.05;alb=mix(alb,q,smoothstep(.98,.42,nv)*.9);metal=.6;}
  else if(fin==4){chrome=1.;alb=mix(vec3(.9),pow(uPaint.rgb,vec3(1.5)),uPaint.a*.85);}
  else if(fin==5){alb=(vec3(.018,.019,.022)+alb*.07)*(.6+.9*weave);metal=.35;}
  // The race number: dark on the paint, and gone in it before its strokes are thinner than a dot
  if(k==11){float f=smoothstep(.014,.021,even);alb=mix(vec3(.016,.017,.020),alb,f);metal=mix(.25,metal,f);coat=mix(.34,coat,f);chrome*=f;}}
 else if(k==3){alb=vec3(.006,.008,.011);metal=0.;coat=1.5;shade=1.;a=mix(.88,.985,pow(1.-nv,3.));}// smoked glass over a real cabin
 else if(k==4||k==5){// lamps: a thin burning thread inside a red tube
  float fl=k==4?2.4+uState.x*13.:1.+uState.x*18.;alb=vec3(.05,0.,0.);metal=0.;keep=.7;
  lit=(vec3(1.,.014,.016)*mix(.55,1.,nv)*mix(.7,1.,ao)+vec3(1.36,.86,.68)*pow(nv,14.))*fl+uAway*vec3(1.,.012,.03)*9.;}
 else if(k==6){alb=vec3(.42,.43,.46)*vM.y;metal=.85;base=.8;coat=.25;}
 else if(k==9){alb=vec3(.05);metal=0.;keep=.5;lit=vec3(.88,.95,1.)*4.6*mix(.6,1.,ao);}
 else if(k==10){alb=vec3(.15,.115,.092);metal=.7;base=.8;coat=.2;lit=(uGlow.rgb*1.4+vec3(1.,.35,.1)*.5)*uGlow.a*smoothstep(.75,.2,ao)*2.;}
 else if(k==8){alb=vec3(.006);metal=0.;coat=.05;}
 else{alb=vec3(.016,.017,.020)*(.75+.5*weave)*vM.y;metal=.25;base=.8;coat=k==7?.12:.34;wide=max(wide,.12);}// trim and carbon: a weave where there is room for one
 if(vO.y<.82&&(k==2||k==6||k==8||k==10))open=.12;
 vec3 c=lacquer(vP,N,G,V,alb,metal,base,coat,chrome,ao,shade,wide)*keep+lit;
 if(k<3||k==6||k==11)c=mix(c,c*vec3(.42,.38,.34)+vec3(.004,.0035,.003),dirt*.5);
 // Colour under the car
 if(k!=3)c+=uLight.rgb*uLight.a*(.03+alb*.5)*pow(sat(-n.y*.7+.38),1.6)*smoothstep(.95,.05,vO.y)*ao;
 // Rivals far ahead keep their colour and a lit outline
 if(k<2)c+=uAway*mix(vec3(1.),own,uPaint.a)*(.30+.55*pow(1.-nv,2.));
#if T<3
 c=haze(c,vP);
#endif
 o=vec4(c,k==3?a:uGlass);}`,
  };
  // The four wheels of a car in one call: tyre, rim, disc, caliper, and the
  // rim that turns too fast to be seen (uKind 0..4)
  const WHEEL = {
    vs: VS_HEAD + `uniform vec4 uC[4],uA1[4],uF1[4],uG1[4],uS1[4];uniform float uKind,uTyreR,uTyreW,uRimR,uHeat,uFast;uniform float uDish[24];
// uC: middle, 1 right -1 left; uA1: axle outwards, squash; uF1: forward, angle; uG1: plane of the road; uS1: radius, width, blur in turns, 1 when it stands
out vec4 vA,vB;flat out int vI;
#ifdef RELIEF
out vec4 vT;out vec2 vU;
#endif
void main(){int i=gl_InstanceID;vec3 X=uA1[i].xyz,F=uF1[i].xyz,Y=normalize(cross(F,X)*uC[i].w),Z=-F,p,n,vP,vM=aM.yzw/255.;vec4 S=uS1[i];float vH;vI=i;
#ifdef RELIEF
 vU=aU;vT=aT;
#endif
 float ang=uFast>.5&&uKind>.5&&uKind<1.5?0.:uF1[i].w;// the barrel looks the same at every angle
 if(uKind>3.5){// polar grid: aP.x ring 0..1, aP.y turn 0..1
  float r=aP.x*uRimR,a=aP.y*6.2831853,g=aP.x*22.99;int j=int(g);float x0=uDish[j],x1=uDish[min(j+1,23)],k=g-float(j),dx=(x0-x1)*23./uRimR;
  p=vec3(mix(x0,x1,k)+.012*smoothstep(.5,.2,aP.x)-.004*step(.5,aP.x),sin(a)*r,cos(a)*r);n=normalize(vec3(1.,sin(a)*dx*.5,cos(a)*dx*.5));vM=vec3(1.);}
 else{p=aP*uScale+uShift;n=aN;}
 if(uKind>.5&&uKind<2.5){float c=cos(ang),s=sin(ang);p.yz=vec2(p.y*c+p.z*s,p.z*c-p.y*s);n.yz=vec2(n.y*c+n.z*s,n.z*c-n.y*s);}
 // Round parts have a tint above 2, see uFast
 vA=vec4(p,vM.x);vB=vec4(n,vM.y+(vM.z>.5?2.:0.));
 p*=vec3(S.y/uTyreW,S.x/uTyreR,S.x/uTyreR);
 vP=uC[i].xyz+X*p.x+Y*p.y+Z*p.z;
 vH=dot(vP,uG1[i].xyz)+uG1[i].w;if(S.w<.5)vH=1.;
 if(uKind<.5&&vH<.25){// weight presses the tyre flat, its sides bulge out
  float f=.5*(vH+sqrt(vH*vH+1e-4)),near1=smoothstep(.20,.0,vH);
  if(vH<.05)vP+=uG1[i].xyz*(f-vH);vP+=X*(p.x<0.?-1.:1.)*near1*uA1[i].w*1.1*smoothstep(.45,1.,abs(p.x)/(S.y*.5));if(vH<.05)vH=f;}
 gl_Position=uM*vec4(vP,1.);}`,
    fs: `in vec4 vA,vB;flat in int vI;out vec4 o;uniform vec4 uC[4],uA1[4],uF1[4],uG1[4],uS1[4];uniform float uKind,uSense,uTyreR,uTyreW,uRimR,uHeat,uFast;
#ifdef RELIEF
in vec4 vT;in vec2 vU;
#endif
vec3 vP,vO,vX,vY,vZ;uniform sampler2D uRimPic;uniform vec4 uRim;` + LIGHT + FS_SHADE + `
vec3 toWorld(vec3 l){return normalize(vX*l.x+vY*l.y+vZ*l.z);}
// Fine lines that run round the axle gather the light from above in two wedges
vec3 sheen(vec3 V){vec3 along=toWorld(normalize(vec3(0.,-vO.z,vO.y))),H=normalize(V+uRd[1]*1.3);float k=dot(along,H);
#if T==0
 vec3 c=vec3(1.,.72,.5)*.55+tone(uSt.y<0.?-1.:1.)*.25;
#elif T==3
 vec3 c=vec3(.8,.9,1.);
#else
 vec3 c=ambU.rgb*1.1+sunC.rgb*.12;
#endif
 return c*(pow(max(1.-k*k,0.),26.)*.8+pow(max(1.-k*k,0.),4.)*.12);}
void main(){
 vO=vA.xyz;vX=uA1[vI].xyz;vZ=-uF1[vI].xyz;vY=normalize(cross(vX,vZ)*uC[vI].w);vec4 S=uS1[vI];vec3 q=vO*vec3(S.y/uTyreW,S.x/uTyreR,S.x/uTyreR);vP=uC[vI].xyz+vX*q.x+vY*q.y+vZ*q.z;
 float vH=S.w<.5?1.:dot(vP,uG1[vI].xyz)+uG1[vI].w;vec3 vM=vec3(vA.w,vB.w>1.5?vB.w-2.:vB.w,step(1.5,vB.w));
 vec3 V=normalize(uEye-vP),l=normalize(vB.xyz),G=toWorld(l),alb,lit=vec3(0.);if(dot(G,V)<0.)G=-G;vec3 N=G;float ao=vM.x,a=1.,r=length(vO.yz),blur=S.z,px=length(fwidth(vO));
 float wide=max(length(fwidth(reflect(-V,G)))*.55,.0015),metal=0.,base=1.,coat=1.,shade=1.,after=1.;
 // Deep in the arch it is dark
 float arch=mix(.45,1.,smoothstep(.98,.2,dot(vP-uBase,uRd[1])));
 if(uKind<.5){
  float at=uF1[vI].w/6.2831853,side=smoothstep(.5,.9,abs(l.x));vec4 t=vec4(.5,.5,1.,0.);vec3 tg=normalize(vec3(0.,-vO.z,vO.y))*uSense;
#ifdef RELIEF
  vec2 dx=dFdx(vU),dy=dFdy(vU);dx.x-=floor(dx.x+.5);dy.x-=floor(dy.x+.5);// the seam of the picture must not blur its whole width
  float w=max(length(dx),length(dy)),step2=blur>w?blur/4.:0.;
  // The tread runs round while the shutter is open
  // Left wheels are the right one mirrored: there the writing on the side wall is turned back
  float turn=uC[vI].w<0.&&abs(l.x)>.62?-1.:1.;vec2 u=vec2((vU.x+uSense*at)*turn,vU.y),ga=vec2(max(max(abs(dx.x),abs(dy.x)),step2),0.),gb=vec2(0.,max(abs(dx.y),abs(dy.y)));
  if(step2>0.){t=vec4(0.);for(int i=0;i<4;i++)t+=textureGrad(uCarN,u+vec2((float(i)-1.5)*step2,0.),ga,gb)*.25;}else t=textureGrad(uCarN,u,ga,gb);
  vec2 m=(t.xy*2.-1.)*uRelief*vec2(turn,1.);vec3 bt=cross(l,tg)*(vT.w<0.?-1.:1.);
  l=normalize(l+(tg*m.x+bt*m.y)*.9);N=toWorld(l);if(dot(N,V)<0.)N=normalize(N+V*.2);ao*=mix(1.,t.z,uRelief);
#endif
  // What is left of the pattern while it flies past: scuffs and wet streaks that run round the wheel
  float ang=atan(vO.y,vO.z)/6.2831853-at,lod=log2(1.+px*300.),st=textureLod(uNoise,vec2(ang*2.,vO.x*2.6),lod).g*.6+textureLod(uNoise,vec2(ang*5.,vO.x*5.+.4),lod).r*.4;
  float fly=smoothstep(.0,.02,blur);ao*=mix(1.,.62+.76*smoothstep(.3,.72,st),fly*(1.-.55*side));
  // Blocks of the tread, ten strong ones a turn so that the eye can follow them, and the grooves between the ribs
  float px2=px/uTyreW,wx=vO.x/uTyreW,turn1=fract(ang*10.+abs(wx)*1.1),wave=cos(turn1*6.2831853),gap=smoothstep(.13+px*2.,.07-px,abs(turn1-.5)),rib=0.;
  for(int i=0;i<2;i++)rib+=smoothstep(.022+px2,.010,abs(abs(wx)-(i==0?.10:.27)));
  gap=mix(gap,.5-.5*wave,fly*.8)*(1.-side);rib*=1.-side;
  ao*=(1.-.62*rib*(1.-uRelief*.7))*(1.-gap*mix(.55,.42,fly)*(1.-uRelief*.5));
  N=normalize(N+toWorld(tg)*sin(turn1*6.2831853)*.30*(1.-side)*(1.-uRelief*.5));
  alb=vec3(.021,.0215,.024)*mix(.8,1.25,side)*mix(1.,.65,uSoak);coat=mix(.22,mix(1.15,.42,side),uSoak)*mix(1.,.8+.5*st,fly);shade=mix(.25,1.,ao)*arch;wide=max(wide,mix(.42,.10,uSoak));
  // Water in the tread shines red in the light of the tail lamps
  lit=vec3(1.,.03,.04)*(.02+.05*uState.x)*sat(dot(N,-uRd[2]))*uSoak*(.4+st);
  // What the road and the sky behind the car throw onto the edges of the blocks
  {float e=1.-sat(dot(N,V));lit+=dusk(AT(vP),onRoad(reflect(-V,N)))*(.07+.6*e*e)*mix(.55,mix(3.4,.9,side),uSoak)*ao*(1.-gap*.75);}
  after=mix(.12,1.,smoothstep(.0,.11,vH));}// right at the road the light is gone
 else if(uKind<1.5||uKind>3.5){
  alb=vec3(.115,.118,.128)*vM.y;metal=.9;base=1.;coat=.5;
  if(uKind>3.5){// the picture of the rim, averaged along the way it turned while the shutter was open
   float arc=max(blur*6.2831853,.004),an=atan(vO.y,vO.z),lod=clamp(log2(arc/13.*r/uTyreR*256.)+.6,1.,6.);vec4 s=vec4(0.);vec3 nn=vec3(0.);
#ifdef FINE
   const int LOOKS=12;
#else
   const int LOOKS=4;lod+=1.2;
#endif
   for(int i=0;i<LOOKS;i++){float q=an-uF1[vI].w+((float(i)+.5)/float(LOOKS)-.5)*arc,cs=cos(q-an),sn=sin(q-an);vec4 t=textureLod(uRimPic,vec2(cos(q),sin(q))*r/uTyreR*.5+.5,lod);vec2 m=t.xy*2.-1.;
    nn+=vec3(sqrt(max(1.-dot(m,m),.0)),m.y*cs-m.x*sn,m.x*cs+m.y*sn)*t.a;s+=vec4(t.zzz,1.)*t.a;}
   a=s.a/float(LOOKS);N=toWorld(normalize(nn+vec3(1e-3,0.,0.)));if(dot(N,V)<0.)N=G;ao=s.r/max(s.a,1e-3);a=sat(a*1.1);wide=.05+blur*1.2;lit=sheen(V)*.55*a*arch;}
  else{
   if(uFast>.5){// only what is round is left: the barrel and its lip
    vec2 rd=vO.yz/max(r,.01);if(uFast>1.5?vM.z<.5:r<uRimR*.9)a=0.;N=toWorld(normalize(vec3(l.x,rd*dot(l.yz,rd))+vec3(1e-3,0.,0.)));if(dot(N,V)<0.)N=-N;ao=.85;wide=max(wide,.22);}
   ao*=mix(.22,1.,smoothstep(-.1,.44,vO.x/uTyreW));}
  if(uRim.a>.5){alb*=mix(vec3(.6),uRim.rgb,.35);lit+=uRim.rgb*4.2*smoothstep(.030,.010,abs(r-uRimR*.95))*step(0.,vO.x)*smoothstep(-.02,.10,dot(vX,V));}// a lit ring along the outer edge, not to be seen from behind
  shade=mix(.2,1.,ao)*arch;}
 else if(uKind<2.5){// steel disc: fine rings, a dull red after hard braking
  float g=.5+.5*sin(r*900.)*smoothstep(.0035,.0012,px);vec3 tg=normalize(vec3(0.,-vO.z,vO.y));N=normalize(N+toWorld(tg)*.12*(g-.5));
  alb=vec3(.30,.29,.28)*(.8+.2*g);metal=.9;base=.7;coat=.1;ao*=.42;shade=ao*arch;wide=.2;
  lit=sheen(V)*.10*arch+vec3(1.,.13,.012)*pow(uHeat,3.)*.30*smoothstep(uRimR*.42,uRimR*.78,r);}
 else{alb=uRim.a>.5?uRim.rgb*.5+.02:vec3(.85,.12,.01);metal=.1;coat=.8;ao*=.62;shade=ao*arch;}
 if(a<.02)discard;
 vec3 c=(lacquer(vP,N,G,V,alb,metal,base,coat,0.,ao*arch,shade,wide)+lit)*after;
#if T<3
 c=haze(c,vP);
#endif
 o=vec4(c*a,uKind>3.5?a:0.);}`,
  };
  // Picture of the rim seen from outside: slope, shade and where there is metal
  const RIMPIC = {
    plain: 1,
    vs: VS_HEAD + `uniform float uTyreR;out vec3 vN;out float vS;void main(){vec3 p=aP*uScale+uShift;vN=aN;vS=aM.y/255.;gl_Position=vec4(p.z/uTyreR,p.y/uTyreR,-p.x*2.,1.);}`,
    fs: `in vec3 vN;in float vS;out vec4 o;void main(){vec3 n=normalize(vN);if(n.x<.05)discard;o=vec4(n.zy*.5+.5,vS,1.);}`,
  };
  const SHADE = {
    vs: VS_HEAD + `uniform vec3 uX,uY,uZ,uBase,uTile;void main(){vec3 p=aP*uScale+uShift;vec4 q=SVP*vec4(uBase+uX*p.x+uY*p.y+uZ*p.z,1.);q.xy=(q.xy-uTile.xy)*uTile.z;gl_Position=q;}`,
    fs: `void main(){}`,
  };
  // For the road shader: shade below the floor and at the tyres, and the shadow
  // that lamps throw. car, cw, cm: see the block Frame
  const road = `
float boxAt(vec2 q,vec2 e,float r){vec2 d=abs(q)-e+r;return length(max(d,0.))+min(max(d.x,d.y),0.)-r;}
// Turned by a small angle: a cosine for every pixel costs more than the difference is worth
vec2 turned(float ds,float lx,float a){float a2=a*a,cy=1.-a2*(.5-a2*.04167),sy=a*(1.-a2*(.16667-a2*.00833));return vec2(lx*cy-ds*sy,ds*cy+lx*sy);}
// One's own car and the nearest rival at a place. A loop over all of them that picks its
// values by a number is far slower than all this together, so the places are fixed.
vec4 nC,nM,nG;
void pick(float s,float x){vec3 d=abs(vec3(car[1].x,car[2].x,car[3].x)-1.5-s)+1.5*abs(vec3(car[1].y,car[2].y,car[3].y)-x);
 nC=car[1];nM=cm[1];nG=cc[1];float m=d.x;if(d.y<m){nC=car[2];nM=cm[2];nG=cc[2];m=d.y;}if(d.z<m){nC=car[3];nM=cm[3];nG=cc[3];}}
// Below the floor (x) and at the tyres (y): 0 no light at all .. 1 open sky. C, M: car[i], cm[i]; x is the place across the whole road
vec2 shadeOf(float s,float x,vec4 C,vec4 M,bool own){
 float up=M.z;vec2 k=vec2(1.);if(max(abs(s-C.x)-.6,abs(x-C.y))>3.+up*1.2)return k;
 vec2 q=turned(s-C.x,x-C.y,C.w),p;float load=up>0.?0.:1.,b=boxAt(q,vec2(1.18,2.55),.45);
 k.x=1.-.95/(1.+up*up*3.)*(1.-smoothstep(-.42-up*.5,.30+up*1.2,b));
 // The tyre: black where it stands, dark where it curves away from the road. Only the nearest can be seen at a place
 if(own){vec4 w=q.y>-.1?(q.x>0.?cw[1]:cw[0]):(q.x>0.?cw[3]:cw[2]);p=turned(s-w.x,x-w.y,w.w);load=w.z;}
 else p=abs(q)-vec2(1.075,1.78);
 if(load>0.){p=abs(p)-vec2(M.w-.02,.07+.03*load);float d=length(max(p,0.));k.y=(1.-.97*exp(-d*d*700.))*(1.-.62*exp(-d*9.));}
 return k;}
// Coloured light below a car and the red of its lamps behind it
void lightOf(float s,float x,vec4 C,vec4 G,float red,inout vec3 glow,inout vec3 warm){
 float ds=s-C.x,lx=x-C.y;if(ds>7.||ds<-18.||abs(lx-ds*C.w)>4.6)return;
 vec2 q=turned(ds,lx,C.w);float on=sat(1.-C.z*3.),r=length(vec2(q.x*.62,q.y*.42)),bk=-(q.y+2.75);
 glow+=G.rgb*G.a*on*exp(-r*r*.62)*1.4;warm+=vec3(1.,.02,.03)*on*smoothstep(-.4,.7,bk)*exp(-max(bk,0.)*.42-q.x*q.x*.42)*red;}
vec2 carLight(float s,float x,out vec3 glow,out vec3 warm){
 pick(s,x);glow=vec3(0.);warm=vec3(0.);
 vec2 k=shadeOf(s,x,car[0],cm[0],true)*shadeOf(s,x,nC,nM,false);
 lightOf(s,x,car[0],cc[0],.32+kp.x,glow,warm);lightOf(s,x,nC,nG,.4,glow,warm);
 glow*=k.y*mix(.3,1.,k.x);warm*=k.y*mix(.4,1.,k.x);return k;}
// Is the way from this point of the road to a light barred by a car? l: direction to the light (right, up, along). After carLight
float barOf(float s,float x,vec3 l,vec4 C,vec4 M){
 float up=M.z,k=1.;vec2 g=l.zx/max(l.y,.05),e=vec2(s,x)+g*(.75+up)-C.xy;if(dot(e,e)>pow(3.1+.55*length(g),2.))return k;
 for(int j=0;j<2;j++){float h=(j==0?.5:1.2)+up;vec2 a=vec2(s,x)+g*h-C.xy,q=turned(a.x,a.y,C.w)-vec2(0.,j==0?0.:-.1);
  float b=boxAt(q,j==0?vec2(1.2,2.55):vec2(.64,1.),.35),w=.03+h*.05/max(l.y,.05);k=min(k,smoothstep(-w,w,b));}
 return k;}
float barred(float s,float x,vec3 l){return min(barOf(s,x,l,car[0],cm[0]),barOf(s,x,l,nC,nM));}
#if T==0
// Light of the street lamps on the road, without what the cars keep from it
vec3 lampLit(float s,float x,vec3 N,vec3 R,vec3 U,vec3 F){
 if(under(s)||fx.y>.5)return lampLight(s,x,0.,N,R,U,F);
 vec3 c=vec3(0.);
 for(int i=0;i<2;i++){float side=i==0?-1.:1.,o=i==0?0.:20.;float d=mod(s-o+20.,40.)-20.;vec3 l=vec3(side*6.4-x,8.4,-d);float r2=dot(l,l);l/=sqrt(r2);
  c+=vec3(1.,.6,.27)*max(dot(N,R*l.x+U*l.y+F*l.z)*.85+.15,0.)*95./(r2+14.)*mix(.12,1.,barred(s,x,l));}
 return c;}
#endif
`;
  const FINE = '#define FINE 1\n',
    CUT = '#define RELIEF 1\n',
    shaders = { auto: { vs: AUTO.vs, fs: FINE + AUTO.fs }, autofar: AUTO, wheel: { vs: WHEEL.vs, fs: FINE + WHEEL.fs }, wheelfar: WHEEL,
      // The same with a picture of the fine surface
      autocut: { vs: CUT + AUTO.vs, fs: CUT + FINE + AUTO.fs }, wheelcut: { vs: CUT + WHEEL.vs, fs: CUT + FINE + WHEEL.fs }, rimpic: RIMPIC, autoshade: SHADE };

  // ---- drawing -------------------------------------------------------------
  // A value goes to the graphics chip only when it is another one than last time.
  // Only this file sets the values of these programs.
  const f1 = (l, x) => l && l.x !== x && gl.uniform1f(l, (l.x = x)),
    f3 = (l, v) => l && (l.x !== v[0] || l.y !== v[1] || l.z !== v[2]) && gl.uniform3f(l, (l.x = v[0]), (l.y = v[1]), (l.z = v[2])),
    f4 = (l, a, b, c, d) => l && (l.x !== a || l.y !== b || l.z !== c || l.w !== d) && gl.uniform4f(l, (l.x = a), (l.y = b), (l.z = c), (l.w = d));
  // m times the mirror at the plane n.p + d = 0, for places relative to the eye
  function mirror(m, n, d) {
    const S = [],
      o = new Float32Array(16);
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) S[i * 3 + j] = (i === j ? 1 : 0) - 2 * n[i] * n[j];
    for (let r = 0; r < 4; r++) {
      for (let c = 0; c < 3; c++) o[c * 4 + r] = m[r] * S[c] + m[4 + r] * S[3 + c] + m[8 + r] * S[6 + c];
      o[12 + r] = m[12 + r] - 2 * d * (m[r] * n[0] + m[4 + r] * n[1] + m[8 + r] * n[2]);
    }
    return o;
  }
  function polar(far) {
    if (ring && ring[+far]) return ring[+far];
    const v = [],
      ix = [],
      A = far ? 24 : 40,
      B = far ? 4 : 9;
    for (let i = 0; i <= B; i++) for (let j = 0; j <= A; j++) v.push(i / B, j / A, 0);
    for (let i = 0; i < B; i++)
      for (let j = 0; j < A; j++) {
        const a = i * (A + 1) + j,
          b = a + A + 1;
        ix.push(a, b, b + 1, a, b + 1, a + 1);
      }
    const o = { n: ix.length, v: gl.createVertexArray() };
    gl.bindVertexArray(o.v);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 12, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(ix), gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    return ((ring = ring || [])[+far] = o);
  }
  function spans(m, list, copies = 0) {
    const type = m.wide ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT,
      size = m.wide ? 4 : 2;
    for (const [a, n] of list)
      if (copies) gl.drawElementsInstanced(gl.TRIANGLES, n, type, a * size, copies);
      else gl.drawElements(gl.TRIANGLES, n, type, a * size);
  }
  // Drawn once per model, before the first pass that needs it
  function rimPicture(m) {
    if (m.rimPic) return m.rimPic;
    const N = 512,
      t = gl.createTexture(),
      f = gl.createFramebuffer(),
      d = gl.createRenderbuffer(),
      was = gl.getParameter(gl.FRAMEBUFFER_BINDING),
      view = gl.getParameter(gl.VIEWPORT),
      S = gl.texParameteri.bind(gl, gl.TEXTURE_2D);
    kit.bind(10, t);
    gl.texStorage2D(gl.TEXTURE_2D, 10, gl.RGBA8, N, N);
    S(gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    S(gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    S(gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    S(gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    gl.bindRenderbuffer(gl.RENDERBUFFER, d);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, N, N);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, d);
    gl.viewport(0, 0, N, N);
    gl.disable(gl.BLEND);
    gl.disable(gl.CULL_FACE);
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.clearColor(0.5, 0.5, 1, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.clearColor(0, 0, 0, 0);
    const u = kit.prog('rimpic', 0);
    f3(u.uScale, m.scale);
    f3(u.uShift, m.shift);
    f1(u.uTyreR, m.tyreR);
    gl.bindVertexArray(m.v);
    spans(m, m.steps[0].rim);
    gl.bindFramebuffer(gl.FRAMEBUFFER, was);
    gl.viewport(...view);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.deleteFramebuffer(f);
    gl.deleteRenderbuffer(d);
    return (m.rimPic = t);
  }
  // The film curve of each world (S.grade in gl-shaders.js) bends strong colours: orange
  // turns red. Here is the lacquer that shows the chosen colour once the curve is through
  function curve(x, T) {
    const lum = (c) => c[0] * 0.27 + c[1] * 0.59 + c[2] * 0.14,
      more = (c, k) => { const l = lum(c); return c.map((v) => l + (v - l) * k); };
    if (T === 1) return more(x.map((v) => Math.min(1, (v * (1 + v * 0.36) * 1.1) / (1 + v * 0.8))), 1.16).map((v) => clamp(v, 0, 1)).map((v) => v + (v * v * (3 - 2 * v) - v) * 0.42);
    const k = T ? 1.12 : 1.18,
      [r, g, b] = x.map((v) => v * k),
      q = [0.59719 * r + 0.35458 * g + 0.04823 * b, 0.076 * r + 0.90834 * g + 0.01566 * b, 0.0284 * r + 0.13383 * g + 0.83777 * b].map((v) => (v * (v + 0.0245786) - 0.000090537) / (v * (0.983729 * v + 0.432951) + 0.238081)),
      o = [1.60475 * q[0] - 0.53108 * q[1] - 0.07367 * q[2], -0.10208 * q[0] + 1.10813 * q[1] - 0.00605 * q[2], -0.00327 * q[0] - 0.07276 * q[1] + 1.07602 * q[2]];
    return more(o.map((v) => clamp(v, 0, 1)), T ? 1.08 : 1.13).map((v) => clamp(v, 0, 1));
  }
  const known = {},
    tints = [];
  function lacquer(rgb, T) {
    const key = rgb.join() + '/' + T;
    if (known[key]) return known[key];
    const want = rgb.map((v) => v ** 2.2),
      top = Math.max(...want),
      strong = top > 0.02 && T < 3 ? smooth(0.15, 0.6, (top - Math.min(...want)) / top) : 0,
      light = [0.5, 0.95, 0.75][T] || 1;
    let a = want.slice();
    if (strong > 0)
      for (let i = 0; i < 30; i++) {
        const got = curve(a.map((v) => v * light), T),
          k = Math.max(...got) / top;
        a = a.map((v, j) => clamp(v * clamp((want[j] * k + 0.002) / (got[j] + 0.002), 0.5, 2) ** 0.6, 0.0004, 1));
      }
    return (known[key] = a.map((v, j) => (want[j] + (v - want[j]) * strong) ** (1 / 2.2)));
  }
  // Everything a program needs besides the axes of its part
  function common(u, p, env) {
    const c = p.c,
      m = p.m,
      l = env.light;
    gl.uniformMatrix4fv(u.uM, false, env.at.mat);
    f3(u.uScale, m.scale);
    f3(u.uShift, m.shift);
    f3(u.uBase, env.at.base);
    f3(u.uEye, env.at.eye);
    if (u.uRd) gl.uniformMatrix3fv(u.uRd, false, [...p.f.r, ...p.f.u, ...p.f.f]);
    f4(u.uSt, p.s, p.x, p.H, p.tile ? 1 : 0);
    f1(u.uSoak, env.wet);
    const own = (tints[c.load[1]] = tints[c.load[1]] || [1, 3, 5].map((i) => parseInt(paints[c.load[1]].slice(i, i + 2), 16) / 255)),
      pc = lacquer(own, env.T),
      // Orange on the car as it was built; white on colours, black on white
      band = !c.load[1] ? (env.T === 3 ? [1, 0.48, 0.05] : lacquer([1, 0.395, 0.03], env.T)) : own[0] * 0.3 + own[1] * 0.6 + own[2] * 0.1 > 0.82 ? [0.17, 0.175, 0.2] : [0.93, 0.94, 0.97];
    f3(u.uBand, band);
    f4(u.uPaint, pc[0], pc[1], pc[2], c.load[1] ? 1 : 0);
    f1(u.uFin, c.load[4] || 0);
    f4(u.uLight, l[0], l[1], l[2], env.hot);
    f4(u.uGlow, l[0], l[1], l[2], c.boost || c.power > 0 || c.air ? 1 : 0);
    f4(u.uState, env.study ? 0.12 : p.brake, c.boost ? 1 : 0, env.study ? 0 : Math.min(1, c.v / 260), p.q.heat);
    f1(u.uAway, env.away);
    f4(u.uRim, ...env.rim);
  }
  // A whole car. env: { T, mat, eye, wet, light, hot, rim, away, fine, lod, study }, mir: -1 in the mirror of the road
  function draw(p, env, mir) {
    // Seen through: first only its depth, so that nothing inside shines through
    const faint = env.seen < 1 && mir > 0;
    if (faint) {
      gl.colorMask(false, false, false, false);
      draw(p, { ...env, seen: 1, only: true }, mir);
      gl.colorMask(true, true, true, true);
    }
    const m = p.m,
      rel = (v) => add(v, env.eye, -1),
      n = p.U,
      cut = (k) => (m.relief[k] && assets.pics[bare(m.relief[k])] ? 'cut' : ''),
      S = m.steps[env.lod],
      at = (env.at = { mat: env.mat, base: rel(p.base), eye: [0, 0, 0] }),
      // The wet road blurs its mirror image enough by itself
      fast = mir > 0 && !faint && !env.only && env.size > 22 && Math.max(...p.wheels.map((w) => Math.abs(w.rate))) > 5;
    // At the lowest quality the road shows only cars near by; the others have their red light on it
    if (mir < 0 && env.small && env.size < 40) return at;
    if (mir < 0) {
      const d = -dot(n, rel(p.o));
      at.mat = mirror(env.mat, n, d);
      at.eye = mul(n, -2 * d);
    }
    const rimPic = fast && rimPicture(m);
    gl.disable(gl.BLEND);
    if (faint) {
      gl.enable(gl.BLEND);
      gl.blendColor(0, 0, 0, env.seen);
      gl.blendFunc(gl.CONSTANT_ALPHA, gl.ONE_MINUS_CONSTANT_ALPHA);
    }
    gl.depthMask(true);
    gl.enable(gl.DEPTH_TEST);
    kit.bind(11, relief(m.relief.body));
    const body = (glass) => {
      const u = kit.prog('auto' + (env.fine ? cut('body') : 'far'), env.T);
      common(u, p, env);
      f1(u.uRelief, m.relief.body && assets.pics[bare(m.relief.body)] ? 1 : 0);
      f3(u.uX, p.r);
      f3(u.uY, p.u);
      f3(u.uZ, p.n);
      f1(u.uGlass, glass);
      f1(u.uThin, env.pixel || 0);
      f1(u.uLift, env.lod ? 0.035 : 0);
      gl.bindVertexArray(m.v);
      // Faces that look away are not drawn; in the mirror they turn round
      gl.enable(gl.CULL_FACE);
      gl.cullFace(gl.BACK);
      gl.frontFace(mir < 0 ? gl.CW : gl.CCW);
    };
    body(0);
    // Smoked glass lets a tenth of a dark cabin through. That is worth a pass of its own
    // in the garage; on the road the glass goes first and spares what lies behind it
    const clear = (env.study || env.size > 260) && !faint && !env.only;
    if (!clear) spans(m, S.glass);
    spans(m, S.body);
    gl.disable(gl.CULL_FACE);
    if (p.b === 0) spans(m, S.wing);
    // ---- wheels
    kit.bind(11, relief(m.relief.wheel));
    if (rimPic) kit.bind(10, rimPic);
    const u = kit.prog('wheel' + (env.fine ? cut('wheel') : 'far'), env.T);
    common(u, p, env);
    f1(u.uRelief, m.relief.wheel && assets.pics[bare(m.relief.wheel)] ? 1 : 0);
    f1(u.uSense, m.sense);
    f1(u.uTyreR, m.tyreR);
    f1(u.uTyreW, m.tyreW);
    f1(u.uRimR, m.rimR);
    f1(u.uFast, fast ? (m.round ? 2 : 1) : 0);
    f1(u.uHeat, p.q.heat);
    if (u.uDish && fast) gl.uniform1fv(u.uDish, m.dish);
    const L = { uC: [], uA1: [], uF1: [], uG1: [], uS1: [] };
    for (const w of p.wheels) {
      const left = w.w.x < 0,
        // The top leans inwards a little, and with the body
        out = unit(add(mul(w.side, left ? -1 : 1), w.n, 0.02 + (left ? 0.4 : -0.4) * p.q.lean));
      L.uC.push(...add(rel(w.at), w.n, w.r - w.squash), left ? -1 : 1);
      L.uA1.push(...out, w.squash);
      L.uF1.push(...w.fw, w.turn);
      L.uG1.push(...w.n, -dot(w.n, rel(w.p)));
      // How far the wheel turns while the shutter is open, in turns
      L.uS1.push(w.r, w.w.w, Math.min(0.5, (Math.abs(w.rate) / 60) * 0.55 / TURN), w.down ? 1 : 0);
    }
    for (const k in L) if (u[k]) gl.uniform4fv(u[k], L[k]);
    // The finest wheels only where they are large enough to show it
    const W = env.size < 200 && env.lod < 1 ? m.steps[1] : S;
    [W.tyre, W.rim, W.disc, W.caliper].forEach((list, k) => {
      // Disc and caliper are behind the spokes: only near by
      if (!list.length || (k > 1 && (env.lod > 1 || !env.fine))) return;
      f1(u.uKind, k);
      spans(m, list, 4);
    });
    if (fast) {
      gl.enable(gl.BLEND);
      gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
      f1(u.uKind, 4);
      const r = polar(env.lod > 1);
      gl.bindVertexArray(r.v);
      gl.drawElementsInstanced(gl.TRIANGLES, r.n, gl.UNSIGNED_SHORT, 0, 4);
    }
    // ---- glass, last: the cabin shows through it
    if (S.glass.length && clear) {
      body(1);
      gl.enable(gl.BLEND);
      gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
      spans(m, S.glass);
    }
    gl.disable(gl.CULL_FACE);
    gl.frontFace(gl.CCW);
    gl.disable(gl.BLEND);
    gl.depthMask(true);
    return at;
  }
  // Into the shadow map of the sun: body and wheels, coarse
  // tile: middle and scale of a picture of its own, see gl.js
  // Which step of a model: by pixels a metre, and it does not flicker at the border.
  // The near one only for one's own car on a large or fine screen, and the garage
  function near(p, own, px, small) {
    const was = p.step === undefined ? 1 : p.step,
      far = small ? 110 : 85;
    return (p.step = own && !small && px > (was === 0 ? 105 : 120) ? 0 : own || px > (was === 2 ? far * 1.15 : far) ? 1 : 2);
  }
  function shadow(p, eye, tile = [0, 0, 1]) {
    const m = p.m,
      S = m.steps[p.step === 2 || tile[2] === 1 ? 2 : 1],
      u = kit.prog('autoshade');
    f3(u.uTile, tile);
    f3(u.uScale, m.scale);
    f3(u.uShift, m.shift);
    f3(u.uX, p.r);
    f3(u.uY, p.u);
    f3(u.uZ, p.n);
    f3(u.uBase, add(p.base, eye, -1));
    gl.bindVertexArray(m.v);
    spans(m, S.body);
    spans(m, S.glass);
    if (p.b === 0) spans(m, S.wing);
    for (const w of p.wheels) {
      const k = w.r / m.tyreR;
      f3(u.uX, mul(w.side, ((w.w.x < 0 ? -1 : 1) * w.w.w) / m.tyreW));
      f3(u.uY, mul(w.n, k));
      f3(u.uZ, mul(w.fw, -k));
      f3(u.uBase, add(add(w.at, eye, -1), w.n, w.r));
      spans(m, S.tyre);
      spans(m, S.rim);
    }
  }
  // The turntable of the garage: the same pose as on the road, standing still
  function still(c, b, rel, base) {
    const m = model(b);
    if (!m) return null;
    const r = [Math.cos(rel), 0, -Math.sin(rel)],
      fw = [Math.sin(rel), 0, Math.cos(rel)],
      n = [0, 1, 0],
      back = mul(fw, -1),
      wheels = m.h.wheels.map((w) => {
        const a = w.z < 0 ? 0.32 : 0,
          at = add(add(base, r, w.x), back, w.z),
          q = [Math.sin(rel + a), 0, Math.cos(rel + a)];
        return { w, p: at, at, n, fw: q, side: cross(n, q), r: w.r, squash: 0.014, load: 1, down: true, rate: 0, turn: 0.4 + w.x * 0.3 + w.z };
      });
    return { c, m, b, f: { r: [1, 0, 0], u: n, f: [0, 0, 1] }, s: 0, x: 0, H: 0, rel, o: base, U: n, base, r, u: n, n: back, wheels, q: { heat: 0, lean: 0 }, brake: 0, air: 0, lift: 0 };
  }
  // The same, with its outline in the middle of the picture. at: how far to the right the
  // middle is, how far below the eye the ground, how far away. wide: half the width that the
  // car takes at its longest, as breadth by distance, so that it fits all the way round
  function turntable(c, b, rel, at) {
    const m = model(b);
    if (!m) return null;
    const middle = (spin) => {
      const q = still(c, b, spin, [0, at[1], at[2]]);
      let half = 0;
      for (let i = 0; i < 2; i++) {
        let lo = 9,
          hi = -9;
        for (const [z, x, y] of m.plan)
          for (const e of [-x, x]) {
            const v = add(add(add(q.base, q.r, e), q.n, z), q.u, y * 0.5);
            lo = Math.min(lo, v[0] / v[2]);
            hi = Math.max(hi, v[0] / v[2]);
          }
        half = (hi - lo) / 2;
        q.base[0] -= ((hi + lo) / 2) * at[2];
      }
      return [q.base[0], half];
    };
    if (!m.reach) for (let i = 0; i < 32; i++) m.reach = Math.max(m.reach || 0, middle((i / 32) * TURN)[1]);
    return Object.assign(still(c, b, rel, [middle(rel)[0] + at[0], at[1], at[2]]), { wide: m.reach });
  }
  // A free eye for tools/cars/drive.cjs, in metres of the own car
  function eyeOf(view, p, w, h) {
    const f = p.f,
      cy = Math.cos(p.rel),
      sy = Math.sin(p.rel),
      F = add(mul(f.f, cy), f.r, sy),
      R = add(mul(f.r, cy), f.f, -sy),
      place = (v) => add(add(add(p.o, R, v[0]), f.u, v[1] + p.H - p.lift), F, -v[2]),
      eye = place(view.at),
      fw = unit(add(place(view.to), eye, -1)),
      r = unit(cross(Math.abs(dot(fw, f.u)) > 0.98 ? F : f.u, fw)),
      u = cross(fw, r),
      k = Math.min(w / 1.4, h),
      away = -view.at[2];
    return { eye, r, u, f: fw, tx: w / 2 / (view.f * k), ty: h / 2 / (view.f * k), s: p.s + (dot(fw, f.f) < 0 ? Math.min(0, away) - 90 : Math.min(0, away) - 4), road: f, tall: 0 };
  }
  return {
    shaders,
    road,
    LIST: ['autocut', 'autofar', 'wheelcut', 'wheelfar'],
    file,
    unpack,
    link,
    model,
    ahead,
    stand,
    block,
    draw,
    shadow,
    near,
    turntable,
    eyeOf,
    mirror,
    contacts: () => table,
    motion: cars,
    wait: (loads) => assets.all([...new Set(loads.flatMap((l) => [0, 1].map((k) => file(assets.bodyOf(l, k)))))]),
  };
})();
