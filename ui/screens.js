'use strict';
// Menus of the career: home card, leagues, event page, garage, tuning book,
// results. They only show what career.js and tuning.js say.
const fill = (s, v = {}) => s.replace(/\{(\w+)\}/g, (_, k) => v[k] ?? ''),
  words = (k, v) => fill(txt(k), v),
  say = (k, v) => esc(words(k, v)),
  own = () => keeper.doc,
  // The event that comes next, going on from the one that was driven last
  upNext = () => nextEvent(own(), view.from);
const picture = (name, cls = '') => `<img class="${cls}" src="${assets.url(name)}" alt="" loading="lazy" draggable="false">`,
  starRow = (n, of = 3) => `<span class="stars">${Array.from({ length: of }, (_, i) => glyph('star', i < n ? 'lit' : '')).join('')}</span>`,
  eventId = (n) => leagueOf(n) + 1 + '-' + ((n % 6) + 1),
  kindName = (kind) => words(kind === 'drift' ? 'drift' : 'k_' + kind),
  meterBar = (v, cls = '') => `<div class="meter ${cls}"><b style="width:${Math.round(cap(v) * 100)}%"></b></div>`;

// ---- words for rules -----------------------------------------------------
function goalText([w, n]) {
  if (w === 'place') return n === 1 ? words('g_win') : words('g_place', { n });
  if (w === 'walls') return n ? words('g_walls', { n }) : words('g_clean');
  if (w === 'left') return n ? words('g_left', { n }) : words('g_goal');
  return words('g_' + w, { n });
}
function doText([verb, a, b], t) {
  const rest = b && verb !== 'stack' ? ` (${words('sec', { n: b })})` : '';
  if (verb === 'save' && a === 100) return words('x_free');
  if (verb === 'free' || verb === 'ghost') return words('x_' + verb) + (a > 1 ? ` (${words('sec', { n: a })})` : '');
  return words('x_' + verb, { a, b, t }) + rest;
}
// "when: what", the same words for effects, cards, rigs and gates
function effectText(f) {
  const what = f.trait != null ? words('x_more', { n: words('p_' + f.trait) }) : f.what.map((w) => doText(w)).join(' · ');
  return f.when === 'always' || !f.when ? what : words('w_' + f.when, { n: f.n }) + ': ' + what;
}
const perkText = (p) => p.what.map((w) => doText(w)).join(' · ');
function fxName(id) {
  if (locale === 'ko') return FXNAMES[id][0];
  if (locale === 'en') return FXNAMES[id][1];
  const n = EFFECT[id].need;
  if (n.link) return words('p_' + n.link[0]) + ' × ' + words('p_' + n.link[1]);
  if (n.rig != null) return rigs[n.rig].name + ' × ' + words('p_' + n.set);
  return words('p_' + n.set) + ' × ' + n.count;
}
const fxColors = (id) => {
  const n = EFFECT[id].need;
  return n.link ? [HUES[n.link[0]], HUES[n.link[1]]] : [HUES[n.set], HUES[n.set]];
};
const partName = (p) => words('p_' + traitOf(p)) + (locale === 'ko' || locale === 'en' ? ' ' : ' · ') + words('q_' + slotOf(p));

// Numbers of a part next to the one it replaces: [text, good]
const STATS = [
  ['top', 'speed', 1, ' km/h'], ['acc', 'accel', 1, '%'], ['turn', 'grip', 1, '%'], ['charge', 'charge', 1, '%'], ['drain', 'drain', -1, '%'],
  ['push', 'push', 1, ' km/h'], ['wind', 'wind', 1, ' km/h'], ['bend', 'bend', -1, '%'], ['mass', 'mass', 0, '%'], ['shield', 'shield', 1, ''], ['wings', 'wings', 1, null],
];
function partStats(p, old = null) {
  const a = PARTS[p],
    b = old == null ? {} : PARTS[old];
  return STATS.map(([k, name, sign, unit]) => {
    const d = (a[k] || 0) - (b[k] || 0);
    if (!d) return '';
    const good = sign === 0 ? 'even' : d * sign > 0 ? 'good' : 'poor';
    return `<span class="${good}">${say(name)} ${unit === null ? (d > 0 ? '+' : '−') : `<b dir="ltr">${d > 0 ? '+' : '−'}${Math.abs(d)}${unit}</b>`}</span>`;
  }).join('');
}

