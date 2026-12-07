import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const css = readFileSync(new URL('styles/night-session-environment.css', root), 'utf8');
const ids = [...css.matchAll(/:root\[data-room-theme='([^']+)'\]/g)].map((m) => m[1]);
assert.ok(ids.length > 0 && ids.every((id) => id === 'night-majlis'));
assert.match(css, /--night-scene-width: max\(100vw, 177\.683svh\)/);
assert.match(css, /--night-scene-height: calc\(var\(--night-scene-width\) \* 0\.562799\)/);
assert.ok(Math.abs(0.562799 - 941 / 1672) < 0.000001);
assert.match(css, /var\(--night-scene-width\) auto/);
assert.doesNotMatch(
  css,
  /center top \/ cover|background-attachment:\s*fixed|position:\s*(fixed|sticky)/,
);
assert.match(css, /background-attachment: scroll/);
assert.match(css, /max-width: 1023px/);
assert.match(css, /max-width: 767px/);
assert.match(css, /max-width: 1839px/);
assert.match(css, /left: calc\(\(100% - var\(--night-scene-width\)\)/);
assert.match(css, /& \.room-theme-dream-mascot\s*\{\s*display: none/);
assert.match(css, /& \.lobby-screen-shell::before\s*\{\s*display: none/);
assert.match(css, /pointer-events: none/);
assert.doesNotMatch(css, /(?:^|\n)\s*zoom:/);
for (const [, asset] of css.matchAll(/url\('(\/room-themes\/[^']+)'\)/g)) {
  assert.ok(existsSync(new URL('public' + asset, root)), asset);
}
const floor = readFileSync(
  new URL('public/room-themes/environment/night-stone-floor.svg', root),
  'utf8',
);
assert.ok(floor.length < 2000);
assert.doesNotMatch(floor, /<script|foreignObject|href=|<text/i);
assert.equal((css.match(/night-terrace\.webp/g) ?? []).length, 1);
console.log(
  'PASS viewport-bound night scene, original image proportions, scoped texture, attached ornament and no mascots',
);
