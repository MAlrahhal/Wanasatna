import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { PREMIUM_ROOM_THEME_IDS } from '@wanasatna/shared';

const environments = {
  'night-majlis': 'night-session',
  arcade: 'arcade',
  space: 'space',
  infinity: 'infinity',
  'still-water': 'water-garden',
  'pink-world': 'pink-garden',
  'cat-cafe': 'cat-cafe',
  'enchanted-forest': 'enchanted-forest',
  'dream-cloud': 'dream-cloud',
} as const;
const all = { ...environments, 'friendly-ghost-palace': 'ghost-mansion' };
assert.deepEqual(Object.keys(all).sort(), [...PREMIUM_ROOM_THEME_IDS].sort());

for (const [id, file] of Object.entries(all)) {
  const root = new URL('../', import.meta.url);
  const css = readFileSync(new URL(`styles/${file}-environment.css`, root), 'utf8');
  assert.doesNotMatch(css, /position:\s*(fixed|sticky)|background-attachment:\s*fixed/, id);
  assert.doesNotMatch(css, /\/\s*cover\b|(?:^|\n)\s*zoom:/, id);
  assert.match(css, /background-attachment: scroll/, id);
  assert.match(css, /max-width: 767px/, id);
  for (const [, asset] of css.matchAll(/url\('(\/room-themes\/[^']+)'\)/g)) {
    assert.ok(existsSync(new URL(`public${asset}`, root)), asset);
  }
  if (['cat-cafe', 'enchanted-forest', 'dream-cloud'].includes(id)) {
    // These already use independent, naturally proportioned illustration layers.
    assert.match(css, /background-size:[\s\S]*?\bauto/, id);
  } else {
    const variable = id === 'night-majlis' ? '--night-scene-width' : '--room-scene-width';
    assert.ok(css.includes(`${variable}: max(100vw, 177.683svh)`), id);
    assert.ok(css.includes(`${variable}: max(1100px, 100vw)`), id);
    assert.ok(css.includes(`${variable}: max(900px, 100vw)`), id);
    assert.ok(css.includes(`var(${variable}) auto`), id);
    assert.ok(css.includes(`calc(var(${variable}) * 0.562799)`), id);
    assert.match(css, /background-repeat:[^;]*repeat|repeating-linear-gradient/, id);
  }
}
assert.ok(Math.abs(0.562799 - 941 / 1672) < 0.000001);
console.log(
  'PASS all ten document-scoped, naturally proportioned, height-independent environments',
);