// ---- small pictures ------------------------------------------------------
const partPic = (p) => `<i class="part" style="--x:${traitOf(p)};--y:${SHEET[slotOf(p)]};--hue:${HUES[traitOf(p)]}"></i>`,
  face = (who, cls = '') => `<i class="face ${cls}" style="--x:${who % 3};--y:${Math.floor(who / 3)}"></i>`;
const COATS = ['', 'matte', 'flake', 'pearl', 'chrome', 'carbon'];
// One choice of a look: n paint, w rim, l light, f finish, s trail
function lookPic(kind, n) {
  if (kind === 'n') return `<i class="dot" style="--col:${paints[n]}"></i>`;
  if (kind === 'l') return `<i class="dot hoop" style="--col:${lights[n]}"></i>`;
  if (kind === 'w') return `<i class="dot wheel" style="--col:${rims[n] || '#41eaff'}">${glyph('tyre')}</i>`;
  if (kind === 'f') return `<i class="dot ${COATS[n]}" style="--col:#7f93b5"></i>`;
  return `<i class="dot tail t${n}"></i>`;
}

// ---- home ----------------------------------------------------------------
function homeView() {
  const d = own(),
    n = upNext(),
    e = EVENTS[n],
    l = LEAGUES[leagueOf(n)];
  return `<div class="main"><div><div class="strap">${l.name}</div>${titleArt}</div>
 <button class="next" data-act="event${n}" style="--hue:${l.hue}">${e.kind === 'duel' ? face(e.crew[0]) : picture('c' + e.t)}
 <span class="num" dir="ltr">${eventId(n)}</span><span class="what"><small>${glyph(e.kind)}${esc(kindName(e.kind))}</small><strong dir="ltr">${e.kind === 'duel' ? 'VS ' + CAST[e.crew[0]].name : courses[e.t].name}</strong><em>${starsOf(d, n) ? `${L('best')} <span dir="ltr">${esc(bestText(n))}</span>` : esc(goalText(e.goals[0]))}</em></span>${starRow(starsOf(d, n))}</button>
 <button class="primary launch" data-act="go"><span>${L('play')}</span>${icon('play')}</button>
 <div class="row menu">${menuButton('career', 'map')}${menuButton('garage', 'wrench')}${menuButton('book', 'book')}</div>
 <div class="row menu">${menuButton('records', 'time')}${menuButton('online', 'people')}</div></div>
 <div id="note" dir="ltr">${starRow(1, 1)}<b>${allStars(d)}</b> / ${MAXSTARS}<i></i><b>${rigs[d.b.rig].name}</b></div>`;
}
const menuButton = (k, g) => `<button data-act="${k}">${glyph(g)}<span>${L(k)}</span></button>`;

