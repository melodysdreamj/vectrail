'use strict';
// WebGL2 renderer. Reads the race state, never writes it. When a context or a
// float target is missing, start() resolves to false and render.js draws the
// original Canvas 2D view instead.
const gl3d = (() => {
  const W3 = vtWorld,
    { START, STEP, LIFT, SEA, clamp, smooth, hex } = W3;
  const UNIT = {
    uTab: 0, uNoise: 1, uNorm: 2, uPano: 3, uShadow: 4, uEarth: 5, uRefl: 6, uHull: 7, uCliff: 7, uFac: 7,
    uShop: 8, uTex: 9, uCar: 10, uCarN: 11, uDepth: 12, uBloom: 13, uRays: 14, uFar: 14, uOld: 15,
    uPond: 5, uTrace: 15, uLens: 12, uHist: 14, uScene: 13, uWet: 13, uRimPic: 10, uShine: 15,
  };
  const ROWS = 236,
    COLS = 12;
  let gl = null,
    cvs = null,
    ok = false,
    timer = null,
    coarse = false,
    calm = false;
  const pics = assets.pics;
  let wet = null; // water, spray, tracks: gl-wet.js
  let tex = {},
    progs = {},
    meshes = {},
    worlds = {},
    targets = null,
    ubo = null,
    U = new Float32Array(384);
  let scale = 1,
    capScale = 1,
    slow = 0,
    fast = 0,
    lastT = 0,
    holdUntil = 0,
    gpuMs = 0,
    gpuRaw = 0,
    query = null,
    queryBusy = false,
    size = [0, 0],
    view = [0, 0];
  let onLost = () => {},
    onBack = () => {};

  // ---- programs ------------------------------------------------------------
  function shader(type, src) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    return s;
  }
  function kick(name, t) {
    const key = name + t;
    if (progs[key]) return progs[key];
    const [v, f] = vtShaders.source(name, t),
      p = gl.createProgram(),
      vs = shader(gl.VERTEX_SHADER, v),
      fs = shader(gl.FRAGMENT_SHADER, f);
    gl.attachShader(p, vs);
    gl.attachShader(p, fs);
    gl.linkProgram(p);
    return (progs[key] = { p, vs, fs, name, key, u: null });
  }
  function prog(name, t = T) {
    const o = kick(name, t);
    if (!o.u) {
      if (!gl.getProgramParameter(o.p, gl.LINK_STATUS) && !gl.isContextLost()) {
        const log = [gl.getShaderInfoLog(o.vs), gl.getShaderInfoLog(o.fs), gl.getProgramInfoLog(o.p)].join('\n');
        throw Error('VECTRAIL shader ' + o.key + '\n' + log);
      }
      gl.deleteShader(o.vs);
      gl.deleteShader(o.fs);
      o.u = {};
      const n = gl.getProgramParameter(o.p, gl.ACTIVE_UNIFORMS) || 0;
      gl.useProgram(o.p);
      for (let i = 0; i < n; i++) {
        const a = gl.getActiveUniform(o.p, i),
          k = a.name.replace('[0]', ''),
          l = gl.getUniformLocation(o.p, a.name);
        if (!l) continue;
        o.u[k] = l;
        if (k in UNIT) gl.uniform1i(l, UNIT[k]);
      }
      const b = gl.getUniformBlockIndex(o.p, 'Frame');
      if (b !== gl.INVALID_INDEX) gl.uniformBlockBinding(o.p, b, 0);
    }
    gl.useProgram(o.p);
    return o.u;
  }
  const f1 = (l, x) => l && gl.uniform1f(l, x),
    f4 = (l, a, b, c, d) => l && gl.uniform4f(l, a, b, c, d),
    v4 = (l, a) => l && gl.uniform4fv(l, a);

  // ---- textures ------------------------------------------------------------
  function bind(unit, t, kind = gl.TEXTURE_2D) {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(kind, t);
  }
  let finest = 0; // asked once: the question waits for all that is under way
  function setup(kind, wrapS, wrapT, mip, aniso = 0) {
    gl.texParameteri(kind, gl.TEXTURE_WRAP_S, wrapS);
    gl.texParameteri(kind, gl.TEXTURE_WRAP_T, wrapT);
    gl.texParameteri(kind, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(kind, gl.TEXTURE_MIN_FILTER, mip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
    const e = aniso && gl.getExtension('EXT_texture_filter_anisotropic');
    if (e) gl.texParameterf(kind, e.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(aniso, (finest = finest || gl.getParameter(e.MAX_TEXTURE_MAX_ANISOTROPY_EXT))));
  }
  function picture(img, { linear = false, wrapS = gl.CLAMP_TO_EDGE, wrapT = gl.CLAMP_TO_EDGE, aniso = 4 } = {}) {
    const t = gl.createTexture();
    bind(9, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, linear ? gl.RGBA8 : gl.SRGB8_ALPHA8, gl.RGBA, gl.UNSIGNED_BYTE, img || blank());
    gl.generateMipmap(gl.TEXTURE_2D);
    setup(gl.TEXTURE_2D, wrapS, wrapT, true, aniso);
    return t;
  }
  let blankTile = null;
  function blank() {
    if (blankTile) return blankTile;
    blankTile = document.createElement('canvas');
    blankTile.width = blankTile.height = 16;
    const x = blankTile.getContext('2d');
    x.fillStyle = '#232a38';
    x.fillRect(0, 0, 16, 16);
    return blankTile;
  }
  // Cut equal tiles out of a sheet so that each one repeats on its own
  function tiles(img, rects, w, h) {
    const t = gl.createTexture(),
      c = document.createElement('canvas'),
      x = c.getContext('2d');
    c.width = w;
    c.height = h;
    bind(7, t, gl.TEXTURE_2D_ARRAY);
    const levels = Math.floor(Math.log2(Math.max(w, h))) + 1;
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, levels, gl.SRGB8_ALPHA8, w, h, rects.length);
    rects.forEach(([sx, sy, sw, sh], i) => {
      if (img) x.drawImage(img, sx, sy, sw, sh, 0, 0, w, h);
      else x.drawImage(blank(), 0, 0, w, h);
      gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, i, w, h, 1, gl.RGBA, gl.UNSIGNED_BYTE, c);
    });
    gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
    setup(gl.TEXTURE_2D_ARRAY, gl.REPEAT, gl.REPEAT, true, 8);
    return t;
  }
  function noises() {
    const n = 256,
      rnd = W3.random(99),
      layer = (cells) => {
        const g = Float32Array.from({ length: cells * cells }, rnd);
        return (x, y) => {
          const u = (x / n) * cells,
            v = (y / n) * cells,
            i = Math.floor(u),
            j = Math.floor(v),
            a = u - i,
            b = v - j,
            s = a * a * (3 - 2 * a),
            t = b * b * (3 - 2 * b),
            q = (p, r) => g[(r % cells) * cells + (p % cells)];
          return (q(i, j) * (1 - s) + q(i + 1, j) * s) * (1 - t) + (q(i, j + 1) * (1 - s) + q(i + 1, j + 1) * s) * t;
        };
      };
    const field = (start, count) => {
      const l = [];
      for (let i = 0; i < count; i++) l.push([layer(start << i), 0.5 ** i]);
      const sum = l.reduce((a, b) => a + b[1], 0),
        o = new Float32Array(n * n);
      let lo = 9,
        hi = -9;
      for (let y = 0; y < n; y++)
        for (let x = 0; x < n; x++) {
          let v = 0;
          for (const [f, k] of l) v += f(x, y) * k;
          v /= sum;
          o[y * n + x] = v;
          lo = Math.min(lo, v);
          hi = Math.max(hi, v);
        }
      return o.map((v) => (v - lo) / (hi - lo));
    };
    const a = field(5, 5),
      b = field(9, 4),
      c = field(64, 2),
      d = new Uint8Array(n * n * 4),
      m = new Uint8Array(n * n * 4),
      e = field(7, 5);
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        const i = y * n + x,
          at = (p, q) => e[((q + n) % n) * n + ((p + n) % n)];
        d.set([a[i] * 255, b[i] * 255, c[i] * 255, 255], i * 4);
        const nx = (at(x - 1, y) - at(x + 1, y)) * 7,
          ny = (at(x, y - 1) - at(x, y + 1)) * 7;
        m.set([clamp(nx * 0.5 + 0.5) * 255, clamp(ny * 0.5 + 0.5) * 255, e[i] * 255, 255], i * 4);
      }
    const make = (data) => {
      const t = gl.createTexture();
      bind(9, t);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, n, n, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
      gl.generateMipmap(gl.TEXTURE_2D);
      setup(gl.TEXTURE_2D, gl.REPEAT, gl.REPEAT, true, 8);
      return t;
    };
    tex.noise = make(d);
    tex.norm = make(m);
  }

  // ---- buffers -------------------------------------------------------------
  function buffer(data, usage) {
    const b = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, data, usage || gl.STATIC_DRAW);
    return b;
  }
  function attrs(buf, list, stride, div = 0, offset = 0) {
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    let o = offset * 4;
    for (const [loc, n] of list) {
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, n, gl.FLOAT, false, stride * 4, o);
      gl.vertexAttribDivisor(loc, div);
      o += n * 4;
    }
  }
  const INST = [[4, 4], [5, 4], [6, 4]];
  function vao(fill) {
    const v = gl.createVertexArray();
    gl.bindVertexArray(v);
    fill();
    gl.bindVertexArray(null);
    return v;
  }
  function shapes() {
    // Road and ground share one (row, column) grid
    const g = [],
      ix = [];
    for (let i = 0; i <= ROWS; i++) for (let j = 0; j <= COLS; j++) g.push(i, j / COLS);
    for (let i = 0; i < ROWS; i++)
      for (let j = 0; j < COLS; j++) {
        const a = i * (COLS + 1) + j,
          b = a + COLS + 1;
        ix.push(a, a + 1, b, b, a + 1, b + 1);
      }
    meshes.grid = {
      n: ix.length,
      v: vao(() => {
        attrs(buffer(new Float32Array(g)), [[0, 2]], 2);
        const e = gl.createBuffer();
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, e);
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(ix), gl.STATIC_DRAW);
      }),
    };
    const q = buffer(new Float32Array([-0.5, -0.5, 0.5, -0.5, 0.5, 0.5, -0.5, -0.5, 0.5, 0.5, -0.5, 0.5]));
    meshes.quadBuf = q;
    meshes.quad = vao(() => attrs(q, [[0, 2]], 2));
    meshes.sea = vao(() => {
      const R = 8600;
      attrs(buffer(new Float32Array([-R, -R, R, -R, R, R, -R, -R, R, R, -R, R])), [[0, 2]], 2);
    });
    // Unit block without its floor
    const m = [];
    const face = (n, a, b, c, d) => {
      for (const p of [a, b, c, a, c, d]) m.push(...p, ...n);
    };
    const h = 0.5;
    face([0, 0, -1], [-h, -h, -h], [-h, h, -h], [h, h, -h], [h, -h, -h]);
    face([-1, 0, 0], [-h, -h, h], [-h, h, h], [-h, h, -h], [-h, -h, -h]);
    face([1, 0, 0], [h, -h, -h], [h, h, -h], [h, h, h], [h, -h, h]);
    face([0, 1, 0], [-h, h, -h], [-h, h, h], [h, h, h], [h, h, -h]);
    meshes.block = { buf: buffer(new Float32Array(m)), n: m.length / 6 };
    // Koi ribbon
    const k = [];
    const kx = 46,
      ky = 10;
    for (let i = 0; i < kx; i++)
      for (let j = 0; j < ky; j++) {
        const p = (a, b) => [a / kx - 0.5, b / ky - 0.5];
        for (const v of [p(i, j), p(i + 1, j), p(i + 1, j + 1), p(i, j), p(i + 1, j + 1), p(i, j + 1)]) k.push(...v);
      }
    meshes.koi = { n: k.length / 2, v: vao(() => attrs(buffer(new Float32Array(k)), [[0, 2]], 2)) };
    // Car body stand-in for the shadow map: low nose, cabin, wing
    const c = [];
    const bx = (x0, x1, y0, y1, z0, z1, t = 0) => {
      const P = (x, y, z) => [x * (y > y0 + 0.01 ? 1 - t : 1), y, z];
      const f = [
        [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0]],
        [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]],
        [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]],
        [[x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0]],
        [[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]],
      ];
      for (const [a, b, d, e] of f) for (const p of [a, b, d, a, d, e]) c.push(...P(...p));
    };
    bx(-1.35, 1.35, 0.12, 0.95, -0.4, 4.3, 0.06);
    bx(-1.0, 1.0, 0.9, 1.68, 0.6, 3.1, 0.3);
    bx(-1.4, 1.4, 1.28, 1.38, -0.5, 0.05);
    meshes.hull = { n: c.length / 3, v: vao(() => attrs(buffer(new Float32Array(c)), [[0, 3]], 3)) };
    // Dynamic streams
    meshes.dust = { max: 1100, data: new Float32Array(1100 * 12) };
    meshes.dust.buf = buffer(meshes.dust.data, gl.DYNAMIC_DRAW);
    meshes.dust.v = vao(() => {
      attrs(q, [[0, 2]], 2);
      attrs(meshes.dust.buf, INST, 12, 1);
    });
    meshes.ribbon = { max: 4200, data: new Float32Array(4200 * 10) };
    meshes.ribbon.buf = buffer(meshes.ribbon.data, gl.DYNAMIC_DRAW);
    meshes.ribbon.v = vao(() => attrs(meshes.ribbon.buf, [[0, 4], [1, 4], [2, 2]], 10));
    meshes.car = {};
    meshes.wing = [];
  }

  // ---- car sprite morphing -------------------------------------------------
  // Matching points in the six views, see bodies.js. In-between angles warp
  // both neighbours onto the same outline, which avoids double edges.
  const PX = 2.98 / 501,
    VIEW = 0.122,
    SEEN = 0.095;
  const NX = 48,
    NY = 26,
    X0 = -330,
    X1 = 440,
    Y0 = -318,
    Y1 = 18;
  // Thin plate spline through [x, y, four values]
  function spline(P) {
    const n = P.length,
      m = n + 3,
      U = (x, y) => {
        const r = (x * x + y * y) / 1e4;
        return r < 1e-9 ? 0 : r * Math.log(r);
      };
    const A = [];
    for (let i = 0; i < m; i++) A.push(new Float64Array(m + 4));
    for (let i = 0; i < n; i++) {
      const [x, y] = P[i];
      for (let j = 0; j < n; j++) A[i][j] = U(x - P[j][0], y - P[j][1]);
      A[i][i] += 0.06;
      A[i][n] = A[n][i] = 1;
      A[i][n + 1] = A[n + 1][i] = x / 100;
      A[i][n + 2] = A[n + 2][i] = y / 100;
      for (let c = 0; c < 4; c++) A[i][m + c] = P[i][2 + c];
    }
    for (let i = 0; i < m; i++) {
      let p = i;
      for (let r = i + 1; r < m; r++) if (Math.abs(A[r][i]) > Math.abs(A[p][i])) p = r;
      [A[i], A[p]] = [A[p], A[i]];
      for (let r = 0; r < m; r++) {
        const f = r === i ? 0 : A[r][i] / A[i][i];
        if (f) for (let c = i; c < m + 4; c++) A[r][c] -= f * A[i][c];
      }
    }
    const w = A.map((r, i) => [0, 1, 2, 3].map((c) => r[m + c] / r[i]));
    return (x, y) => {
      const o = [0, 1, 2, 3].map((c) => w[n][c] + (w[n + 1][c] * x + w[n + 2][c] * y) / 100);
      for (let i = 0; i < n; i++) {
        const g = U(x - P[i][0], y - P[i][1]);
        for (let c = 0; c < 4; c++) o[c] += w[i][c] * g;
      }
      return o;
    };
  }
  function sprite(b, k, q) {
    const key = b * 1024 + k * 32 + q,
      { marks: MARKS, axle: AXLE, foot: FOOT, hidden: HIDDEN, scale } = vtBodies[b];
    if (meshes.car[key]) return meshes.car[key];
    const t = q / 16,
      A = MARKS[k],
      B = MARKS[Math.min(5, k + 1)],
      kb = Math.min(5, k + 1);
    const P = A.map((a, i) => {
      if (!a || !B[i] || HIDDEN[k].includes(i)) return null;
      const ax = a[0] - AXLE[k],
        ay = a[1] - FOOT[k],
        bx = B[i][0] - AXLE[kb],
        by = B[i][1] - FOOT[kb],
        x = ax + (bx - ax) * t,
        y = ay + (by - ay) * t;
      return [x, y, ax - x, ay - y, bx - x, by - y];
    }).filter(Boolean);
    const bend = spline(P);
    const at = (i, j) => {
      const x = X0 + ((X1 - X0) * i) / NX,
        y = Y0 + ((Y1 - Y0) * j) / NY,
        o = bend(x, y);
      const u = (dx, dy, f) => [(x + dx + AXLE[f]) / 1536, (y + dy + FOOT[f]) / 1024];
      return [x * PX * scale, -y * PX * scale, ...u(o[0], o[1], k), ...u(o[2], o[3], kb)];
    };
    const v = [],
      ix = [];
    for (let i = 0; i <= NX; i++)
      for (let j = 0; j <= NY; j++) {
        v.push(...at(i, j));
        const a = i * (NY + 1) + j;
        if (i < NX && j < NY) ix.push(a, a + NY + 1, a + NY + 2, a, a + NY + 2, a + 1);
      }
    // All poses share one list of triangles
    if (!meshes.car.ix) {
      gl.bindVertexArray(null);
      meshes.car.ix = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, meshes.car.ix);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(ix), gl.STATIC_DRAW);
    }
    return (meshes.car[key] = {
      n: ix.length,
      v: vao(() => {
        attrs(buffer(new Float32Array(v)), [[0, 4], [1, 2]], 6);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, meshes.car.ix);
      }),
    });
  }

  // ---- per circuit data ----------------------------------------------------
  // T: world, C: course
  let T = 0,
    C = 0;
  const R4 = (list, w, h) => new Float32Array(list.flatMap(([a, b, c, d]) => [a / w, b / h, c / w, d / h]).concat(Array(48).fill(0)).slice(0, 48));
  const RECT = {
    sign: [[25, 69, 199, 704], [217, 69, 388, 704], [408, 70, 573, 704], [593, 70, 761, 704], [779, 69, 947, 704], [967, 70, 1133, 704], [1153, 70, 1322, 704], [1341, 70, 1512, 705], [13, 782, 386, 963], [397, 782, 762, 963], [773, 782, 1140, 963], [1151, 782, 1523, 963]],
    tree: [[4, 119, 395, 478], [416, 25, 743, 478], [754, 16, 1139, 478], [1154, 98, 1531, 478], [11, 733, 369, 958], [348, 551, 792, 958], [771, 710, 1148, 958], [1153, 597, 1523, 958]],
    town: [[9, 75, 502, 476], [532, 38, 1007, 475], [1031, 97, 1526, 470], [61, 533, 445, 990], [514, 601, 1020, 959], [1068, 533, 1494, 982]],
  };
  const ratio = (r) => (r[3] - r[1]) / (r[2] - r[0]);
  function world(t) {
    if (worlds[t]) return worlds[t];
    const w = W3.build(t),
      p = W3.path(t),
      o = { inst: {}, props: [] };
    o.tab = gl.createTexture();
    bind(0, o.tab);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, p.w, p.h, 0, gl.RGBA, gl.FLOAT, p.data);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]])
      gl.texParameteri(gl.TEXTURE_2D, k, v);
    for (const name in w.props) {
      const m = w.props[name],
        mb = buffer(m.data),
        ib = buffer(m.inst.data);
      o.props.push({
        name,
        far: m.far,
        terrain: m.terrain,
        wave: m.wave,
        n: m.verts,
        inst: m.inst,
        ib,
        v: vao(() => {
          attrs(mb, [[0, 3], [1, 3], [2, 2], [3, 4]], 12);
          attrs(ib, INST, 12, 1);
        }),
      });
    }
    // Card heights follow the drawn proportions
    const fix = (pk, rects, tall) => {
      for (let i = 0; i < pk.count; i++) {
        const r = rects[pk.data[i * 12 + 6]];
        if (tall) pk.data[i * 12 + 4] = pk.data[i * 12 + 5] / ratio(r);
        else pk.data[i * 12 + 5] = pk.data[i * 12 + 4] * ratio(r);
      }
    };
    if (w.trees && !w.fixed) fix(w.trees, RECT.tree, true);
    if (w.town && !w.fixed) fix(w.town, RECT.town, false);
    w.fixed = true;
    for (const k of ['signs', 'trees', 'town', 'foam', 'blocks'])
      if (w[k]) {
        const ib = buffer(w[k].data);
        o.inst[k] = {
          pack: w[k],
          ib,
          v: vao(() => {
            if (k === 'blocks') attrs(meshes.block.buf, [[0, 3], [1, 3]], 6);
            else attrs(meshes.quadBuf, [[0, 2]], 2);
            attrs(ib, INST, 12, 1);
          }),
        };
      }
    const s = W3.sweep(t),
      sb = buffer(s.data);
    o.sweep = { n: s.verts, v: vao(() => attrs(sb, [[0, 4], [1, 4]], 8)) };
    o.koi = w.koi || [];
    o.dots = w.dots || [];
    for (const k in worlds) if (+k !== t) drop(worlds[k]), delete worlds[k];
    // Pictures of this world stay on the card; those of the others go
    const wd = courses[t].world,
      far = assets.MOODS[courses[t].mood],
      X = { wrapS: gl.MIRRORED_REPEAT },
      wipe = (...list) => {
        for (const k of list)
          if (tex[k]) {
            gl.deleteTexture(tex[k]);
            delete tex[k];
          }
      };
    if (tex.far !== far) {
      wipe('pano', 'earth');
      tex.far = far;
      if (wd === 2) tex.earth = picture(pics[far], { wrapS: gl.MIRRORED_REPEAT, wrapT: gl.MIRRORED_REPEAT });
      else tex.pano = picture(pics[far], X);
    }
    if (tex.world === wd) return (worlds[t] = o);
    wipe('signs', 'trees', 'town', 'koi', 'fac', 'shop', 'cliff', 'hull');
    tex.world = wd;
    if (wd === 0) {
      tex.signs = picture(pics.signs, { aniso: 8 });
      tex.koi = picture(pics.koi);
      tex.trees = picture(pics.trees);
      tex.fac = tiles(pics.facades, [[2, 0, 382, 1024], [386, 0, 382, 1024], [770, 0, 382, 1024], [1156, 0, 380, 1024]], 512, 1024);
      tex.shop = tiles(pics.shops, [[0, 0, 1536, 498], [0, 512, 1536, 500]], 1024, 512);
    } else if (wd === 1) {
      tex.trees = picture(pics.trees);
      tex.town = picture(pics.town);
      tex.cliff = tiles(pics.cliff, [[4, 0, 760, 1024], [772, 0, 760, 1024]], 768, 1024);
    } else {
      tex.hull = tiles(pics.hull, [[2, 2, 764, 506], [770, 2, 764, 498], [2, 512, 762, 508], [772, 514, 760, 506]], 768, 512);
    }
    return (worlds[t] = o);
  }
  function drop(o) {
    gl.deleteTexture(o.tab);
    for (const p of o.props) gl.deleteVertexArray(p.v), gl.deleteBuffer(p.ib);
    for (const k in o.inst) gl.deleteVertexArray(o.inst[k].v), gl.deleteBuffer(o.inst[k].ib);
    gl.deleteVertexArray(o.sweep.v);
  }

  // ---- render targets ------------------------------------------------------
  function target(w, h, fmt, { depth = false, mip = false, samples = 0, depthTex = false } = {}) {
    const f = gl.createFramebuffer(),
      o = { f, w, h, mip };
    gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    if (samples) {
      o.rc = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, o.rc);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, fmt, w, h);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, o.rc);
    } else {
      o.t = gl.createTexture();
      bind(9, o.t);
      const lv = mip ? Math.floor(Math.log2(Math.max(w, h))) + 1 : 1;
      gl.texStorage2D(gl.TEXTURE_2D, lv, fmt, w, h);
      setup(gl.TEXTURE_2D, gl.CLAMP_TO_EDGE, gl.CLAMP_TO_EDGE, mip);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, o.t, 0);
    }
    if (depthTex) {
      o.d = gl.createTexture();
      bind(12, o.d);
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, w, h);
      for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST);
      for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, o.d, 0);
    } else if (depth) {
      o.rd = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, o.rd);
      if (samples) gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.DEPTH_COMPONENT24, w, h);
      else gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, o.rd);
    }
    o.ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    return o;
  }
  function free(o) {
    if (!o) return;
    gl.deleteFramebuffer(o.f);
    for (const k of ['t', 'd']) if (o[k]) gl.deleteTexture(o[k]);
    for (const k of ['rc', 'rd']) if (o[k]) gl.deleteRenderbuffer(o[k]);
  }
  function shadowMap() {
    const n = 2048,
      f = gl.createFramebuffer(),
      t = gl.createTexture();
    bind(4, t);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, n, n * 1.5);
    setup(gl.TEXTURE_2D, gl.CLAMP_TO_EDGE, gl.CLAMP_TO_EDGE, false);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
    gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, t, 0);
    gl.drawBuffers([gl.NONE]);
    gl.readBuffer(gl.NONE);
    return { f, t, w: n, h: n * 1.5 };
  }
  const low = () => !!opts.low;
  function inner() {
    // Internal size: capped, then scaled to hold the frame rate
    const cap = low() ? 1024 : coarse ? 1280 : 2048,
      k = Math.min(1, cap / Math.max(size[0], size[1])) * scale;
    return [Math.max(160, Math.round(size[0] * k)), Math.max(160, Math.round(size[1] * k))];
  }
  function alloc() {
    const [w, h] = inner(),
      key = [w, h, low()].join();
    if (targets && targets.key === key) return targets;
    if (targets) for (const k of Object.keys(targets)) if (targets[k]?.f && k !== 'shadow') free(targets[k]);
    const old = targets?.shadow,
      o = { key, w, h };
    const ms = low() || coarse ? 0 : Math.min(4, gl.getParameter(gl.MAX_SAMPLES));
    o.scene = target(w, h, gl.RGBA16F, { depthTex: true });
    if (ms > 1) {
      o.ms = target(w, h, gl.RGBA16F, { depth: true, samples: ms });
      if (!o.ms.ok) free(o.ms), (o.ms = null);
    }
    o.mb = target(w, h, gl.RGBA16F);
    const q = low() ? 0.34 : 0.5;
    o.refl = target(Math.round(w * q), Math.round(h * q), gl.RGBA16F, { depth: true, mip: true });
    o.ldr = target(w, h, gl.RGBA8);
    // Without several samples a dot the edges are smoothed at the drawn size, before the picture is enlarged
    if (!o.ms) o.even = target(w, h, gl.RGBA8);
    o.rays = target(Math.max(8, w >> 2), Math.max(8, h >> 2), gl.RGBA16F);
    o.rays2 = target(o.rays.w, o.rays.h, gl.RGBA16F);
    o.down = [];
    o.up = [];
    let a = w >> 1,
      b = h >> 1;
    for (let i = 0; i < 6 && Math.min(a, b) > 6; i++) {
      o['b' + i] = target(a, b, gl.R11F_G11F_B10F);
      o['c' + i] = target(a, b, gl.R11F_G11F_B10F);
      o.down.push(o['b' + i]);
      o.up.push(o['c' + i]);
      a >>= 1;
      b >>= 1;
    }
    o.shadow = old || shadowMap();
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return (targets = o);
  }
  function into(o, clear) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, o ? o.f : null);
    gl.viewport(0, 0, o ? o.w : cvs.width, o ? o.h : cvs.height);
    if (clear) {
      gl.depthMask(true);
      gl.clearColor(0, 0, 0, 1);
      gl.clear(clear);
    }
  }
  const tri = () => {
    gl.bindVertexArray(meshes.quad);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };

  // ---- set up --------------------------------------------------------------
  const LISTS = [
    ['road', 'sweep', 'ground', 'prop', 'block', 'card', 'koi', 'sky', 'water', 'car', 'dust', 'rain', 'cone', 'ribbon', 'flame', 'holo', 'perk', 'aura', 'part', 'board', 'grade', 'blur', 'spray', 'drops', 'lens', ...GLCars.LIST],
    ['road', 'sweep', 'ground', 'prop', 'isle', 'card', 'sky', 'water', 'foam', 'shadowProp', 'shadowSweep', 'shadowCar', 'car', 'dust', 'ribbon', 'flame', 'holo', 'perk', 'aura', 'part', 'board', 'grade', 'blur', 'spray', 'salt', 'drops', ...GLCars.LIST, 'autoshade'],
    ['road', 'sweep', 'prop', 'sky', 'shadowProp', 'shadowSweep', 'shadowCar', 'car', 'dust', 'ribbon', 'flame', 'holo', 'perk', 'aura', 'part', 'board', 'grade', 'blur', 'spray', 'drops', ...GLCars.LIST, 'autoshade'],
  ];
  const COMMON = [['down', 0], ['up', 0], ['rays', 0], ['fxaa', 0], ['trace', 0], ['title', 0], ['titleOut', 0], ['studio', 3], ['studioOut', 0], ['part', 3], ['rimpic', 0], ['autocut', 3], ['wheelcut', 3]];
  function resources() {
    progs = {};
    meshes = {};
    worlds = {};
    tex = {};
    targets = null;
    query = null;
    queryBusy = false;
    gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float');
    timer = gl.getExtension('EXT_disjoint_timer_query_webgl2');
    gl.getExtension('KHR_parallel_shader_compile');
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    ubo = gl.createBuffer();
    gl.bindBuffer(gl.UNIFORM_BUFFER, ubo);
    gl.bufferData(gl.UNIFORM_BUFFER, U.byteLength, gl.DYNAMIC_DRAW);
    gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, ubo);
    const probe = target(8, 8, gl.RGBA16F),
      fine = probe.ok;
    free(probe);
    const p2 = target(8, 8, gl.R11F_G11F_B10F);
    free(p2);
    if (!fine || !p2.ok) return false;
    noises();
    shapes();
    GLCars.link({ gl, prog, bind });
    wet = vtWet.link({ gl, prog, bind, f1, f4, target, free, into, setup, buffer, attrs, vao, meshes, low, calm: () => calm, coarse: () => coarse });
    tex.body = [];
    tex.title = [];
    tex.icons = picture(iconArt(), { linear: true });
    tex.board = picture(boardArt(), { aniso: 8 });
    return true;
  }
  // Sheets of a body go to the card when a car first needs them
  function bodyTex(b) {
    if (!tex.body[b]) {
      const [a, n] = assets.BODIES[b];
      if (!pics[a] || !pics[n]) return b ? bodyTex(0) : null;
      tex.body[b] = { b, car: picture(pics[a], { aniso: 4 }), norm: picture(pics[n], { linear: true, aniso: 4 }) };
    }
    return tex.body[b];
  }
  const wingOf = (c) => (c.m ? c.m.parts[4] : c.parts ? c.parts[4] : null),
    shape = (c) => bodyTex(assets.bodyOf(c.load, wingOf(c) != null));
  // White symbols of the choice gates in one strip
  const SIGNS = 10;
  function iconArt() {
    const c = document.createElement('canvas'),
      x = c.getContext('2d');
    c.width = 128 * SIGNS;
    c.height = 128;
    x.fillStyle = '#000';
    x.fillRect(0, 0, c.width, 128);
    x.fillStyle = x.strokeStyle = '#fff';
    [...PERKS.map((p) => p.id), 'clock', 'star'].forEach((id, i) => {
      x.save();
      x.translate(i * 128 + 10, 10);
      x.scale(4.5, 4.5);
      x.fill(new Path2D(ICONS[id]), 'evenodd');
      x.restore();
    });
    return c;
  }
  // The lettering of the title logo, drawn on the finish board
  function boardArt() {
    const c = document.createElement('canvas'),
      x = c.getContext('2d');
    c.width = 1536;
    c.height = 232;
    x.fillStyle = '#05070c';
    x.fillRect(0, 0, 1536, 232);
    for (const [from, dir] of [[0, 1], [1536, -1]])
      for (let i = 0; i < 9; i++)
        for (let j = 0; j < 6; j++) {
          if ((i + j) % 2) continue;
          x.fillStyle = i > 6 ? '#8a9199' : '#e9eef4';
          x.fillRect(from + dir * i * 36 - (dir < 0 ? 36 : 0), 8 + j * 36, 36, 36);
        }
    x.translate(372, 36);
    x.scale(1.36, 2.05);
    x.transform(1, 0, -0.25, 1, 18, 0);
    x.fillStyle = '#ffffff';
    const paths = titleArt.match(/ d="[^"]+/g).map((v) => new Path2D(v.slice(4)));
    x.fill(paths[0], 'evenodd');
    x.fillStyle = '#c1ff17';
    x.fill(paths[1], 'evenodd');
    return c;
  }
  async function start(canvas, handlers = {}) {
    cvs = canvas;
    onLost = handlers.lost || onLost;
    onBack = handlers.back || onBack;
    coarse = matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches;
    const mq = matchMedia('(prefers-reduced-motion: reduce)');
    calm = mq.matches;
    mq.addEventListener?.('change', (e) => (calm = e.matches));
    gl = cvs.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance', preserveDrawingBuffer: false });
    if (!gl) return false;
    if (gl.getParameter(gl.MAX_VERTEX_TEXTURE_IMAGE_UNITS) < 1 || gl.getParameter(gl.MAX_TEXTURE_SIZE) < 2048) return false;
    if (!resources()) return false;
    cvs.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      ok = false;
      onLost();
    });
    cvs.addEventListener('webglcontextrestored', () => {
      try {
        ok = resources();
        if (ok) onBack();
      } catch (e) {
        console.warn(e);
        ok = false;
      }
    });
    // Ask for every program early so that the driver can compile in parallel
    for (const [n, t] of COMMON) kick(n, t);
    for (const n of LISTS[handlers.world || 0]) kick(n, handlers.world || 0);
    ok = true;
    return true;
  }
  // The pictures of a course are in memory; world() may be called
  const ready = (t) => assets.ready(assets.place(t));
  function idle(id) {
    // One step of preparation per call while the menu is open: first the
    // programs of the chosen course, then its geometry, then the others
    if (!ok || gl.isContextLost()) return;
    const w = courses[id].world;
    for (const t of [w, (w + 1) % 3, (w + 2) % 3]) {
      for (const n of LISTS[t])
        if (!progs[n + t]) {
          kick(n, t);
          return;
        }
      if (t === w && !worlds[id] && ready(id)) {
        world(id);
        menu.n = 0;
        return;
      }
      if (t === w && wet.ahead?.(id)) return;
    }
  }
  function resize(w, h) {
    size = [w, h];
    if (!cvs) return;
    if (cvs.width !== w || cvs.height !== h) {
      cvs.width = w;
      cvs.height = h;
    }
  }
  // Drop the internal size when frames run long, raise it again carefully
  let lateAt = 0,
    settled = 0,
    failedAt = 9;
  function pace(now) {
    const d = now - lastT;
    lastT = now;
    if (gl3d.lock || d > 250 || d <= 0) return;
    const ms = gpuMs > 0 ? Math.max(gpuMs * 1.18, d > 22 ? d * 0.8 : 0) : d;
    slow = slow * 0.94 + (ms > 17.6 ? 1 : 0) * 0.06;
    fast = fast * 0.985 + (gpuMs > 0 ? gpuMs < 10.5 : d < 17.4) * 0.015;
    if (now < holdUntil || now < lateAt) {
      slow = fast = 0;
      return;
    }
    // With so much time to spare a size that once failed may be tried again
    if (gpuMs > 0 && gpuMs < 7 && fast > 0.9 && now - settled > 6000) failedAt = 9;
    if (slow > 0.62 && scale > 0.46) {
      failedAt = scale;
      scale = Math.max(0.45, scale * (gpuMs > 24 ? 0.78 : 0.88));
      slow = fast = 0;
      settled = now;
      holdUntil = now + 900;
    } else if (fast > 0.93 && scale < capScale && now - settled > (failedAt < 9 ? 14000 : 5000) && scale * 1.1 < failedAt * 0.99) {
      scale = Math.min(capScale, scale * 1.1);
      slow = fast = 0;
      settled = now;
      holdUntil = now + 1500;
    }
  }

  // ---- camera --------------------------------------------------------------
  const st = { t: -1, time: 0, z: 0, i: -1, boost: 0, fov: 0, look: 0, hit: 0, land: 0, air: 0, brake: 0, v: 0, parts: [], cars: [], wheel: [0, 0, 0, 0], side: 0, flash: 0, x: 0, pow: [0, 0, 0, 0] };
  const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k],
    dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
    cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
    unit = (a) => {
      const l = Math.hypot(...a) || 1;
      return [a[0] / l, a[1] / l, a[2] / l];
    };
  const AIR = 8.6;
  function cameraAt(t, z, x, lane, air, look, fov, w, h, extra) {
    const tall = Math.min(w / 1.4, h) / h < 0.7 ? 1 : 0,
      F = Math.min(w / 1.4, h),
      f = 0.985 - fov,
      back = 5.95 - fov * 3.2 + tall * 0.5 + air * 0.9;
    const s = z - back,
      a = W3.frame(t, s),
      b = W3.frame(t, z),
      c = W3.frame(t, z + 34),
      d = W3.frame(t, z + 15);
    const eyeH = 2.58 + tall * 1.95 + air * (AIR + 1.7),
      X = x * 0.86 + lane * b.split * 14;
    let H = eyeH + (lane > 0 ? b.split * LIFT : 0);
    const eye = add(add(a.c, a.r, X), a.u, H);
    const yaw = b.yaw + (c.yaw - b.yaw) * 0.5 + look * 0.045 + extra.yaw,
      slope = Math.atan2(d.c[1] - a.c[1], 15 + back),
      bank = (a.bank * 0.4 + c.bank * 0.25 + b.bank * 0.35) * (courses[t].world === 2 ? 0.94 : 0.8) + extra.roll;
    const pitch = slope * 0.9 - Math.atan((0.128 * h) / (f * F)) - air * 0.13 + extra.pitch;
    const cy = Math.cos(yaw),
      sy = Math.sin(yaw),
      cp = Math.cos(pitch),
      sp = Math.sin(pitch),
      fw = [sy * cp, sp, cy * cp],
      r0 = [cy, 0, -sy],
      u0 = cross(fw, r0),
      cr = Math.cos(bank),
      sr = Math.sin(bank);
    const r = add([r0[0] * cr, r0[1] * cr, r0[2] * cr], u0, -sr),
      u = add([u0[0] * cr, u0[1] * cr, u0[2] * cr], r0, sr);
    return { eye, r, u, f: fw, tx: w / 2 / (f * F), ty: h / 2 / (f * F), s, road: a, tall };
  }
  function matrix(m, o, r, u, f, tx, ty, near, far) {
    const a = (far + near) / (far - near),
      b = (-2 * far * near) / (far - near);
    for (let i = 0; i < 3; i++) {
      m[o + i * 4] = r[i] / tx;
      m[o + i * 4 + 1] = u[i] / ty;
      m[o + i * 4 + 2] = f[i] * a;
      m[o + i * 4 + 3] = f[i];
    }
    m[o + 12] = m[o + 13] = m[o + 15] = 0;
    m[o + 14] = b;
  }
  const LOOK = [
    { sun: [0, 1, 0], sunC: [0, 0, 0], up: [0.05, 0.06, 0.11], down: [0.03, 0.02, 0.05], fog: [0.026, 0.016, 0.052, 0.00235], far: 5200 },
    { az: 0.62, el: 0.72, sunC: [2.55, 2.32, 1.92], up: [0.62, 0.78, 1.02], down: [0.30, 0.44, 0.62], fog: [0.50, 0.75, 0.93, 0.00062], far: 14000 },
    { dir: [0.19, 0.125, 0.974], sunC: [4.4, 3.25, 2.1], up: [0.10, 0.17, 0.32], down: [0.09, 0.2, 0.42], fog: [0, 0, 0, 0], far: 5200 },
  ];
  // Light moods. sky: eight colours, their meaning per world is
  //   Seoul  ambient light | glow at the horizon, strength of the picture |
  //          haze above, clouds | upper sky | zenith
  //   ocean  tint of the picture, haze | zenith, sun disc | sun glow, strength |
  //          horizon | deep water | water | shallows, gain | far water
  //   orbit  direction to the planet, city lights | air | rim | day | night |
  //          star clouds | dust | lamps along the track
  const V0 = [0, 0, 0, 0];
  const MOOD = {
    night: { rain: 0.36, sky: [V0, [0.05, 0.015, 0.066, 1], [0.008, 0.022, 0.042, 1], [0.012, 0.012, 0.034, 0], [0.004, 0.006, 0.017, 0]] },
    neon: {
      rain: 0.52,
      fog: [0.01, 0.026, 0.055, 0.0026],
      sky: [[0, 0.007, 0.016, 0], [0.008, 0.045, 0.09, 0.92], [0.002, 0.03, 0.05, 0.7], [0.006, 0.016, 0.036, 0], [0.002, 0.007, 0.018, 0]],
    },
    dawn: {
      rain: 0,
      fog: [0.15, 0.07, 0.095, 0.0021],
      sky: [[0.155, 0.1, 0.125, 0], [0.13, 0.045, 0.05, 1.12], [0.02, 0.018, 0.05, 0.6], [0.018, 0.036, 0.09, 0], [0.008, 0.02, 0.06, 0]],
    },
    day: {
      sky: [[1.12, 1.12, 1.12, 0.4], [0, 0.105, 0.52, 1], [1, 0.86, 0.6, 1], [0.52, 0.77, 0.93, 0], [0, 0.048, 0.235, 0], [0, 0.105, 0.36, 0], [0, 0.5, 0.57, 1], [0.42, 0.72, 0.95, 0]],
    },
    sunset: {
      az: 0.3,
      el: 0.17,
      sunC: [3.5, 1.62, 0.7],
      up: [0.56, 0.36, 0.56],
      down: [0.4, 0.2, 0.24],
      fog: [0.74, 0.34, 0.31, 0.0007],
      sky: [[1.04, 1, 1.02, 0.3], [0.055, 0.02, 0.15, 0], [1, 0.42, 0.14, 0.95], [0.98, 0.45, 0.2, 0], [0.03, 0.022, 0.11, 0], [0.1, 0.035, 0.14, 0], [0.34, 0.17, 0.26, 0.3], [0.8, 0.34, 0.27, 0]],
    },
    morning: {
      az: -0.55,
      el: 0.4,
      sunC: [3, 2.35, 1.6],
      up: [0.6, 0.72, 0.84],
      down: [0.34, 0.42, 0.5],
      fog: [0.68, 0.76, 0.78, 0.0009],
      sky: [[1.17, 1.07, 0.96, 0.5], [0.03, 0.14, 0.42, 1], [1, 0.84, 0.58, 1.3], [0.8, 0.82, 0.78, 0], [0, 0.075, 0.2, 0], [0, 0.15, 0.3, 0], [0.08, 0.56, 0.5, 1.1], [0.64, 0.77, 0.8, 0]],
    },
    earth: {
      sky: [[-0.6118, -0.495, 0.6169, 1], [0.07, 0.32, 1, 0], [0.08, 0.3, 0.85, 0], [1.12, 1.16, 1.24, 0], [0.05, 0.085, 0.17, 0], [0.16, 0.12, 0.24, 0], [0.02, 0.05, 0.1, 0], [0.03, 0.72, 1, 0]],
    },
    giant: {
      dir: [-0.3, 0.15, 0.942],
      sunC: [4.3, 2.9, 1.8],
      up: [0.24, 0.13, 0.12],
      down: [0.36, 0.15, 0.09],
      sky: [[0.57, -0.43, 0.7, 0], [1, 0.34, 0.1, 0], [0.95, 0.38, 0.13, 0], [1.2, 1.02, 0.9, 0], [0.15, 0.06, 0.055, 0], [0.26, 0.11, 0.09, 0], [0.09, 0.03, 0.025, 0], [1, 0.36, 0.05, 0]],
    },
    halo: {
      dir: [0.36, 0.11, 0.926],
      sunC: [3.7, 3.1, 3.5],
      up: [0.17, 0.12, 0.33],
      down: [0.2, 0.12, 0.42],
      sky: [[-0.42, -0.64, 0.645, 1], [0.4, 0.16, 1, 0], [0.45, 0.2, 0.95, 0], [1.08, 0.92, 1.25, 0], [0.085, 0.05, 0.19, 0], [0.42, 0.12, 0.5, 0], [0.12, 0.04, 0.22, 0], [0.62, 0.2, 1, 0]],
    },
  };
  const looks = [];
  function look(t) {
    return (looks[t] = looks[t] || { ...LOOK[courses[t].world], ...MOOD[courses[t].mood] });
  }
  // Everything about a course that the shaders need and that never changes
  function layoutData(t) {
    const c = courses[t],
      a = new Float32Array(156),
      put = (o, v) => a.set(v, o - 136);
    const n = c.marks ? c.marks.length : 6;
    put(136, [c.len, c.iso ? c.iso[0] : 0, c.iso ? c.iso[1] : 1e6, c.len / n]);
    put(140, [c.tunnel ? c.tunnel[0] : -1, c.tunnel ? c.tunnel[1] : -1, look(t).rain || 0, 0]);
    W3.layout(t).bands.forEach((b, i) => put(148 + i * 4, b));
    for (const [i, z, x, kind] of W3plates(t)) put(180 + i * 4, [x, kind, z, 0]);
    look(t).sky.forEach((v, i) => put(244 + i * 4, v));
    return a;
  }
  // Boost pads and ramps of a lap: [cell, metres into the cell, lane, kind]
  function W3plates(t) {
    const c = courses[t],
      out = [];
    if (c.marks) c.marks.forEach((m, i) => m[1] && out.push([i, m[2], m[0], m[1]]));
    else
      for (let i = 0; i < 6; i++) {
        const x = pad(t, (i * c.len) / 6 + 70);
        if (x != null) out.push([i, 62, x, 1]);
      }
    return out;
  }
  // Azimuth that the backdrop is centred on. In orbit it follows the course
  // for 60 percent, so that the Earth and the sun never leave the picture.
  // In Seoul it keeps the bridge and the tower in the open part of the view.
  const ahead = (t, s) => (W3.frame(t, s).yaw + W3.frame(t, s + 34).yaw) / 2;
  function heading(t, s) {
    const mid = W3.path(t).mid;
    if (courses[t].world === 0) return ahead(t, s + 6) - 1.9 * (W3.pan(t, s) - 0.5);
    if (courses[t].world !== 2) return mid;
    let a = 0;
    for (let k = -2; k < 7; k++) a += W3.frame(t, s + k * 24).yaw / 9;
    return mid + (a - mid) * 0.66;
  }
  function sunDir(t, mid) {
    const l = look(t);
    if (l.sun) return l.sun;
    let d = l.dir;
    if (!d) {
      const a = mid + l.az;
      return [Math.sin(a) * Math.cos(l.el), Math.sin(l.el), Math.cos(a) * Math.cos(l.el)];
    }
    const c = Math.cos(mid),
      s = Math.sin(mid);
    return unit([d[0] * c + d[2] * s, d[1], -d[0] * s + d[2] * c]);
  }
  const light = (c) => hex(lights[c.load[3]]);

  const fxHues = (id) => {
    const n = EFFECT[id]?.need;
    if (!n) return ['#c1ff17'];
    return n.link ? [HUES[n.link[0]], HUES[n.link[1]]] : [HUES[n.set]];
  };

  // ---- effects state -------------------------------------------------------
  function particle(p) {
    if (st.parts.length >= meshes.dust.max) st.parts.shift();
    st.parts.push(p);
  }
  const rnd = Math.random,
    R = (a, b) => a + rnd() * (b - a);
  function advance(g, me, dt, cars) {
    const t = T,
      quality = low() ? 0.3 : coarse ? 0.6 : 1;
    for (const c of cars) {
      const o = st.cars[c.i] || (st.cars[c.i] = { v: c.v, view: -1, from: -1, part: 1, at: 0, air: 0, bump: 0, power: 0, trail: [], brake: 0, s: c.z });
      const own = c.i === me.i,
        d = c.z - me.z;
      const acc = dt > 0 ? (c.v - o.v) / dt : 0;
      o.brake += ((acc < -55 ? 1 : 0) - o.brake) * Math.min(1, dt * 14);
      const lane = (c.lane || 0) * W3.frame(C, c.z).split,
        X = c.x + lane * 14,
        H = c.air * AIR + (lane > 0 ? lane * LIFT : 0),
        ms = c.v / 3.6;
      // Trail samples in track space
      const tr = o.trail;
      if (tr.length && Math.abs(c.z - tr[tr.length - 1][0]) > 60) tr.length = 0;
      if (!tr.length || c.z - tr[tr.length - 1][0] > 1.1) tr.push([c.z, X, H, c.boost || c.power > 0 ? 1 : 0, c.air]);
      while (tr.length > 30) tr.shift();
      if (dt > 0 && d > -9 && d < 130 && !c.done) {
        const drift = Math.abs(c.drift) > 0.33,
          amount = (own ? 1 : d < 60 ? 0.4 : 0.16) * quality,
          many = (rate) => {
            const n = rate * dt * amount;
            return Math.floor(n) + (rnd() < n % 1 ? 1 : 0);
          };
        const wx = (k) => X + k * 1.18 + c.drift * -0.25,
          col = light(c);
        if (!c.air && c.v > 60) {
          if (drift || c.bump > 0.24) {
            const hot = c.bump > 0.24 ? 330 : t ? 130 : 46;
            const side = c.bump > 0.24 ? Math.sign(c.x) : -Math.sign(c.drift);
            for (let n = many(hot); n > 0; n--) {
              const l = R(0.16, 0.5);
              particle({ k: 1, s: c.z + R(-0.5, 0.5) + (c.bump > 0.24 ? R(0, 2.4) : 0), x: wx(side) + (c.bump > 0.24 ? side * 0.3 : R(-0.2, 0.2)), h: R(0.05, 0.4), vs: ms * R(0.62, 1.02), vx: side * R(-3, 6), vh: R(0.8, 5.6), g: 11, z0: 0.03, z1: 0.008, c: t === 2 && rnd() < 0.5 ? [0.3, 1.6, 2.6] : [3.2, 1.35, 0.32], a: 1.25, l, e: l, len: 0.03 });
            }
          }
        }
        if (c.boost || c.power > 0)
          for (let n = many(72); n > 0; n--) {
            const l = R(0.1, 0.3);
            particle({ k: 1, s: c.z - 0.6, x: X + R(-0.7, 0.7), h: H + R(0.3, 0.6), vs: ms * R(0.6, 0.85), vx: R(-2, 2), vh: R(-1, 2.4), g: 2, z0: 0.03, z1: 0.01, c: [col[0] * 2.4 + 0.2, col[1] * 2.4 + 0.2, col[2] * 2.4 + 0.2], a: 1, l, e: l, len: 0.024 });
          }
        const ring = (s, z1, l, rgb, a = 1, z0 = 1.6) => particle({ k: 2, s, x: X, h: 0.07 + H, vs: ms * 0.86, vx: 0, vh: 0, g: 0, z0, z1, c: rgb, a, l, e: l });
        if (c.power > 0.82 && o.power < 0.7 && !c.air) {
          ring(c.z + 1, 5, 0.22, [0.2, 0.9, 1.5], 0.26, 2.6);
          if (own) st.flash = 0.6;
        }
        // Pressure wave of a tuning effect or a shock gate
        if ((c.wave || 0) > (o.wave || 0)) {
          ring(c.z + 1.4, 26, 0.5, [2.4, 0.5, 0.3], 0.5, 3);
          ring(c.z + 1.4, 17, 0.4, [2.2, 1.6, 0.6], 0.36, 2);
        }
        // Every tuning effect that fires shows the colours of its traits
        if (own && c.m) {
          const list = c.m.show;
          for (const [id, at] of list) {
            if (at <= (o.shown || -9)) continue;
            const hue = fxHues(id).map((h) => hex(h, 1.5));
            ring(c.z + 1.2, 9, 0.34, hue[0], 0.42, 2.4);
            ring(c.z + 1.2, 6.4, 0.42, hue[1] || hue[0], 0.42, 1.6);
            for (let n = Math.round(34 * quality); n > 0; n--) {
              const s = rnd() < 0.5 ? -1 : 1,
                l = R(0.25, 0.6);
              particle({ k: 1, s: c.z + R(-0.6, 2.8), x: X + s * R(0.9, 1.5), h: H + R(0.1, 0.9), vs: ms * R(0.75, 1), vx: s * R(1, 6), vh: R(1, 6.5), g: 9, z0: 0.035, z1: 0.01, c: hue[n % hue.length], a: 1.3, l, e: l, len: 0.03 });
            }
          }
          if (list.length) o.shown = list[list.length - 1][1];
        }
        if (o.air > 0 && !c.air) {
          // What a touch-down throws up is in gl-wet.js
          if (own) st.land = 1;
        }
      }
      o.v = c.v;
      o.air = c.air;
      o.wave = c.wave || 0;
      o.power = c.power;
      o.bump = c.bump;
      st.wheel[c.i] = (st.wheel[c.i] + (ms * dt) / 0.36) % 6283;
    }
    if (t === 0 && dt > 0 && !low() && !W3.tunnel(C, me.z + 20)) {
      // Petals drift across the riverside
      const near = Math.max(W3.river(C, me.z + 30, 1), W3.river(C, me.z + 30, -1));
      if (near > 0.3 && rnd() < dt * 46) particle({ k: 0, s: me.z + R(25, 90), x: R(-12, 12), h: R(1, 7), vs: R(-2, 2), vx: R(-2.5, 2.5), vh: R(-1.4, -0.3), g: 0, z0: 0.1, z1: 0.1, c: [1.25, 0.42, 0.72], a: 1.6, l: 1.5, e: 1.5, tail: 0.1 });
    }
    const keep = [];
    for (const p of st.parts) {
      p.l -= dt;
      if (p.l <= 0) continue;
      p.s += p.vs * dt;
      p.x += p.vx * dt;
      p.vh -= p.g * dt;
      p.h += p.vh * dt;
      if (p.k < 2 && p.h < 0.04 && p.g > 0) {
        p.h = 0.04;
        p.vh *= -0.32;
        p.vs *= 0.94;
      }
      p.vs *= 1 - dt * (p.k === 0 ? 1.7 : 0.5);
      p.vx *= 1 - dt * 1.4;
      if (p.s > me.z - 9) keep.push(p);
    }
    st.parts = keep;
  }
  // Boost trails: plain, wide, double, rainbow, pulsing, comet
  function trail(lines, c, jets, glow, a, time) {
    const kind = c.load[5] || 0;
    for (const [x, h] of jets) {
      if (kind === 1) lines.push([x, h, glow, 0.36, a * 0.8]);
      else if (kind === 2) for (const d of [-0.22, 0.22]) lines.push([x + d, h + 0.16, glow, 0.09, a * 1.1], [x + d, h - 0.1, glow, 0.09, a * 0.9]);
      else if (kind === 3) ['#ff3b5c', '#ffd23b', '#38ff9a', '#3bb4ff'].forEach((q, i) => lines.push([x + (i - 1.5) * 0.17, h + 0.05, hex(q, 1.5), 0.1, a]));
      else if (kind === 4) lines.push([x, h, glow, 0.16 + 0.15 * Math.sin(time * 34), a * (0.8 + 0.5 * Math.sin(time * 34))]);
      else if (kind === 5) lines.push([x, h, [1.6, 1.6, 1.7], 0.1, a * 1.2], [x, h, glow, 0.42, a * 0.55], [x * 1.9, h + 0.5, glow, 0.05, a]);
      else lines.push([x, h, glow, 0.17, a]);
    }
  }
  function streams(g, me, cars) {
    const d = meshes.dust.data;
    let n = 0;
    for (const p of st.parts) {
      const k = 1 - p.l / p.e,
        z = p.z0 + (p.z1 - p.z0) * (p.k === 2 ? 1 - (1 - k) ** 3 : Math.sqrt(k)),
        a = p.k === 0 ? p.a * (1 - k) * Math.min(1, k * 7 + 0.25) : p.k === 1 ? p.a * (1 - k * k) : p.a * (1 - k) ** 1.6,
        ln = p.len || 0,
        o = n * 12;
      d[o] = p.s;
      d[o + 1] = p.x;
      d[o + 2] = p.h;
      d[o + 3] = z;
      d[o + 4] = p.c[0];
      d[o + 5] = p.c[1];
      d[o + 6] = p.c[2];
      d[o + 7] = a;
      d[o + 8] = (p.vs - (me.v / 3.6) * 0.86) * ln;
      d[o + 9] = p.vx * ln;
      d[o + 10] = p.vh * ln;
      d[o + 11] = p.k;
      n++;
    }
    meshes.dust.n = n;
    gl.bindBuffer(gl.ARRAY_BUFFER, meshes.dust.buf);
    if (n) gl.bufferSubData(gl.ARRAY_BUFFER, 0, d, 0, n * 12);
    // Light ribbons from the lamps
    const r = meshes.ribbon.data;
    let q = 0;
    const put = (s, x, h, side, c, a, w, l) => {
      r.set([s, x, h, side, c[0], c[1], c[2], a, w, l], q * 10);
      q++;
    };
    for (const c of cars) {
      const o = st.cars[c.i];
      if (!o || c.done) continue;
      const own = c.i === me.i;
      if (c.z - me.z < -8 || c.z - me.z > 260) continue;
      const lane = (c.lane || 0) * W3.frame(C, c.z).split,
        head = [c.z, c.x + lane * 14, c.air * AIR + (lane > 0 ? lane * LIFT : 0), c.boost || c.power > 0 ? 1 : 0, c.air],
        pts = o.trail.filter((p) => p[0] < c.z - 0.2).concat([head]),
        col = light(c),
        glow = [col[0] * 1.5 + 0.05, col[1] * 1.5 + 0.05, col[2] * 1.5 + 0.05],
        red = [1.7, 0.05, 0.09],
        len = 6 + c.v * (own ? 0.012 : 0.03) + (head[3] ? 9 : 0);
      const lines = [];
      const dim = (own ? [0.6, 0.14, 0.3] : [0.85, 0.35, 0.85])[T];
      if (c.v > 90) for (const k of [-1.12, 1.12]) lines.push([k, 0.88, red, 0.07, (own ? 0.4 : 0.62) * dim * Math.min(1, (c.v - 90) / 200)]);
      if (head[3] || c.air) trail(lines, c, vtBodies[assets.bodyOf(c.load, false)].flame, glow, own ? 0.5 : 0.85, g.time);
      if (c.air > 0.05) for (const k of [-1.36, 1.36]) lines.push([k, 1.42, [0.9, 0.95, 1], 0.06, 0.5]);
      for (const [dx, dh, rgb, w, a] of lines)
        for (let i = pts.length - 1; i > 0; i--) {
          const A = pts[i],
            B = pts[i - 1],
            la = (c.z - A[0]) / len,
            lb = (c.z - B[0]) / len;
          if (la > 1 || q > meshes.ribbon.max - 8) break;
          const e = (p, l, s) => put(p[0] - 0.15, p[1] + dx, p[2] + dh, s, rgb, a * Math.max(0, 1 - l) ** 1.5, w * (1 + l), l);
          e(A, la, -1);
          e(A, la, 1);
          e(B, lb, 1);
          e(A, la, -1);
          e(B, lb, 1);
          e(B, lb, -1);
        }
    }
    meshes.ribbon.n = q;
    gl.bindBuffer(gl.ARRAY_BUFFER, meshes.ribbon.buf);
    if (q) gl.bufferSubData(gl.ARRAY_BUFFER, 0, r, 0, q * 10);
  }

  // ---- draw helpers --------------------------------------------------------
  function ranges(pk, from, to) {
    const out = [],
      L = pk.len,
      find = (v) => {
        let a = 0,
          b = pk.count;
        while (a < b) {
          const m = (a + b) >> 1;
          if (pk.keys[m] < v) a = m + 1;
          else b = m;
        }
        return a;
      };
    for (let l = Math.floor((from - 20) / L); l <= Math.floor((to + 20) / L); l++) {
      const a = find(from - l * L),
        b = find(to - l * L);
      if (b > a) out.push([a, b - a, l * L]);
    }
    return out;
  }
  function instanced(o, pk, u, n, from, to) {
    gl.bindVertexArray(o.v);
    for (const [a, c, lap] of ranges(pk, from, to)) {
      f1(u.uLap, lap);
      attrs(o.ib, INST, 12, 1, a * 12);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, n, c);
    }
  }
  const blendAdd = () => {
      gl.enable(gl.BLEND);
      gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
      gl.depthMask(false);
    },
    solid = () => {
      gl.disable(gl.BLEND);
      gl.depthMask(true);
    };
  function shared() {
    bind(0, W.tab);
    bind(1, tex.noise);
    bind(2, tex.norm);
    if (tex.pano) bind(3, tex.pano);
    bind(4, targets.shadow.t);
    if (tex.earth) bind(5, tex.earth);
    bind(6, targets.refl.t);
  }
  let W = null;

  function drawProps(name, mir, s, filter) {
    const u = prog(name);
    f1(u.uMir, mir);
    if (T === 2) bind(7, tex.hull, gl.TEXTURE_2D_ARRAY);
    for (const p of W.props) {
      if (p.terrain || (filter && !filter(p))) continue;
      f1(u.uWave, p.wave ? 1 : 0);
      const far = name === 'shadowProp' ? 190 : mir < 0 ? Math.min(p.far, 460) : p.far;
      instanced(p, p.inst, u, p.n, s - (name === 'shadowProp' ? 60 : 34), s + far);
    }
  }
  function drawIsles(s) {
    const u = prog('isle');
    f1(u.uMir, 1);
    f1(u.uWave, 0);
    bind(7, tex.cliff, gl.TEXTURE_2D_ARRAY);
    for (const p of W.props) if (p.terrain) instanced(p, p.inst, u, p.n, s - 220, s + p.far);
  }
  function cards(kind, k, mir, s, back, far, face = 0) {
    const o = W.inst[k];
    if (!o) return;
    const u = prog('card');
    f1(u.uMir, mir);
    f4(u.uKind, kind, face, 0, 0);
    v4(u.uRect, rects[k]);
    bind(9, tex[k]);
    instanced(o, o.pack, u, 6, s - back, s + far);
  }
  const rects = { signs: R4(RECT.sign, 1536, 1024), trees: R4(RECT.tree, 1536, 1024), town: R4(RECT.town, 1536, 1024) };
  function drawSweep(mir) {
    const u = prog('sweep');
    f1(u.uMir, mir);
    if (T === 2) bind(7, tex.hull, gl.TEXTURE_2D_ARRAY);
    gl.bindVertexArray(W.sweep.v);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, W.sweep.n, mir < 0 ? 118 : ROWS);
  }
  function drawKoi(mir, s, time, eye) {
    if (!W.koi.length) return;
    const u = prog('koi');
    f1(u.uMir, mir);
    bind(9, tex.koi);
    blendAdd();
    gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
    gl.bindVertexArray(meshes.koi.v);
    const L = courses[C].len,
      own = Math.floor((s + 400) / L);
    for (const k of W.koi)
      for (const lap of [own - 1, own, own + 1]) {
        const from = k.from + lap * L,
          p = clamp((s - from) / (k.to - k.from)),
          at = from + (k.to - k.from) * p,
          e = p * p * (3 - 2 * p),
          d = k.d + (k.d1 - k.d) * e;
        if (at + d - s < 4 || at + d - s > 300 || at < -200) continue;
        const f = W3.frame(C, at),
          g = W3.frame(C, at + d),
          az = ahead(C, at) + k.az + (k.az1 - k.az) * e + Math.sin(time * 0.31 + k.from) * 0.025,
          h = 2.6 + d * k.el + Math.sin(time * 0.5 + k.from) * 1.2;
        f4(u.uK, f.c[0] + Math.sin(az) * d - eye[0], g.c[1] - eye[1], f.c[2] + Math.cos(az) * d - eye[2], k.size);
        f1(u.uH, h);
        f4(u.uK2, az + 0.3 * k.dir, k.from, k.dir, smooth(300, 210, at + d - s));
        gl.drawArrays(gl.TRIANGLES, 0, meshes.koi.n);
      }
  }
  function drawBoard(mir, s) {
    const L = courses[C].len,
      u = prog('board');
    f1(u.uMir, mir);
    bind(9, tex.board);
    gl.bindVertexArray(meshes.quad);
    for (const k of [Math.floor(s / L), Math.floor(s / L) + 1]) {
      const z = k * L + 0.38;
      if (z - s < -20 || z - s > 900) continue;
      f4(u.uH, z, 8.1, 17.2, 2.6);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
    }
  }
  // Pose of a car on the track, relative to the camera
  function pose(g, c, cam, time) {
    const f = W3.frame(C, c.z),
      lane = (c.lane || 0) * f.split,
      X = c.x + lane * 14,
      road = lane > 0 ? lane * LIFT : 0,
      buzz = c.v > 5 ? Math.sin(time * 41 + c.i * 2) * c.v * 0.000028 : 0,
      hover = T === 2 ? 0.05 : 0,
      kick = c.hop > 0 ? 0.9 * Math.max(0, 1 - (c.hops - c.hop) * 7) : W3.ramp(C, c.z, c.x);
    const H = c.air * AIR + road + kick,
      base = add(add(add(f.c, cam.eye, -1), f.r, X), f.u, H + buzz + hover);
    const yaw = f.yaw + c.steer * 0.075 + c.drift * 0.47,
      az = Math.atan2(base[0], base[2]);
    let rel = yaw - az;
    rel -= Math.round(rel / 6.28318) * 6.28318;
    const dir = unit(base);
    let r = unit(cross(f.u, dir)),
      n = cross(r, f.u);
    const lean = -c.steer * 0.022 - c.drift * 0.02 + (c.air ? Math.sin(time * 2.1 + c.i) * 0.05 * c.air : 0),
      cl = Math.cos(lean),
      sl = Math.sin(lean),
      u = add([f.u[0] * cl, f.u[1] * cl, f.u[2] * cl], r, sl);
    r = add([r[0] * cl, r[1] * cl, r[2] * cl], f.u, -sl);
    // Axes of the body itself, for exhaust flames
    const d = yaw - f.yaw,
      side = add([f.r[0] * Math.cos(d), f.r[1] * Math.cos(d), f.r[2] * Math.cos(d)], f.f, -Math.sin(d)),
      back = add([f.f[0] * -Math.cos(d), f.f[1] * -Math.cos(d), f.f[2] * -Math.cos(d)], f.r, -Math.sin(d));
    return { c, f, X, H, road, base, yaw, rel, r, u, n: [-n[0], -n[1], -n[2]], side, back, dist: Math.hypot(...base) };
  }
  const RIMCOL = [null, null, hex('#ffd98a'), hex('#ff2f74'), ...rims.slice(4).map((v) => hex(v))];
  // Which drawn view a car shows. Between two views it stays on one of them
  // and then fades over within 45 ms, however long the angle is held.
  function viewMix(o, a, now) {
    const k = Math.min(4, Math.floor(a)),
      f = a - k,
      was = o.view,
      goal = k + (was === k ? f > 0.58 : was === k + 1 ? f >= 0.42 : f > 0.5);
    if (goal !== was) {
      const turned = o.from === goal && o.part < 1;
      o.part = was === k || was === k + 1 ? (turned ? 1 - o.part : 0) : 1;
      o.from = was;
      o.view = goal;
    } else o.part = Math.min(1, o.part + clamp((now - o.at) / 45));
    o.at = now;
    const both = Math.min(o.from, goal) === k && Math.max(o.from, goal) === k + 1;
    return both ? (goal > k ? o.part : 1 - o.part) : goal - k;
  }
  // A car whose model is there is drawn as a model, see gl-cars.js
  const real = (p, q, eye) => (q && q.m ? Object.assign(p, { car: q, base: add(q.base, eye, -1), u: q.U, eye, dist: Math.hypot(...add(q.base, eye, -1)) }) : p);
  function drawModel(p, mir, own, mat, study) {
    const c = p.c,
      q = p.car,
      small = low(),
      col = light(c),
      d = study ? 0 : p.dist,
      rim = c.load[2] === 1 ? col : c.load[2] ? RIMCOL[c.load[2]] : [0, 0, 0],
      hot = T === 2 || c.boost || c.power > 0 || c.air;
    const at = GLCars.draw(q, {
      T: study ? 3 : T,
      mat,
      eye: p.eye,
      study,
      wet: study || T || W3.tunnel(C, q.s) ? 0 : Math.min(1, (look(C).rain || 0) * 2),
      light: col,
      hot: study ? 0.4 : hot ? (T === 1 ? 0.35 : 0.95) : 0.12,
      rim: [...rim, c.load[2] ? 1 : 0],
      away: own || study || mir < 0 ? 0 : smooth(22, 75, d),
      fine: !!study || (mir > 0 && (own || (!small && d < 14))),
      pixel: study ? 0 : (U[59] * 2) / Math.max(1, U[93]),
      small,
      seen: study || p.seen === undefined ? 1 : p.seen,
      size: study ? 999 : U[93] / (U[59] * 2) / Math.max(1, d), // pixels a metre at the car
      lod: mir < 0 ? 2 : study ? 0 : GLCars.near(q, own, U[93] / (U[59] * 2) / Math.max(1, d), small),
    }, mir);
    const part = wingOf(c);
    if (part == null || p.seen < 0.5) return;
    // A bolted wing stands with its feet on the tail
    const t = traitOf(part),
      m = wingMesh(t, assets.bodyOf(c.load, true)),
      w = q.m.h.wing,
      drop = vtBodies[assets.bodyOf(c.load, true)].wing[3],
      u = prog('part', study ? 3 : T),
      hue = hex(HUES[t]),
      s = w.half / 1.24,
      o = add(add(at.base, q.u, w.y + drop), q.n, w.z),
      pc = [1, 3, 5].map((i) => parseInt(paints[c.load[1]].slice(i, i + 2), 16) / 255);
    f4(u.uA, o[0], o[1], o[2], q.s);
    gl.uniformMatrix3fv(u.uB, false, [...q.r.map((v) => v * s), ...q.u, ...q.n]);
    gl.uniformMatrix4fv(u.uM, false, at.mat);
    f1(u.uMir, 1);
    f4(u.uPaint, pc[0], pc[1], pc[2], c.load[4] || 0);
    f4(u.uHue, hue[0], hue[1], hue[2], study ? 1.15 : c.boost || c.power > 0 ? 2.8 : 1.5);
    gl.bindVertexArray(m.v);
    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE_MINUS_SRC_ALPHA);
    gl.drawArrays(gl.TRIANGLES, m.n[0], m.n[1]);
    gl.depthMask(false);
    gl.drawArrays(gl.TRIANGLES, m.n[0] + m.n[1], m.n[2]);
    solid();
  }
  function drawCar(p, mir, own, mat, study) {
    if (p.car) return drawModel(p, mir, own, mat, study);
    const c = p.c,
      B = shape(c);
    if (!B) return;
    const { marks: MARKS, axle: AXLE, foot: FOOT, rims: RIMS, number: NUMBER, cab: CAB, scale: big } = vtBodies[B.b],
      flip = p.rel < 0 ? -1 : 1,
      a = Math.min(5, Math.abs(p.rel) / VIEW),
      k = Math.min(4, Math.floor(a));
    let q = Math.round((a - k) * 16);
    const m = sprite(B.b, k, q),
      t = q / 16,
      name = study ? 3 : T,
      u = prog('car', name),
      col = light(c),
      o = st.cars[c.i] || { brake: 0 };
    bind(10, B.car);
    bind(11, B.norm);
    gl.enable(gl.BLEND);
    // The sprite clears the motion mask below it
    gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    f4(u.uA, p.base[0], p.base[1], p.base[2], c.z);
    gl.uniformMatrix3fv(u.uB, false, [...p.r.map((v) => v * flip), ...p.u, ...p.n]);
    gl.uniformMatrix4fv(u.uM, false, mat);
    f1(u.uMir, mir);
    f1(u.uFlip, 1);
    v4(u.uNum, new Float32Array(flip < 0 && NUMBER ? [...NUMBER[k], ...NUMBER[Math.min(5, k + 1)]] : 8));
    const pc = [1, 3, 5].map((i) => parseInt(paints[c.load[1]].slice(i, i + 2), 16) / 255);
    const tint = c.load[1] || c.load[4] === 4 || c.load[4] === 5 ? 1 : 0;
    f4(u.uPaint, pc[0], pc[1], pc[2], tint);
    f1(u.uFin, c.load[4] || 0);
    const hot = T === 2 || c.boost || c.power > 0 || c.air || study;
    f4(u.uLight, col[0], col[1], col[2], study ? 0.4 : hot ? (T === 1 ? 0.35 : 0.95) : 0.12);
    f4(u.uState, study ? 0.25 : o.brake, c.boost ? 1 : 0, -(st.wheel[c.i] % 6.28318), study ? 0 : Math.min(1, c.v / 260));
    const rim = c.load[2] === 1 ? col : c.load[2] ? RIMCOL[c.load[2]] : [0, 0, 0];
    f4(u.uRim, rim[0], rim[1], rim[2], c.load[2] ? 1 : 0);
    f1(u.uMix, p.mix);
    f1(u.uAway, own || study || mir < 0 ? 0 : smooth(22, 75, p.dist));
    // Outline of the cabin: pillars, shoulders and roof
    const kb = Math.min(5, k + 1);
    if (u.uCab)
      gl.uniform2fv(
        u.uCab,
        [0, 1, 2, 3, 4].flatMap((n) => {
          const A = CAB[k][n],
            D = CAB[kb][n],
            x = A[0] - AXLE[k],
            y = A[1] - FOOT[k];
          return [(x + (D[0] - AXLE[kb] - x) * t) * PX * big, -(y + (D[1] - FOOT[kb] - y) * t) * PX * big];
        }),
      );
    const w = new Float32Array(16);
    [k, Math.min(5, k + 1)].forEach((f, i) => RIMS[f] && RIMS[f].forEach((r, j) => w.set(r, (i * 2 + j) * 4)));
    v4(u.uWheel, w);
    gl.bindVertexArray(m.v);
    gl.drawElements(gl.TRIANGLES, m.n, gl.UNSIGNED_SHORT, 0);
    if (wingOf(c) != null) drawWing(p, mir, mat, study, B.b, pc);
  }
  // A bolted wing: eight shapes, one per trait, see wings.js
  function wingMesh(t, b) {
    const key = t * 4 + b;
    if (meshes.wing[key]) return meshes.wing[key];
    const { data, n } = vtWing.build(t, ...vtBodies[b].wing.slice(3));
    return (meshes.wing[key] = { n, v: vao(() => attrs(buffer(data), [[0, 3], [1, 3], [2, 4]], 10)) });
  }
  function drawWing(p, mir, mat, study, b, pc) {
    const t = traitOf(wingOf(p.c)),
      m = wingMesh(t, b),
      [y, z, w] = vtBodies[b].wing,
      u = prog('part', study ? 3 : T),
      hue = hex(HUES[t]),
      s = w / 1.24;
    // The drawn car stands upright towards the camera; its wing follows the
    // point of the tail in the drawing
    const a = Math.min(5, Math.abs(p.rel) / VIEW),
      k = Math.min(4, Math.floor(a)),
      off = (j) => (vtBodies[b].rear[j] - vtBodies[b].axle[j]) * PX * vtBodies[b].scale,
      ox = (off(k) + (off(k + 1) - off(k)) * (a - k)) * (p.rel < 0 ? -1 : 1),
      cs = Math.cos(p.rel),
      sn = Math.sin(p.rel),
      // The pictures look down on the car at one fixed angle, whatever the
      // height of the camera. The wing leans until it is seen the same way.
      lean = clamp(SEEN - Math.asin(-dot(unit(add(p.base, p.u, y)), p.u)), -0.45, 0.45),
      lc = Math.cos(lean),
      ls = Math.sin(lean),
      near = [0, 1, 2].map((i) => p.n[i] * lc - p.u[i] * ls * mir),
      up = [0, 1, 2].map((i) => p.u[i] * lc + p.n[i] * ls * mir),
      side = [0, 1, 2].map((i) => p.r[i] * cs + near[i] * sn),
      back = [0, 1, 2].map((i) => near[i] * cs - p.r[i] * sn),
      o = add(add(add(p.base, p.r, ox), p.u, y * mir), back, z);
    f4(u.uA, o[0], o[1], o[2], p.c.z);
    gl.uniformMatrix3fv(u.uB, false, [...side.map((v) => v * s), ...up, ...back]);
    gl.uniformMatrix4fv(u.uM, false, mat);
    f1(u.uMir, mir);
    f4(u.uPaint, pc[0], pc[1], pc[2], p.c.load[4] || 0);
    f4(u.uHue, hue[0], hue[1], hue[2], study ? 1.15 : p.c.boost || p.c.power > 0 ? 2.8 : 1.5);
    if (study) gl.depthMask(true), gl.clear(gl.DEPTH_BUFFER_BIT), gl.enable(gl.DEPTH_TEST);
    gl.bindVertexArray(m.v);
    gl.depthMask(false);
    gl.drawArrays(gl.TRIANGLES, 0, m.n[0]);
    gl.depthMask(true);
    gl.drawArrays(gl.TRIANGLES, m.n[0], m.n[1]);
    gl.depthMask(false);
    gl.drawArrays(gl.TRIANGLES, m.n[0] + m.n[1], m.n[2]);
    if (study) gl.disable(gl.DEPTH_TEST);
  }
  // Shield bubble and pressure wave
  function drawAura(p, mir, mat) {
    const c = p.c;
    if (!(c.shield > 0) && !(c.wave > 0)) return;
    const u = prog('aura');
    blendAdd();
    gl.uniformMatrix4fv(u.uM, false, mat);
    f1(u.uMir, mir);
    gl.bindVertexArray(meshes.quad);
    const q = add(p.base, p.u, 0.72 * mir);
    f4(u.uA, q[0], q[1], q[2], 0);
    if (c.shield > 0) {
      f4(u.uF, 4.5, 2.9, 0, 0);
      f4(u.uKind, 0, 0, 0, 0);
      const [r, g, b] = c.shield > 1 ? [0.3, 1, 0.75] : [0.12, 0.85, 0.35];
      f4(u.uCol, r, g, b, 0.62);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
    }
    if (c.wave > 0) {
      f4(u.uF, 13, 6.5, 0, 0);
      f4(u.uKind, 1, c.wave, 0, 0);
      f4(u.uCol, 1.6, 0.42, 0.2, 0.8);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
    }
  }
  function drawFlame(p, mir, time) {
    const c = p.c;
    const power = Math.max(c.boost ? 1 : 0, Math.min(1, c.power * 1.4), c.air ? 0.75 : 0);
    if (power < 0.03) return;
    const u = prog('flame'),
      col = light(c);
    blendAdd();
    // The trait of a fitted engine colours the flame, the burst engine lengthens it
    const fl = 0.86 + 0.14 * Math.sin(time * 61 + c.i),
      e = c.m ? c.m.parts[0] : null,
      hue = e == null ? col : hex(HUES[traitOf(e)]).map((v, i) => v * 0.7 + col[i] * 0.3),
      long = e != null && traitOf(e) === 3 ? 1.35 : 1;
    f4(u.uCol, hue[0] * 1.25 + 0.04, hue[1] * 1.25 + 0.04, hue[2] * 1.25 + 0.04, power);
    gl.bindVertexArray(meshes.quad);
    if (p.car) {
      const q = p.car,
        // The same in the mirror of the road: every point and direction turned over
        turned = (v, at) => (mir < 0 ? add(v, q.U, -2 * dot(at ? add(v, q.o, -1) : v, q.U)) : v),
        A = add(turned(q.base, true), p.eye, -1),
        back = turned(q.n);
      gl.uniformMatrix3fv(u.uB, false, [...turned(q.r), ...turned(q.u), ...back]);
      f1(u.uMir, 1);
      for (const [x, h, z, w] of q.m.h.flame) {
        f4(u.uA, ...add(A, back, z - 0.2), 0);
        f4(u.uF, x, h, (2.1 + power * 1.5) * fl * long, w * 1.5);
        gl.drawArrays(gl.TRIANGLES, 0, 6);
      }
      return;
    }
    // The exhausts follow the tail of the drawn view
    const B = shape(c)?.b || 0,
      { rear, axle, flame, scale: big } = vtBodies[B],
      a = Math.min(5, Math.abs(p.rel) / VIEW),
      k = Math.min(4, Math.floor(a)),
      off = (j) => (rear[j] - axle[j]) * PX * big,
      ox = (off(k) + (off(k + 1) - off(k)) * (a - k)) * (p.rel < 0 ? -1 : 1),
      A = add(p.base, p.r, ox),
      cs = Math.cos(p.rel);
    f4(u.uA, A[0], A[1], A[2], 0);
    gl.uniformMatrix3fv(u.uB, false, [p.r[0] * cs, p.r[1] * cs, p.r[2] * cs, ...p.u, ...p.back]);
    f1(u.uMir, mir);
    for (const [x, h, w, ln] of flame) {
      f4(u.uF, x, h, (2.1 + power * 1.5) * fl * ln * long, w);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
    }
  }
  function drawDust(mir) {
    if (!meshes.dust.n) return;
    const u = prog('dust');
    blendAdd();
    f1(u.uMir, mir);
    gl.bindVertexArray(meshes.dust.v);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, meshes.dust.n);
  }
  function drawRibbons(mir) {
    if (!meshes.ribbon.n) return;
    const u = prog('ribbon');
    blendAdd();
    f1(u.uMir, mir);
    gl.bindVertexArray(meshes.ribbon.v);
    gl.drawArrays(gl.TRIANGLES, 0, meshes.ribbon.n);
  }
  function drawBlocks(mir, s, far) {
    const o = W.inst.blocks,
      u = prog('block');
    f1(u.uMir, mir);
    bind(7, tex.fac, gl.TEXTURE_2D_ARRAY);
    bind(8, tex.shop, gl.TEXTURE_2D_ARRAY);
    instanced(o, o.pack, u, meshes.block.n, s - 40, s + far);
  }
  function drawSky(mir) {
    const u = prog('sky');
    f1(u.uMir, mir);
    gl.depthFunc(gl.LEQUAL);
    gl.depthMask(false);
    tri();
    gl.depthMask(true);
  }

  // ---- one race frame ------------------------------------------------------
  const matU = new Float32Array(16);
  let lastHud = null;
  function draw(g, i, now = performance.now()) {
    if (!ok || gl.isContextLost()) return false;
    const me = g.cars[i];
    if (!me) return false;
    const fresh = st.t !== g.t;
    C = g.t;
    T = courses[C].world;
    if (fresh) for (const n of LISTS[T]) kick(n, T);
    alloc();
    W = world(C);
    pace(now);
    const time = g.time;
    let dt = time - st.time;
    if (fresh) lateAt = now + 2600;
    if (fresh || st.i !== i || dt < 0 || dt > 0.6 || Math.abs(me.z - st.z) > 90) {
      Object.assign(st, { t: g.t, i, parts: [], cars: [], boost: me.boost ? 1 : 0, look: 0, hit: 0, land: 0, flash: 0, x: me.x, v: me.v });
      dt = 0;
    }
    dt = Math.min(dt, 0.05);
    st.time = time;
    st.z = me.z;
    const ease1 = (k) => 1 - Math.exp(-dt * k);
    const push = me.boost ? 1 : me.power > 0 ? 0.6 : 0;
    st.boost += (push - st.boost) * ease1(push > st.boost ? 7 : 3.2);
    st.look += (me.drift + me.steer * 0.35 - st.look) * ease1(5);
    st.hit = Math.max(0, me.bump > 0.35 ? 1 : st.hit - dt * 3.4);
    st.land = Math.max(0, st.land - dt * 2.4);
    st.flash = Math.max(0, st.flash - dt * 2.6);
    const cars = g.cars.filter((c) => c.i === i || (!c.done && c.z - me.z > -14 && c.z - me.z < 640));
    advance(g, me, dt, cars);
    const [w, h] = [targets.w, targets.h],
      sp = clamp(me.v / 560),
      fov = calm ? 0.05 : sp * 0.13 + st.boost * 0.085 + me.air * 0.05;
    const q = calm ? 0 : st.hit * 0.9 + st.boost * 0.1 + sp * sp * 0.05,
      extra = {
        yaw: Math.sin(time * 71) * 0.004 * q,
        pitch: Math.cos(time * 83) * 0.0045 * q - (calm ? 0 : Math.sin(st.land * 6) * st.land * 0.03),
        roll: Math.sin(time * 59) * 0.004 * q - me.steer * 0.012 + (T === 1 ? Math.sin((me.airtime || 0) * 3) * me.air * 0.05 : 0),
      };
    const lane = me.lane || 0,
      // Own car first, then the nearest: four of them shade the road
      order = cars.map((c) => [c === me ? -1 : c.z < me.z - 7 ? 1e4 : Math.abs(c.z - me.z), c]).sort((a, b) => a[0] - b[0]).map((v) => v[1]),
      stood = GLCars.stand(C, order, me, dt, time, st.cars.map((o) => o.brake)),
      free = gl3d.view && GLCars.eyeOf(gl3d.view, stood[0], size[0], size[1]),
      cam = free || cameraAt(C, me.z, me.x, lane, me.air, st.look, fov, size[0], size[1], extra),
      tau0 = calm ? 0.0001 : 1 / 82,
      old = free || cameraAt(C, me.z - (me.v / 3.6) * tau0, me.x - (me.dx || 0) * tau0, lane, me.air, st.look, fov, size[0], size[1], extra);
    const L = look(C),
      mid = heading(C, T ? cam.s : me.z),
      sd = sunDir(C, mid),
      near = 0.35;
    matrix(U, 0, cam.r, cam.u, cam.f, cam.tx, cam.ty, near, L.far);
    matrix(U, 16, old.r, old.u, old.f, old.tx, old.ty, near, L.far);
    // Sun view, snapped to whole texels
    if (T > 0) {
      const half = 92,
        ctr = add(cam.eye, unit([cam.f[0], 0, cam.f[2]]), 66),
        sf = sd.map((v) => -v),
        sr = unit(cross([0, 1, 0], sf)),
        su = cross(sf, sr),
        px = (half * 2) / 2048,
        a = Math.round(dot(ctr, sr) / px) * px,
        b = Math.round(dot(ctr, su) / px) * px,
        z0 = dot(ctr, sf),
        e = cam.eye;
      const o = [a - dot(e, sr), b - dot(e, su), z0 - dot(e, sf)],
        deep = 260;
      for (let k = 0; k < 3; k++) {
        U[32 + k * 4] = sr[k] / half;
        U[33 + k * 4] = su[k] / half;
        U[34 + k * 4] = sf[k] / deep;
        U[35 + k * 4] = 0;
      }
      U[44] = -o[0] / half;
      U[45] = -o[1] / half;
      U[46] = -o[2] / deep;
      U[47] = 1;
    }
    U.set([...cam.eye, time + 40], 48);
    U.set([...cam.r, cam.tx], 52);
    U.set([...cam.u, cam.ty], 56);
    U.set([...cam.f, 0], 60);
    U.set([...sd, 1], 64);
    U.set([...L.sunC, mid], 68);
    U.set([...L.up, 0], 72);
    U.set([...L.down, 0], 76);
    U.set(L.fog, 80);
    U.set([cam.s, courses[C].len, me.v / 3.6, st.boost], 84);
    U.set([T, low() ? 1 : 0, me.air, 0], 88);
    U.set([w, h, 1 / w, 1 / h], 92);
    U.set([...cam.road.u, 0], 96);
    U.set([cam.eye[0] - old.eye[0], cam.eye[1] - old.eye[1], cam.eye[2] - old.eye[2], dt], 100);
    const poses = order.map((c, k) => real(pose(g, c, cam, time), stood[k], cam.eye));
    for (const p of poses) p.mix = viewMix(st.cars[p.c.i], Math.min(5, Math.abs(p.rel) / VIEW), now);
    for (let k = 0; k < 4; k++) {
      const p = poses[k];
      if (!p) {
        U.set([-1e6, 0, 1, 0], 104 + k * 4);
        U.set([0, 0, 0, 0], 120 + k * 4);
        continue;
      }
      const col = light(p.c),
        away = T === 0 && k ? 0.34 * smooth(22, 75, p.dist) : 0,
        hot = T === 2 ? 1 : p.c.boost || p.c.power > 0 ? 1 : Math.max(away, p.c.load[2] ? 0.16 : 0.05);
      U.set([stood[k].s, stood[k].x, p.c.air, stood[k].rel], 104 + k * 4);
      U.set([...col, hot], 120 + k * 4);
    }
    U.set(W.data || (W.data = layoutData(C)), 136);
    U.set(nextGate(g, me), 276);
    U.set([st.cars[me.i]?.brake || 0, st.flash, st.land, 0], 144);
    // A rival close behind would stand between the lens and one's own car: it fades away
    // there, with its shade on the road. Far enough to the side it may stay
    const ahead = dot(poses[0].base, cam.f);
    poses.forEach((p, k) => {
      p.seen = !p.car || !k || gl3d.view ? 1 : Math.max(smooth(ahead - 4.6, ahead - 3.2, dot(p.base, cam.f)), smooth(4.2, 5.4, Math.abs(dot(p.base, cam.r))));
      stood[k].seen = p.seen;
    });
    GLCars.block(U, 292, stood);
    // Middle of each sharp shadow picture in the map of the sun
    const tiled = T > 0 && !low() ? poses.filter((p) => p.car && p.dist < 90 && p.seen >= 0.5).slice(0, 5) : [];
    const tileAt = (k, j) => (k ? 371 + k + j * 4 : 380 + j);
    U.fill(-9, 372, 384);
    tiled.forEach((p, k) => {
      const q = add(p.base, p.u, 0.5);
      for (const j of [0, 1]) U[tileAt(k, j)] = 0.5 + 0.5 * (U[32 + j] * q[0] + U[36 + j] * q[1] + U[40 + j] * q[2] + U[44 + j]);
      p.car.tile = true;
    });
    gl.bindBuffer(gl.UNIFORM_BUFFER, ubo);
    gl.bufferSubData(gl.UNIFORM_BUFFER, 0, U);
    streams(g, me, cars);
    wet.step(g, me, cars, time + 40, dt, fresh || !dt);
    const mat = matU;
    mat.set(U.subarray(0, 16));
    const rivals = poses.slice(1).sort((a, b) => b.dist - a.dist).filter((p) => p.seen > 0.02 && dot(p.base, cam.f) > (p.car ? -3.2 : 0.6));

    startTimer();
    gl.disable(gl.CULL_FACE);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    shared();
    const s = cam.s;

    // 1. Sun shadows
    if (T > 0 && !low()) {
      into(targets.shadow, gl.DEPTH_BUFFER_BIT);
      gl.viewport(0, 0, 2048, 2048);
      solid();
      bind(4, null);
      gl.enable(gl.POLYGON_OFFSET_FILL);
      gl.polygonOffset(2.2, 3);
      prog('shadowSweep');
      gl.bindVertexArray(W.sweep.v);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, W.sweep.n, 96);
      drawProps('shadowProp', 1, s, (p) => !['foot', 'scrap'].includes(p.name));
      if (T === 1) {
        const u = prog('shadowProp');
        f1(u.uWave, 0);
        for (const p of W.props) if (p.terrain) instanced(p, p.inst, u, p.n, s - 60, s + 190);
        cards(1, 'trees', 1, s, 60, 190, 1);
      }
      for (const p of poses) {
        if (tiled.includes(p) || p.seen < 0.5) continue;
        if (p.car) {
          GLCars.shadow(p.car, cam.eye);
          continue;
        }
        const u = prog('shadowCar');
        gl.bindVertexArray(meshes.hull.v);
        f4(u.uC, p.c.z, p.X, p.H, p.yaw - p.f.yaw);
        gl.drawArrays(gl.TRIANGLES, 0, meshes.hull.n);
      }
      tiled.forEach((p, k) => {
        const n = k ? 512 : 1024;
        gl.viewport(k ? 1024 + ((k - 1) & 1) * 512 : 0, 2048 + (k ? ((k - 1) >> 1) * 512 : 0), n, n);
        GLCars.shadow(p.car, cam.eye, [U[tileAt(k, 0)] * 2 - 1, U[tileAt(k, 1)] * 2 - 1, 27]);
      });
      gl.disable(gl.POLYGON_OFFSET_FILL);
      bind(4, targets.shadow.t);
    }

    // 2. The world mirrored in the road
    if (T !== 1) {
      bind(6, null);
      into(targets.refl, gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      solid();
      if (T === 0) drawBlocks(-1, s, 460);
      drawSweep(-1);
      drawProps('prop', -1, s);
      drawBoard(-1, s);
      if (T === 0) {
        cards(0, 'signs', -1, s, 20, 460);
        gl.enable(gl.BLEND);
        gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
        cards(1, 'trees', -1, s, 10, 260);
        solid();
      }
      drawSky(-1);
      drawKoi(-1, me.z, time, cam.eye);
      drawRibbons(-1);
      for (const p of rivals) drawCar(p, -1, false, mat), drawFlame(p, -1, time);
      drawCar(poses[0], -1, true, mat);
      drawFlame(poses[0], -1, time);
      solid();
      bind(6, targets.refl.t);
      gl.generateMipmap(gl.TEXTURE_2D);
    }

    // 3. The scene itself
    const main = targets.ms || targets.scene;
    into(main, gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    solid();
    {
      const u = prog('road');
      wet.road(C);
      if (T === 2) bind(7, tex.hull, gl.TEXTURE_2D_ARRAY);
      gl.bindVertexArray(meshes.grid.v);
      const lanes = T === 1 ? [[-8, 0, -1], [0, 8, 1]] : [[-8, 8, 0]];
      for (const [a, b, side] of lanes) {
        f4(u.uX, a, b, side, 0);
        gl.drawElements(gl.TRIANGLES, meshes.grid.n, gl.UNSIGNED_SHORT, 0);
      }
    }
    drawSweep(1);
    if (T === 0) drawBlocks(1, s, 1000);
    drawProps('prop', 1, s);
    drawBoard(1, s);
    if (T === 1) drawIsles(s);
    if (T < 2) {
      const u = prog('ground');
      if (T === 1) bind(7, tex.cliff, gl.TEXTURE_2D_ARRAY);
      gl.bindVertexArray(meshes.grid.v);
      for (const side of [-1, 1]) {
        f4(u.uX, 0, 0, side, 0);
        gl.drawElements(gl.TRIANGLES, meshes.grid.n, gl.UNSIGNED_SHORT, 0);
      }
    }
    if (T === 0) cards(0, 'signs', 1, s, 20, 900);
    // Alpha edges: coverage with multisampling, blending without
    if (targets.ms) gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE);
    else {
      gl.enable(gl.BLEND);
      gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
    }
    if (T < 2) cards(1, 'trees', 1, s, T ? 200 : 20, T ? 1100 : 520);
    if (T === 1) cards(2, 'town', 1, s, 260, 1800);
    gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);
    solid();
    if (T < 2) {
      const u = prog('water');
      f1(u.uY, T ? SEA : -11);
      if (T === 1) {
        const near = W.dots
          .flatMap((d) => [Math.floor(s / courses[C].len), Math.floor(s / courses[C].len) + 1].map((l) => ({ d, z: d.s + l * courses[C].len })))
          .filter(({ z, d }) => z - s > -260 && z - s < 900)
          .sort((a, b) => Math.abs(a.z - s) - Math.abs(b.z - s))
          .slice(0, 20);
        const a = new Float32Array(80);
        near.forEach(({ d, z }, k) => {
          const f = W3.frame(C, z),
            r = [Math.cos(f.yaw), 0, -Math.sin(f.yaw)];
          a.set([f.c[0] + r[0] * d.x - cam.eye[0], f.c[2] + r[2] * d.x - cam.eye[2], d.r, d.s % 6], k * 4);
        });
        v4(u.uIsle, a);
        if (u.uN) gl.uniform1i(u.uN, near.length);
      }
      gl.bindVertexArray(meshes.sea);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
    }
    drawSky(1);
    if (T === 1) {
      blendAdd();
      const u = prog('foam'),
        o = W.inst.foam;
      instanced(o, o.pack, u, 6, s - 30, s + 700);
    }
    if (T === 0) {
      drawKoi(1, me.z, time, cam.eye);
      if (!low()) {
        blendAdd();
        const u = prog('cone'),
          p = W.props.find((v) => v.name === 'lamp');
        gl.bindVertexArray(meshes.quad);
        const o = (meshes.cone = meshes.cone || {});
        if (o.of !== p) {
          o.of = p;
          o.ib = p.ib;
          o.v = vao(() => {
            attrs(meshes.quadBuf, [[0, 2]], 2);
            attrs(p.ib, INST, 12, 1);
          });
        }
        instanced(o, p.inst, u, 6, s + 2, s + 330);
      }
    }
    drawHolo(s, me);
    drawGates(g, s);
    blendAdd();
    if (fresh) warmUp();
    drawRibbons(1);
    for (const p of rivals) {
      drawCar(p, 1, false, mat);
      if (p.seen < 0.5) continue;
      drawFlame(p, 1, time);
      drawAura(p, 1, mat);
    }
    drawCar(poses[0], 1, true, mat);
    drawFlame(poses[0], 1, time);
    drawAura(poses[0], 1, mat);
    drawDust(1);
    wet.drops(me, targets);
    if (L.rain && !W3.tunnel(C, me.z + 6)) {
      blendAdd();
      const u = prog('rain');
      f4(u.uR, low() ? L.rain * 0.67 : L.rain, 0.55, 0.7, 1);
      gl.bindVertexArray(meshes.quad);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, low() ? 500 : coarse ? 1100 : 2400);
    }
    solid();
    if (targets.ms) {
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, targets.ms.f);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, targets.scene.f);
      gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
      gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.DEPTH_BUFFER_BIT, gl.NEAREST);
      gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, [gl.COLOR_ATTACHMENT0, gl.DEPTH_ATTACHMENT]);
    }

    // 4. Image effects
    gl.disable(gl.DEPTH_TEST);
    wet.spray(me, targets, targets.scene, near, L.far);
    into(targets.mb);
    bind(9, targets.scene.t);
    bind(12, targets.scene.d);
    bind(13, targets.wet.t);
    {
      const u = prog('blur'),
        p = poses[0],
        cx = [dot(p.base, cam.r), dot(p.base, cam.u) + 0.6, dot(p.base, cam.f)];
      // Hardly any blur below 300 km/h, some at 400, strong only on boost
      const rush = smooth(290, 440, me.v),
        off = calm || low();
      f4(u.uP, off ? 0 : 0.05 + rush * 0.2 + st.boost * 0.33, near, L.far, off ? 0 : st.boost * 0.016);
      f1(u.uCap, 0.007 + rush * 0.013 + st.boost * 0.026);
      f4(u.uHeat, 0.5 + cx[0] / cx[2] / cam.tx / 2, 0.5 + cx[1] / cx[2] / cam.ty / 2 - 0.06, 0.24, calm || low() ? 0 : st.boost);
      tri();
    }
    bloom(targets.mb.t, T === 0 ? 1.0 : T === 1 ? 1.75 : 1.15, T === 0 ? 0.86 : 0.8);
    // Sun shafts
    const sv = [dot(sd, cam.r), dot(sd, cam.u), dot(sd, cam.f)],
      on = T > 0 && sv[2] > 0.05 && !low(),
      sx = 0.5 + sv[0] / sv[2] / cam.tx / 2,
      sy = 0.5 + sv[1] / sv[2] / cam.ty / 2,
      seen = on ? smooth(1.55, 0.95, Math.max(Math.abs(sx - 0.5) * 2, Math.abs(sy - 0.5) * 2)) : 0;
    if (seen > 0) {
      const u = prog('rays', 0);
      into(targets.rays2);
      bind(9, targets.scene.t);
      f4(u.uP, sx, sy, 0.1, 0);
      tri();
      into(targets.rays);
      bind(9, targets.rays2.t);
      f4(u.uP, sx, sy, 0.92, 1);
      tri();
    }
    const drip = wet.lens(me, targets, L.rain && !W3.tunnel(C, me.z) ? L.rain : 0, dt);
    into(targets.ldr);
    {
      const u = prog('grade');
      bind(9, targets.mb.t);
      bind(13, targets.up[0].t);
      bind(14, targets.rays.t);
      const S = [
        [1.22, 0.092, 0.34, 0.012],
        [0.98, 0.05, 0.14, 0.012],
        [1.04, 0.05, 0.34, 0.016],
      ][T];
      f4(u.uP, S[0], S[1], S[2], S[3]);
      f4(u.uG, calm ? 0 : 0.0012 + st.boost * 0.005, st.boost, st.flash * 0.05, seen * (T === 2 ? 0.5 : 0.3));
      f4(u.uSun, sx, sy, seen * (T === 2 ? 1 : 0.5), T === 2 ? 1 : 0);
      f4(u.uDrop, drip[0], drip[1], 0, 0);
      tri();
    }
    if (targets.even) {
      const u = prog('fxaa', 0);
      into(targets.even);
      bind(9, targets.ldr.t);
      f4(u.uP, 1 / w, 1 / h, 0, 1);
      tri();
    }
    into(null);
    {
      const u = prog('fxaa', 0);
      bind(9, (targets.even || targets.ldr).t);
      f4(u.uP, 1 / w, 1 / h, 0.22, targets.even ? 2 : 0);
      tri();
    }
    stopTimer();
    lastHud = { mat: mat.slice(), poses, w: size[0], h: size[1] };
    return true;
  }
  // First use of a program can stall the driver. Draw nothing visible with
  // the effects that appear later in the race while the lights are still red.
  function warmUp() {
    for (const name of ['flame', 'ribbon', 'dust', 'holo', 'perk', 'aura', 'koi', 'cone', 'foam']) {
      if (!LISTS[T].includes(name)) continue;
      prog(name);
      const v = { ribbon: meshes.ribbon.v, dust: meshes.dust.v, koi: meshes.koi.v, cone: meshes.cone?.v, foam: W.inst.foam?.v }[name] || meshes.quad;
      gl.bindVertexArray(v);
      gl.enable(gl.SCISSOR_TEST);
      gl.scissor(0, 0, 0, 0);
      if (name === 'dust' || name === 'cone' || name === 'foam') gl.drawArraysInstanced(gl.TRIANGLES, 0, 3, 1);
      else gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.disable(gl.SCISSOR_TEST);
    }
  }
  function drawHolo(s, me) {
    // A floating marker makes the next boost pads readable from afar
    const L = courses[C].len,
      u = prog('holo'),
      cell = W.data[3];
    blendAdd();
    gl.bindVertexArray(meshes.quad);
    for (const lap of [Math.floor(s / L), Math.floor(s / L) + 1])
      for (const [i, from, x, kind] of W.plates || (W.plates = W3plates(C))) {
        const z = lap * L + i * cell + from + 25,
          d = z - s;
        if (d < 9 || d > 330 || kind > 1) continue;
        f4(u.uH, z, x, 3.0, smooth(330, 210, d) * smooth(9, 30, d) * (T === 1 ? 0.75 : 0.62));
        gl.drawArrays(gl.TRIANGLES, 0, 6);
      }
    // Arrows for both lanes of the fork
    const [first, per] = courses[C].iso || [];
    if (T === 1)
      for (let k = Math.floor((s - first) / per); k <= Math.floor((s - first + 440) / per); k++)
        for (const [dz, x, h] of [[196, -4.2, 3.6], [196, 4.2, 3.6]]) {
          const z = first + k * per + dz,
            d = z - s;
          if (d < 12 || d > 300) continue;
          f4(u.uH, z, x, h, 0.8 * smooth(300, 200, d) * smooth(12, 30, d));
          gl.drawArrays(gl.TRIANGLES, 0, 6);
        }
  }
  // Lanes of the nearest gate ahead, for the road shader. A checkpoint run
  // marks its next post the same way.
  const gateData = new Float32Array(16);
  function nextGate(g, me) {
    gateData.fill(0);
    const q = g.gates && g.gates.find((v) => v.z > me.z - 1),
      post = g.ev && g.ev.kind === 'check' && !me.done ? g.ev.next * (courses[C].len / POSTS) : 1e9;
    if (q && q.z < post) {
      gateData.set([q.z, q.set.length, 0, 1]);
      q.set.forEach((id, i) => gateData.set(hex(PERKS[id].hue), 4 + i * 4));
    } else if (post < 1e9) {
      gateData.set([post, 2, 0, 1]);
      for (const i of [0, 1]) gateData.set([0.35, 0.75, 0.02], 4 + i * 4);
    }
    return gateData;
  }
  function drawGates(g, s) {
    const signs = [];
    for (const q of g.gates || []) {
      if (q.z - s < 7 || q.z - s > 340) continue;
      q.set.forEach((id, i) => signs.push([q.z, laneX(q.set.length, i), q.set.length === 2 ? 4.4 : 3.6, hex(PERKS[id].hue), id]));
    }
    if (g.ev && g.ev.kind === 'check' && !g.cars[0].done) {
      const z = g.ev.next * (courses[C].len / POSTS);
      if (z - s > 7 && z - s < 420) for (const x of [-6, 6]) signs.push([z, x, 3, [0.4, 0.9, 0.03], 8]);
    }
    if (!signs.length) return;
    const u = prog('perk');
    blendAdd();
    bind(9, tex.icons);
    gl.bindVertexArray(meshes.quad);
    const lane = g.cars[0].lane || 0;
    for (const [z, x, size, c, icon] of signs) {
      const d = z - s,
        a = smooth(340, 230, d) * smooth(7, 18, d);
      f4(u.uH, z, x, 2.5 + (lane > 0 ? LIFT * W3.frame(C, z).split : 0), size);
      f4(u.uCol, c[0], c[1], c[2], a * (T === 1 ? 1.25 : 0.95));
      f4(u.uKind, icon, SIGNS, 0, 0);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
    }
  }
  function bloom(src, cut, spread) {
    const d = targets.down,
      up = targets.up,
      a = prog('down', 0);
    let t = src,
      w = targets.w,
      h = targets.h;
    d.forEach((o, i) => {
      into(o);
      bind(9, t);
      f4(a.uP, 1 / w, 1 / h, i ? 0 : cut, 0);
      tri();
      t = o.t;
      w = o.w;
      h = o.h;
    });
    const b = prog('up', 0);
    gl.enable(gl.BLEND);
    for (let i = d.length - 1; i >= 0; i--) {
      const o = up[i];
      into(o);
      gl.blendFunc(gl.ONE, gl.ZERO);
      bind(9, d[i].t);
      f4(b.uP, 1 / d[i].w, 1 / d[i].h, 1, 0);
      tri();
      if (i < d.length - 1) {
        gl.blendFunc(gl.ONE, gl.ONE);
        bind(9, up[i + 1].t);
        f4(b.uP, 1 / up[i + 1].w, 1 / up[i + 1].h, spread, 0);
        tri();
      }
    }
    gl.disable(gl.BLEND);
  }
  function startTimer() {
    if (!timer) return;
    if (query && queryBusy) {
      if (gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE)) {
        if (!gl.getParameter(timer.GPU_DISJOINT_EXT)) {
          const ms = gl.getQueryParameter(query, gl.QUERY_RESULT) / 1e6;
          gpuRaw = ms;
          // A picture in which the driver still builds programs takes seconds and
          // says nothing about the next one: it moves the mean only a little
          gpuMs = gpuMs ? gpuMs * 0.9 + Math.min(ms, gpuMs * 1.6 + 4) * 0.1 : Math.min(ms, 12);
        }
        queryBusy = false;
      }
    }
    if (!queryBusy) {
      query = query || gl.createQuery();
      gl.beginQuery(timer.TIME_ELAPSED_EXT, query);
      queryBusy = 'open';
    }
  }
  function stopTimer() {
    if (queryBusy === 'open') {
      gl.endQuery(timer.TIME_ELAPSED_EXT);
      queryBusy = true;
    }
  }
  // Screen position of a rival's name, for the overlay
  function labels(g, i) {
    if (!lastHud) return [];
    const m = lastHud.mat,
      out = [];
    for (const p of lastHud.poses) {
      if (p.c.i === i || (!p.c.human && p.c.who == null)) continue;
      const q = add(p.base, p.u, 2.25),
        w = m[3] * q[0] + m[7] * q[1] + m[11] * q[2];
      if (w < 9 || w > 95) continue;
      const x = (m[0] * q[0] + m[4] * q[1] + m[8] * q[2]) / w,
        y = (m[1] * q[0] + m[5] * q[1] + m[9] * q[2]) / w;
      if (Math.abs(x) < 1 && Math.abs(y) < 1) out.push({ c: p.c, x: x * 0.5 + 0.5, y: 0.5 - y * 0.5 });
    }
    return out;
  }

  // ---- title screen --------------------------------------------------------
  const menu = { id: -1, old: -1, k: 1, px: 0, py: 0, tx: 0, ty: 0, n: 0 };
  addEventListener('pointermove', (e) => {
    menu.tx = (e.clientX / innerWidth) * 2 - 1;
    menu.ty = (e.clientY / innerHeight) * 2 - 1;
  });
  function titlePic(i) {
    if (!pics['title' + i]) return tex.title.find((v) => v) || (tex.dark = tex.dark || picture(blank()));
    return tex.title[i] || (tex.title[i] = picture(pics['title' + i], { aniso: 2 }));
  }
  let lastTitle = 0;
  function title(id, now) {
    if (!ok || gl.isContextLost()) return false;
    const dt = Math.min(0.1, (now - lastTitle) / 1000);
    lastTitle = now;
    if (menu.id !== id) {
      menu.old = menu.id < 0 ? id : menu.id;
      menu.k = menu.id < 0 || calm ? 1 : 0;
      menu.id = id;
    }
    menu.k = Math.min(1, menu.k + dt * 1.25);
    // The cars get ready one small step at a time, a race then finds them there
    // (first the course, or both wait for each other)
    if (++menu.n > 20 && menu.n % 8 === 0 && (Object.keys(worlds).length || menu.n > 300)) GLCars.ahead();
    menu.px += (menu.tx - menu.px) * Math.min(1, dt * 3);
    menu.py += (menu.ty - menu.py) * Math.min(1, dt * 3);
    alloc();
    const { w, h } = targets,
      time = calm ? 20 : now / 1000,
      wide = w / h,
      tall = wide <= 1.1;
    U.set([0, 0, 0, time % 4000], 48);
    U.set([w, h, 1 / w, 1 / h], 92);
    gl.bindBuffer(gl.UNIFORM_BUFFER, ubo);
    gl.bufferSubData(gl.UNIFORM_BUFFER, 0, U);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.depthMask(false);
    bind(1, tex.noise);
    bind(2, tex.norm);
    into(targets.mb);
    const u = prog('title', 0),
      A = 1672 / 941;
    const here = titlePic(id),
      before = titlePic(menu.old);
    bind(9, here);
    bind(15, before);
    f4(u.uP, time, menu.k, menu.old, id);
    // Cover the window; portrait keeps the car in the upper 62 percent
    let sx = 1,
      sy = 1,
      ox = 0,
      oy = 0;
    if (tall) {
      const part = 0.64;
      sy = 1 / part;
      sx = (wide / part / A) * 1;
      ox = 0.69 - sx / 2;
      oy = -0.02;
    } else if (wide > A) {
      sy = A / wide;
      oy = (1 - sy) * 0.62;
    } else {
      sx = wide / A;
      ox = (1 - sx) * 0.86;
    }
    f4(u.uV, sx, sy, ox, oy);
    f4(u.uW, calm ? 0 : menu.px, calm ? 0 : menu.py, 0, 0);
    tri();
    bloom(targets.mb.t, 0.62, 0.8);
    into(null);
    const v = prog('titleOut', 0);
    bind(9, targets.mb.t);
    bind(13, targets.up[0].t);
    f4(v.uP, tall ? 1 : 0, time, id === 1 ? 0.07 : 0.24, 0);
    tri();
    return true;
  }

  // ---- garage --------------------------------------------------------------
  // As many pixels as the screen shows, in the shape the page asked for
  function fitPicture(out) {
    const [a, b] = (out.shape = out.shape || [out.width, out.height]),
      box = out.getBoundingClientRect();
    if (box.width < 40 || box.height < 40) return;
    const k = Math.max(box.width / a, box.height / b) * Math.min(2, devicePixelRatio || 1),
      w = Math.round(Math.min(1600, a * k) / 4) * 4,
      h = Math.round((w * b) / a);
    if (Math.abs(out.width - w) > 4) {
      out.width = w;
      out.height = h;
    }
  }
  function garage(out, load, now, parts = null) {
    if (!ok || gl.isContextLost()) return false;
    fitPicture(out);
    const w = out.width,
      h = out.height,
      big = !!out.closest('.reveal'),
      time = now / 1000;
    if (!targets) alloc();
    // Edges: several samples per pixel, small pictures at double size as well
    const fine = w * h < 6e5 ? 2 : 1,
      W2 = w * fine,
      H2 = h * fine;
    if (!meshes.room || meshes.room[0].w !== W2 || meshes.room[0].h !== H2) {
      (meshes.room || []).forEach(free);
      const samples = Math.min(4, gl.getParameter(gl.MAX_SAMPLES));
      let ms = samples > 1 ? target(W2, H2, gl.RGBA16F, { depth: true, samples }) : null;
      if (ms && !ms.ok) free(ms), (ms = null);
      meshes.room = [target(W2, H2, gl.RGBA16F, { depth: !ms }), target(W2 >> 2, H2 >> 2, gl.RGBA16F), target(W2 >> 4, H2 >> 4, gl.RGBA16F), ms];
    }
    const [room, soft, far, ms] = meshes.room;
    const c = { i: 0, load, parts, z: 0, x: 0, v: 0, steer: 0, drift: 0, air: 0, boost: 0, power: 0 },
      col = hex(lights[load[3]]);
    const rel = calm ? 0.44 : Math.sin(time * 0.55) * 0.6,
      eye = [0, 0, 0],
      dist = 5.4,
      asp = w / h,
      // A whole screen leaves room for words on the left and below
      full = big && asp > 1.2,
      f = full ? 3.35 : asp < 1.3 ? 3.5 : 4.1,
      low = full ? -0.6 : -0.86;
    const m = new Float32Array(16);
    matrix(m, 0, [1, 0, 0], [0, 1, 0], [0, 0, 1], asp / f, 1 / f, 0.1, 50);
    const p = { c, base: [0, low, dist], rel, r: [1, 0, 0], u: [0, 1, 0], n: [0, 0, -1], yaw: 0 };
    p.mix = viewMix((meshes.show = meshes.show || { view: -1, from: -1, part: 1, at: now }), Math.min(5, Math.abs(rel) / VIEW), now);
    // Keep the turning car centred
    p.base[0] = -rel * 0.42 + (full ? 0.5 : 0);
    // A model turns all the way round, slower where it looks best, seen from
    // a little above; up moves the picture so that the car stays in the middle
    const spin = calm ? 0.6 : time * 0.36 + 0.42 * Math.sin(time * 0.72 - 1.1),
      away = 8.7,
      down = -1.75,
      right = full ? 0.95 : 0,
      q = GLCars.turntable(c, assets.bodyOf(load, wingOf(c) != null), spin, [right, down, away]),
      zoom = Math.min(((f * away) / dist) * 0.72, q ? (0.9 * asp) / (q.wide + right / away) : 9),
      up = (1.1 / away) * zoom + (full ? 0.06 : 0);
    if (q) {
      Object.assign(p, { car: q, eye: [0, 0, 0], base: q.base, dist: away });
      matrix(m, 0, [1, 0, 0], [0, 1, 0], [0, 0, 1], asp / zoom, 1 / zoom, 0.1, 50);
      m[9] += up;
      GLCars.block(U, 292, [q]);
      for (let k = 0; k < 4; k++) U.set(k ? [-1e6, 0, 1, 0] : [away, q.base[0], 0, spin], 104 + k * 4);
    }
    U.set([0, 0, 0, time % 4000], 48);
    U.set([W2, H2, 1 / W2, 1 / H2], 92);
    gl.bindBuffer(gl.UNIFORM_BUFFER, ubo);
    gl.bufferSubData(gl.UNIFORM_BUFFER, 0, U);
    bind(1, tex.noise);
    bind(2, tex.norm);
    into(ms || room, gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    const line = q ? (down * zoom) / (away + 6) + up : (low * f) / dist + 0.032 * f;
    let u = prog('studio', 3);
    const floor = (pass) => {
      u = prog('studio', 3);
      f4(u.uP, asp, line - 0.02, pass, 0);
      f4(u.uE, zoom, down, q ? 1 : 0, up);
      gl.uniform3f(u.uGlow, col[0], col[1], col[2]);
      tri();
    };
    floor(0);
    drawCar(p, -1, true, m, true);
    gl.disable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
    floor(1);
    if (q) gl.clear(gl.DEPTH_BUFFER_BIT);
    drawCar(p, 1, true, m, true);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.depthMask(true);
    if (ms) {
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, ms.f);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, room.f);
      gl.blitFramebuffer(0, 0, W2, H2, 0, 0, W2, H2, gl.COLOR_BUFFER_BIT, gl.NEAREST);
      gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, [gl.COLOR_ATTACHMENT0, gl.DEPTH_ATTACHMENT]);
    }
    let v = prog('down', 0);
    into(soft);
    bind(9, room.t);
    f4(v.uP, 2 / W2, 2 / H2, 0.95, 0);
    tri();
    into(far);
    bind(9, soft.t);
    f4(v.uP, 2 / soft.w, 2 / soft.h, 0, 0);
    tri();
    // Draw into the corner of the main canvas, then copy it to the panel
    if (cvs.width < w || cvs.height < h) resize(Math.max(cvs.width, w), Math.max(cvs.height, h));
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, cvs.height - h, w, h);
    v = prog('studioOut', 0);
    bind(9, room.t);
    bind(13, soft.t);
    bind(14, far.t);
    f4(v.uP, (0.25 * (fine - 1)) / w, (0.25 * (fine - 1)) / h, 0, 0);
    tri();
    const x = out.getContext('2d');
    x.drawImage(cvs, 0, 0, w, h, 0, 0, w, h);
    return true;
  }

  return {
    start,
    stop: () => (ok = false),
    draw,
    title,
    garage,
    resize,
    idle,
    ready,
    labels,
    lock: false,
    view: null, // a free eye for tools/cars/drive.cjs
    get on() {
      return ok;
    },
    setScale(v) {
      scale = v;
    },
    info: () => ({ inner: targets && [targets.w, targets.h], canvas: size, scale: +scale.toFixed(3), gpuMs: +gpuMs.toFixed(2), gpuRaw, msaa: !!targets?.ms, parts: st.parts.length, programs: Object.keys(progs).length }),
    lose: () => gl.getExtension('WEBGL_lose_context'),
  };
})();
