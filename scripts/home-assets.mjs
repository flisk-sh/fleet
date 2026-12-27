// Writes src/home-assets.js: the address of each file in web/assets/home/ with a piece of its hash, so a browser may keep a file
// for good and still gets a changed one at once. Run it after a change there; test/home.test.js fails when the list is stale.
//   bun scripts/home-assets.mjs
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';

const FILES = ['home.css', 'home.js', 'mark.js', 'three.min.js'];
const dir = new URL('../web/assets/home/', import.meta.url);
const hash = (f) => createHash('sha256').update(readFileSync(new URL(f, dir))).digest('hex').slice(0, 12);
export const render = () => `// Written by scripts/home-assets.mjs. Do not edit.
export const HOME_ASSETS = {
${FILES.map((f) => `  '${f}': '/assets/home/${f}?v=${hash(f)}',`).join('\n')}
};
`;
// The style sheet names the font itself, so its address carries the hash too.
export const withFont = (css) => css.replace(/url\(handjet\.woff2[^)]*\)/, `url(handjet.woff2?v=${hash('handjet.woff2')})`);
if (import.meta.main) {
  const css = new URL('home.css', dir);
  writeFileSync(css, withFont(readFileSync(css, 'utf8')));
  writeFileSync(new URL('../src/home-assets.js', import.meta.url), render());
}