// ---- leagues and events --------------------------------------------------
function leaguesView(l) {
  const d = own(),
    tabs = LEAGUES.map((q, i) => {
      const sum = [0, 1, 2, 3, 4, 5].reduce((s, k) => s + starsOf(d, i * 6 + k), 0);
      return `<button class="${i === l ? 'sel' : ''}" data-act="league${i}" style="--hue:${q.hue}"><small>${i + 1}</small><strong>${q.name}</strong><em dir="ltr">${sum}/18</em></button>`;
    }).join(''),
    cards = [0, 1, 2, 3, 4, 5].map((i) => eventCard(d, l * 6 + i)).join('');
  return `<div class="leagues" dir="ltr">${tabs}</div><div class="events" style="--hue:${LEAGUES[l].hue}">${cards}</div>`;
}
function eventCard(d, n) {
  const e = EVENTS[n],
    best = bestText(n);
  return `<button class="event ${n === upNext() ? 'here' : ''}" data-act="event${n}">${e.kind === 'duel' ? face(e.crew[0]) : picture('c' + e.t)}<span class="num" dir="ltr">${eventId(n)}</span>
 <span class="what"><small>${glyph(e.kind)}${esc(kindName(e.kind))}</small><strong dir="ltr">${e.kind === 'duel' ? CAST[e.crew[0]].name : courses[e.t].name}</strong></span>
 ${starRow(starsOf(d, n))}${best ? `<b class="done" dir="ltr">${esc(best)}</b>` : ''}</button>`;
}
function bestText(n) {
  const r = own().e[n];
  if (!r || !r[1]) return '';
  const k = EVENTS[n].kind;
  return k === 'drift' ? String(r[1]) : k === 'check' ? words('sec', { n: (r[1] / 1000).toFixed(1) }) : clockText(r[1] / 1000);
}
const TIPS = { out: 't_out', check: 't_check', drift: 't_drift' };
function tipOf(n) {
  const e = EVENTS[n];
  if (e.tip) return { jump: 'hint1', draft: 'hint0' }[e.tip] || 't_' + e.tip;
  return TIPS[e.kind] || '';
}
function eventView(n, cards, card) {
  const d = own(),
    e = EVENTS[n],
    c = courses[e.t],
    row = d.e[n] || [0, 0, 0, 0, 0],
    help = helpOf(row[4]),
    tip = tipOf(n),
    like = e.like,
    has = like == null ? 0 : counts(d.b.parts, CARDS[card]?.trait)[like];
  return `<div class="brief" style="--hue:${LEAGUES[leagueOf(n)].hue}"><div class="poster">${picture('c' + e.t)}${e.kind === 'duel' ? face(e.crew[0], 'tall') : ''}
 <span class="what"><small>${glyph(e.kind)}${esc(kindName(e.kind))}</small><strong dir="ltr">${e.kind === 'duel' ? 'VS ' + CAST[e.crew[0]].name : c.name}</strong><em dir="ltr">${(c.len / 1000).toFixed(2)} KM × ${e.laps}</em></span></div>
 <div class="facts">${e.kind === 'duel' ? `<blockquote>“${say((row[0] ? 'z_' : 'r_') + e.crew[0])}”</blockquote>` : ''}
 <ul class="goals">${e.goals.map((g, i) => `<li class="${i < row[0] ? 'met' : ''}">${glyph('star', i < row[0] ? 'lit' : '')}<span>${esc(goalText(g))}</span></li>`).join('')}</ul>
 ${row[1] ? `<div class="meta">${L('best')}<span dir="ltr">${esc(bestText(n))}${row[2] ? ' · ' + say('author') : ''}</span></div>` : ''}
 <button class="ride" data-act="garage" aria-label="${L('garage')}">${picture('g' + d.b.rig, 'rigpic')}<strong dir="ltr">${rigs[d.b.rig].name}</strong><span dir="ltr">${SLOTS.map((name, i) => (d.b.parts[i] == null ? `<i class="none">${glyph(name)}</i>` : partPic(d.b.parts[i]))).join('')}</span></button>
 ${like == null ? '' : `<button class="bonus" data-act="garage" style="--hue:${HUES[like]}">${glyph(TRAITS[like])}<span>${say('bonus', { n: words('p_' + like), a: BONUS })}</span><b dir="ltr">+${has * BONUS} km/h</b></button>`}
 ${tip ? `<p class="tip">${say(tip)}</p>` : ''}</div></div>
 ${cards.length ? `<h3>${say('card')}</h3><div class="cards">${cards.map((i) => cardView(CARDS[i], i, i === card)).join('')}</div>` : ''}
 <button class="primary launch" data-act="start" ${cards.length && card == null ? 'disabled' : ''}><span>${L('play')}</span>${icon('play')}</button>
 ${helpButton(n, help)}`;
}
// The offer after two lost tries, and what it changes in this kind of event
function helpButton(n, level) {
  if (!level) return '';
  const kind = EVENTS[n].kind,
    line = kind === 'check' ? '+' + words('sec', { n: HELP[level][3] }) : ['time', 'drift'].includes(kind) ? goalText(goalsOf(n, level)[0]) : words('help2');
  return `<button class="wide help" data-act="helped"><strong>${say('help1')}</strong><small>${esc(line)}</small></button>`;
}
function cardView(c, i, on) {
  const b = own().b,
    now = activeEffects(b.rig, b.parts),
    extra = c.trait != null ? activeEffects(b.rig, b.parts, c).filter((e) => !now.includes(e)) : [],
    hue = c.trait != null ? HUES[c.trait] : '#c1ff17',
    pic = c.trait != null ? TRAITS[c.trait] : { gas: 'gas', shield: 'shield', top: 'top', grip: 'grip', charge: 'charge', save: 'charge', burst: 'burst' }[c.what[0][0]];
  return `<button class="card ${on ? 'on' : ''}" style="--hue:${hue}" data-act="card${i}">${glyph(pic)}<span>${esc(effectText(c))}</span>${extra.map((e) => `<b>+ ${esc(fxName(e.id))}</b>`).join('')}</button>`;
}

