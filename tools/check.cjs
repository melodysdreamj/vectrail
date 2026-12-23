// Tests of the rules, the saves, the database and the texts.
//   node --test tools/check.cjs
const test = require('node:test'),
  assert = require('node:assert'),
  crypto = require('node:crypto'),
  fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path'),
  vm = require('node:vm'),
  { spawnSync } = require('node:child_process');
const { person, PEOPLE, V } = require('./bots.cjs'),
  { load } = require('./rules.cjs');
const root = path.join(__dirname, '..'),
  ui = path.join(root, 'ui'),
  read = (f) => fs.readFileSync(path.join(root, f), 'utf8'),
  scripts = fs.readdirSync(ui).filter((f) => f.endsWith('.js') && !['locales.js', 'bridge.js'].includes(f)),
  manifest = JSON.parse(read('leafen-service-app.json'));

// Course, car, ticks, finish time and a digest of the whole race, taken from
// version 1.0.1. Ranked and online races must never leave these numbers. They
// were taken on Windows and hold to the last digit only there: sines and powers
// round differently elsewhere. So 1.0.1's own rules, from its tag, drive the
// same races beside today's on any system.
const STOCK = [
  [0, 0, 10839, '87.28', '43025e6488b638bb'],
  [0, 1, 10728, '85.60', '39a568ea1ceba8a3'],
  [0, 2, 10753, '81.66', '8035c035a2725e2a'],
  [1, 0, 11655, '98.61', 'f5a38e7205c73864'],
  [1, 1, 11655, '98.81', '9c3c4e08ea8ff4e2'],
  [1, 2, 12430, '90.16', 'e036c90cdc549919'],
  [2, 0, 11419, '91.19', 'df2f16151c0dfd39'],
  [2, 1, 11411, '88.11', '68a525151e550766'],
  [2, 2, 11999, '84.79', '2747b173f9a3ef6c'],
];
function stockRace(rules, t, rig) {
  const g = rules.race(t, [[rig, 1, 2, 3], rig === 2 ? [1, 2, 0, 1] : undefined]),
    r = V.dice(t * 100 + rig * 10),
    h = crypto.createHash('sha1');
  let k = [0, false, false, false],
    n = 0;
  while (!g.end) {
    if (n % 6 === 0) {
      const q = rules.robot(g, g.cars[0]);
      k = [q[0] > 0.25 ? 1 : q[0] < -0.25 ? -1 : 0, q[1] || r() < 0.1, q[2] || r() < 0.15, r() < 0.02];
    }
    rules.step(g, [k, rig === 2 ? [-k[0], k[2], k[1], false] : undefined], 0.01);
    if (n++ % 50 === 0) h.update(JSON.stringify(g));
  }
  h.update(JSON.stringify(g));
  return [n, g.cars[0].done.toFixed(2), h.digest('hex').slice(0, 16)];
}
test('standard cars drive exactly as in version 1.0.1', { skip: process.platform !== 'win32' && 'the numbers were taken on Windows' }, () => {
  for (const [t, rig, ...told] of STOCK) assert.deepEqual(stockRace(V, t, rig), told, `course ${t}, car ${rig}`);
});
const old = spawnSync('git', ['show', 'v1.0.1:ui/sim.js'], { cwd: root, encoding: 'utf8' });
test("standard cars drive exactly as 1.0.1's own rules", { skip: old.status !== 0 && 'needs git and the tag v1.0.1' }, () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'vectrail-'));
  try {
    fs.writeFileSync(path.join(folder, 'sim.js'), old.stdout);
    const before = load(folder);
    for (const [t, rig] of STOCK) assert.deepEqual(stockRace(V, t, rig), stockRace(before, t, rig), `course ${t}, car ${rig}`);
  } finally {
    fs.rmSync(folder, { recursive: true });
  }
});
// ---- effects --------------------------------------------------------------
// The smallest build that brings an effect out
function buildFor(e) {
  const parts = [null, null, null, null, null],
    { link, set, count, rig } = e.need;
  if (link) [parts[1], parts[2]] = [8 + link[0], 16 + link[1]];
  else [0, 2, 4, 1, 3].slice(0, count).forEach((s) => (parts[s] = s * 8 + set));
  return { rig: rig ?? 0, parts, look: [0, 0, 0, 0, 0] };
}
// Races, drifts, jumps, ramps and gates, with people who also make mistakes
const PLACES = [[37, 'average'], [36, 'new'], [39, 'skilled'], [30, 'average'], [16, 'skilled'], [31, 'new'], [34, 'skilled'], [23, 'new'], [38, 'skilled'], [28, 'average']];
function drive(n, who, seed, build, without) {
  const g = V.startEvent(n, build, { seed }),
    m = g.cars[0].m,
    keys = person(PEOPLE[who], seed * 131 + n, V.EVENTS[n].kind === 'drift');
  if (without) m.fx = m.fx.filter((f) => f.id !== without);
  while (!g.end) {
    V.step(g, [keys(g, g.cars[0])], 0.01);
    const c = g.cars[0];
    assert.ok(c.energy >= 0 && c.energy <= 100 && c.v >= 0 && c.v <= 680 && c.shield <= 3 && m.show.length <= 12 && Number.isFinite(c.x + c.z + c.v), 'a car left its limits');
  }
  return g;
}
test('all 61 effects come out, fire in a drive and change it', () => {
  assert.equal(V.EFFECTS.length, 61);
  const silent = [];
  for (const e of V.EFFECTS) {
    const b = buildFor(e);
    assert.ok(V.activeEffects(b.rig, b.parts).some((f) => f.id === e.id), `${e.id} is not switched on by its parts`);
    let ok = false;
    for (let i = 0; i < PLACES.length * 3 && !ok; i++) {
      const [n, who] = PLACES[i % PLACES.length],
        g = drive(n, who, i + 1, b);
      if (!g.cars[0].m.found[e.id]) continue;
      const state = (q) => JSON.stringify([q.time, q.cars[0].z, q.cars[0].v, q.cars[0].energy, q.cars[0].shield, q.cars.map((c) => c.done)]);
      ok = state(g) !== state(drive(n, who, i + 1, b, e.id));
    }
    if (!ok) silent.push(e.id);
  }
  assert.deepEqual(silent, []);
});
test('parts: eight traits in five slots, every pair of traits has its own link', () => {
  assert.equal(V.PARTS.length, 40);
  const ids = new Set();
  for (let a = 0; a < 8; a++) for (let b = a; b < 8; b++) ids.add(V.linkOf([a, 8 + b, null, null, null], 0, 1).id);
  assert.equal(ids.size, 36);
  assert.equal(new Set(V.EFFECTS.map((e) => JSON.stringify([e.when, e.n, e.what]))).size, 61, 'two effects do the same');
});

