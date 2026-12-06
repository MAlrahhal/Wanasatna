import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const css = readFileSync(`${root}styles/cat-cafe-environment.css`, 'utf8');
const globals = readFileSync(`${root}app/globals.css`, 'utf8');
const surface = readFileSync(`${root}components/room/room-theme-surface.tsx`, 'utf8');
const lobby = readFileSync(`${root}components/lobby/lobby-screen.tsx`, 'utf8');

assert.match(globals, /@import '..\/styles\/cat-cafe-environment\.css'/);
assert.match(css, /data-room-theme='cat-cafe'/);
assert.doesNotMatch(css, /data-room-theme='(?:enchanted-forest|pink-world)'/);
assert.match(surface, /themeId === 'cat-cafe'/);
assert.match(lobby, /room-theme-lobby-art" aria-hidden="true"/);
assert.match(css, /top: calc\(100% \+ 16px\)/);
assert.match(css, /pointer-events: none/);

for (const name of ['cat-coffee', 'cat-paws', 'cat-plant']) {
  const path = `${root}public/room-themes/accents/${name}.png`;
  assert.match(css, new RegExp(`/room-themes/accents/${name}\\.png`));
  assert.deepEqual([...readFileSync(path).subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
  assert.ok(statSync(path).size < 240_000);
}
for (const name of ['cat-cafe-awning-v2', 'cat-cafe-edge', 'cat-cafe-shelves-v3']) {
  const path = `${root}public/room-themes/environment/${name}.webp`;
  assert.match(css, new RegExp(`/room-themes/environment/${name}\\.webp`));
  assert.equal(readFileSync(path).toString('ascii', 8, 12), 'WEBP');
  assert.ok(statSync(path).size < 220_000);
}
for (const name of [
  'cat-cafe-floor',
  'cat-cafe-motifs',
  'cat-cafe-wall-left',
  'cat-cafe-wall-right',
]) {
  assert.match(css, new RegExp(`/room-themes/environment/${name}\\.svg`));
  assert.ok(statSync(`${root}public/room-themes/environment/${name}.svg`).size < 5000);
}
assert.match(css, /repeat-y, repeat-y/);
assert.match(css, /background-attachment: scroll/);

console.log('PASS Cat Café-only ambience and document-anchored artwork');
