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
for (const name of ['cat-cafe-motifs', 'cat-cafe-wall-left', 'cat-cafe-wall-right']) {
  assert.match(css, new RegExp(`/room-themes/environment/${name}\\.svg`));
  assert.ok(statSync(`${root}public/room-themes/environment/${name}.svg`).size < 5000);
}
assert.match(css, /repeat-y, repeat-y/);
assert.match(css, /background-attachment: scroll/);
assert.ok(
  [...css.matchAll(/:root\[data-room-theme='([^']+)'\]/g)].every((m) => m[1] === 'cat-cafe'),
);
assert.doesNotMatch(css, /position:\s*(fixed|sticky)|background-attachment:\s*fixed/);
assert.match(css, /--cafe-scene-width: max\(1440px, 100vw\)/);
assert.match(css, /--cafe-scene-width: 900px/);
assert.match(css, /--cafe-scene-height: calc\(var\(--cafe-scene-width\) \* 0\.562799\)/);
assert.match(css, /\.room-theme-surface::after\s*\{[^}]*position: absolute/);
assert.match(css, /inset: min\(/);
assert.match(css, /var\(--cafe-scene-width\) auto repeat-y/);
assert.match(css, /mask-image: linear-gradient/);
const scene = `${root}public/room-themes/environment/cat-cafe-room-v2.webp`;
assert.match(css, /cat-cafe-room-v2\.webp/);
assert.equal(readFileSync(scene).toString('ascii', 8, 12), 'WEBP');
assert.ok(statSync(scene).size < 300_000);
const continuation = `${root}public/room-themes/environment/cat-cafe-wood-continuation.svg`;
assert.match(css, /cat-cafe-wood-continuation\.svg/);
const svg = readFileSync(continuation, 'utf8');
assert.match(svg, /mask="url\(#join\)"/);
assert.match(svg, /data:image\/webp;base64,/);
assert.doesNotMatch(svg, /<script|foreignObject|onload=|<text|href="https?:/i);
assert.ok(statSync(continuation).size < 120_000);

console.log('PASS Cat Café-only ambience and document-anchored artwork');
