'use strict';
// The flat browser edition runs from file:// without fetching JSON. The PNG
// is also embedded so that the garage can read its pixels on a local canvas.
// Run from the repository root after editing the PNG or a locale file.
const fs = require('node:fs');
const readJSON = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
const names = readJSON('tools/languages.json');
const messages = {};
for (const language of Object.keys(names)) {
  messages[language] = readJSON('ui/locales/' + language + '.json');
}
const format = (value) => JSON.stringify(value, null, 2);
const header = '// Generated from the checked-in assets by tools/pack-data.cjs.\n';
fs.writeFileSync(
  'ui/locales.js',
  header + 'const languages = ' + format(names) + ';\nconst dictionary = ' + format(messages) + ';\n',
);
const png = fs.readFileSync('ui/cars.png').toString('base64');
const pieces = png.match(/.{1,120}/g);
fs.writeFileSync(
  'ui/car.js',
  header + '// PNG data for the two vehicle poses in ui/cars.png.\n' +
  'const carURI = "data:image/png;base64," + [\n' +
  pieces.map((piece) => '  "' + piece + '",').join('\n') +
  '\n].join("");\n',
);