// ---- career ---------------------------------------------------------------
test('events: goals get harder, courses are all used', () => {
  assert.equal(V.EVENTS.length, 42);
  V.EVENTS.forEach((e, n) => {
    assert.equal(e.goals.length, 3);
    const [a, b, c] = e.goals.map((g) => g[1]);
    if (e.kind === 'time') assert.ok(a > b && b > c && e.best < c, `event ${n}`);
    if (['drift', 'check'].includes(e.kind)) assert.ok(a < b && b < c, `event ${n}`);
  });
  assert.equal(new Set(V.EVENTS.map((e) => e.t)).size, V.courses.length);
});
// A save as version 2.1.0 wrote it, half way through: 21 events won, with the
// totals (n) and the seen unlocks (s) that later versions no longer read
const HALF = {
  v: 1,
  e: Object.fromEntries([...Array(21).keys()].map((n) => [n, [1 + (n % 3), 61000 + n, n % 2, 2 + (n % 4), 0]])),
  f: ['L01', 'L13', 'L22', 'T4', 'F2', 'R1'].filter((id) => V.EFFECT[id]),
  n: { passes: 212, jump: 77, score: 183000 },
  s: ['p1', 'r2', 'n14', 'w3', 'l5', 'f1', 's2', 't3'],
  u: 40,
  b: { rig: 3, parts: [4, 10, 19, 26, 38], look: [6, 2, 3, 1, 1] },
  o: { sound: true, music: false, low: false, lang: 'ko', load: [1, 6, 2, 3, 1, 1] },
};
const same = (a, b, told) => assert.equal(JSON.stringify(a), JSON.stringify(b), told);
test('everything is open from the first start, with an empty and with an old save', () => {
  for (const start of [null, HALF]) {
    const d = V.readSave(start && JSON.stringify(start)).doc,
      named = start ? 'old save' : 'empty save';
    // Every car, part and look may be chosen and is kept
    const keep = (b) => same(V.cleanSave({ ...d, b }).b, b, named);
    V.rigs.forEach((_, rig) => keep({ rig, parts: [null, null, null, null, null], look: [0, 0, 0, 0, 0] }));
    V.PARTS.forEach((_, p) => keep({ rig: 0, parts: V.SLOTS.map((_, s) => (V.slotOf(p) === s ? p : null)), look: [0, 0, 0, 0, 0] }));
    [V.paints.length, V.rims.length, V.lights.length, 6, 6].forEach((many, i) => {
      for (let v = 0; v < many; v++) keep({ rig: 8, parts: [7, 15, 23, 31, 39], look: [0, 0, 0, 0, 0].map((_, j) => (i === j ? v : 0)) });
    });
    // Every event starts, with the car as it is and with the last car and parts
    for (const b of [d.b, { rig: 8, parts: [7, 15, 23, 31, 39], look: [23, 10, 16, 5, 5] }])
      V.EVENTS.forEach((e, n) => {
        const g = V.startEvent(n, V.cleanSave({ ...d, b }).b, { seed: 1 }),
          at = g.cars[0].z;
        for (let i = 0; i < 400; i++) V.step(g, [[0, false, false, false]], 0.01);
        assert.ok(g.t === e.t && g.time > 0 && g.cars[0].z > at, `${named}, event ${n}`);
        // Its result counts, whatever was won before
        const w = V.cleanSave(d);
        V.settle(w, g, { ...V.judge(g), stars: 1 });
        assert.ok(V.starsOf(w, n) >= 1, `${named}, event ${n}`);
      });
    // Every course for a test drive
    V.courses.forEach((_, t) => assert.equal(V.startFree(t, d.b).t, t));
  }
});
test('an old save keeps its stars, results, effects, car and settings', () => {
  const { doc, damaged } = V.readSave(JSON.stringify(HALF));
  assert.ok(!damaged);
  const { n, s, ...rest } = HALF;
  for (const k of Object.keys(rest)) assert.deepEqual(JSON.parse(JSON.stringify(doc[k])), rest[k], k);
  same(V.mergeSave(doc, HALF), V.mergeSave(HALF, doc), 'a new and an old device join');
});
test('the next event: in order, from the last one driven, back to what was left out', () => {
  const d = V.freshSave();
  for (let n = 0; n < 42; n++) {
    assert.equal(V.nextEvent(d), n);
    d.e[n] = [n === 7 ? 2 : 3, 1, 0, 1, 0];
  }
  assert.equal(V.nextEvent(d), 7, 'then the one that still misses a star');
  d.e[7][0] = 3;
  assert.equal(V.nextEvent(d), 41, 'then the last one');
  const e = V.freshSave();
  assert.equal(V.nextEvent(e, 30), 30);
  e.e[30] = [1, 1, 0, 1, 0];
  assert.equal(V.nextEvent(e, 30), 31);
  for (let n = 31; n < 42; n++) e.e[n] = [1, 1, 0, 1, 0];
  assert.equal(V.nextEvent(e, 41), 0);
});
test('the parts offered to a new driver: one for every slot', () => {
  same([...V.STARTER].map(V.slotOf).sort(), [0, 1, 2, 3, 4]);
});

