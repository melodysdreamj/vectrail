'use strict';
const $ = (id) => document.getElementById(id),
  put = (id, html) => ($(id).innerHTML = html),
  esc = (s) =>
    String(s ?? '').replace(
      /[&<>'"]/g,
      (v) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' })[v],
    );
let opts = {
  sound: true,
  music: true,
  low: false,
  lang: '',
  load: [0, 0, 0, 0],
  track: 0,
  results: [[], [], []],
};
try {
  Object.assign(opts, JSON.parse(localStorage.getItem('vectrail_v1') || '{}'));
} catch {}
function save() {
  try {
    localStorage.setItem('vectrail_v1', JSON.stringify(opts));
  } catch {}
}
let locale = 'ko',
  manual = !!opts.lang,
  track = opts.track,
  active = null,
  idx = 0,
  stage = 'home',
  panel = '',
  paused = false,
  keys = 0,
  touchKeys = {};
let inLeaf = false,
  guest = '',
  net = null,
  host = false,
  session = 0,
  rid = '',
  seats = [],
  ready = false,
  link = '',
  saved = false,
  returnPanel = '',
  lastId = 0,
  netTime = 0,
  seatTime = 0,
  seenHost = false;
let pid = [...crypto.getRandomValues(new Uint8Array(8))]
  .map((n) => n.toString(16).padStart(2, '0'))
  .join('');
const icons = {
  board: 'M6 4h12v4c0 5-3 7-6 7s-6-2-6-7z M6 6H2q0 6 5 6M18 6h4q0 6-5 6 M12 15v5 M7 21h10',
  help: 'M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0 M9 9a3 3 0 1 1 5 2l-2 2v1 M12 17h.01',
  lang: 'M2 12a10 10 0 1 0 20 0a10 10 0 1 0-20 0M2 12h20M12 2Q4 12 12 22Q20 12 12 2',
  full: 'M3 9V3h6M15 3h6v6M21 15v6h-6M9 21H3v-6',
  sound: 'M3 9h4l5-4v14l-5-4H3z M16 8q4 4 0 8M19 5q7 7 0 14',
  mute: 'M3 9h4l5-4v14l-5-4H3z M16 9l6 6M22 9l-6 6',
  garage: 'M3 17v-5l2-2 2-5h10l2 5 2 2v5H3zM5 10h14M6 14h2M16 14h2M5 17v2M19 17v2',
  online: 'M4 21v-2a6 6 0 0 1 12 0v2M6 7a4 4 0 1 0 8 0a4 4 0 1 0-8 0 M17 4q6 3 0 6M18 14q4 1 4 6',
  play: 'M1 5l6 7-6 7M9 5l6 7-6 7M17 5l6 7-6 7',
  back: 'M5 5l14 14M19 5L5 19',
  pause: 'M8 5v14M16 5v14',
  boost: 'M14 2L4 14h7l-1 8 10-13h-7z',
  left: 'M15 5l-7 7 7 7',
  right: 'M9 5l7 7-7 7',
  brake: 'M6 8l6 6 6-6M6 14l6 6 6-6',
  drift: 'M2 18c8-8 13 4 18-5M3 22c9-8 14 4 19-6 M3 12c2-3 7-4 11-3l-2-5 8 3-3 5',
};
const icon = (k) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${icons[k]}"/></svg>`,
  txt = (k) => dictionary[locale][k] || k,
  L = (k) => esc(txt(k));
const mark = `<svg viewBox="0 0 102 64"><path fill="#c1ff17" d="M0 0h22l13 47L74 0h26L46 64H21z"/><path fill="#fff" d="M30 0h34L39 31z"/></svg>`;
const titleArt = `<svg class="title" viewBox="0 0 594 82" role="img" aria-label="VECTRAIL"><g transform="translate(22 3) skewX(-14)" fill="#fff" fill-rule="evenodd">
<path d="M0 0H21L38 50L56 0H78L48 74H26Z M84 0H150V16H104V29H141V44H104V58H150V74H84Z M175 0H229V16H183L179 20V54L183 58H229V74H175L158 60V14Z M236 0H312V16H284V74H264V16H236Z"/>
<path fill="#c1ff17" d="M320 0H382L392 10V39L378 49L395 74H371L355 50H340V74H320ZM340 16V34H369L372 31V19L369 16Z M399 74L430 0H455L487 74H465L460 61H425L420 74ZM431 45H454L442 16Z M494 0H514V74H494Z M525 0H545V58H570V74H525Z"/></g></svg>`;
function setLang(id) {
  if (!Object.hasOwn(languages, id)) {
    if (/^zh/i.test(id)) id = /TW|HK|Hant/i.test(id) ? 'zh-Hant' : 'zh-Hans';
    else if (/^pt/i.test(id)) id = id === 'pt-PT' ? id : 'pt-BR';
    else id = id.split('-')[0];
  }
  locale = Object.hasOwn(languages, id) ? id : 'en';
  document.documentElement.lang = locale;
  document.documentElement.dir = ['ar', 'he', 'ur', 'fa'].includes(locale) ? 'rtl' : 'ltr';
  $('stop').innerHTML = icon('pause');
  $('stop').ariaLabel = txt('pause');
  [...document.querySelectorAll('[data-key]')].forEach((el, i) => {
    el.innerHTML = icon(['left', 'right', 'brake', 'drift', 'boost'][i]);
    el.ariaLabel = txt(['steer', 'steer', 'brake', 'drift', 'boost'][i]);
  });
}
function button(k, act = k, cls = '', symbol = '') {
  return `<button class="${cls}" data-act="${act}">${symbol ? icon(symbol) : ''}<span>${L(k)}</span></button>`;
}
function small(k, s = k) {
  return `<button data-act="${k}" title="${L(k)}" aria-label="${L(k)}">${icon(s)}${k === 'lang' ? esc(locale.toUpperCase()) : ''}</button>`;
}
function tracks(sel = track, prefix = 'track') {
  return `<div class="tracks">${courses.map((t, i) => `<button class="track ${i === sel ? 'sel' : ''}" data-act="${prefix}${i}" aria-pressed="${i === sel}"><img src="${art[t.img]?.src || (typeof embedded === 'undefined' ? t.img + '.png' : embedded[t.img])}" alt=""><span class="num">0${i + 1}</span><strong>${t.name}</strong></button>`).join('')}</div>`;
}
function best(t) {
  return opts.results[t]?.[0]?.[1] ? clockText(opts.results[t][0][1] / 1000) : '—';
}
function toast(k) {
  $('alert').textContent = txt(k);
  $('alert').hidden = false;
  clearTimeout(lastId);
  lastId = setTimeout(() => ($('alert').hidden = true), 2800);
}
function hidePanel() {
  panel = '';
  $('overlay').hidden = true;
  put('overlay', '');
}
function sheet(k, content, back = 'close', large = false) {
  panel = k;
  put(
    'overlay',
    `<article role="dialog" aria-modal="true" aria-labelledby="head" class="panel ${large ? 'large' : ''}"><h2 id="head"><span>${L(k)}</span>${back ? `<button class="sq" data-act="${back}" aria-label="${L('back')}">${icon('back')}</button>` : ''}</h2>${content}</article>`,
  );
  $('overlay').hidden = false;
}
function home() {
  stage = 'home';
  active = null;
  paused = false;
  keys = 0;
  touchKeys = {};
  hidePanel();
  motor(null);
  $('raceui').hidden = true;
  $('bg').hidden = $('menu').hidden = false;
  if (art.grid)
    $('bg').style.backgroundImage =
      `${innerWidth / innerHeight <= 1.1 ? 'linear-gradient(0deg,#050c19 37%,transparent 61%),linear-gradient(180deg,#030a1985,transparent 27%)' : 'linear-gradient(90deg,#030919db,transparent 59%),linear-gradient(0deg,#06102488,transparent 30%)'},url("${art.grid.src}")`;
  put(
    'menu',
    `<header dir="ltr"><div class="mark">${mark}<span>V / 07</span></div><nav>${small('board')}${small('help')}${small('lang')}${small('sound', opts.sound ? 'sound' : 'mute')}${small('full')}</nav></header>
 <div class="main"><div><div class="strap">HYPER RACING</div>${titleArt}</div>
 <div id="picker"></div><div><button class="primary launch" data-act="play"><span>${L('play')}</span>${icon('play')}</button>
 <div class="row">${button('garage', 'garage', '', 'garage')}${button('online', 'online', '', 'online')}</div></div></div>
 <div id="note" dir="ltr"><b>${rigs[opts.load[0]].name}</b> // ${rigs[opts.load[0]].top} KM/H</div>`,
  );
  picker();
}
function picker() {
  put(
    'picker',
    `<div class="meta">${L('track')}<span>${(courses[track].len / 1000).toFixed(2)} KM　× 3</span></div>` +
      tracks(),
  );
}
function garage() {
  let rig = opts.load[0],
    r = rigs[rig];
  let sw = (k, n, a) =>
    `<div class="swatch"><span>${L(k)}</span>${a.map((col, i) => `<button aria-label="${L(k)} ${i + 1}" style="--col:${col}" data-act="set${n}${i}" class="${opts.load[n] === i ? 'pick' : ''}"></button>`).join('')}</div>`;
  sheet(
    'garage',
    `<canvas width="780" height="350" class="carview" id="preview"></canvas>
 <div class="row" dir="ltr">${rigs.map((v, i) => `<button class="${i === rig ? 'on' : ''}" data-act="set0${i}">${v.name}</button>`).join('')}</div>
 <p>${L('effect' + rig)}</p><div class="row">${[
   ['speed', r.top / 400],
   ['grip', r.turn / 1.2],
   ['charge', r.charge / 1.55],
 ]
   .map(
     ([k, v]) =>
       `<div style="font-size:12px">${L(k)}<div class="meter"><b style="width:${v * 100}%"></b></div></div>`,
   )
   .join('')}</div>
 ${sw('paint', 1, paints)}${sw('wheels', 2, ['#171c2c', lights[opts.load[3]], '#ffe59b', '#f43c7d'])}${sw('trail', 3, lights)}
 ${button('back', 'close', 'wide primary')}`,
  );
  if (!readyArt) return;
  let c = $('preview').getContext('2d'),
    color = lights[opts.load[3]];
  glow(c, 367, 302, 400, 43, color, 0.45);
  c.drawImage(tex[1][opts.load[1]], 99, 14, 575, 294);
  if (opts.load[2]) {
    c.strokeStyle = ['', color, '#ffe59b', '#f43c7d'][opts.load[2]];
    c.lineWidth = 5;
    c.beginPath();
    c.ellipse(576, 224, 20, 60, 0.08, 0, tau);
    c.stroke();
  }
  glow(c, 285, 285, 126, 38, color, 0.8);
}
function controls() {
  sheet(
    'help',
    `<p>${L('controls')}</p>` +
      [
        ['steer', 'A D · ← →', 'left'],
        ['drift', 'SHIFT', 'drift'],
        ['boost', 'SPACE', 'boost'],
        ['brake', 'S · ↓', 'brake'],
        ['pause', 'ESC', 'pause'],
      ]
        .map(
          ([k, cap, ic]) =>
            `<div class="key"><span style="margin:0;display:flex;width:23px">${icon(ic)}</span>${cap}<span>${L(k)}</span></div>`,
        )
        .join('') +
      `<p>${L('hint' + track)}</p><div class="row">${button('low', 'low', opts.low ? 'on' : '')}${button('soundtrack', 'music', opts.music ? 'on' : '')}</div>`,
  );
}
function langMenu() {
  sheet(
    'language',
    `<div class="langgrid">${Object.entries(languages)
      .map(
        ([k, v]) =>
          `<button data-act="lng${k}" lang="${k}" class="${locale === k ? 'on' : ''}">${v}</button>`,
      )
      .join('')}</div>`,
    'close',
    true,
  );
}
function row(pos, name, value, me = false, detail = '') {
  return `<div class="${me ? 'me' : ''}"><b>${String(pos).padStart(2, '0')}</b><strong>${esc(name)} <small>${esc(detail)}</small></strong><time>${esc(value)}</time></div>`;
}
let boardRound = 0;
async function board(t = track) {
  const id = ++boardRound;
  const online = inLeaf && !guest;
  sheet(
    'board',
    tracks(t, 'show') +
      `<div class="meta">${L('best')}<span>${best(t)}</span></div><div class="tag">${online ? 'LEAFEN' : 'LOCAL'}　/　TOP 20</div><div id="record" class="list">${L('loading')}</div>`,
    'dismiss',
  );
  let scores = opts.results[t];
  if (online) {
    try {
      let arr = await leaf.run('board', { track: t });
      if (!Array.isArray(arr)) throw Error();
      scores = arr;
      let mine = arr.find((v) => +v[3] === 1);
      if (id === boardRound && mine && $('record'))
        document.querySelector('#overlay .meta span').textContent = clockText(mine[1] / 1000);
    } catch {
      if (id === boardRound && $('record')) put('record', L('closed'));
      return;
    }
  }
  if (id !== boardRound || !$('record')) return;
  put(
    'record',
    scores.length
      ? scores
          .map(([name, ms, car, me], i) =>
            row(
              i + 1,
              online ? name : txt('you'),
              clockText(ms / 1000),
              +me === 1,
              rigs[car]?.name || '',
            ),
          )
          .join('')
      : `<p style="text-align:center">—　${L('finish')}　—</p>`,
  );
}
let sending = Promise.resolve();
function recordRun(g, c) {
  if (saved || !c?.done) return;
  saved = true;
  let ms = Math.round(c.done * 1000),
    t = g.t;
  opts.results[t].push(['', ms, c.load[0], 1]);
  opts.results[t].sort((a, b) => a[1] - b[1]);
  opts.results[t] = opts.results[t].slice(0, 20);
  save();
  if (inLeaf && !guest)
    sending = leaf
      .run('submit', { track: t, ms, car: c.load[0] })
      .then((ok) => {
        if (!ok) toast('closed');
      })
      .catch(() => toast('closed'));
}
function driver(c) {
  return c.i === idx
    ? txt('you')
    : c.human
      ? seats[c.i]?.name || 'P' + (c.i + 1)
      : ['ION', 'KAI', 'ZIA', 'NOVA'][c.i];
}
function finish() {
  let g = active;
  stage = 'result';
  paused = false;
  motor(null);
  $('raceui').hidden = true;
  let me = g.cars[idx];
  recordRun(g, me);
  let results = rank(g)
    .map((c, j) =>
      row(j + 1, driver(c), c.done ? clockText(c.done) : 'DNF', idx === c.i, rigs[c.load[0]].name),
    )
    .join('');
  sheet(
    'finish',
    `<div class="tag">${courses[g.t].name}　/　3 × ${(courses[g.t].len / 1000).toFixed(2)} KM</div><div class="list">${results}</div><div class="meta" style="margin-top:14px">${L('best')}<span>${best(g.t)}</span></div>${button('board', 'board', 'wide', 'board')}<div class="row">${button('home')}${net ? (host ? button('lobby', 'lobby', 'primary') : `<button disabled>${L('waiting')}</button>`) : button('retry', 'play', 'primary')}</div>`,
    '',
  );
}
function online() {
  if (guest) {
    connect(guest, false);
    return;
  }
  sheet(
    'online',
    inLeaf
      ? `${tracks()}${button('create', 'create', 'wide primary')}<div class="row"><input id="code" placeholder="${L('code')}" maxlength="8" autocapitalize="characters" autocomplete="off">${button('join')}</div>`
      : `<p>${L('offline')}</p>${button('back', 'close', 'wide primary')}`,
  );
}
function disconnect() {
  session++;
  if (net) {
    net.send(JSON.stringify({ id: pid, bye: true }));
    net.close();
  }
  net = null;
  host = false;
  seats = [];
  ready = false;
  link = '';
  idx = 0;
  rid = '';
  seenHost = false;
}
function lobby() {
  if (!net) return;
  stage = 'lobby';
  active = null;
  $('raceui').hidden = true;
  $('menu').hidden = true;
  $('bg').hidden = false;
  motor(null);
  sheet(
    'online',
    `<div class="tag">${L('code')}</div><div id="roomid">${esc(rid.toUpperCase())}</div><div class="meta">${courses[track].name}<span>3 × ${(courses[track].len / 1000).toFixed(2)} KM</span></div>
 <div class="list" id="slots"></div>${host ? button('invite', 'invite', 'wide') : ''}<div id="guestlink"></div>
 <div class="row">${button('garage')}${host ? button('play', 'start', 'primary') : button('ready', 'ready', ready ? 'on' : '')}</div>
 ${!host ? `<p>${L('waiting')}</p>` : ''}`,
    'home',
  );
  updateSeats();
  if (link) showLink();
}
function updateSeats() {
  if (!$('slots')) return;
  put(
    'slots',
    [0, 1, 2, 3]
      .map((_, i) => {
        let v = seats[i];
        return row(
          i + 1,
          v ? (v.id === pid ? txt('you') : v.name || 'P' + (i + 1)) : 'CPU',
          v ? (i === 0 ? '◆' : v.ready ? '✓' : '…') : '—',
          v?.id === pid,
          v ? rigs[v.load[0]].name : '',
        );
      })
      .join(''),
  );
  const start = document.querySelector('[data-act=start]');
  if (start) start.disabled = !seats[0] || seats.slice(1).some((s) => s && !s.ready);
}
function showLink() {
  if (!$('guestlink')) return;
  put(
    'guestlink',
    `<div class="row"><input id="inviteurl" readonly value="${esc(link)}">${button('copy')}</div>`,
  );
}
function keymask() {
  return Object.values(touchKeys).reduce((v, k) => v | k, keys);
}
function decode(b) {
  return [Number(!!(b & 2)) - Number(!!(b & 1)), !!(b & 4), !!(b & 8), !!(b & 16)];
}
function send() {
  if (!net) return;
  let frame = host
    ? JSON.stringify({ stage, g: active }, (_, v) =>
        typeof v === 'number' ? Math.round(v * 1000) / 1000 : v,
      )
    : '';
  net.send(JSON.stringify({ id: pid, load: opts.load, track, host, ready, keys: keymask(), frame }));
}
function onNet(msg) {
  let state = JSON.parse(msg);
  netTime = performance.now();
  seats = state.slots;
  let i = seats.findIndex((s) => s?.id === pid);
  if (i < 0) return;
  idx = i;
  if (!seats[0]) {
    if (seenHost) lost();
    return;
  }
  seenHost = true;
  if (stage === 'joining') {
    track = seats[0].track;
    lobby();
  }
  if (stage === 'lobby') updateSeats();
  if (host && stage === 'race')
    for (let c of active.cars) if (c.human && seats[c.i]?.id !== c.pid) c.human = false;
  if (host || !state.frame) return;
  const frame = JSON.parse(state.frame),
    g = frame.g;
  if (frame.stage === 'lobby') {
    if (stage !== 'lobby') {
      ready = false;
      lobby();
      send();
    }
    return;
  }
  if (!ready || !g || !g.cars[i]?.human || g.cars[i].pid !== pid) return;
  if (frame.stage === 'race') {
    if (stage !== 'race') enter(g);
    else {
      let local = active.cars[i],
        real = g.cars[i];
      if (Math.abs(local.x - real.x) < 0.75) real.x = lerp(real.x, local.x, 0.55);
      active = g;
    }
    seatTime = performance.now();
    recordRun(g, g.cars[i]);
  }
  if (frame.stage === 'result' && stage !== 'result') {
    active = g;
    finish();
  }
}
function lost(k = 'closed') {
  disconnect();
  home();
  toast(k);
}
async function connect(id, leader) {
  disconnect();
  host = leader;
  rid = id;
  stage = 'joining';
  idx = 0;
  let e = session;
  sheet('online', `<p>${L('loading')}…</p>`, 'home');
  try {
    let sock = await leaf.joinRoom(id);
    if (session !== e) {
      sock.close();
      return;
    }
    net = sock;
    netTime = performance.now();
    sock.onClose(() => {
      if (session === e) lost();
    });
    sock.onMessage((m) => {
      if (session === e) onNet(m);
    });
    send();
    setTimeout(() => {
      if (session === e && stage === 'joining') lost('bad');
    }, 6700);
  } catch {
    if (session === e) lost('bad');
  }
}
let sent = 0;
setInterval(() => {
  if (!net) return;
  let now = performance.now();
  if (now - netTime > 12000) {
    lost();
    return;
  }
  if (now - sent > (stage === 'race' ? 40 : 550)) {
    sent = now;
    send();
  }
}, 23);
addEventListener('pagehide', disconnect);
let lastTick = 0,
  dtCarry = 0,
  lastHUD = 0,
  lastSound = -6,
  ann = 0;
function enter(g) {
  hidePanel();
  $('alert').hidden = true;
  $('menu').hidden = $('bg').hidden = true;
  $('raceui').hidden = false;
  active = g;
  stage = 'race';
  paused = false;
  saved = false;
  lastTick = seatTime = performance.now();
  dtCarry = 0;
  lastHUD = -200;
  lastSound = -6;
  keys = 0;
  touchKeys = {};
  ann = 0;
  fit();
  document.querySelectorAll('.pressed').forEach((b) => b.classList.remove('pressed'));
}
function launch() {
  if (!readyArt) {
    toast('loading');
    return;
  }
  if (!net) idx = 0;
  let g = race(track, net ? seats.map((v) => v?.load) : [opts.load]);
  if (net) for (let c of g.cars) c.pid = seats[c.i]?.id;
  enter(g);
  send();
}
function pause() {
  if (stage !== 'race') return;
  if (panel === 'pause') {
    hidePanel();
    paused = false;
    lastTick = performance.now();
    return;
  }
  paused = !net;
  keys = 0;
  touchKeys = {};
  if (paused) motor(null);
  sheet(
    'pause',
    `${net ? `<div class="tag">LIVE　●　${clockText(active.time)}</div>` : ''}<p>${L('hint' + track)}</p>${button('resume', 'pause', 'wide primary')}<div class="row">${button('sound', 'toggle', opts.sound ? 'on' : '')}${button('low', 'low', opts.low ? 'on' : '')}${button('leave', 'home')}</div>`,
    'pause',
  );
}
function drawMini(g) {
  let cvs = $('mini'),
    m = cvs.getContext('2d'),
    n = courses[g.t].len;
  m.clearRect(0, 0, 380, 260);
  function pt(z) {
    let a = (z / n) * tau - 0.3,
      rr = 1 + 0.14 * Math.sin(3 * a + g.t) + 0.065 * Math.cos(6 * a + g.t);
    return [
      190 + 134 * rr * Math.cos(a) - 39 * Math.sin(a),
      130 + 80 * rr * Math.sin(a) - 21 * Math.cos(a),
    ];
  }
  m.beginPath();
  for (let i = 0; i <= 150; i++) m.lineTo(...pt((n * i) / 150));
  m.lineWidth = 13;
  m.strokeStyle = '#05112388';
  m.stroke();
  m.lineWidth = 5;
  m.strokeStyle = 'white';
  m.stroke();
  for (let v of g.cars.slice().sort((a, b) => (a.i === idx) - (b.i === idx))) {
    const [x, y] = pt(v.z),
      [xx, yy] = pt(v.z + 12);
    m.save();
    m.translate(x, y);
    m.rotate(Math.atan2(yy - y, xx - x));
    m.beginPath();
    if (v.i === idx) {
      m.moveTo(22, 0);
      m.lineTo(-14, 15);
      m.lineTo(-8, 0);
      m.lineTo(-14, -15);
      m.closePath();
    } else m.arc(0, 0, 10, 0, tau);
    m.fillStyle = v.i === idx ? '#c1ff17' : paints[v.load[1]];
    m.fill();
    m.strokeStyle = '#001025';
    m.lineWidth = 3;
    m.stroke();
    m.restore();
  }
}
function hud(g, c, now) {
  const order = rank(g),
    pos = order.indexOf(c) + 1,
    tm = g.time;
  $('speed').textContent = Math.round(c.v);
  $('bar').firstElementChild.style.width = c.energy + '%';
  $('timer').textContent = clockText(c.done || tm);
  let a = Math.ceil(-tm);
  if (a !== lastSound && a >= 0 && a < 4) {
    tone(a === 0 ? 960 : 540, 0.17, 0.09);
    lastSound = a;
  }
  $('center').textContent =
    tm < -0.01 ? Math.min(3, Math.ceil(-tm)) : tm < 0.82 ? txt('go') : c.done ? 'P' + pos : '';
  if (now - lastHUD < 65) return;
  lastHUD = now;
  put('pos', `<b>${pos}</b> / 4`);
  $('lap').textContent = txt('lap') + ' ' + c.lap + '/3';
  put(
    'stand',
    order
      .map((v, j) => {
        let diff = Math.round(c.z - v.z),
          tag = v.done
            ? clockText(v.done)
            : v === c
              ? '◆'
              : (diff > 0 ? '−' : '+') + Math.abs(diff) + ' m';
        return `<div style="--c:${paints[v.load[1]]};${v === c ? 'color:#c1ff17' : ''}">${j + 1}<span dir="auto">${esc(driver(v))}</span><b>${tag}</b></div>`;
      })
      .join(''),
  );
  $('info').textContent =
    tm < 0.8 || c.done
      ? ''
      : c.air
        ? txt('jump') + ' +' + c.airtime.toFixed(1) + 's'
        : c.combo
          ? txt('drift') + ' +' + Math.floor(c.combo)
          : c.flash > 0
            ? txt('drift') + ' +' + c.bonus
            : c.boost || c.power
              ? txt('boost')
              : c.draft
                ? txt('draft')
                : g.t === 2 && Math.abs(roll(g.t, c.z)) > 0.38
                  ? txt('mag')
                  : '';
  if (c.last && !c.done && tm - c.last < 1.7) $('info').textContent = txt('lap') + ' ' + c.lap + ' / 3';
  drawMini(g);
}
function tick(now) {
  requestAnimationFrame(tick);
  if (stage !== 'race' || paused || !readyArt) return;
  let g = active,
    c = g.cars[idx],
    dt = Math.min(0.3, (now - lastTick) * 0.001);
  lastTick = now;
  dtCarry += Math.max(0, dt);
  let input = g.cars.map((v, i) => decode(i === idx ? keymask() : seats[i]?.keys || 0));
  if (!net || host || now - seatTime < 155) {
    while (dtCarry >= 0.01) {
      step(g, input, 0.01);
      dtCarry -= 0.01;
    }
  } else dtCarry = 0;
  if (!net || host) recordRun(g, c);
  if (!net && c.done && !g.end && g.time - c.done > 2.2) {
    // Resolve the remaining AI times without delaying the results screen.
    while (!g.end) step(g, input, 0.01);
  }
  scene(g, idx);
  hud(g, c, now);
  motor(c, g);
  if (g.end && (!net || host)) {
    finish();
    send();
  }
}
function dismiss() {
  if (stage === 'result') {
    finish();
    return;
  }
  if (stage === 'lobby') {
    lobby();
    send();
    return;
  }
  if (stage === 'joining') {
    disconnect();
    home();
    return;
  }
  if (panel === 'pause') {
    pause();
    return;
  }
  hidePanel();
  home();
}
async function action(a) {
  unlock();
  if (a === 'sound' || a === 'toggle') {
    opts.sound = !opts.sound;
    save();
    if (a === 'toggle') {
      hidePanel();
      pause();
    } else home();
    return;
  }
  tone(555, 0.065, 0.03);
  if (a.startsWith('track')) {
    opts.track = track = +a.slice(-1);
    save();
    if (panel === 'online') online();
    else picker();
    return;
  }
  if (a.startsWith('show')) {
    board(+a.slice(-1));
    return;
  }
  if (a.startsWith('set')) {
    opts.load[+a[3]] = +a[4];
    save();
    let top = $('overlay').firstChild.scrollTop;
    garage();
    $('overlay').firstChild.scrollTop = top;
    return;
  }
  if (a.startsWith('lng')) {
    manual = true;
    opts.lang = a.slice(3);
    setLang(opts.lang);
    save();
    home();
    return;
  }
  switch (a) {
    case 'home':
      disconnect();
      home();
      break;
    case 'play':
    case 'start':
      launch();
      break;
    case 'pause':
      pause();
      break;
    case 'garage':
      garage();
      break;
    case 'lang':
      langMenu();
      break;
    case 'low':
      opts.low = !opts.low;
      save();
      fit();
      if (panel === 'pause') {
        hidePanel();
        pause();
      } else controls();
      break;
    case 'music':
      opts.music = !opts.music;
      save();
      controls();
      break;
    case 'full':
      try {
        if (document.fullscreenElement) await document.exitFullscreen();
        else if (document.documentElement.requestFullscreen)
          await document.documentElement.requestFullscreen();
        else toast('full');
      } catch {
        toast('full');
      }
      break;
    case 'help':
      controls();
      break;
    case 'close':
    case 'dismiss':
      dismiss();
      break;
    case 'board':
      await sending;
      board();
      break;
    case 'online':
      online();
      break;
    case 'create':
      connect(
        Array.from(
          crypto.getRandomValues(new Uint8Array(8)),
          (n) => 'abcdefghkmnpqrstuvwxy23456789'[n % 29],
        ).join(''),
        true,
      );
      break;
    case 'join': {
      let v = $('code').value.trim().toLowerCase();
      if (/^[a-z0-9]{8}$/.test(v)) connect(v, false);
      else toast('bad');
      break;
    }
    case 'invite':
      try {
        let r = await leaf.guestLink(rid, 120);
        link = r.url;
        showLink();
      } catch {
        toast('locked');
      }
      break;
    case 'copy':
      $('inviteurl').select();
      try {
        await navigator.clipboard.writeText(link);
        toast('copied');
      } catch {
        if (document.execCommand('copy')) toast('copied');
      }
      break;
    case 'ready':
      ready = !ready;
      lobby();
      send();
      break;
    case 'lobby':
      lobby();
      send();
      break;
  }
}
document.addEventListener('click', (e) => {
  let a = e.target.closest('[data-act]');
  if (a) action(a.dataset.act);
});
let bindings = {
  KeyA: 1,
  ArrowLeft: 1,
  KeyD: 2,
  ArrowRight: 2,
  ShiftLeft: 4,
  ShiftRight: 4,
  KeyZ: 4,
  Space: 8,
  KeyX: 8,
  KeyS: 16,
  ArrowDown: 16,
};
addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (!e.repeat) {
      if (panel && stage !== 'result') dismiss();
      else if (stage === 'race') pause();
    }
    return;
  }
  if (e.target.tagName === 'INPUT') {
    if (e.key === 'Enter' && e.target.id === 'code') action('join');
    return;
  }
  if (stage === 'race' && !panel && bindings[e.code]) {
    e.preventDefault();
    keys |= bindings[e.code];
    return;
  }
  if (stage === 'home' && !panel && !e.repeat && e.target.tagName !== 'BUTTON') {
    if (e.key === 'Enter') action('play');
    if (e.key === 'ArrowRight') action('track' + mod(track + 1, 3));
    if (e.key === 'ArrowLeft') action('track' + mod(track - 1, 3));
  }
});
addEventListener('keyup', (e) => {
  if (bindings[e.code]) keys &= ~bindings[e.code];
});
addEventListener(
  'pointerdown',
  (e) => {
    if (e.pointerType === 'touch') document.body.classList.add('touch');
    let b = e.target.closest('[data-key]');
    if (!b || stage !== 'race') return;
    e.preventDefault();
    b.setPointerCapture(e.pointerId);
    touchKeys[e.pointerId] = +b.dataset.key;
    b.classList.add('pressed');
  },
  { passive: false },
);
for (let kind of ['lostpointercapture', 'pointerup', 'pointercancel'])
  addEventListener(kind, (e) => {
    let k = touchKeys[e.pointerId];
    delete touchKeys[e.pointerId];
    if (k) document.querySelector('[data-key="' + k + '"]').classList.remove('pressed');
  });
addEventListener('contextmenu', (e) => {
  if (stage === 'race') e.preventDefault();
});
addEventListener('blur', () => {
  keys = 0;
  touchKeys = {};
  document.querySelectorAll('.pressed').forEach((b) => b.classList.remove('pressed'));
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    if (!net && stage === 'race' && !paused) pause();
    motor(null);
  }
});
addEventListener('resize', () => {
  fit();
  if (stage === 'race' && readyArt) scene(active, idx);
  if (stage === 'home' && !panel) home();
});
if (matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0)
  document.body.classList.add('touch');
fit();
setLang(opts.lang || 'ko');
home();
requestAnimationFrame(tick);
graphics()
  .then(() => {
    if (stage === 'home' && !panel) home();
    if (panel === 'garage') garage();
  })
  .catch(() => toast('loading'));
if (parent !== window)
  leaf.context.then((context) => {
    inLeaf = true;
    if (!manual) {
      setLang(context.language || 'en');
      if (stage === 'home' && !panel) home();
    }
    if (context.guest) {
      guest = context.room;
      connect(guest, false);
    }
  });
