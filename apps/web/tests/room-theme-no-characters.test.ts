import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const cases = [
  ['arcade', 'arcade', 'arcade-hall', '#150e28'],
  ['infinity', 'infinity', 'infinity-realm', '#0c102d'],
  ['space', 'space', 'space-observatory', '#08172c'],
  ['still-water', 'water-garden', 'moonlit-koi-garden', '#092e38'],
] as const;
for (const [id, file, scene, background] of cases) {
  const css = readFileSync(new URL(`../styles/${file}-environment.css`, import.meta.url), 'utf8');
  assert.ok([...css.matchAll(/:root\[data-room-theme='([^']+)'\]/g)].every((m) => m[1] === id));
  assert.match(css, /--room-art: none/);
  assert.match(css, /& \.room-theme-dream-mascot\s*\{\s*display: none/);
  assert.match(css, /& \.lobby-screen-shell::before\s*\{\s*display: none/);
  assert.ok(css.includes(`--room-bg: ${background}`));
  assert.ok(css.includes(`/room-themes/environment/${scene}.webp`));
  assert.match(css, /background-attachment: scroll/);
  assert.match(css, /var\(--room-scene-width\) auto/);
}
for (const file of [
  'cat-cafe',
  'enchanted-forest',
  'dream-cloud',
  'pink-garden',
  'ghost-mansion',
]) {
  const css = readFileSync(new URL(`../styles/${file}-environment.css`, import.meta.url), 'utf8');
  assert.doesNotMatch(css, /--room-art: none/);
}
console.log('PASS character layers removed only from four themes; original environments retained');