// ---- saves ----------------------------------------------------------------
const played = (list, more = {}) => ({ ...V.freshSave(), e: Object.fromEntries(list), ...more });
test('two devices: joining keeps everything that either of them earned', () => {
  const a = played([[0, [3, 70000, 0, 4, 0]], [1, [1, 65000, 0, 2, 0]], [2, [2, 4000, 0, 3, 0]]], { f: ['L13'], u: 5 }),
    b = played([[0, [1, 68000, 1, 2, 0]], [2, [1, 5200, 0, 6, 1]], [3, [2, 64000, 0, 1, 0]]], { f: ['L01'], u: 9 });
  const m = V.mergeSave(a, b);
  assert.deepEqual([...m.e[0]], [3, 68000, 1, 4, 0], 'best time is the smaller one');
  assert.deepEqual([...m.e[2]], [2, 5200, 0, 6, 0], 'best drift is the larger one');
  assert.deepEqual([m.e[1][0], m.e[3][0]], [1, 2]);
  assert.deepEqual([...m.f].sort(), ['L01', 'L13']);
  const again = V.mergeSave(m, a);
  assert.equal(JSON.stringify(again), JSON.stringify(V.mergeSave(again, b)), 'joining twice changes nothing');
});
test('damaged and forged saves', () => {
  for (const text of ['{', '[]', '7', '{"v":2}', 'null', '"x"']) {
    const r = V.readSave(text);
    assert.ok(r.damaged && V.allStars(r.doc) === 0, text);
  }
  assert.ok(!V.readSave('').damaged);
  const d = V.cleanSave({ v: 1, e: { 0: [9, 1, 0, 0, 0], 99: [3, 1, 0, 0, 0], 1: 'x', 2: [2, 100, 0, 1, 0] }, f: ['nope', 'L00', 'L00', 3], b: { rig: 9, parts: [8, 7, 'a', null, 40], look: [24, 11, -1, 1.5, '1'] }, n: { evil: 1 }, s: ['<b>'], u: 1e99 });
  assert.deepEqual(Object.keys(d.e), ['2']);
  assert.deepEqual([...d.f], ['L00']);
  assert.deepEqual([d.b.rig, ...d.b.parts, ...d.b.look], [0, null, null, null, null, null, 0, 0, 0, 0, 0]);
  assert.deepEqual(Object.keys(d).sort(), ['b', 'e', 'f', 'u', 'v']);
  assert.equal(d.u, 0);
});
test('the fullest save stays under the limit', () => {
  const d = V.freshSave();
  V.EVENTS.forEach((_, n) => (d.e[n] = [3, 8999999, 1, 8999999, 8999999]));
  d.f = V.EFFECTS.map((e) => e.id);
  d.o = { sound: true, music: true, low: false, lang: 'zh-Hant', load: [2, 6, 3, 4, 5, 5] };
  assert.ok(JSON.stringify(V.cleanSave(d)).length < 8000);
});
test('database: old records survive, saves are guarded by their revision', () => {
  const { DatabaseSync } = require('node:sqlite'),
    db = new DatabaseSync(':memory:'),
    [first, ...later] = manifest.storage.migrations;
  assert.equal(first, 'CREATE TABLE records(course INTEGER NOT NULL, person TEXT NOT NULL, driver TEXT NOT NULL, ms INTEGER NOT NULL, car INTEGER NOT NULL, PRIMARY KEY(course,person))', 'a published migration was changed');
  db.exec(first);
  db.prepare('INSERT INTO records VALUES (0,?,?,90123,2)').run('u1', 'Old hand');
  for (const m of later) db.exec(m);
  assert.deepEqual({ ...db.prepare('SELECT * FROM records').get() }, { course: 0, person: 'u1', driver: 'Old hand', ms: 90123, car: 2 });
  // The very statements of the worker
  const go = read('worker/progress.go'),
    sql = [...go.matchAll(/change\("([^"]+)"/g)].map((m) => m[1]),
    [aside, insert, update] = ['damaged:', 'VALUES (?,1,?)', 'UPDATE progress'].map((s) => db.prepare(sql.find((q) => q.includes(s))));
  assert.equal(insert.run('u1', '{"v":1}').changes, 1);
  assert.equal(insert.run('u1', '{}').changes, 0, 'a new save must not replace an old one');
  assert.equal(update.run('{"v":1,"u":2}', 'u1', 1).changes, 1);
  assert.equal(update.run('{"v":1,"u":3}', 'u1', 1).changes, 0, 'an older revision must be refused');
  assert.equal(aside.run('u1').changes, 0);
  db.prepare("UPDATE progress SET doc='{broken' WHERE person='u1'").run();
  assert.equal(aside.run('u1').changes, 1);
  assert.equal(db.prepare("SELECT doc FROM progress WHERE person='damaged:u1'").get().doc, '{broken');
});

// ---- room frames ----------------------------------------------------------
test('frames of a room: whole ones pass, broken ones are dropped, size is small', () => {
  const src = read('ui/game.js'),
    from = src.indexOf('const CARNUMBERS'),
    to = src.indexOf('\n}\n', src.indexOf('function goodFrame', from)) + 3,
    sim = ['sim.js', 'tuning.js', 'drivers.js', 'career.js', 'progress.js'].map((f) => read('ui/' + f).replace(/^'use strict';/, '')).join('\n'),
    good = vm.runInNewContext(`${sim}\n${src.slice(from, to)}\ngoodFrame`, { console }),
    g = V.race(1, [[0, 1, 2, 3, 0, 0], [1, 1, 2, 3, 0, 0], [2, 1, 2, 3, 0, 0], [0, 6, 3, 4, 5, 5]]);
  for (let i = 0; i < 3000; i++) V.step(g, [[1, true, true, false]], 0.01);
  g.cars.forEach((c) => (c.pid = 'abcdef0123456789'));
  const frame = () => JSON.parse(JSON.stringify({ stage: 'race', g })),
    bad = (f) => {
      const q = frame();
      f(q);
      return good(q);
    };
  assert.ok(good(frame()));
  assert.ok(JSON.stringify({ stage: 'race', g }).length + 700 < 12500);
  for (const f of [(q) => (q.stage = 'x'), (q) => (q.g.t = 40), (q) => (q.g.time = null), (q) => q.g.cars.pop(), (q) => (q.g.cars[1].x = 99), (q) => (q.g.cars[1].v = 'fast'), (q) => (q.g.cars[2].lap = 9), (q) => (q.g.cars[3].m = {}), (q) => (q.g.ev = {}), (q) => (q.g.cars[0] = null)])
    assert.equal(bad(f), false, String(f));
});

test('the room loop never runs out of calls inside a race', () => {
  const go = read('worker/race.go'),
    beat = +go.match(/raceBeat\s+= (\d+) \* time.Millisecond/)[1],
    most = +go.match(/mostCalls = (\d+)/)[1],
    // The longest race and its countdown, a call to hear and one to answer
    race = ((330 + 3.2) * 1000 * 2) / beat;
  assert.ok(most + race < 36000 * 0.95, `${most} + ${race}`);
  assert.ok(1000 / beat <= 25);
  assert.equal([...go.slice(go.indexOf('func race()'), go.indexOf('var fastest')).matchAll(/roomNext|roomSend|tell\(\)|askRoom/g)].length, 3, 'one call to hear, one to tell, one to say goodbye');
});

// ---- texts and files ------------------------------------------------------
test('58 languages have the same texts, none empty, with the same places to fill', () => {
  const names = Object.keys(JSON.parse(read('tools/languages.json'))),
    en = JSON.parse(read('ui/locales/en.json')),
    holes = (s) => (s.match(/\{\w+\}/g) || []).sort().join();
  assert.equal(names.length, 58);
  const packed = vm.runInNewContext(read('ui/locales.js') + ';dictionary', {});
  for (const l of names) {
    const d = JSON.parse(read(`ui/locales/${l}.json`));
    assert.deepEqual(Object.keys(d).sort(), Object.keys(en).sort(), l);
    let same = 0;
    for (const k in en) {
      assert.ok(typeof d[k] === 'string' && d[k].trim(), `${l} ${k} is empty`);
      assert.equal(holes(d[k]), holes(en[k]), `${l} ${k}`);
      if (l !== 'en' && en[k].length > 14 && d[k] === en[k]) same++;
      assert.equal(packed[l][k], d[k], `run tools/pack-data.cjs (${l} ${k})`);
    }
    assert.equal(same, 0, `${l} still has English texts`);
  }
  // Every key that the game asks for by name exists
  const code = scripts.map((f) => read('ui/' + f)).join('\n');
  for (const [, k] of code.matchAll(/\b(?:say|words|txt|toast|L)\('(\w+)'[,)]/g)) assert.ok(k in en, `${k} is missing`);
  // So do the keys that are put together while playing
  const built = [
    ...V.courses.map((c) => 'hint' + c.world),
    ...V.EVENTS.map((e) => (e.kind === 'drift' ? 'drift' : 'k_' + e.kind)),
    ...V.EVENTS.filter((e) => e.tip && !['jump', 'draft'].includes(e.tip)).map((e) => 't_' + e.tip),
    ...V.EFFECTS.map((e) => 'w_' + e.when).filter((k) => k !== 'w_undefined'),
    ...[...Array(8).keys()].map((i) => 'p_' + i),
    ...[...Array(5).keys()].map((i) => 'q_' + i),
    ...[...Array(6).keys()].flatMap((i) => ['r_' + i, 'z_' + i]),
  ];
  for (const k of built) assert.ok(k in en, `${k} is missing`);
});
test('names of all effects in Korean and English', () => {
  const names = vm.runInNewContext(read('ui/names.js').replace(/^'use strict';/, '') + ';FXNAMES', {});
  for (const e of V.EFFECTS) assert.ok(names[e.id]?.[0] && names[e.id]?.[1], e.id);
  for (const i of [0, 1]) assert.equal(new Set(Object.values(names).map((n) => n[i])).size, 61);
});
test('files: readable, nothing embedded, no calls that an app window forbids', () => {
  const list = [...scripts.map((f) => 'ui/' + f), 'ui/locales.js', 'ui/bridge.js', 'ui/index.html', 'ui/style.css', ...fs.readdirSync(path.join(root, 'worker')).map((f) => 'worker/' + f)];
  for (const f of list) {
    const text = read(f);
    assert.ok(text.split('\n').every((l) => l.length <= 2000), `${f} has a very long line`);
    assert.ok(!/base64,[A-Za-z0-9+/]{200}/.test(text), `${f} has embedded data`);
  }
  for (const f of scripts) assert.ok(!/\b(fetch|XMLHttpRequest|Worker|WebAssembly|eval)\s*[(.]|new Function/.test(read('ui/' + f)), f);
  const page = read('ui/index.html');
  for (const [, f] of page.matchAll(/(?:src|href)="([^"]+)"/g)) assert.ok(fs.existsSync(path.join(ui, f)), f);
  let bytes = 0,
    files = 0;
  for (const f of fs.readdirSync(ui, { recursive: true, withFileTypes: true }))
    if (f.isFile()) {
      files++;
      bytes += fs.statSync(path.join(f.parentPath, f.name)).size;
    }
  assert.ok(files < 480 && bytes < 20e6, `${files} files, ${bytes} bytes`);
});
