import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { PREMIUM_ROOM_THEME_IDS } from '@wanasatna/shared';
import { ADMIN_NAV_ITEMS, ADMIN_ROUTES } from '../lib/admin/routes';
import { ROOM_THEME_CATALOG } from '../lib/room/room-theme-catalog';

const root = fileURLToPath(new URL('../', import.meta.url));
const source = (path: string) => readFileSync(`${root}${path}`, 'utf8');

assert.equal(ADMIN_ROUTES.experimentalThemes, '/admin/experimental-themes');
assert.ok(ADMIN_NAV_ITEMS.some((item) => item.href === ADMIN_ROUTES.experimentalThemes));
assert.match(source('app/admin/experimental-themes/page.tsx'), /<AdminShell>/);
assert.match(source('components/admin/admin-shell-client.tsx'), /fetchAdminMe\(\)/);

const client = source('components/admin/admin-experimental-themes-client.tsx');
const create = client.indexOf('manager.create(user.preferredDisplayName)');
const select = client.indexOf('SELECT_EXPERIMENTAL_THEME_PREVIEW_EVENT', create);
const navigate = client.indexOf('router.push(buildLobbyUrl', select);
assert.ok(create >= 0 && select > create && navigate > select);
assert.match(client, /user\?\.role !== 'ADMIN'/);
assert.match(client, /await manager.leave\(\)/);
assert.doesNotMatch(client, /isPremium:\s*true|isAdmin:\s*true|accountUserId:/);
assert.equal(ROOM_THEME_CATALOG.length, PREMIUM_ROOM_THEME_IDS.length + 1);
assert.deepEqual(
  ROOM_THEME_CATALOG.map((theme) => theme.id),
  ['default', ...PREMIUM_ROOM_THEME_IDS],
);
for (const id of PREMIUM_ROOM_THEME_IDS) {
  assert.ok(existsSync(`${root}public/room-themes/${id}.webp`));
  assert.match(source('styles/room-themes.css'), new RegExp(`data-room-theme='${id}'`));
  assert.doesNotMatch(source('lib/public/game-catalog.ts'), new RegExp(id));
}
assert.match(source('components/lobby/lobby-start-game-panel.tsx'), /room\?\.isThemePreview/);
console.log('PASS closed admin theme preview and ten-theme mapping');
