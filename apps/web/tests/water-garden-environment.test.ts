import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(
  new URL('../styles/water-garden-environment.css', import.meta.url),
  'utf8',
);
assert.deepEqual(
  [...css.matchAll(/:root\[data-room-theme='([^']+)'\]/g)].map((m) => m[1]),
  ['still-water', 'still-water', 'still-water', 'still-water', 'still-water'],
);
assert.doesNotMatch(css, /position:\s*(fixed|sticky)|background-attachment:\s*fixed/);
assert.match(css, /background-attachment: scroll/);
assert.match(css, /prefers-reduced-motion: no-preference/);
assert.match(css, /pointer-events: none/);
assert.match(css, /\.room-theme-dream-mascot/);
assert.match(css, /margin-top: 14px/);
assert.match(css, /\.text-wanas-accent\s*\{\s*color: #a6e3da/);
assert.match(css, /max-width: 767px/);
for (const [asset, max] of [
  ['still-water.webp', 160_000],
  ['environment/moonlit-koi-garden.webp', 400_000],
] as const) {
  const bytes = readFileSync(new URL('../public/room-themes/' + asset, import.meta.url));
  assert.equal(bytes.toString('ascii', 0, 4), 'RIFF');
  assert.equal(bytes.toString('ascii', 8, 12), 'WEBP');
  assert.ok(bytes.byteLength < max);
}
console.log(
  'PASS scoped Water Serenity, document flow, reduced motion, contrast and asset budgets',
);