// ---- garage --------------------------------------------------------------
let meters = {};
// What a part is for, in one sentence: its strongest side
const USUAL = { top: 10, acc: 14, turn: 9, charge: 18, drain: 13, bend: 10, push: 13, wind: 11, shield: 0.5, wings: 0.5, mass: 22 };
function partUse(p) {
  const a = PARTS[p],
    side = Object.keys(USUAL).reduce((x, k) => (Math.abs(a[k] || 0) / USUAL[k] > Math.abs(a[x] || 0) / USUAL[x] ? k : x), 'top');
  return words('u_' + side);
}
function garageView(tab, slot) {
  const d = own(),
    b = d.b,
    v = sheetOf(b.rig, b.parts),
    names = { speed: 'speed', accel: 'accel', grip: 'grip', charge: 'charge', boost: 'boost' },
    old = meters;
  meters = v;
  return `<div class="garage"><div class="stand"><canvas width="780" height="440" class="carview" id="preview"></canvas>
 <div class="spec"><strong dir="ltr">${rigs[b.rig].name}</strong><p>${esc(effectText(NATURE[b.rig]))}</p></div>
 <div class="bars">${Object.keys(names).map((k) => `<div>${L(names[k])}<div class="meter"><b data-w="${Math.round(cap(v[k]) * 100)}" style="width:${Math.round(cap(old[k] ?? v[k]) * 100)}%"></b></div></div>`).join('')}</div>
 <button class="wide try" data-act="try">${icon('play')}<span>${say('try')}</span></button>${tab === 'parts' ? hintsView(d) : ''}</div>
 <div class="bench"><div class="tabs"><button class="${tab === 'parts' ? 'sel' : ''}" data-act="tabparts">${glyph('wrench')}<span>${say('parts')}</span></button><button class="${tab === 'rig' ? 'sel' : ''}" data-act="tabrig">${glyph('frame')}<span>${say('i_rig')}</span></button><button class="${tab === 'look' ? 'sel' : ''}" data-act="tablook">${glyph('star')}<span>${say('look')}</span></button></div>
 ${tab === 'parts' ? partsView(d, slot) : tab === 'rig' ? rigsView(d) : looksView(d)}</div></div>`;
}
// The five slots stand in a ring. Two neighbours light the link between them,
// and the link carries the name of the effect that it switches on.
const SEATS = [[50, 15], [85, 40], [71, 84], [29, 84], [15, 40]];
function ringView(b, slot, open) {
  const active = activeEffects(b.rig, b.parts),
    rest = active.filter((e) => !e.need.link),
    n = counts(b.parts),
    most = Math.max(...n),
    pill = (e, style = '') => {
      const [p, q] = fxColors(e.id);
      return `<button class="link ${open === e.id ? 'sel' : ''}" data-act="fx_${e.id}" title="${esc(effectText(e))}" style="--a:${p};--b:${q};${style}">${esc(fxName(e.id))}</button>`;
    };
  const lines = RING.map(([i, j], k) => {
    const [x, y] = SEATS[i],
      [u, w] = SEATS[j],
      lit = linkOf(b.parts, i, j);
    if (!lit) return `<line x1="${x}" y1="${y}" x2="${u}" y2="${w}" class="off"/>`;
    return `<defs><linearGradient id="g${k}" gradientUnits="userSpaceOnUse" x1="${x}" y1="${y}" x2="${u}" y2="${w}"><stop stop-color="${HUES[traitOf(b.parts[i])]}"/><stop offset="1" stop-color="${HUES[traitOf(b.parts[j])]}"/></linearGradient></defs><line x1="${x}" y1="${y}" x2="${u}" y2="${w}" stroke="url(#g${k})"/>`;
  }).join('');
  const told = new Set(),
    names = RING.map(([i, j]) => {
      const e = linkOf(b.parts, i, j);
      if (!e || told.has(e.id)) return '';
      told.add(e.id);
      return pill(e, `left:${(SEATS[i][0] + SEATS[j][0]) / 2}%;top:${(SEATS[i][1] + SEATS[j][1]) / 2}%`);
    }).join('');
  const shown = active.find((e) => e.id === open) || active[0];
  return `<div class="ring"><svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">${lines}</svg>${SLOTS.map((name, i) => {
    const p = b.parts[i];
    return `<button class="seat ${i === slot ? 'sel' : ''} ${p == null ? 'none' : ''}" data-act="slot${i}" style="left:${SEATS[i][0]}%;top:${SEATS[i][1]}%;--hue:${p == null ? '#7d90ad' : HUES[traitOf(p)]}" aria-label="${say('q_' + i)}">${p == null ? glyph(name) : partPic(p)}</button>`;
  }).join('')}${names}<div class="core">${most > 1 ? `<b style="color:${HUES[n.indexOf(most)]}">${glyph(TRAITS[n.indexOf(most)])} ${say('p_' + n.indexOf(most))} ×${most}</b>` : ''}${rest.map((e) => pill(e)).join('')}</div></div>
 <p class="told">${shown ? `<strong>${esc(fxName(shown.id))}</strong> ${esc(effectText(shown))}` : say('t_link')}</p>`;
}
// Parts that would switch on something never seen before, one line each
function hintsView(d) {
  const b = d.b,
    now = activeEffects(b.rig, b.parts),
    list = PARTS.map((_, p) => p)
      .filter((p) => b.parts[slotOf(p)] !== p)
      .map((p) => {
        const next = b.parts.slice();
        next[slotOf(p)] = p;
        return [p, activeEffects(b.rig, next).filter((e) => !now.includes(e) && !d.f.includes(e.id))];
      })
      .filter((r) => r[1].length)
      .sort((x, y) => y[1].length - x[1].length)
      .slice(0, 2);
  if (!list.length) return '';
  return `<h3>${say('near')}</h3>${list.map(([p, fx]) => `<button class="hint" data-act="part${p}" style="--a:${HUES[traitOf(p)]}">${partPic(p)}<span><strong>${esc(partName(p))}</strong><small>${fx.map((e) => esc(fxName(e.id))).join(' · ')}</small></span></button>`).join('')}`;
}
function partsView(d, slot) {
  const b = d.b,
    now = activeEffects(b.rig, b.parts),
    list = PARTS.map((_, p) => p).filter((p) => slotOf(p) === slot),
    cur = b.parts[slot];
  const row = (p) => {
    const next = b.parts.slice();
    next[slot] = p === cur ? null : p;
    const then = activeEffects(b.rig, next),
      plus = then.filter((e) => !now.includes(e)),
      minus = now.filter((e) => !then.includes(e)),
      word = (e) => `<b class="${d.f.includes(e.id) ? '' : 'new'}">${esc(fxName(e.id))}</b>`;
    return `<div class="pick ${p === cur ? 'on' : ''}" style="--hue:${HUES[traitOf(p)]}"><button data-act="part${p}">${partPic(p)}<span class="name"><strong>${esc(partName(p))}</strong><small>${esc(partUse(p))}</small></span><span class="turns">${
      p === cur ? `<em>${say('fitted')}</em>` : `${plus.length ? `<span class="yes"><i>${say('on')}</i>${plus.map(word).join('')}</span>` : ''}${minus.length ? `<span class="no"><i>${say('off')}</i>${minus.map(word).join('')}</span>` : ''}`
    }</span></button><button class="more" data-act="info${p}" aria-label="${esc(partName(p))}">${glyph('top')}</button><div class="diff" ${view.info === p ? '' : 'hidden'}>${partStats(p, p === cur ? null : cur)}</div></div>`;
  };
  const n = aim(),
    like = EVENTS[n].like;
  return `${ringView(b, slot, view.fx)}${like == null ? '' : `<p class="told bonus" style="--hue:${HUES[like]}">${glyph(TRAITS[like])}<span>${eventId(n)} ${say('bonus', { n: words('p_' + like), a: BONUS })}</span></p>`}<h3 class="slot">${say('q_' + slot)}</h3><div class="picks">${list.map(row).join('')}</div>`;
}
const rigsView = (d) =>
  `<div class="rigs">${rigs
    .map((r, i) => `<button class="rig ${d.b.rig === i ? 'on' : ''}" data-act="rig${i}">${picture('g' + i, 'rigpic')}<strong dir="ltr">${r.name}</strong><small>${esc(effectText(NATURE[i]))}</small></button>`)
    .join('')}</div>`;
