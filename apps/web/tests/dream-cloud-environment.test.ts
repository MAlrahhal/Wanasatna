import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const read = (path: string) => readFileSync(`${root}${path}`, 'utf8');
const css = read('styles/dream-cloud-environment.css');

assert.match(read('app/globals.css'), /@import '..\/styles\/dream-cloud-environment\.css'/);
assert.match(css, /data-room-theme='dream-cloud'/);
assert.doesNotMatch(css, /data-room-theme='(?:cat-cafe|enchanted-forest)'/);
assert.match(css, /background-attachment: scroll/);
assert.match(css, /prefers-reduced-motion: reduce/);
assert.match(css, /pointer-events: none/);
assert.doesNotMatch(css, /position:\s*(?:fixed|sticky)/);
assert.match(css, /top: calc\(100% \+ 14px\)/);
assert.match(read('components/room/room-theme-surface.tsx'), /themeId === 'dream-cloud'/);
assert.match(
  read('components/lobby/lobby-screen.tsx'),
  /room-theme-dream-mascot" aria-hidden="true"/,
);

for (const name of ['dream-cloud-sky-v2', 'dream-cloud-foreground-v2']) {
  const path = `${root}public/room-themes/environment/${name}.webp`;
  assert.match(css, new RegExp(`/room-themes/environment/${name}\\.webp`));
  assert.equal(readFileSync(path).toString('ascii', 8, 12), 'WEBP');
  assert.ok(statSync(path).size < 260_000);
}

console.log('PASS Dream Cloud-only scenery, optimized assets, and document-anchored mascot');
