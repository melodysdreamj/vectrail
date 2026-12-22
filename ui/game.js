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
  // Standard car of ranked and online races
  load: [0, 0, 0, 0, 0, 0],
  track: 0,
  results: [],
};
try {
  Object.assign(opts, JSON.parse(localStorage.getItem('vectrail_v1') || '{}'));
} catch {}
opts.load = cleanLoad(opts.load);
if (!Array.isArray(opts.results)) opts.results = [];
for (let t = 0; t < courses.length; t++) if (!Array.isArray(opts.results[t])) opts.results[t] = [];
if (!courses[opts.track]) opts.track = 0;
function save() {
  try {
    localStorage.setItem('vectrail_v1', JSON.stringify(opts));
  } catch {}
  // A member finds the settings again on every device
  if (keeper.home === 'member') {
    keeper.doc.o = { sound: opts.sound, music: opts.music, low: opts.low, lang: manual ? opts.lang : '', load: opts.load };
    keeper.save();
  }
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
// mode: career event, test drive, record run against the clock and robots, room
let mode = 'career',
  view = { league: 0, event: 0, cards: [], card: null, slot: 0, tab: 'parts', help: false },
  last = null,
  trial = 0;
// Screens of another build must not mix in one room
const NETV = 2;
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
// The loop of a room on the server starts afresh now and then. For about five
// seconds nothing comes back, and the new one does not know the seats yet. The
// host then holds the race until everybody is there again.
let roomRun = 0,
  backAt = -1e9,
  resting = false,
  held = false,
  holdUntil = 0,
  dozing = false;
const isBack = (c) => seats.some((s) => s && s.id === c.pid);
// A busy server may answer half a second late without anything being wrong.
// Every screen drives on by itself that long; only then the race stands still.
const RIDE = 1200,
  QUIET = 1400;
function roomHeld(now) {
  if (!net || stage !== 'race') return false;
  const off = resting || now - netTime > QUIET || (host ? now - backAt < 4000 && active.cars.some((c) => c.human && !isBack(c)) : held);
  if (off) holdUntil = now + (host ? 900 : 0);
  return now < holdUntil || off;
}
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
const logo = `<svg viewBox="0 0 102 64"><path fill="#c1ff17" d="M0 0h22l13 47L74 0h26L46 64H21z"/><path fill="#fff" d="M30 0h34L39 31z"/></svg>`;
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
  document.title = 'VECTRAIL';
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
  return `<div class="tracks">${courses
    .map((t, i) => {
      const open = courseOpen(own(), i);
      return `<button class="track ${i === sel ? 'sel' : ''} ${open ? '' : 'shut'}" data-act="${prefix}${i}" aria-pressed="${i === sel}">${picture('c' + i)}<span class="num">${String(i + 1).padStart(2, '0')}</span><strong>${t.name}</strong>${open ? '' : glyph('lock', 'big')}</button>`;
    })
    .join('')}</div>`;
}
// Best times that the server keeps for this member. A Leafen window forgets
// its own list when it closes.
const served = {};
function best(t) {
  const ms = Math.min(opts.results[t]?.[0]?.[1] || Infinity, served[t] || Infinity);
  return ms < Infinity ? clockText(ms / 1000) : '—';
}
const bestLine = () => `${best(track)}　·　3 × ${(courses[track].len / 1000).toFixed(2)} KM`;
async function askBest(t) {
  if (!inLeaf || guest || t in served) return;
  served[t] = 0;
  try {
    const mine = (await leaf.run('board', { track: t })).find((v) => +v[3] === 1);
    if (mine) served[t] = mine[1];
    if (panel === 'records' && track === t) document.querySelector('#overlay .meta span').textContent = bestLine();
  } catch {
    delete served[t];
  }
}
function toast(k, text = txt(k)) {
  $('alert').textContent = text;
  $('alert').hidden = false;
  clearTimeout(lastId);
  lastId = setTimeout(() => ($('alert').hidden = true), 2800);
}
function hidePanel() {
  panel = '';
  $('overlay').hidden = true;
  put('overlay', '');
}
function sheet(k, content, back = 'close', large = false, title = txt(k)) {
  panel = k;
  put(
    'overlay',
    `<article role="dialog" aria-modal="true" aria-labelledby="head" class="panel ${large === true ? 'large' : large || ''}"><h2 id="head"><span>${esc(title)}</span>${back ? `<button class="sq" data-act="${back}" aria-label="${L('back')}">${icon('back')}</button>` : ''}</h2>${content}</article>`,
  );
  $('overlay').hidden = false;
}
// Names of other drivers would stay on the screen after a race
function leaveRoad() {
  $('raceui').hidden = true;
  $('names').textContent = '';
}
function home() {
  stage = 'home';
  active = null;
  paused = false;
  keys = 0;
  touchKeys = {};
  hidePanel();
  motor(null);
  leaveRoad();
  $('bg').hidden = $('menu').hidden = false;
  const next = EVENTS[nextEvent(own())].t;
  if (mode !== 'records') track = next;
  // Without WebGL the title picture is a plain background
  const back = readyArt && !gl3d.on ? assets.url('title' + courses[track].world) : '';
  if (back)
    $('bg').style.backgroundImage =
      `${innerWidth / innerHeight <= 1.1 ? 'linear-gradient(0deg,#050c19 37%,transparent 61%),linear-gradient(180deg,#030a1985,transparent 27%)' : 'linear-gradient(90deg,#030919db,transparent 59%),linear-gradient(0deg,#06102488,transparent 30%)'},url("${back}")`;
  put(
    'menu',
    `<header dir="ltr"><div class="mark">${logo}<span>V / 07</span></div><nav>${small('board')}${small('help')}${small('lang')}${small('sound', opts.sound ? 'sound' : 'mute')}${small('full')}</nav></header>` + homeView(),
  );
  loadAhead();
}
// Pictures of the next event come in while the title is on the screen
function loadAhead() {
  if (!readyArt || !gl3d.on) return;
  const e = EVENTS[nextEvent(own())];
  setTimeout(() => stage === 'home' && assets.all(assets.forCourse(e.t, (e.crew || []).map((who) => ({ load: CAST[who].load, m: { parts: CAST[who].parts } })))), 900);
}

