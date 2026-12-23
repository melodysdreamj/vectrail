'use strict';
// Opens the real game hidden, puts the cars where you want them and saves what
// the player would see: single pictures, or strips of consecutive pictures.
//
//   node tools/cars/drive.cjs <out> <scene> [<scene> ...] [options]
//
// <out> is the beginning of the file names (folder and prefix). A scene is a
// name of the list below, or a name with changes, or only values:
//   neon   neon:v=520,boost=1   t=0,z=455,x=1.5,v=313,steer=.8,drift=.8
// Values
//   t course 0..11   z metres along the lap   x metres to the right
//   v km/h at the picture   a change of v in km/h per second (-170 = full brake)
//   steer -1..1   drift -1..1   dx metres a second sideways   boost 0 or 1   lane -1 or 1
//   hop 0..1 how far a jump from a ramp is   (over the sea of course 1, 6, 7, 8 the jump comes from z)
//   brake 1 brake lamps on (a does it by itself)   time seconds of the race
//   car rig.paint.rim.lamp.finish.trail, for example car=3.1.2.0.4.0   wing 0..7 bolted wing
//   rivals r=dz/x/v/drift/car;dz/x/v ... , r=none for an empty road   shield 1   wave 0..1
//   keys left+drift+boost+brake: real driving with these keys, starting from the values above
//   mood night neon dawn day sunset morning earth giant halo (light and weather; rain falls on
//   night and neon). A course keeps its first mood for the whole run.
//   garage / title / title1: the garage turntable (car=, wing=) and the title pictures
// Options
//   --size pc | phone | 1440x810      phone is 390x844 with touch, two dots per pixel
//   --low             lowest quality, as chosen in the menu
//   --scale 1         internal size, 1 = full (phones: 0.7 is usual)
//   --strip 8         that many consecutive pictures in one file, 60 a second
//   --every 2         only every second of them     --cols 4   how many side by side
//   --cam chase | rear | side | left | front | three | top | wheel | wheelfl | tyre | low | far, or
//   --cam "x,y,z>x,y,z>focal"   eye and target in metres of the car: x right, y up, z back
//   --crop 0.5,0.6,0.4,0.4      part of the picture: middle x y, width height, from 0 to 1
//   --zoom 2          the part enlarged
//   --profile 200     computing time of every function in microseconds a picture
//   --against dir     compares the time of a picture with another version of ui, both in
//                     one page and in turns (--turns 60); ratio 1.1 means 10 % slower
//   --film a.mp4      a film instead of pictures, 30 a second (--fps, --rate megabits); every scene is a cut.
//                     In a scene: len=2.4 seconds, cam=side or "x,y,z>x,y,z>f" without commas: 9;1;0>0;.6;0>2,
//                     and values that change on the way: drift=0~-.8 or x=1~4~2 (evenly spread, soft)
//   --warm 90         pictures driven before the first one is kept (springs, spray, trails)
//   --hud             with the instruments of the game (single pictures only)
//   --lang en         language of the words
//   --dark            no lens and film effects: --post 0
//   --cost 240        no picture: mean time of the graphics card and of the script
//   --real 6          no staging: a race of that many seconds, driven by a simple driver
//   --ui dir          another copy of the game
//   --eval "js"       run in the page before the first scene
const path = require('node:path'),
  http = require('node:http'),
  fs = require('node:fs');
const { chromium } = require((() => {
  const near = path.join(path.dirname(process.execPath), 'node_modules', 'playwright');
  return fs.existsSync(near) ? near : 'playwright';
})());
const argv = process.argv.slice(2),
  VALUED = 'size lang scale strip every cols cam crop zoom warm cost real ui eval post dpr quality against turns profile film fps rate'.split(' ');
const given = {},
  rest = [];
for (let i = 0; i < argv.length; i++) {
  if (!argv[i].startsWith('--')) rest.push(argv[i]);
  else {
    const k = argv[i].slice(2);
    given[k] = VALUED.includes(k) ? argv[++i] : true;
  }
}
const root = path.join(__dirname, '..', '..'),
  dir = path.resolve(given.ui || path.join(root, 'ui')),
  prefix = rest.shift() || 'drive-',
  reel = [];
