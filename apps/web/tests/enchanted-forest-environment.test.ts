import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const css = readFileSync(`${root}styles/enchanted-forest-environment.css`, 'utf8');
const globals = readFileSync(`${root}app/globals.css`, 'utf8');
const surface = readFileSync(`${root}components/room/room-theme-surface.tsx`, 'utf8');

assert.match(globals, /@import '..\/styles\/enchanted-forest-environment\.css'/);
assert.match(css, /data-room-theme='enchanted-forest'/);
assert.doesNotMatch(css, /data-room-theme='(?:cat-cafe|pink-world)'/);
assert.match(surface, /themeId === 'enchanted-forest'/);
assert.match(css, /top: calc\(100% \+ 16px\)/);
assert.match(css, /background-attachment: scroll/);
assert.match(css, /pointer-events: none/);
assert.doesNotMatch(css, /position:\s*(?:fixed|sticky)/);

for (const name of ['forest-lantern', 'forest-leaf', 'forest-mushrooms']) {
  const path = `${root}public/room-themes/accents/${name}.png`;
  assert.match(css, new RegExp(`/room-themes/accents/${name}\\.png`));
  assert.deepEqual([...readFileSync(path).subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
  assert.ok(statSync(path).size < 240_000);
}
for (const name of [
  'enchanted-forest-depth-v2',
  'enchanted-forest-left-v2',
  'enchanted-forest-right-v2',
]) {
  const path = `${root}public/room-themes/environment/${name}.webp`;
  assert.match(css, new RegExp(`/room-themes/environment/${name}\\.webp`));
  assert.equal(readFileSync(path).toString('ascii', 8, 12), 'WEBP');
  assert.ok(statSync(path).size < 240_000);
}
for (const name of [
  'enchanted-forest-frieze',
  'enchanted-forest-margin-left',
  'enchanted-forest-margin-right',
  'enchanted-forest-motifs',
]) {
  assert.match(css, new RegExp(`/room-themes/environment/${name}\\.svg`));
  assert.ok(statSync(`${root}public/room-themes/environment/${name}.svg`).size < 5000);
}
assert.match(css, /repeat-y, repeat-y/);

console.log('PASS Enchanted Forest-only scenery and document-anchored artwork');
