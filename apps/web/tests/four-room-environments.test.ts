import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import {
  DEFAULT_ROOM_THEME_ID,
  PREMIUM_ROOM_THEME_IDS,
  ROOM_THEME_IDS,
  sanitizeRoomThemeId,
} from '@wanasatna/shared';
import { ROOM_THEME_CATALOG } from '../lib/room/room-theme-catalog';

const cases = [
  ['infinity', 'infinity', 'infinity-realm', 'celestial-filigree'],
  ['space', 'space', 'space-observatory', 'station-bevel'],
  ['arcade', 'arcade', 'arcade-hall', 'arcade-pixels'],
  ['night-majlis', 'night-session', 'night-terrace', 'majlis-lattice'],
] as const;
const source = (path: string) => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const globals = source('app/globals.css');
assert.equal(DEFAULT_ROOM_THEME_ID, 'default');
assert.equal(PREMIUM_ROOM_THEME_IDS.length, 10);
assert.equal(new Set(ROOM_THEME_IDS).size, 11);
assert.deepEqual(
  ROOM_THEME_CATALOG.map((theme) => theme.id),
  [...ROOM_THEME_IDS],
);
for (const id of PREMIUM_ROOM_THEME_IDS) {
  assert.ok(existsSync(new URL('../public/room-themes/' + id + '.webp', import.meta.url)));
  assert.match(source('styles/room-themes.css'), new RegExp("data-room-theme='" + id + "'"));
}
for (const [id, file, environment, motif] of cases) {
  const css = source('styles/' + file + '-environment.css');
  assert.match(globals, new RegExp(file + '-environment\\.css'));
  assert.ok([...css.matchAll(/:root\[data-room-theme='([^']+)'\]/g)].every((m) => m[1] === id));
  assert.doesNotMatch(css, /position:\s*(fixed|sticky)|background-attachment:\s*fixed/);
  assert.match(css, /background-attachment: scroll/);
  assert.match(css, /prefers-reduced-motion: no-preference/);
  assert.match(css, /pointer-events: none/);
  assert.match(css, /\.room-theme-dream-players-anchor/);
  assert.match(css, /margin-top: 14px/);
  assert.match(css, /:focus-visible/);
  assert.match(css, /max-width: 767px/);
  assert.match(css, /max-width: 1279px/);
  for (const [, asset] of css.matchAll(/url\('(\/room-themes\/[^']+)'\)/g)) {
    assert.ok(existsSync(new URL('../public' + asset, import.meta.url)), asset);
  }
  if (id === 'infinity') assert.match(css, /infinity-ribbon\.webp/);
  assert.doesNotMatch(css, /canvas\s*\{|\.team-(?:red|blue)/);
  for (const [asset, budget] of [
    [id + '.webp', 250_000],
    ['environment/' + environment + '.webp', 650_000],
  ] as const) {
    const bytes = readFileSync(new URL('../public/room-themes/' + asset, import.meta.url));
    assert.equal(bytes.toString('ascii', 0, 4), 'RIFF');
    assert.equal(bytes.toString('ascii', 8, 12), 'WEBP');
    assert.ok(bytes.length < budget, asset + ' exceeds asset budget');
  }
  const ornament = source('public/room-themes/environment/' + motif + '.svg');
  assert.doesNotMatch(ornament, /<script|foreignObject|href=|<text/i);
  assert.match(ornament, /<svg/);
  assert.equal(sanitizeRoomThemeId(id), id);
  assert.equal(sanitizeRoomThemeId({ themeId: id, premium: true }), 'default');
}
const surface = source('components/room/room-theme-surface.tsx');
assert.match(surface, /sanitizeRoomThemeId\(room\?\.themeId \?\? DEFAULT_ROOM_THEME_ID\)/);
assert.match(surface, /root\.dataset\.roomTheme = themeId/);
assert.match(surface, /delete root\.dataset\.roomTheme/);
assert.equal(sanitizeRoomThemeId('unknown-theme'), 'default');
console.log(
  'PASS four scoped environments, 10-theme registry, original default, asset budgets, accessibility and authoritative room-theme resolution',
);
