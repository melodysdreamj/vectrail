'use strict';
// Joins ui/locales/*.json into ui/locales.js, because an app window cannot
// fetch JSON. Pictures stay WebP files in ui/art and are not packed.
// Run from the repository root after editing a locale file.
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