// ---- career screens ------------------------------------------------------
function leagues(l = view.league) {
  view.league = l;
  sheet('career', leaguesView(l), 'close', 'huge');
  document.querySelector('.leagues .sel').scrollIntoView({ inline: 'center', block: 'nearest' });
}
// Three cards, two of them useful in this kind of event, one for a set
function deal(n) {
  if (leagueOf(n) < 1) return [];
  const e = EVENTS[n],
    alone = !e.crew,
    pool = CARDS.map((_, i) => i).filter((i) => i < 10 && !(CARDS[i].when === 'gate' && !e.gates) && !(alone && ['behind', 'pass'].includes(CARDS[i].when))),
    n8 = counts(own().b.parts),
    most = Math.max(...n8),
    kinds = n8.map((v, i) => [v, i]).filter(([v]) => v === most && v > 0),
    take = (a) => a.splice(Math.floor(Math.random() * a.length), 1)[0];
  return [take(pool), take(pool), 10 + (kinds.length ? take(kinds)[1] : Math.floor(Math.random() * 8))];
}
function eventPage(n, keep = false) {
  if (!eventOpen(own(), n)) {
    toast('', words(n % 6 === 5 && leagueOpen(own(), leagueOf(n)) ? 'four' : 'first'));
    return;
  }
  if (!keep) view.cards = deal(n);
  if (!keep) view.card = null;
  view.event = n;
  view.league = leagueOf(n);
  sheet('event', eventView(n, view.cards, view.card), stage === 'result' ? 'backresult' : 'career', 'wide2', eventId(n) + '　' + LEAGUES[leagueOf(n)].name);
}
// The big button: straight into the next event, or its page if there is
// something to choose or somebody to meet
function go() {
  const n = nextEvent(own());
  if (leagueOf(n) > 0 || EVENTS[n].kind === 'duel') eventPage(n);
  else {
    view.card = null;
    runEvent(n);
  }
}
function runEvent(n, { help = false, again = false } = {}) {
  view.event = n;
  view.help = help;
  mode = 'career';
  const g = startEvent(n, own().b, { card: view.card == null ? null : CARDS[view.card], help: help ? helpOf(own().e[n]?.[4]) : 0, seed: Math.floor(Math.random() * 1e6) });
  if (again) g.time = -0.8;
  begin(g);
  if (keeper.home === 'visit' && !view.told) {
    view.told = true;
    toast('visit');
  }
}
function testDrive(t = track) {
  mode = 'free';
  begin(startFree(t, own().b, Math.floor(Math.random() * 1e6)));
}
// Starts at once when the pictures are there, else shows how far they are
function begin(g) {
  const mine = ++trial,
    list = gl3d.on ? assets.forCourse(g.t, g.cars) : [];
  if (readyArt && assets.ready(list)) {
    enter(g);
    return;
  }
  const show = (k) => {
    if (mine !== trial) return;
    if (panel !== 'loading') sheet('loading', `<div class="wait"><strong dir="ltr">${courses[g.t].name}</strong>${meterBar(0)}</div>`, '');
    const bar = document.querySelector('.wait .meter b');
    if (bar) bar.style.width = Math.round(k * 100) + '%';
  };
  show(0.04);
  artReady
    .then(() => (gl3d.on ? assets.all(assets.forCourse(g.t, g.cars), show) : flat()))
    .then(() => mine === trial && enter(g));
}
function again(help = view.help) {
  if (net) return;
  if (mode === 'free') testDrive(active ? active.t : track);
  else if (mode === 'records') launch();
  else runEvent(view.event, { help, again: true });
}
function finishEvent() {
  const g = active,
    d = own(),
    r = judge(g),
    s = settle(d, g, r),
    fitted = [];
  d.u++;
  // A part for an empty place is put on at once
  for (const id of s.fresh)
    if (id[0] === 'p' && d.b.parts[slotOf(+id.slice(1))] == null) {
      d.b.parts[slotOf(+id.slice(1))] = +id.slice(1);
      fitted.push(id);
    }
  keeper.save(true);
  last = { g, r, s, fitted };
  stage = 'result';
  paused = false;
  motor(null);
  leaveRoad();
  const rig = s.fresh.find((id) => id[0] === 'r');
  if (rig) {
    const e = EVENTS[g.ev.n];
    reveal(rig, e.kind === 'duel' && r.stars ? e.crew[0] : null);
  } else result(true);
}
function result(first = false) {
  const { g, r, s, fitted } = last;
  sheet('result', resultView(g, r, s, fitted), '', (s.fresh.length + s.found.length > 2 ? 'wide2 ' : '') + (first ? 'pop' : 'still'), r.stars ? words('won') : g.cars[0].out ? words('out') : words('lost'));
  if (!first) return;
  for (let i = 0; i < r.stars; i++) tone([620, 780, 1040][i], 0.3, 0.1, 'triangle', [640, 800, 1080][i], 0.18 + i * 0.22);
  if (!r.stars) tone(330, 0.4, 0.07, 'triangle', 220);
  if (s.fresh.length + s.found.length) [520, 660, 880, 1320].forEach((f, i) => tone(f, 0.22, 0.06, 'sine', f, 0.95 + i * 0.09));
}
function reveal(id, who) {
  view.reveal = id;
  // The turntable shares its canvas with the race, so the title stands behind
  track = active.t;
  $('bg').hidden = false;
  sheet('reveal', revealView(id, who), '', 'full', '');
  [392, 523, 659, 784, 1046].forEach((f, i) => tone(f, 0.4, 0.08, 'triangle', f, i * 0.12));
}
// Leaving a test drive keeps the effects that were found on it
function endFree() {
  const d = own(),
    had = owned(d),
    found = Object.keys(active.cars[0].m.found).filter((id) => EFFECT[id] && !d.f.includes(id));
  d.f.push(...found);
  if (found.length) keeper.save(true);
  return { found, fresh: owned(d).filter((id) => !had.includes(id)) };
}
function leaveFree(to) {
  const s = endFree();
  home();
  if (to === 'garage') garage();
  if (s.found.length || s.fresh.length) {
    sheet('found', newsView(s.fresh, s.found, []) + button('resume', to === 'garage' ? 'garage' : 'home', 'wide primary'), '', 'pop');
  }
}
// Car in the turntable of the open panel: [look, parts]
function shown() {
  const { rig, parts, look } = own().b;
  if (panel === 'stock') return [opts.load, null];
  if (panel === 'reveal') return [[+view.reveal.slice(1), ...look], parts];
  return [[rig, ...look], parts];
}
function markSeen(kinds, slot = null) {
  const d = own(),
    list = freshItems().filter((id) => kinds.includes(id[0]) && (slot == null || slotOf(+id.slice(1)) === slot));
  if (!list.length) return;
  d.s.push(...list);
  keeper.save();
}
const TABKINDS = { parts: 'p', rig: 'r', look: 'nwlfs' };
function garage(tab = view.tab, slot = view.slot) {
  view.tab = tab;
  view.slot = slot;
  if (panel !== 'garage') view.info = view.fx = null;
  const bench = document.querySelector('.picks,.rigs,.looks'),
    top = panel === 'garage' ? [$('overlay').firstChild.scrollTop, bench ? bench.scrollTop : 0] : [0, 0];
  sheet('garage', garageView(tab, slot), 'closegarage', 'huge' + (panel === 'garage' ? ' still' : ''));
  $('overlay').firstChild.scrollTop = top[0];
  const now = document.querySelector('.picks,.rigs,.looks');
  if (now) now.scrollTop = top[1];
  requestAnimationFrame(() => document.querySelectorAll('.bars [data-w]').forEach((b) => (b.style.width = b.dataset.w + '%')));
  flatPreview();
}
function book(tab = 'fx') {
  sheet('book', bookView(tab), 'close', 'huge');
}
function recordsMenu() {
  mode = 'records';
  if (!courseOpen(own(), track)) track = 0;
  const rig = opts.load[0];
  sheet(
    'records',
    `${tracks()}<div class="meta">${L('best')}<span dir="ltr">${bestLine()}</span></div>
 <div class="row trio" dir="ltr">${rigs.slice(0, 3).map((v, i) => `<button class="${i === rig ? 'on' : ''}" data-act="set0_${i}">${v.name}</button>`).join('')}</div><p>${stockTrait(rig)}<br>${say('stock')}</p>
 <button class="primary launch" data-act="play"><span>${L('play')}</span>${icon('play')}</button><div class="row">${button('garage', 'stock', '', 'garage')}${button('board', 'board' + track, '', 'board')}</div>`,
    'close',
    true,
  );
  askBest(track);
}

