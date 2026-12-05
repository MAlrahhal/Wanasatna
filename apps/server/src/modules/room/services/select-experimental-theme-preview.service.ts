import { PlayerStatus, RoomStatus } from '@prisma/client';
import { isRoomThemeId, type RoomActionResponse, type RoomThemeId } from '@wanasatna/shared';
import { prisma } from '../../../lib/prisma.js';
import { env } from '../../../config/env.js';
import { getGameShellByRoomId } from '../../game/game.service.js';
import { persistExperimentalThemePreview } from './experimental-theme-preview.js';
import { lockRoomRow } from './room-tx.js';
import { serviceError } from './shared-room.service.js';

export async function selectExperimentalThemePreview(input: {
  roomId: string;
  playerId: string;
  accountUserId: string | null;
  accountRole: string | null;
  themeId: RoomThemeId;
}): Promise<RoomActionResponse<{ roomId: string; themeId: RoomThemeId; isThemePreview: true }>> {
  if (!isRoomThemeId(input.themeId)) {
    return serviceError('VALIDATION_ERROR', 'Unknown room theme.');
  }
  return prisma.$transaction(async (tx) => {
    if (!(await lockRoomRow(tx, input.roomId))) {
      return serviceError('ROOM_NOT_FOUND', 'Room not found.');
    }
    const room = await tx.room.findUnique({
      where: { id: input.roomId },
      select: {
        id: true,
        status: true,
        hostPlayerId: true,
        gameSettings: true,
        history: { select: { createdByAdmin: true } },
        hostPlayer: {
          select: {
            userId: true,
            status: true,
            user: { select: { role: true, adminTotpCredential: { select: { enabledAt: true } } } },
          },
        },
      },
    });
    if (!room) return serviceError('ROOM_NOT_FOUND', 'Room not found.');
    if (room.hostPlayerId !== input.playerId) {
      return serviceError('NOT_HOST', 'Only the current host can preview a room theme.');
    }
    if (
      !env.experimentalGamesEnabled ||
      input.accountRole !== 'ADMIN' ||
      !input.accountUserId ||
      room.hostPlayer.userId !== input.accountUserId ||
      room.hostPlayer.user?.role !== 'ADMIN' ||
      !room.hostPlayer.user.adminTotpCredential?.enabledAt ||
      room.history?.createdByAdmin !== true ||
      room.hostPlayer.status !== PlayerStatus.CONNECTED
    ) {
      return serviceError('FORBIDDEN', 'Only an authenticated admin can preview room themes.');
    }
    if (room.status !== RoomStatus.LOBBY || getGameShellByRoomId(room.id)) {
      return serviceError('MATCH_IN_PROGRESS', 'Room themes can only be previewed in the lobby.');
    }
    await tx.room.update({
      where: { id: room.id },
      data: {
        gameSettings: persistExperimentalThemePreview(room.gameSettings, {
          themeId: input.themeId,
          adminUserId: input.accountUserId,
          hostPlayerId: input.playerId,
        }),
      },
    });
    return {
      success: true,
      data: { roomId: room.id, themeId: input.themeId, isThemePreview: true as const },
    };
  });
}
