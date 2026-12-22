// Loads the rule files of the game into Node, without a browser.
const fs = require('fs'),
  path = require('path'),
  vm = require('vm');
const UI = path.join(__dirname, '..', 'ui');
const FILES = ['sim.js', 'tuning.js', 'drivers.js', 'career.js', 'progress.js'];
const NAMES = `courses rigs paints lights rims turn island fork height pad mark clockText car race rank robot drive step PLAIN leap
TRAITS SLOTS RING PARTS EFFECTS EFFECT CARDS PERKS NATURE STATES activeEffects oneStep linkOf tune outfit partId traitOf slotOf counts gates gatePlaces gateLane laneX dice apply react sheetOf
CAST STYLES helm memory choose pilot
LEAGUES EVENTS EVENT_GIFTS STAR_GIFTS FX_GIFTS FEATS FREE freshSave owned nextEvent nextGifts eventOpen leagueOpen courseOpen allStars starsOf sourceOf startEvent startFree judge settle goalsOf MAXSTARS higher leagueOf helpOf bonusOf slideOf BONUS levelOf
cleanSave mergeSave readSave SAVE_LIMIT`.split(/\s+/);
function load(ui = UI) {
  const code = FILES.filter((f) => fs.existsSync(path.join(ui, f)))
    .map((f) => fs.readFileSync(path.join(ui, f), 'utf8').replace(/^'use strict';/, ''))
    .join('\n');
  const box = vm.createContext({ console, performance, crypto: globalThis.crypto });
  return vm.runInContext(`'use strict';${code}\n;({${NAMES.map((n) => `${n}: typeof ${n} === 'undefined' ? undefined : ${n}`).join(',')}})`, box);
}
module.exports = { load, UI };