const swatches = (d, kind, list, i, title) =>
  `<div class="swatch"><span>${say(title)}</span>${list
    .map((_, n) => `<button class="${d.b.look[i] === n ? 'pick' : ''}" data-act="look${i}${n}" aria-label="${say(title)} ${n + 1}">${lookPic(kind, n)}</button>`)
    .join('')}</div>`;
const looksView = (d) =>
  `<div class="looks">${swatches(d, 'n', paints, 0, 'paint')}${swatches(d, 'f', COATS, 3, 'i_coat')}${swatches(d, 'w', rims, 1, 'wheels')}${swatches(d, 'l', lights, 2, 'i_light')}${swatches(d, 's', [0, 1, 2, 3, 4, 5], 4, 'trail')}</div>`;

// ---- tuning book ---------------------------------------------------------
function bookView() {
  const { f } = own();
  return `<div class="count">${meterBar(f.length / EFFECTS.length)}<b dir="ltr">${f.length}/${EFFECTS.length}</b></div><div class="album">${EFFECTS.map((e) => {
    const [a, b] = fxColors(e.id),
      n = e.need,
      known = f.includes(e.id),
      icons = n.link ? glyph(TRAITS[n.link[0]]) + glyph(TRAITS[n.link[1]]) : glyph(TRAITS[n.set]) + (n.rig != null ? `<b>${rigs[n.rig].name.slice(0, 2)}</b>` : `<b>×${n.count}</b>`);
    return `<div class="${known ? 'known' : ''}" style="--a:${a};--b:${b}"><i>${icons}</i><strong>${esc(known ? fxName(e.id) : n.link ? words('p_' + n.link[0]) + ' × ' + words('p_' + n.link[1]) : n.rig != null ? rigs[n.rig].name : words('p_' + n.set) + ' × ' + n.count)}</strong><small>${known ? esc(effectText(e)) : say('unknown')}</small></div>`;
  }).join('')}</div>`;
}