const SCENES = {
  neon: 't=0,z=455,x=1.5,v=313,drift=.8,steer=.8,r=22/3.6/320;34/-1.2/318;62/2.2/330',
  boost: 't=0,z=1290,x=-1.5,v=520,boost=1,r=14/4/480;45/-4/470;95/1/470',
  straight: 't=0,z=2840,x=0,v=360,r=9/4.6/355;30/-3.6/350;130/3/340',
  four: 't=0,z=2840,x=-1.6,v=330,r=8/1.9/330;13/-3.5/330;19/3.4/330',
  brake: 't=0,z=2840,x=0,v=240,a=-170,r=20/3.4/300;60/-3/300',
  start: 't=0,z=0,x=-2.8,v=0,time=-1.4,r=0/2.8/0;7/-2.8/0;7/2.8/0',
  slow: 't=0,z=2700,x=0,v=40,r=none',
  alley: 't=4,z=700,x=1,v=300,r=12/-3/300',
  mile: 't=5,z=300,x=0,v=420,r=16/3/410;40/-3/410',
  dawn: 't=3,z=500,x=0,v=360,r=13/3.4/350;40/-3/350',
  kerb: 't=1,z=330,x=6.6,v=300,r=16/-2.4/300',
  day: 't=1,z=1540,x=0,v=330,r=11/3.6/330;24/-3/330;50/1/330',
  island: 't=1,z=330,x=-2,v=350,drift=-.7,steer=-.7,r=16/2.4/340;40/-2/340',
  jump: 't=1,z=712,x=2.2,v=342,r=26/-3.4/340;40/4/340',
  land: 't=1,z=822,x=2.2,v=342,r=14/-3.4/340',
  upper: 't=1,z=1000,x=4,v=430,lane=1,r=14/5/420',
  sunset: 't=6,z=1300,x=0,v=360,r=12/3.4/350',
  orbit: 't=2,z=1700,x=0,v=330,r=10/4/330;36/-3.5/330',
  bank: 't=2,z=440,x=-2,v=330,r=12/2.4/330;34/4/310',
  bank2: 't=2,z=1130,x=2,v=430,drift=-.8,steer=-.8,r=16/-3/420',
  giant: 't=9,z=700,x=0,v=360,r=12/3/360',
  ramp: 't=10,z=436,x=0,v=300,r=none',
  hop: 't=10,z=470,x=0,v=300,hop=.45,r=none',
};
const parse = (text) => {
  const [name, more] = text.includes(':') ? [text.slice(0, text.indexOf(':')), text.slice(text.indexOf(':') + 1)] : [text, ''],
    out = { name };
  if (/^(garage|title)\d*$/.test(name)) out.menu = name;
  const read = (s) => {
    for (const kv of s.split(',')) {
      const [k, v] = kv.split('=');
      if (!k) continue;
      out[k] = ['r', 'car', 'mood', 'keys', 'name', 'cam'].includes(k) ? v : v.includes('~') ? v.split('~').map(Number) : +v;
    }
  };
  if (SCENES[name]) read(SCENES[name]);
  else if (!out.menu && text.includes('=')) {
    out.name = 'scene';
    read(text);
    return out;
  } else if (!out.menu) throw Error('No scene called ' + name + '. There are: ' + Object.keys(SCENES).join(' '));
  read(more);
  return out;
};
// Eye and target in metres of the car: x right, y up, z back; opening of the lens
const CAMS = {
  rear: '0,1.15,8.2>0,.62,0>2.1',
  low: '.6,.35,6.4>0,.5,0>1.9',
  side: '9.5,1.1,0>0,.62,0>2.5',
  left: '-9.5,1.1,0>0,.62,0>2.5',
  front: '1.6,1.2,-9>0,.6,0>2.2',
  three: '4.6,1.9,7>0,.5,.2>1.9',
  top: '.1,11,2>0,0,0>2.4',
  wheel: '3.6,.75,4.1>1.2,.42,1.8>3.4',
  wheelfl: '-3.6,.75,.6>-1.2,.42,-1.8>3.4',
  tyre: '1.2,.55,5.6>1.12,.42,1.9>5',
  far: '3,3.4,24>0,.6,0>3',
};
const camera = (v) => {
  if (!v || v === 'chase') return null;
  const [a, b, f] = (CAMS[v] || v).split('>');
  if (!f) throw Error('Unknown camera ' + v + '. There are: chase ' + Object.keys(CAMS).join(' '));
  return { at: a.split(',').map(Number), to: b.split(',').map(Number), f: +f };
};
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml' };
const srv = http.createServer((q, r) => {
  // --against: the other version answers below /old/, both stand in one page
  let name = decodeURIComponent(q.url.split('?')[0]),
    home = dir;
  if (name === '/both') return r.writeHead(200, { 'content-type': 'text/html' }), r.end('<style>*{margin:0;border:0}iframe{display:block;width:100vw;height:50vh}</style><iframe src="/"></iframe><iframe src="/old/"></iframe>');
  if (given.against && name.startsWith('/old/')) (home = path.resolve(given.against)), (name = name.slice(4));
  const f = path.join(home, name.replace(/\/$/, '/index.html'));
  fs.readFile(f, (e, b) => {
    r.writeHead(e ? 404 : 200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' });
    r.end(e ? '' : b);
  });
});

// ---- in the page -----------------------------------------------------------
function inPage() {
  const PI = Math.PI,
    num = (v, d = 0) => (v == null || Number.isNaN(v) ? d : v);
  window.vtDrive = {
    async set(s) {
      if (stage === 'race') home();
      track = s.t || 0;
      if (s.mood) courses[track].mood = s.mood;
      const look = (t) => t && t.split('.').map(Number),
        rivals = !s.r || s.r === 'none' ? [] : s.r.split(';').map((v) => v.split('/'));
      const g = race(track, [look(s.car) || opts.load]);
      g.cars.forEach((c, i) => {
        const r = rivals[i - 1];
        if (r && r[4]) c.load = look(r[4]);
        if (i && !r) c.done = 1e-3;
      });
      await assets.all(assets.forCourse(track, g.cars.map((c) => ({ load: c.load, m: s.wing != null && !c.i ? { parts: [null, null, null, null, 32 + s.wing] } : null }))));
      if (typeof GLCars !== 'undefined' && GLCars.wait) await GLCars.wait(g.cars.map((c) => c.load));
      if (s.wing != null) g.cars[0].parts = [null, null, null, null, 32 + s.wing];
      enter(g);
      paused = true;
      hidePanel();
      this.g = g;
      this.s = s;
      this.rivals = rivals;
      this.keys = (s.keys || '').split('+').reduce((n, k) => n | ({ left: 1, right: 2, drift: 4, boost: 8, brake: 16 }[k] || 0), 0);
      if (this.keys) this.put(0);
    },
    // Everything as it is `q` seconds after the picture that was asked for
    put(q) {
      const { g, rivals } = this,
        s = { ...this.s };
      // Values with several stops: softly from one to the next
      for (const k in s) if (Array.isArray(s[k])) {
        const v = s[k],
          at = Math.max(0, Math.min(v.length - 1.0001, (1 + q / num(s.len, 2)) * (v.length - 1))),
          i = Math.floor(at),
          f = at - i;
        s[k] = v[i] + (v[i + 1] - v[i]) * f * f * (3 - 2 * f);
      }
      g.time = num(s.time, 14.2) + q;
      g.cars.forEach((c, i) => {
        const r = i ? rivals[i - 1] : null;
        if (i && !r) return;
        const v0 = i ? num(+r[2], s.v) : num(s.v),
          // Away from the line all of them together, each as fast as it is given
          a = i ? (s.a > 0 ? (s.a * v0) / num(s.v, 1) : 0) : num(s.a),
          cut = Math.max(-v0, a * q), // never backwards
          go = a > 0 ? Math.max(q, -v0 / a) : q; // standing until it moves off
        c.v = Math.max(0, v0 + (a && q < 0 ? a * q : cut));
        c.z = num(s.z) + (i ? +r[0] : 0) + ((v0 + c.v) / 2 / 3.6) * go;
        c.dx = i ? 0 : num(s.dx);
        c.x = (i ? +r[1] : num(s.x)) + c.dx * q;
        c.drift = i ? num(+r[3]) : num(s.drift);
        c.steer = i ? c.drift : num(s.steer);
        c.boost = i ? 0 : num(s.boost);
        c.power = 0;
        c.shield = i ? 0 : num(s.shield);
        c.wave = i ? 0 : num(s.wave);
        c.energy = 70;
        if (!i && num(s.brake)) c.v += q < 0 ? -q * 170 : 0;
        const w = courses[g.t].world,
          gap = w === 1 && island(c.z, g.t) < 178;
        c.air = gap ? Math.sin((PI * island(c.z, g.t)) / 178) : 0;
        c.airtime = c.air ? 1 : 0;
        if (!i && s.hop != null) {
          c.hops = 0.95;
          const k = s.hop + q / 0.95;
          c.hop = k > 0 && k < 1 ? (1 - k) * 0.95 : 0;
          c.air = c.hop > 0 ? Math.max(0.001, 0.36 * Math.sin(PI * k)) : 0;
        }
        c.lane = w === 1 && fork(c.z, g.t) > 0.02 ? (i ? (c.x < 0 ? -1 : 1) : num(s.lane, c.x < 0 ? -1 : 1)) : 0;
      });
    },
    shot(q, crop, zoom) {
      if (this.keys) step(this.g, this.g.cars.map((c, i) => decode(i ? 0 : this.keys)), 1 / 60);
      else this.put(q);
      const t0 = performance.now();
      gl3d.draw(this.g, 0, (this.clock = (this.clock || 1000) + 1000 / 60));
      this.ms = performance.now() - t0;
      if (!crop) return null;
      const v = document.querySelector('#gl'),
        w = Math.round(v.width * crop[2]),
        h = Math.round(v.height * crop[3]),
        c = document.createElement('canvas');
      c.width = Math.round(w * zoom);
      c.height = Math.round(h * zoom);
      const x = c.getContext('2d');
      x.imageSmoothingQuality = 'high';
      x.drawImage(v, v.width * crop[0] - w / 2, v.height * crop[1] - h / 2, w, h, 0, 0, c.width, c.height);
      return c;
    },
    // One cut of a film: pictures go to an encoder of the browser
    async reel({ warm, fps, rate, last }) {
      const len = num(this.s.len, 2),
        n = Math.round(len * fps),
        v = document.querySelector('#gl'),
        W = v.width & ~1,
        H = v.height & ~1;
      if (!this.film) {
        const film = (this.film = { chunks: [], config: null, n: 0, bad: '' }),
          set = { codec: 'avc1.640032', width: W, height: H, bitrate: rate * 1e6, framerate: fps, latencyMode: 'quality', avc: { format: 'avc' } };
        if (!(await VideoEncoder.isConfigSupported(set)).supported) throw Error('no encoder for H.264 here');
        film.enc = new VideoEncoder({
          output: (c, m) => {
            const b = new Uint8Array(c.byteLength);
            c.copyTo(b);
            let t = '';
            for (let i = 0; i < b.length; i += 32768) t += String.fromCharCode(...b.subarray(i, i + 32768));
            film.chunks.push({ t: c.timestamp, key: c.type === 'key', data: btoa(t) });
            if (m.decoderConfig && !film.config) film.config = btoa(String.fromCharCode(...new Uint8Array(m.decoderConfig.description)));
          },
          error: (e) => (film.bad = e.message),
        });
        film.enc.configure(set);
      }
      const film = this.film,
        by = 60 / fps;
      for (let k = 0; k < warm; k++) this.shot(-len - (warm - k) / 60);
      for (let k = 0; k < n; k++) {
        for (let j = 0; j < by; j++) this.shot(-len + (k * by + j) / 60);
        const f = new VideoFrame(v, { timestamp: Math.round((film.n / fps) * 1e6), visibleRect: { x: 0, y: 0, width: W, height: H } });
        film.enc.encode(f, { keyFrame: k === 0 || k % (fps * 2) === 0 });
        f.close();
        film.n++;
        while (film.enc.encodeQueueSize > 3) await new Promise((y) => setTimeout(y, 2));
        if (k % 6 === 5) await new Promise((y) => setTimeout(y, 0));
      }
      if (last) await film.enc.flush();
      if (film.bad) throw Error(film.bad);
      const chunks = film.chunks;
      film.chunks = [];
      return { width: W, height: H, config: film.config, chunks };
    },
    async run({ warm, strip, every, cols, crop, zoom }) {
      const n = warm + (strip - 1) * every,
        got = [];
      for (let k = 0; k <= n; k++) {
        const keep = k >= warm && (k - warm) % every === 0;
        // Consecutive pictures end at the moment that was asked for
        const c = this.shot((k - n) / 60, keep && crop, zoom);
        if (keep) got.push(c);
        if (k % 12 === 11) await new Promise((y) => requestAnimationFrame(y));
      }
      if (got.length === 1) return got[0].toDataURL('image/png');
      const w = got[0].width,
        h = got[0].height,
        all = document.createElement('canvas');
      all.width = Math.min(cols, got.length) * (w + 4) - 4;
      all.height = Math.ceil(got.length / cols) * (h + 4) - 4;
      const x = all.getContext('2d');
      got.forEach((c, i) => x.drawImage(c, (i % cols) * (w + 4), Math.floor(i / cols) * (h + 4)));
      return all.toDataURL('image/png');
    },
    // Time of whole pictures, each waited for until the graphics chip has finished it. The variants
    // take turns every few pictures, so that other work on the computer hits all of them alike.
    // now: as it is, cars: without the cars themselves. More with --eval 'vtVariants = { name: [[object, "method", (old) => new]] }'
    // The same by the clock of the graphics chip: [milliseconds on the chip, of computing]
    async chip(n) {
      const gl = document.querySelector('#gl').getContext('webgl2'),
        G = WebGL2RenderingContext.prototype,
        X = gl.getExtension('EXT_disjoint_timer_query_webgl2'),
        px = new Uint8Array(4),
        qs = [],
        cpu = [];
      // The game's own clock rests meanwhile, only one can run
      gl.beginQuery = gl.endQuery = () => {};
      gl.getQueryParameter = () => false;
      this.at = (this.at || 0) + 1;
      for (let k = 0; k < n; k++) {
        const q = gl.createQuery(),
          t0 = performance.now();
        G.beginQuery.call(gl, X.TIME_ELAPSED_EXT, q);
        this.shot(((this.at * n + k) % 90) / 60);
        G.endQuery.call(gl, X.TIME_ELAPSED_EXT);
        cpu.push(performance.now() - t0);
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
        qs.push(q);
      }
      while (!G.getQueryParameter.call(gl, qs[n - 1], gl.QUERY_RESULT_AVAILABLE)) await new Promise((y) => setTimeout(y, 1));
      const ms = qs.map((q) => G.getQueryParameter.call(gl, q, gl.QUERY_RESULT) / 1e6),
        mid = (v) => v.slice(3).sort((a, b) => a - b)[(n - 3) >> 1];
      qs.forEach((q) => gl.deleteQuery(q));
      return [mid(ms), mid(cpu)];
    },
    // So many pictures in a row, each waited for: milliseconds of every one but the first three
    turn(n) {
      const gl = document.querySelector('#gl').getContext('webgl2'),
        px = new Uint8Array(4),
        out = [];
      this.at = (this.at || 0) + 1;
      for (let k = 0; k < n; k++) {
        const t0 = performance.now();
        this.shot(((this.at * n + k) % 90) / 60);
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
        if (k > 2) out.push(performance.now() - t0);
      }
      return out.sort((a, b) => a - b)[out.length >> 1];
    },
    async cost(frames) {
      const gl = document.querySelector('#gl').getContext('webgl2'),
        px = new Uint8Array(4),
        has = typeof GLCars !== 'undefined' && GLCars.draw,
        none = (p, env) => ({ mat: env.mat, base: p.base.map((v, i) => v - env.eye[i]), eye: [0, 0, 0] }),
        off = { now: [], ...(has && { cars: [[GLCars, 'draw', () => none], [GLCars, 'shadow', () => () => {}]] }), ...window.vtVariants },
        got = {};
      for (const k in off) got[k] = [];
      for (let k = 0; k < 40; k++) this.shot((k - 40 - frames) / 60);
      for (let k = 0; k < frames; ) {
        for (const name in off) {
          const was = [];
          for (const [o, m, make] of off[name]) was.push([o, m, o[m]]), (o[m] = make(o[m]));
          for (let j = 0; j < 7; j++, k++) {
            const t0 = performance.now();
            this.shot((k - frames) / 60);
            gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
            // The first pictures after a change still carry the other variant
            if (j > 1) got[name].push([performance.now() - t0, this.ms]);
          }
          for (const [o, m, f] of was) o[m] = f;
        }
        await new Promise((y) => setTimeout(y, 0));
      }
      const out = {};
      for (const k in got) {
        const a = got[k].map((v) => v[0]).sort((p, q) => p - q),
          c = got[k].map((v) => v[1]).sort((p, q) => p - q);
        out[k] = { low: +a[Math.floor(a.length * 0.1)].toFixed(2), mid: +a[a.length >> 1].toFixed(2), cpu: +c[c.length >> 1].toFixed(2) };
      }
      return { ...out, canvas: gl3d.info().canvas };
    },  };
}

srv.listen(0, '127.0.0.1', async () => {
  let b;
  const errs = [];
  try {
    if (!given.ui) for (const l of await require('./ship.cjs').ship()) console.log('packed', l);
    const size = given.size || 'pc',
      phone = size === 'phone',
      [W, H] = phone ? [390, 844] : size === 'pc' ? [1440, 810] : size.split('x').map(Number);
    const args = ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'];
    for (const channel of ['msedge', 'chrome']) {
      try {
        b = await chromium.launch({ channel, headless: true, args });
        break;
      } catch (e) {
        console.log(channel, 'cannot be opened:', e.message.split('\n')[0]);
      }
    }
    const c = await b.newContext({ viewport: { width: W, height: H }, hasTouch: phone, isMobile: phone, deviceScaleFactor: +(given.dpr || (phone ? 2 : 1)) }),
      p = await c.newPage();
    p.on('pageerror', (e) => errs.push(e.message));
    p.on('console', (m) => (m.type() === 'error' || m.type() === 'warning') && !/favicon|404|GPU stall/.test(m.text()) && errs.push(m.text()));
    if (given.against) {
      // Old and new in one page, in turns of nine pictures: only neighbours are compared
      if (given.low) await p.addInitScript(() => localStorage.setItem('vectrail_v1', '{"low":true}'));
      await p.setViewportSize({ width: W, height: H * 2 });
      await p.goto('http://127.0.0.1:' + srv.address().port + '/both');
      const two = p.frames().filter((f) => f !== p.mainFrame());
      for (const f of two) {
        await f.waitForFunction(() => readyArt, null, { timeout: 60000 });
        await f.evaluate(inPage);
        await f.evaluate((scale) => ((gl3d.lock = true), gl3d.setScale(scale)), +(given.scale || (phone ? 0.75 : 1)));
      }
      if (given.eval) await two[0].evaluate(given.eval);
      for (const text of rest) {
        const s = parse(text);
        for (const f of two) await f.evaluate((v) => vtDrive.set(v), s);
        for (const name of ['', ...(await two[0].evaluate(() => Object.keys(window.vtVariants || {})))]) {
          await two[0].evaluate((k) => {
            for (const [o, m, f] of (window.vtWas || []).reverse()) o[m] = f;
            window.vtWas = [];
            for (const [o, m, make] of (window.vtVariants || {})[k] || []) vtWas.push([o, m, o[m]]), (o[m] = make(o[m]));
          }, name);
          const r = await p.evaluate(async (turns) => {
          const [now, old] = [...document.querySelectorAll('iframe')].map((f) => f.contentWindow.eval('vtDrive')),
            a = [],
            b = [],
            c = [[], []];
          for (const v of [now, old]) for (let i = 0; i < 6; i++) v.turn(12);
          for (let i = 0; i < turns; i++) {
            const x = i % 2 ? await now.chip(9) : null,
              y = await old.chip(9),
              z = x || (await now.chip(9));
            a.push(z[0]);
            b.push(y[0]);
            c[0].push(z[1]);
            c[1].push(y[1]);
            await new Promise((y) => setTimeout(y, 0));
          }
          const mid = (v, k = 0.5) => v.slice().sort((x, y) => x - y)[Math.floor(v.length * k)],
            ratio = a.map((v, i) => v / b[i]);
          return { now: mid(a), old: mid(b), low: [mid(a, 0.15), mid(b, 0.15)], ratio: mid(ratio), from: mid(ratio, 0.3), to: mid(ratio, 0.7), cpu: c.map((v) => mid(v)) };
          }, +(given.turns || 60));
          for (const k in r) r[k] = Array.isArray(r[k]) ? r[k].map((v) => +v.toFixed(2)) : +r[k].toFixed(k === 'now' || k === 'old' ? 2 : 3);
          console.log(s.name, name, JSON.stringify(r));
        }
      }
      return;
    }
    if (given.low || given.lang) await p.addInitScript((o) => localStorage.setItem('vectrail_v1', JSON.stringify(o)), { low: !!given.low, lang: given.lang || '' });
    await p.goto('http://127.0.0.1:' + srv.address().port + '/');
    await p.waitForFunction(() => readyArt, null, { timeout: 60000 });
    if (!(await p.evaluate(() => gl3d.on))) throw Error('The game runs without WebGL here. ' + errs.join(' | '));
    await p.evaluate(inPage);
    if (given.eval) console.log('eval:', await p.evaluate(given.eval));
    if (given.real) {
      const r = await p.evaluate(async (sec) => {
        track = 0;
        launch();
        await new Promise((y) => setTimeout(y, 1500));
        active.time = -0.05;
        const steer = setInterval(() => {
          const c = active.cars[0],
            w = turn(track, c.z + 18),
            want = Math.max(-5, Math.min(5, -w * 4));
          keys = (c.x < want - 0.7 ? 2 : c.x > want + 0.7 ? 1 : 0) | (Math.abs(w) > 0.3 ? 4 : 0) | (c.energy > 45 || c.boost ? 8 : 0);
        }, 30);
        const d = [];
        let last = performance.now(),
          on = true;
        const loop = (n) => {
          d.push(n - last);
          last = n;
          if (on) requestAnimationFrame(loop);
        };
        requestAnimationFrame(loop);
        await new Promise((y) => setTimeout(y, sec * 1000));
        on = false;
        clearInterval(steer);
        keys = 0;
        d.sort((a, z) => a - z);
        return { frames: d.length, p50: d[d.length >> 1], p95: d[Math.floor(d.length * 0.95)], max: d[d.length - 1], v: Math.round(active.cars[0].v), ...gl3d.info() };
      }, +given.real);
      console.log(JSON.stringify(r));
      await p.screenshot({ path: prefix + 'real.png' });
    }
    await p.evaluate(([scale, view, post]) => {
      gl3d.lock = true;
      gl3d.setScale(scale);
      gl3d.view = view;
      if (post != null) gl3d.post = post;
    }, [+(given.scale || (phone ? 0.75 : 1)), camera(given.cam), given.dark ? 0 : given.post == null ? null : +given.post]);
    const crop = (given.crop || '.5,.5,1,1').split(',').map(Number);
    if (crop.length !== 4 || crop.some((v) => !(v >= 0 && v <= 1))) throw Error('--crop wants four numbers from 0 to 1: middle x, middle y, width, height');
    for (const text of rest) {
      const s = parse(text),
        tag = [s.name, given.cam && /^\w+$/.test(given.cam) ? given.cam : ''].filter(Boolean).join('-'),
        file = `${prefix}${tag}.png`;
      if (s.menu) {
        await p.evaluate((v) => {
          if (stage !== 'home') home();
          const n = +v.menu.replace(/\D/g, '') || 0;
          if (v.menu.startsWith('title')) {
            track = n;
            home();
            return;
          }
          const look = (v.car || '0.0.0.0.0.0').split('.').map(Number),
            b = own().b;
          b.rig = look[0];
          look.slice(1).forEach((q, i) => (b.look[i] = q));
          b.parts[4] = v.wing == null ? null : 32 + v.wing;
          garage();
        }, s);
        await p.waitForTimeout(2600);
        await p.screenshot({ path: file });
        console.log('saved', file);
        continue;
      }
      await p.evaluate((v) => vtDrive.set(v), s);
      if (given.film) {
        await p.evaluate((c) => (gl3d.view = c), camera(s.cam && s.cam.replace(/;/g, ',')));
        const fps = +(given.fps || 30),
          last = text === rest[rest.length - 1],
          cut = await p.evaluate((o) => vtDrive.reel(o), { warm: +(given.warm || 60), fps, rate: +(given.rate || 14), last });
        reel.push(...cut.chunks.map((c) => ({ t: c.t, key: c.key, data: Buffer.from(c.data, 'base64') })));
        console.log('cut', s.name, reel.length);
        if (last) {
          fs.writeFileSync(given.film, require('./mp4.cjs')({ ...cut, fps, config: Buffer.from(cut.config, 'base64'), chunks: reel }));
          console.log('saved', given.film, (fs.statSync(given.film).size / 1e6).toFixed(1) + ' MB', (reel.length / fps).toFixed(1) + ' s', reel.every((c, i) => !i || c.t > reel[i - 1].t) ? '' : 'NOT IN ORDER');
        }
        continue;
      }
      if (given.profile) {
        // Where the computing time goes: microseconds a picture for every function, itself only
        const q = await p.context().newCDPSession(p),
          n = +given.profile;
        await p.evaluate(() => vtDrive.turn(60));
        await q.send('Profiler.enable');
        await q.send('Profiler.setSamplingInterval', { interval: 100 });
        await q.send('Profiler.start');
        await p.evaluate((n) => vtDrive.turn(n), n);
        const { profile: f } = await q.send('Profiler.stop'),
          own = {},
          of = Object.fromEntries(f.nodes.map((v) => [v.id, v]));
        f.samples.forEach((id, i) => {
          const c = of[id].callFrame,
            k = (c.functionName || '(nameless)') + ' ' + c.url.replace(/.*\//, '') + ':' + (c.lineNumber + 1);
          own[k] = (own[k] || 0) + f.timeDeltas[i];
        });
        for (const [k, v] of Object.entries(own).sort((a, b) => b[1] - a[1]).slice(0, 45)) console.log(String(Math.round(v / n)).padStart(6), k);
        continue;
      }
      if (given.cost) {
        console.log(s.name, JSON.stringify(await p.evaluate((n) => vtDrive.cost(n), +given.cost)));
        continue;
      }
      const url = await p.evaluate((o) => vtDrive.run(o), { warm: +(given.warm || 90), strip: +(given.strip || 1), every: +(given.every || 1), cols: +(given.cols || 4), crop, zoom: +(given.zoom || 1) });
      if (given.hud) {
        await p.evaluate(() => {
          lastHUD = -1e9;
          hud(active, active.cars[0], performance.now(), false);
          return new Promise((y) => requestAnimationFrame(() => (vtDrive.shot(0), y())));
        });
        await p.screenshot({ path: file });
      } else fs.writeFileSync(file, Buffer.from(url.split(',')[1], 'base64'));
      console.log('saved', file);
    }
  } catch (e) {
    console.log('ERROR', e.message.slice(0, 3000));
    process.exitCode = 1;
  } finally {
    await b?.close();
    srv.close();
    const own = [...new Set(errs)];
    for (const e of own.slice(0, 6)) console.log('PAGE', e.slice(0, 2500));
    console.log('page errors:', own.length);
  }
});