// ---- standard car --------------------------------------------------------
// What each of the three does best
const stockTrait = (rig) => say(['u_wind', 'u_charge', 'u_drain'][rig]);
function stockGarage() {
  const have = owned(own());
  let rig = opts.load[0],
    r = rigs[rig];
  // Looks of the first release are free here, the others once they are earned
  let sw = (k, n, a, sort, free) =>
    `<div class="swatch"><span>${say(k)}</span>${a.map((_, i) => (i < free || have.includes(sort + i) ? `<button aria-label="${say(k)} ${i + 1}" data-act="set${n}_${i}" class="${opts.load[n] === i ? 'pick' : ''}">${itemPic(sort + i)}</button>` : '')).join('')}</div>`;
  sheet(
    'stock',
    `<canvas width="780" height="350" class="carview" id="preview"></canvas>
 <div class="row" dir="ltr">${rigs.slice(0, 3).map((v, i) => `<button class="${i === rig ? 'on' : ''}" data-act="set0_${i}">${v.name}</button>`).join('')}</div>
 <p>${stockTrait(rig)}</p><div class="row">${[
   ['speed', r.top / 400],
   ['grip', r.turn / 1.2],
   ['charge', r.charge / 1.55],
 ]
   .map(
     ([k, v]) =>
       `<div style="font-size:12px">${L(k)}<div class="meter"><b style="width:${v * 100}%"></b></div></div>`,
   )
   .join('')}</div>
 ${sw('paint', 1, paints, 'n', 7)}${sw('i_coat', 4, COATS, 'f', 1)}${sw('wheels', 2, rims, 'w', 4)}${sw('i_light', 3, lights, 'l', 5)}${sw('trail', 5, COATS, 's', 1)}
 ${button('back', 'closestock', 'wide primary')}`,
    'closestock',
    false,
    txt('garage'),
  );
  flatPreview();
}
// The car of the open panel without WebGL
function flatPreview() {
  if (!readyArt || gl3d.on || !art.grit || !$('preview')) return;
  const look = shown()[0];
  let c = $('preview').getContext('2d'),
    color = lights[look[3]];
  glow(c, 367, 302, 400, 43, color, 0.45);
  c.drawImage(painted(1, look[1]), 99, 14, 575, 294);
  if (look[2]) {
    c.strokeStyle = look[2] === 1 ? color : rims[look[2]];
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
      `<h3>${say('w_gate')}</h3><div class="perks">${PERKS.map((p) => `<div style="--hue:${p.hue}">${glyph(p.id)}<span>${esc(perkText(p))}</span></div>`).join('')}</div><div class="row">${button('low', 'low', opts.low ? 'on' : '')}${button('soundtrack', 'music', opts.music ? 'on' : '')}</div>`,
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
  if (c.who != null) return CAST[c.who].name;
  return c.i === idx
    ? txt('you')
    : c.human
      ? seats[c.i]?.name || 'P' + (c.i + 1)
      : ['ION', 'KAI', 'ZIA', 'NOVA'][c.i];
}
function finish() {
  if (active.ev) {
    finishEvent();
    return;
  }
  let g = active;
  stage = 'result';
  paused = false;
  motor(null);
  leaveRoad();
  let me = g.cars[idx];
  recordRun(g, me);
  let results = rank(g)
    .map((c, j) =>
      row(j + 1, driver(c), c.done ? clockText(c.done) : 'DNF', idx === c.i, rigs[c.load[0]].name),
    )
    .join('');
  sheet(
    'finish',
    `<div class="tag">${courses[g.t].name}　/　3 × ${(courses[g.t].len / 1000).toFixed(2)} KM</div><div class="list">${results}</div><div class="meta" style="margin-top:14px">${L('best')}<span>${best(g.t)}</span></div>${button('board', 'board' + g.t, 'wide', 'board')}<div class="row">${net ? button('home') : button('records', 'records')}${net ? (host ? button('lobby', 'lobby', 'primary') : `<button disabled>${L('waiting')}</button>`) : button('retry', 'play', 'primary')}</div>`,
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
      ? `${tracks()}<p>${say('stock')}</p>${button('create', 'create', 'wide primary')}<div class="row"><input id="code" placeholder="${L('code')}" maxlength="8" autocapitalize="characters" autocomplete="off">${button('join')}</div>`
      : `<p>${L('offline')}</p>${button('back', 'close', 'wide primary')}`,
    'close',
    inLeaf,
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
  seenHost = resting = held = dozing = false;
  roomRun = holdUntil = 0;
  backAt = -1e9;
}
function lobby() {
  if (!net) return;
  stage = 'lobby';
  mode = 'net';
  active = null;
  leaveRoad();
  $('menu').hidden = true;
  $('bg').hidden = false;
  motor(null);
  sheet(
    'online',
    `<div class="tag">${L('code')}</div><div id="roomid">${esc(rid.toUpperCase())}</div><div class="meta">${courses[track].name}<span>3 × ${(courses[track].len / 1000).toFixed(2)} KM</span></div>
 <div class="list" id="slots"></div>${host ? button('invite', 'invite', 'wide') : ''}<div id="guestlink"></div>
 <div class="row">${button('garage', 'stock')}${host ? button('play', 'start', 'primary') : button('ready', 'ready', ready ? 'on' : '')}</div>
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
  if (start) {
    start.disabled = dozing || !seats[0] || seats.slice(1).some((s) => s && !s.ready);
    start.textContent = txt(dozing ? 'moment' : 'play');
  }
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
    ? JSON.stringify({ v: NETV, stage, g: active, hold: roomHeld(performance.now()) ? 1 : 0 }, (_, v) =>
        typeof v === 'number' ? Math.round(v * 1000) / 1000 : v,
      )
    : '';
  net.send(JSON.stringify({ id: pid, v: NETV, load: opts.load, track, host, ready, keys: keymask(), seat: host ? 0 : idx, busy: host && stage === 'race', frame }));
}
// Every field that the host sends is checked before it is drawn or driven
const CARNUMBERS = Object.keys(car(0, [0, 0, 0, 0], false)).filter((k) => !['human', 'load'].includes(k));
function goodFrame(f) {
  if (!f || typeof f !== 'object' || !['lobby', 'race', 'result'].includes(f.stage)) return false;
  const g = f.g;
  if (f.stage === 'lobby') return true;
  if (!g || !courses[g.t] || ![g.time, g.end, g.limit].every(Number.isFinite) || g.ev || g.gates || !Array.isArray(g.cars) || g.cars.length !== 4) return false;
  return g.cars.every((c, i) => {
    if (!c || c.i !== i || c.m || c.ai || c.who != null || !CARNUMBERS.every((k) => Number.isFinite(c[k]))) return false;
    if (Math.abs(c.x) > 9 || c.v < 0 || c.v > 600 || Math.abs(c.z) > 1e5 || c.lap < 1 || c.lap > 3) return false;
    if (![c.lane || 0, c.hop || 0, c.hops || 0].every(Number.isFinite)) return false;
    c.human = !!c.human;
    c.load = cleanLoad(c.load);
    return true;
  });
}
function onNet(msg) {
  const state = JSON.parse(msg),
    now = performance.now();
  if (state.run !== roomRun) {
    if (roomRun) backAt = now;
    roomRun = state.run;
  }
  resting = !!state.rest;
  seats = state.slots;
  const i = seats.findIndex((s) => s?.id === pid);
  if (i < 0) return;
  if (!seats[0]) {
    if (seenHost && now - backAt > 4500) lost();
    return;
  }
  netTime = now;
  if (stage !== 'race') idx = i;
  seenHost = true;
  if (!host && (seats[0].v || 0) !== NETV) {
    lost('version');
    return;
  }
  if (stage === 'joining') {
    track = seats[0].track;
    lobby();
  }
  if (stage === 'lobby' && now - backAt > 1500) updateSeats();
  if (host && stage === 'race' && now - backAt > 4000)
    for (let c of active.cars) if (c.human && !isBack(c)) c.human = false;
  if (host || !state.frame) return;
  const frame = JSON.parse(state.frame),
    g = frame.g;
  if (!goodFrame(frame)) return;
  if (frame.stage === 'lobby') {
    if (stage !== 'lobby') {
      ready = false;
      lobby();
      send();
    }
    return;
  }
  const mine = g ? g.cars.findIndex((c) => c.pid === pid) : -1;
  if (!ready || !g?.cars[mine]?.human) return;
  held = !!frame.hold;
  if (frame.stage === 'race') {
    recordRun(g, g.cars[mine]);
    if (stage !== 'race') {
      idx = mine;
      enter(g);
    } else {
      // The picture of the host is a little old when it arrives. It is driven on
      // to the own clock, so that no car jumps back.
      const ahead = active.time - g.time,
        input = roomInput(g);
      if (!held && ahead < 1.6) for (let n = Math.round(ahead * 92); n > 0; n--) step(g, input, 0.01);
      if (!held && Math.abs(active.time - g.time) < 0.25) evenOut(g, active);
      active = g;
    }
    seatTime = now;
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
    // A room that starts afresh needs seven seconds before it answers
    setTimeout(() => {
      if (session === e && stage === 'joining') lost('bad');
    }, 11500);
  } catch {
    if (session === e) lost('bad');
  }
}
// The keys of every car in a room race, found by driver and not by seat. When
// nothing was heard for a moment, the others keep to the road by themselves.
function roomInput(g) {
  const deaf = performance.now() - netTime > 350;
  return g.cars.map((c) => {
    if (c.i === idx) return decode(keymask());
    if (deaf && c.human && !c.done) return [...robot(g, c).slice(0, 2), false, false];
    return decode((c.pid && seats.find((s) => s?.id === c.pid)?.keys) || 0);
  });
}
// What this screen guessed wrongly is evened out over a few frames
function evenOut(g, was) {
  for (const c of g.cars) {
    const o = was.cars[c.i],
      dz = o.z - c.z,
      dx = o.x - c.x;
    if (Math.abs(dz) > 60 || Math.abs(dx) > 6 || c.out !== o.out) continue;
    c.z += dz - cap(dz * 0.2, -2.2, 2.2);
    c.x += dx * (c.i === idx ? 0.7 : 0.6);
  }
}
let sent = 0,
  sentKeys = 0;
setInterval(() => {
  if (!net) return;
  const now = performance.now(),
    race = stage === 'race',
    mask = keymask();
  if (now - netTime > 12000) {
    lost();
    return;
  }
  if (stage === 'lobby') {
    const doze = resting || now - netTime > 1900 || now - backAt < 1500;
    if (doze !== dozing) {
      dozing = doze;
      updateSeats();
    }
  }
  // A new key goes out at once, everything else keeps the beat of the room
  if (now - sent > (race ? (host ? 40 : 130) : 550) || (race && !host && mask !== sentKeys && now - sent > 20)) {
    sent = now;
    sentKeys = mask;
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
  taskHTML = '';
  chips = [0, -9];
  put('task', '');
  put('fxlog', '');
  $('raceui').classList.toggle('solo', g.cars.length === 1);
  $('raceui').classList.toggle('career', !!g.ev);
  keys = 0;
  touchKeys = {};
  ann = 0;
  fit();
  document.querySelectorAll('.pressed').forEach((b) => b.classList.remove('pressed'));
}
function launch() {
  if (!net) {
    idx = 0;
    mode = 'records';
    begin(race(track, [opts.load]));
    return;
  }
  if (!readyArt) {
    toast('loading');
    return;
  }
  let g = race(track, seats.map((v) => v?.load));
  for (let c of g.cars) c.pid = seats[c.i]?.id;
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
    `${net ? `<div class="tag">LIVE　●　${clockText(active.time)}</div>` : ''}${active.ev && active.ev.n >= 0 ? `<ul class="goals">${goalsOf(active.ev.n, active.ev.help).map((q) => `<li>${glyph('star')}<span>${esc(goalText(q))}</span></li>`).join('')}</ul>` : `<p>${L('hint' + courses[active.t].world)}</p>`}${button('resume', 'pause', 'wide primary')}${net ? '' : `<div class="row">${mode === 'free' ? button('garage', 'freegarage') : button('retry', 'again')}</div>`}<div class="row">${button('sound', 'toggle', opts.sound ? 'on' : '')}${button('low', 'low', opts.low ? 'on' : '')}${button('leave', mode === 'free' ? 'freehome' : 'home')}</div>`,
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
    } else m.arc(0, 0, v.out ? 0 : 10, 0, tau);
    m.fillStyle = v.i === idx ? '#c1ff17' : paints[v.load[1]];
    m.fill();
    m.strokeStyle = '#001025';
    m.lineWidth = 3;
    m.stroke();
    m.restore();
  }
}
// What an event asks for, with a star for every aim that holds right now
let taskHTML = '',
  chips = [0, -9];
function holdsNow([w, n], g, me) {
  const place = rank(g).indexOf(me) + 1,
    other = g.cars.reduce((a, c) => (c !== me && !c.out && (!a || c.z > a.z) ? c : a), null);
  if (w === 'place') return place <= n;
  if (w === 'walls') return (me.walls || 0) <= n;
  if (w === 'time') return (me.done || g.time) <= n;
  if (w === 'score') return (me.score || 0) >= n;
  if (w === 'left') return g.ev.clock > 0 && g.ev.clock >= n;
  if (w === 'passes') return (me.passes || 0) >= n;
  return place === 1 && (!other || (me.z - other.z) / Math.max(20, me.v / 3.6) >= n);
}
function taskView(g, me) {
  const e = g.ev;
  if (!e || e.n < 0) return '';
  let top = '';
  if (e.kind === 'drift') {
    const run = Math.round((e.run || 0) * (e.mult || 1)),
      lost = e.lost && g.time - e.lost[1] < 1.1;
    top = `<strong>${Math.round(me.score || 0)}</strong><em class="${lost ? 'bad' : run ? 'run' : ''}">${lost ? '−' + e.lost[0] : run ? '+' + run + ' ×' + e.mult : e.bank && g.time - e.bank[1] < 1.1 ? '+' + e.bank[0] : ''}</em>`;
  } else if (e.kind === 'check') {
    const plus = e.plus && g.time - e.plus[1] < 1.3;
    top = `<strong class="${e.clock < 5 ? 'bad' : ''}">${Math.max(0, e.clock).toFixed(1)}</strong><em class="run">${plus ? '+' + e.plus[0].toFixed(1) : ''}</em>`;
  } else if (e.kind === 'out' && !me.done) {
    const run = g.cars.filter((c) => !c.out && !c.done),
      behind = run.length > 1 && run.every((c) => c === me || c.z > me.z);
    top = `<em class="${behind ? 'bad' : ''}">${behind ? say('out') + ' ?' : ''}</em>`;
  }
  const list = goalsOf(e.n, e.help),
    next = list.findIndex((q) => !holdsNow(q, g, me));
  return `${top}<ul>${list
    .map((q, i) => `<li class="${i === next ? 'now' : holdsNow(q, g, me) ? 'met' : ''}">${glyph('star')}<span>${esc(goalText(q))}</span></li>`)
    .join('')}</ul>`;
}
// Effects and gate perks pop up by name when they fire
function chip(name, text, a, b, symbol = '') {
  // One that is still showing stays a little longer instead of showing twice
  let el = [...$('fxlog').children].find((o) => o.dataset.name === name);
  const fresh = !el;
  if (fresh) {
    el = document.createElement('div');
    el.dataset.name = name;
    el.style.cssText = `--a:${a};--b:${b}`;
    el.innerHTML = `${symbol}<strong>${esc(name)}</strong><span>${esc(text)}</span>`;
    $('fxlog').append(el);
  } else for (const q of el.getAnimations()) q.currentTime = 300;
  clearTimeout(el.timer);
  while ($('fxlog').children.length > 2) $('fxlog').firstChild.remove();
  el.timer = setTimeout(() => el.remove(), 2100);
  return fresh;
}
function showEffects(g, c) {
  const m = c.m;
  if (!m) return;
  for (const [id, at] of m.show) {
    if (at <= chips[1]) continue;
    if (EFFECT[id]) {
      const [a, b] = fxColors(id);
      if (chip(fxName(id), EFFECT[id].what.map((w) => doText(w)).join(' · '), a, b) && at > 0.5) tone(880, 0.09, 0.03, 'triangle', 1320);
    }
  }
  if (m.show.length) chips[1] = Math.max(chips[1], m.show[m.show.length - 1][1]);
  if (c.perk && c.perk[1] > chips[0]) {
    chips[0] = c.perk[1];
    const p = PERKS.find((v) => v.id === c.perk[0]);
    chip(perkText(p), '', p.hue, p.hue, glyph(p.id));
    tone(660, 0.16, 0.07, 'triangle', 1320);
  }
}
function hud(g, c, now, still) {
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
  $('center').classList.toggle('say', still);
  $('center').textContent =
    still ? txt('moment') : tm < -0.01 ? Math.min(3, Math.ceil(-tm)) : tm < 0.82 ? txt('go') : c.done ? 'P' + pos : '';
  showEffects(g, c);
  if (now - lastHUD < 65) return;
  lastHUD = now;
  const laps = g.laps || 3,
    task = taskView(g, c);
  if (task !== taskHTML) put('task', (taskHTML = task));
  put('pos', `<b>${pos}</b> / ${g.cars.length}`);
  $('lap').textContent = laps > 9 ? '' : txt('lap') + ' ' + Math.min(c.lap, laps) + '/' + laps;
  $('guard').innerHTML = c.shield > 0 ? glyph('shield').repeat(c.shield) : '';
  const tip = g.ev && g.ev.n >= 0 ? tipOf(g.ev.n) : '';
  $('tip').textContent = tip && tm < 6.5 && !c.done ? txt(tip) : '';
  put(
    'stand',
    order
      .map((v, j) => {
        let diff = Math.round(c.z - v.z),
          tag = v.out
            ? txt('out')
            : v.done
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
                : courses[g.t].world === 2 && Math.abs(roll(g.t, c.z)) > 0.38
                  ? txt('mag')
                  : '';
  if (c.last && !c.done && tm - c.last < 1.7 && laps < 9) $('info').textContent = txt('lap') + ' ' + c.lap + ' / ' + laps;
  if (c.out) $('info').textContent = txt('out');
  drawMini(g);
}
function tick(now) {
  requestAnimationFrame(tick);
  if (stage !== 'race') menuView(now);
  if (stage !== 'race' || paused || !readyArt) return;
  let g = active,
    c = g.cars[idx],
    dt = Math.min(0.3, (now - lastTick) * 0.001);
  lastTick = now;
  dtCarry += Math.max(0, dt);
  const still = roomHeld(now),
    input = net ? roomInput(g) : g.cars.map((v, i) => decode(i === idx ? keymask() : 0));
  if (still) dtCarry = 0;
  if (!net || host || now - seatTime < RIDE) {
    while (dtCarry >= 0.01) {
      step(g, input, 0.01);
      dtCarry -= 0.01;
    }
  } else dtCarry = 0;
  if (!g.ev && (!net || host)) recordRun(g, c);
  if (!net && c.done && !g.end && g.time - c.done > (g.ev ? 1.3 : 2.2)) {
    // Resolve the remaining AI times without delaying the results screen.
    while (!g.end) step(g, input, 0.01);
  }
  scene(g, idx);
  hud(g, c, now, still);
  motor(still ? null : c, g);
  if (g.end && (!net || host)) {
    finish();
    send();
  }
}
function dismiss() {
  if (stage === 'result') {
    if (panel === 'reveal') result(true);
    else if (last && mode === 'career') result();
    else finish();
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
function wear(id) {
  const b = own().b,
    n = +id.slice(1),
    look = 'nwlfs'.indexOf(id[0]);
  if (id[0] === 'p') b.parts[slotOf(n)] = n;
  else if (id[0] === 'r') b.rig = n;
  else if (look >= 0) b.look[look] = n;
  keeper.save();
}
// Buttons whose names end in a number
const NUMBERED = {
  event: (n) => eventPage(n),
  league: (n) => (leagueOpen(own(), n) ? leagues(n) : toast('first')),
  card: (n) => {
    view.card = view.card === n ? null : n;
    eventPage(view.event, true);
  },
  slot: (n) => {
    // What was just looked at is no longer new
    markSeen('p', view.slot);
    view.info = null;
    garage('parts', n);
  },
  info: (n) => {
    view.info = view.info === n ? null : n;
    garage('parts');
  },
  part: (n) => {
    const b = own().b,
      s = slotOf(n);
    b.parts[s] = b.parts[s] === n ? null : n;
    keeper.save();
    garage('parts', s);
  },
  rig: (n) => {
    own().b.rig = n;
    keeper.save();
    garage('rig');
  },
  board: (n) => board(n),
  drivenew: (n) => {
    own().b.rig = n;
    keeper.save();
    testDrive(EVENTS[view.event].t);
  },
};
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
  const [, verb, num] = a.match(/^([a-z]+?)(\d+)$/) || [];
  if (NUMBERED[verb]) {
    NUMBERED[verb](+num);
    return;
  }
  if (verb === 'track') {
    if (!courseOpen(own(), +num)) {
      toast('', sourceText('t' + num));
      return;
    }
    opts.track = track = +num;
    save();
    if (panel === 'online') online();
    else recordsMenu();
    return;
  }
  if (verb === 'show') {
    board(+num);
    return;
  }
  if (a.startsWith('set')) {
    const [k, v] = a.slice(3).split('_').map(Number);
    opts.load[k] = v;
    save();
    if (panel === 'records') {
      recordsMenu();
      return;
    }
    let top = $('overlay').firstChild.scrollTop;
    stockGarage();
    $('overlay').firstChild.scrollTop = top;
    return;
  }
  if (a.startsWith('look')) {
    own().b.look[+a[4]] = +a.slice(5);
    keeper.save();
    garage('look');
    return;
  }
  if (a.startsWith('fx_')) {
    view.fx = a.slice(3);
    garage('parts');
    return;
  }
  if (a.startsWith('why')) {
    $('why').textContent = itemName(a.slice(3)) + ' — ' + sourceText(a.slice(3));
    return;
  }
  if (a.startsWith('wear')) {
    wear(a.slice(4));
    const s = last && stage === 'result' ? last : null;
    if (!s) return garage();
    // Only the newest piece of a kind stays marked as fitted
    const now = [...new Set([...s.fitted, a.slice(4)])];
    s.fitted = now.filter((id) => (id[0] === 'p' ? own().b.parts[slotOf(+id.slice(1))] === +id.slice(1) : id[0] === 'r' ? own().b.rig === +id.slice(1) : own().b.look['nwlfs'.indexOf(id[0])] === +id.slice(1)));
    const top = $('overlay').firstChild.scrollTop;
    result();
    $('overlay').firstChild.scrollTop = top;
    return;
  }
  if (a.startsWith('tab')) {
    if (panel === 'garage') markSeen(TABKINDS[view.tab]);
    garage(a.slice(3));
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
      if (active && active.ev && stage === 'race' && mode === 'free') {
        leaveFree('home');
        break;
      }
      disconnect();
      if (mode !== 'net' || stage === 'home') mode = 'career';
      home();
      break;
    case 'play':
      launch();
      break;
    case 'start':
      if (net) launch();
      else runEvent(view.event);
      break;
    case 'helped':
      runEvent(view.event, { help: true });
      break;
    case 'go':
      go();
      break;
    case 'again':
      again();
      break;
    case 'try':
      markSeen(TABKINDS[view.tab]);
      testDrive(EVENTS[nextEvent(own())].t);
      break;
    case 'freegarage':
      leaveFree('garage');
      break;
    case 'freehome':
      leaveFree('home');
      break;
    case 'seen':
      result(true);
      break;
    case 'backresult':
      result();
      break;
    case 'career':
      if (stage === 'result') home();
      leagues(stage === 'home' && panel !== 'event' ? leagueOf(nextEvent(own())) : view.league);
      break;
    case 'book':
      book('fx');
      break;
    case 'unlocks':
      if (stage === 'result') home();
      book('items');
      break;
    case 'records':
      if (stage === 'result') home();
      recordsMenu();
      break;
    case 'stock':
      stockGarage();
      break;
    case 'closestock':
      if (stage === 'lobby') {
        lobby();
        send();
      } else recordsMenu();
      break;
    case 'closegarage':
      markSeen(TABKINDS[view.tab]);
      home();
      break;
    case 'pause':
      pause();
      break;
    case 'garage':
      if (stage === 'result') home();
      garage(freshItems().some((id) => id[0] === 'p') || !freshItems().length ? 'parts' : view.tab);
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
  if (e.code === 'KeyR' && !e.repeat && !net && (stage === 'race' || (stage === 'result' && panel === 'result'))) {
    hidePanel();
    again();
    return;
  }
  // Enter presses the big button of whatever is open
  if (e.key === 'Enter' && !e.repeat && stage !== 'race' && e.target.tagName !== 'BUTTON') {
    const main = document.querySelector(panel ? '#overlay .primary:not(:disabled)' : '#menu .primary');
    if (main) main.click();
    return;
  }
  if (stage === 'race' && !panel && bindings[e.code]) {
    e.preventDefault();
    keys |= bindings[e.code];
    return;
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
// Sheets of small pictures for the menus
document.documentElement.style.setProperty('--parts', `url("${assets.url('parts')}")`);
document.documentElement.style.setProperty('--rivals', `url("${assets.url('rivals')}")`);
keeper.onChange(() => {
  const o = keeper.doc.o;
  if (o) {
    Object.assign(opts, { sound: o.sound, music: o.music, low: o.low, load: o.load });
    if (o.lang && !manual) {
      manual = true;
      opts.lang = o.lang;
      setLang(o.lang);
    }
  }
  if (stage === 'home' && !panel) home();
  if (keeper.damaged()) toast('damaged');
});
if (parent === window) keeper.local();
fit();
setLang(opts.lang || 'ko');
home();
requestAnimationFrame(tick);
const artReady = graphics()
  .then(() => {
    if (stage === 'home' && !panel) home();
    if (panel === 'garage') garage();
    if (keeper.damaged()) toast('damaged');
  })
  .catch(() => toast('loading'));
if (parent !== window)
  leaf.context.then((context) => {
    inLeaf = true;
    if (!manual) {
      setLang(context.language || 'en');
      if (stage === 'home' && !panel) home();
    }
    if (!context.guest) keeper.member();
    if (context.guest) {
      keeper.guest();
      guest = context.room;
      connect(guest, false);
    }
  });
