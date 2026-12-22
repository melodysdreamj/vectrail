'use strict';
// Builds the game as one HTML file with every picture inside, for playing
// without Leafen: node tools/one-file.cjs [VECTRAIL.html]
// The app itself never contains embedded pictures; it ships ui/ as it is.
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const ui = path.join(root, 'ui');
const target = path.resolve(process.argv[2] || path.join(root, '..', 'VECTRAIL.html'));
const read = (file) => fs.readFileSync(path.join(ui, file), 'utf8');
const files = fs
  .readdirSync(path.join(ui, 'art'))
  .filter((file) => file.endsWith('.webp'))
  .sort()
  .map((file) => {
    const data = fs.readFileSync(path.join(ui, 'art', file)).toString('base64');
    return `  ${JSON.stringify(file.slice(0, -5))}: "data:image/webp;base64,${data}",`;
  });
let html = read('index.html');
// Closing tags inside a script would end it early
const script = (code) => `<script>\n${code.replace(/<\/script/g, '<\\/script')}\n</script>`;
html = html.replace(/<link rel="stylesheet" href="([^"]+)">/, (_, file) => `<style>\n${read(file)}\n</style>`);
let first = true;
html = html.replace(/<script src="([^"]+)"><\/script>/g, (_, file) => {
  const pictures = first ? script(`const vtFiles = {\n${files.join('\n')}\n};`) + '\n' : '';
  first = false;
  return pictures + script(read(file));
});
if (/ src="|href="/.test(html.replace(/<script>[\s\S]*?<\/script>/g, ''))) throw new Error('A file is still outside.');
fs.writeFileSync(target, html);
console.log(target, (html.length / 1048576).toFixed(1) + ' MB');