// ---- results -------------------------------------------------------------
// Effects that were found on the way
const foundView = (ids) =>
  ids
    .map((id) => {
      const [a, b] = fxColors(id);
      return `<div class="item" style="--a:${a};--b:${b}"><i class="orb"></i><span><small>${say('found')}</small><strong>${esc(fxName(id))}</strong><em>${esc(effectText(EFFECT[id]))}</em></span></div>`;
    })
    .join('');
// A part for a slot that is still empty, and which effects it would switch on.
// Whoever never opens the garage can fit it here.
function offerView(p) {
  if (p == null) return '';
  const { rig, parts } = own().b,
    s = slotOf(p),
    fitted = parts[s] === p,
    now = activeEffects(rig, parts.map((q, i) => (i === s ? null : q))),
    plus = activeEffects(rig, parts.map((q, i) => (i === s ? p : q))).filter((e) => !now.includes(e));
  return `<div class="item" style="--hue:${HUES[traitOf(p)]}">${partPic(p)}<span><small>${say('q_' + s)}${fitted ? '' : ' · ' + say('empty')}</small><strong>${esc(partName(p))}</strong><em>${esc(partUse(p))}${plus.length ? `<span class="turns"><span class="yes"><i>${say('on')}</i>${plus.map((e) => `<b>${esc(fxName(e.id))}</b>`).join('')}</span></span>` : ''}</em></span>${fitted ? `<b>${say('fitted')}</b>` : `<button data-act="fit${p}">${say('fit')}</button>`}</div>`;
}
function resultView({ g, r, s, offer }) {
  const d = own(),
    n = g.ev.n,
    e = EVENTS[n],
    won = r.stars > 0,
    losses = d.e[n][4],
    order = rank(g),
    k = upNext(),
    after = EVENTS[k];
  const value = ([w]) =>
    ({
      gap: r.val.gap > 0 ? words('sec', { n: r.val.gap.toFixed(1) }) : '',
      walls: String(r.val.walls),
      time: r.val.time < 1e8 ? clockText(r.val.time) : '',
      score: String(r.val.score),
      left: r.val.left > 0 ? words('sec', { n: r.val.left.toFixed(1) }) : '',
      passes: String(r.val.passes),
      place: g.cars[0].out ? words('out') : 'P' + r.place,
    })[w] || '';
  return `<div class="outcome ${won ? 'won' : 'lost'}" style="--hue:${LEAGUES[leagueOf(n)].hue}"><div class="big">${[0, 1, 2].map((i) => glyph('star', i < r.stars ? 'lit s' + i : '')).join('')}</div>
 <ul class="goals">${r.goals.map((q, i) => `<li class="${r.met[i] ? 'met' : ''}">${glyph('star', r.met[i] ? 'lit' : '')}<span>${esc(goalText(q))}</span><b dir="ltr">${esc(value(q))}</b></li>`).join('')}</ul>
 ${r.author ? `<div class="flag">${say('author')}</div>` : s.better ? `<div class="flag">${say('newbest')} <span dir="ltr">${esc(bestText(n))}</span></div>` : ''}
 ${e.kind === 'duel' && won ? `<div class="quote">${face(e.crew[0])}<blockquote>“${say('z_' + e.crew[0])}”</blockquote></div>` : ''}
 ${order.length > 1 ? `<div class="ranks" dir="ltr">${order.map((c, j) => `<span class="${c.i ? '' : 'me'}"><b>${j + 1}</b>${esc(driver(c))}</span>`).join('')}</div>` : ''}
 <div class="news">${foundView(s.found)}${offerView(offer)}</div>
 ${
   won
     ? `<button class="primary launch" data-act="go"><span>${say('next')}</span><small dir="ltr">${eventId(k)} <b>${after.kind === 'duel' ? CAST[after.crew[0]].name : courses[after.t].name}</b></small>${icon('play')}</button><div class="row">${button('retry', 'again')}${button('garage', 'garage')}${button('career', 'career')}</div>`
     : `<button class="primary launch" data-act="again"><span>${L('retry')}</span>${icon('play')}</button>${helpButton(n, helpOf(losses))}<div class="row">${button('garage', 'garage')}${button('career', 'career')}</div>`
 }</div>`;
}
