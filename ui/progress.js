'use strict';
// Progress of the career: checking, merging and keeping a save.
//
// Three homes: the app database for a signed-in member (through the worker,
// which names the person itself), localStorage in a browser, and nothing but
// this visit for a guest. The database refuses a save that was made from an
// older revision; both saves are then joined and sent again, so nothing that
// was earned on another device gets lost.
const SAVE_LIMIT = 15000;
const count = (v, max) => Number.isInteger(v) && v >= 0 && v <= max;
// Returns a clean copy with only the known fields, or null
function cleanSave(q) {
  if (!q || typeof q !== 'object' || q.v !== 1) return null;
  const d = freshSave(),
    plain = (o) => o && typeof o === 'object' && !Array.isArray(o);
  if (plain(q.e))
    for (const n in q.e) {
      const r = q.e[n];
      if (!count(+n, EVENTS.length - 1) || !Array.isArray(r) || r.length !== 5) continue;
      const [stars, best, author, tries, losses] = r;
      if (count(stars, 3) && count(best, 9e6) && count(author, 1) && count(tries, 9e6) && count(losses, 9e6)) d.e[+n] = [stars, best, author, tries, losses];
    }
  if (Array.isArray(q.f)) d.f = [...new Set(q.f.filter((id) => typeof id === 'string' && EFFECT[id]))];
  if (plain(q.n)) for (const [w] of FEATS) if (count(q.n[w], 9e6)) d.n[w] = q.n[w];
  if (Array.isArray(q.s)) d.s = [...new Set(q.s.filter((id) => typeof id === 'string' && /^[rpnwlfst]\d{1,2}$/.test(id)))].slice(0, 160);
  if (count(q.u, 9e6)) d.u = q.u;
  if (plain(q.b)) d.b = q.b;
  if (plain(q.o)) d.o = { sound: q.o.sound !== false, music: q.o.music !== false, low: !!q.o.low, lang: /^[a-zA-Z-]{0,8}$/.test(q.o.lang || '') ? q.o.lang || '' : '', load: cleanLoad(q.o.load) };
  d.b = cleanBuild(d, d.b);
  return d;
}
// The build may only name things that are owned
function cleanBuild(d, b) {
  const have = new Set(owned(d)),
    f = freshSave().b,
    look = Array.isArray(b?.look) ? b.look : [],
    parts = Array.isArray(b?.parts) ? b.parts : [];
  return {
    rig: have.has('r' + b?.rig) ? b.rig : f.rig,
    parts: SLOTS.map((_, s) => (count(parts[s], 39) && slotOf(parts[s]) === s && have.has('p' + parts[s]) ? parts[s] : null)),
    look: ['n', 'w', 'l', 'f', 's'].map((k, i) => (count(look[i], 40) && have.has(k + look[i]) ? look[i] : f.look[i])),
  };
}
// Standard car of ranked and online races: rig, paint, rim, light, finish, trail
function cleanLoad(a) {
  return [2, paints.length - 1, rims.length - 1, lights.length - 1, 5, 5].map((m, i) => (Array.isArray(a) && count(a[i], m) ? a[i] : 0));
}
// Everything that either of two saves reached
function mergeSave(a, b) {
  const d = cleanSave(a),
    o = cleanSave(b);
  if (!d || !o) return d || o || freshSave();
  const late = o.u > d.u ? o : d;
  for (const n in o.e) {
    const x = d.e[n],
      y = o.e[n];
    d.e[n] = x
      ? [Math.max(x[0], y[0]), !x[1] || !y[1] ? x[1] || y[1] : (higher(+n) ? Math.max : Math.min)(x[1], y[1]), x[2] | y[2], Math.max(x[3], y[3]), Math.max(x[0], y[0]) ? 0 : Math.max(x[4], y[4])]
      : y;
  }
  d.f = [...new Set([...d.f, ...o.f])];
  for (const k in o.n) d.n[k] = Math.max(d.n[k] || 0, o.n[k]);
  d.s = [...new Set([...d.s, ...o.s])];
  d.u = Math.max(d.u, o.u);
  d.b = cleanBuild(d, late.b);
  if (late.o) d.o = late.o;
  return d;
}
// Text to save. Damaged text gives a fresh save and says so.
function readSave(text) {
  if (!text) return { doc: freshSave(), damaged: false };
  try {
    const doc = cleanSave(JSON.parse(text));
    if (doc) return { doc, damaged: false };
  } catch {}
  return { doc: freshSave(), damaged: true };
}

const keeper = (() => {
  const KEY = 'vectrail_career_1',
    BAD = 'vectrail_career_damaged';
  let doc = freshSave(),
    home = 'visit',
    rev = 0,
    known = false,
    busy = false,
    dirty = false,
    timer = 0,
    wait = 1200,
    hurt = false;
  let heard = () => {};
  function local() {
    let text = null;
    try {
      text = localStorage.getItem(KEY);
      localStorage.setItem(KEY + '_test', '1');
      localStorage.removeItem(KEY + '_test');
      home = 'local';
    } catch {
      return;
    }
    const r = readSave(text);
    hurt = r.damaged;
    if (r.damaged)
      try {
        // Put aside, so that it can still be repaired by hand
        localStorage.setItem(BAD, String(text).slice(0, 60000));
      } catch {}
    doc = r.doc;
  }
  // A member's save. Until the first reading worked nothing is written, so a
  // lost connection can never put an empty save over a full one.
  async function member() {
    home = 'member';
    try {
      const r = await leaf.run('progress', {});
      if (!r || !count(r.rev, 9e9)) throw Error('no save');
      rev = r.rev;
      known = true;
      wait = 1200;
      const before = JSON.stringify(doc);
      // The worker puts a damaged save aside before it writes a new one
      hurt = !!r.bad || !!(r.doc && !cleanSave(r.doc));
      if (r.doc) doc = mergeSave(r.doc, doc);
      if (doc.u && before !== JSON.stringify(doc)) dirty = true;
      heard();
      if (dirty) push();
    } catch {
      setTimeout(member, (wait = Math.min(30000, wait * 1.7)));
    }
  }
  async function push() {
    if (busy || !known) return;
    busy = true;
    dirty = false;
    try {
      const r = await leaf.run('keep', { rev, doc });
      if (r && r.ok) rev = r.rev;
      else if (r && count(r.rev, 9e9) && r.doc) {
        rev = r.rev;
        doc = mergeSave(r.doc, doc);
        dirty = true;
        heard();
      } else throw Error('refused');
      wait = 1200;
    } catch {
      dirty = true;
      clearTimeout(timer);
      timer = setTimeout(push, (wait = Math.min(30000, wait * 1.7)));
      busy = false;
      return;
    }
    busy = false;
    if (dirty) push();
  }
  function save(now = false) {
    if (home === 'local')
      try {
        localStorage.setItem(KEY, JSON.stringify(doc));
      } catch {}
    if (home !== 'member') return;
    dirty = true;
    clearTimeout(timer);
    timer = setTimeout(push, now ? 0 : 900);
  }
  return {
    get doc() {
      return doc;
    },
    set doc(v) {
      doc = v;
    },
    get home() {
      return home;
    },
    get safe() {
      return home === 'local' || (home === 'member' && known && !dirty && !busy);
    },
    // True once after a damaged save was found
    damaged() {
      const was = hurt;
      hurt = false;
      return was;
    },
    local,
    member,
    save,
    guest() {
      home = 'visit';
    },
    onChange(f) {
      heard = f;
    },
  };
})();
