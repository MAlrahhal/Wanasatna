import { Prisma } from '@prisma/client';
import { DEFAULT_ROOM_THEME_ID, isRoomThemeId, type RoomThemeId } from '@wanasatna/shared';
import { env } from '../../../config/env.js';

const PREVIEW_KEY = '__experimentalThemePreview';

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function readExperimentalThemePreview(settings: unknown): {
  themeId: RoomThemeId;
  adminUserId: string;
  hostPlayerId: string;
} | null {
  if (!isRecord(settings) || !isRecord(settings[PREVIEW_KEY])) return null;
  const marker = settings[PREVIEW_KEY];
  return isRoomThemeId(marker.themeId) &&
    typeof marker.adminUserId === 'string' &&
    marker.adminUserId.length > 0 &&
    typeof marker.hostPlayerId === 'string' &&
    marker.hostPlayerId.length > 0
    ? {
        themeId: marker.themeId,
        adminUserId: marker.adminUserId,
        hostPlayerId: marker.hostPlayerId,
      }
    : null;
}

export function getRoomPreviewTheme(
  settings: unknown,
  hostPlayerId: string,
): {
  themeId: RoomThemeId;
  isThemePreview: boolean;
} {
  const marker = env.experimentalGamesEnabled ? readExperimentalThemePreview(settings) : null;
  return marker?.hostPlayerId === hostPlayerId
    ? { themeId: marker.themeId, isThemePreview: true }
    : { themeId: DEFAULT_ROOM_THEME_ID, isThemePreview: false };
}

export function persistExperimentalThemePreview(
  settings: unknown,
  marker: { themeId: RoomThemeId; adminUserId: string; hostPlayerId: string },
): Prisma.InputJsonObject {
  return {
    ...(isRecord(settings) ? settings : {}),
    [PREVIEW_KEY]: marker,
  } as Prisma.InputJsonObject;
}

export function removeExperimentalThemePreview(
  settings: unknown,
): Prisma.InputJsonObject | typeof Prisma.JsonNull {
  if (!isRecord(settings)) return Prisma.JsonNull;
  const rest = { ...settings };
  delete rest[PREVIEW_KEY];
  return Object.keys(rest).length ? (rest as Prisma.InputJsonObject) : Prisma.JsonNull;
}
