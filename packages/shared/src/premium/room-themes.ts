export const DEFAULT_ROOM_THEME_ID = 'default' as const;
export const PREMIUM_ROOM_THEME_IDS = [
  'night-majlis',
  'arcade',
  'space',
  'infinity',
  'still-water',
  'pink-world',
  'cat-cafe',
  'enchanted-forest',
  'dream-cloud',
  'friendly-ghost-palace',
] as const;
export const ROOM_THEME_IDS = [DEFAULT_ROOM_THEME_ID, ...PREMIUM_ROOM_THEME_IDS] as const;
export type RoomThemeId = (typeof ROOM_THEME_IDS)[number];

const roomThemeIds = new Set<string>(ROOM_THEME_IDS);
const premiumRoomThemeIds = new Set<string>(PREMIUM_ROOM_THEME_IDS);

export function isRoomThemeId(value: unknown): value is RoomThemeId {
  return typeof value === 'string' && roomThemeIds.has(value);
}

export function isPremiumRoomThemeId(
  value: unknown,
): value is (typeof PREMIUM_ROOM_THEME_IDS)[number] {
  return typeof value === 'string' && premiumRoomThemeIds.has(value);
}

export function sanitizeRoomThemeId(value: unknown): RoomThemeId {
  return isRoomThemeId(value) ? value : DEFAULT_ROOM_THEME_ID;
}
