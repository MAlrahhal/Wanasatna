import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const css = readFileSync(new URL('styles/room-environment-continuations.css', root), 'utf8');
const ids = [
  'night-majlis',
  'arcade',
  'space',
  'infinity',
  'still-water',
  'pink-world',
  'friendly-ghost-palace',
  'dream-cloud',
];
assert.deepEqual(
  [...new Set([...css.matchAll(/data-room-theme='([^']+)'/g)].map((m) => m[1]))].sort(),
  ids.sort(),
);
assert.match(css, /\.room-theme-surface::after/);
assert.match(css, /position: absolute/);
assert.match(css, /inset: min\(/);
assert.match(css, /100%\) 0 0/);
assert.match(css, /pointer-events: none/);
assert.match(css, /z-index: -1/);
assert.match(css, /mask-image: linear-gradient/);
assert.match(css, /auto repeat-y/);
assert.doesNotMatch(css, /position:\s*(fixed|sticky)|background-attachment:\s*fixed/);
assert.doesNotMatch(
  css,
  /(?:padding|margin|min-height|animation|transform):|\.group|button|canvas/,
);
assert.doesNotMatch(css, /data-room-theme='(?:default|cat-cafe|enchanted-forest)'/);
assert.match(
  readFileSync(new URL('app/globals.css', root), 'utf8'),
  /@import '..\/styles\/room-environment-continuations\.css'/,
);
let total = 0;
for (const name of ['night', 'infinity', 'space', 'arcade', 'water', 'ghost', 'pink']) {
  const asset = `public/room-themes/environment/${name}-continuation.svg`;
  const url = new URL(asset, root);
  const svg = readFileSync(url, 'utf8');
  const bytes = Buffer.from(svg.match(/data:image\/webp;base64,([^"']+)/)![1], 'base64');
  assert.match(css, new RegExp(`${name}-continuation\\.svg`));
  assert.match(svg, /mask="url\(#join\)"/);
  const height = Number(svg.match(/id="tile" width="\d+" height="(\d+)"/)![1]);
  assert.ok(svg.includes(`<use href="#tile" y="-${height - 120}"`), asset);
  assert.doesNotMatch(svg, /<script|foreignObject|onload=|<text|href="https?:/i);
  assert.equal(bytes.toString('ascii', 0, 4), 'RIFF');
  assert.equal(bytes.toString('ascii', 8, 12), 'WEBP');
  assert.ok(statSync(url).size < 220_000, asset);
  total += statSync(url).size;
}
assert.ok(total < 750_000);
console.log(
  'PASS eight room-only continuations, bounded decorative layer and optimized active assets',
);
