import './experimental-theme-preview-db-guard.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { io as connectClient, type Socket } from 'socket.io-client';
import {
  CREATE_ROOM_EVENT,
  GAME_SHELL_START_FROM_LOBBY_EVENT,
  JOIN_ROOM_EVENT,
  LEAVE_ROOM_EVENT,
  ROOM_SYNC_EVENT,
  SELECT_EXPERIMENTAL_THEME_PREVIEW_EVENT,
  type RoomActionResponse,
  type RoomSessionData,
} from '@wanasatna/shared';
import { createApp } from '../src/app.js';
import { prisma } from '../src/lib/prisma.js';
import { setSocketServer } from '../src/lib/socket-server.js';
import { AUTH_COOKIE_NAME } from '../src/modules/auth/auth.cookie.js';
import { stopExpiredAuthSessionCleanup } from '../src/modules/auth/auth-session-cleanup.js';
import { generateSessionToken, hashSessionToken } from '../src/modules/auth/session-token.js';
import { stopDisconnectedPlayerExpirySweep } from '../src/modules/room/services/disconnected-player-expiry.service.js';
import { createSocketServer } from '../src/sockets/index.js';

function ack<T>(socket: Socket, event: string, payload: unknown): Promise<RoomActionResponse<T>> {
  return new Promise((resolve, reject) => {
    socket
      .timeout(10_000)
      .emit(event, payload, (error: Error | null, response: RoomActionResponse<T>) =>
        error ? reject(error) : resolve(response),
      );
  });
}

async function connect(baseUrl: string, token?: string): Promise<Socket> {
  const socket = connectClient(baseUrl, {
    transports: ['websocket'],
    extraHeaders: token
      ? { cookie: `${AUTH_COOKIE_NAME}=${encodeURIComponent(token)}` }
      : undefined,
  });
  await new Promise<void>((resolve, reject) => {
    socket.once('connect', resolve);
    socket.once('connect_error', reject);
  });
  return socket;
}

async function main() {
  const marker = randomUUID();
  const token = generateSessionToken();
  const enabledAt = new Date();
  const admin = await prisma.user.create({
    data: {
      email: `theme-preview-${marker}@example.test`,
      passwordHash: 'local-test-only',
      preferredDisplayName: 'Theme admin',
      role: 'ADMIN',
      adminTotpCredential: { create: { encryptedSecret: 'local-test-only', enabledAt } },
      authSessions: {
        create: {
          tokenHash: hashSessionToken(token),
          expiresAt: new Date(Date.now() + 60_000),
          mfaVerifiedAt: enabledAt,
        },
      },
    },
  });
  const server = createServer(createApp());
  const io = createSocketServer(server);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  const baseUrl = `http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}`;
  const sockets: Socket[] = [];
  let roomId: string | null = null;
  try {
    const adminSocket = await connect(baseUrl, token);
    sockets.push(adminSocket);
    const created = await ack<RoomSessionData>(adminSocket, CREATE_ROOM_EVENT, {
      playerName: 'Theme admin',
    });
    assert.equal(created.success, true);
    if (!created.success) throw new Error(created.error.message);
    roomId = created.data.room.id;
    assert.equal(created.data.room.themeId, 'default');
    assert.equal(created.data.room.isThemePreview, false);

    const unauthenticatedHost = await connect(baseUrl);
    sockets.push(unauthenticatedHost);
    const ordinary = await ack<RoomSessionData>(unauthenticatedHost, CREATE_ROOM_EVENT, {
      playerName: 'Ordinary host',
    });
    assert.equal(ordinary.success, true);
    if (ordinary.success) {
      const denied = await ack<unknown>(
        unauthenticatedHost,
        SELECT_EXPERIMENTAL_THEME_PREVIEW_EVENT,
        {
          themeId: 'space',
        },
      );
      assert.equal(denied.success, false);
      if (!denied.success) assert.equal(denied.error.code, 'FORBIDDEN');
      await ack<unknown>(unauthenticatedHost, LEAVE_ROOM_EVENT, {});
    }

    const forgedPayload = await ack<unknown>(adminSocket, SELECT_EXPERIMENTAL_THEME_PREVIEW_EVENT, {
      themeId: 'cat-cafe',
      isPremium: true,
    });
    assert.equal(forgedPayload.success, false);
    if (!forgedPayload.success) assert.equal(forgedPayload.error.code, 'VALIDATION_ERROR');

    const chosen = await ack<{ themeId: string }>(
      adminSocket,
      SELECT_EXPERIMENTAL_THEME_PREVIEW_EVENT,
      { themeId: 'cat-cafe' },
    );
    assert.equal(chosen.success, true);
    const refreshed = await ack<RoomSessionData>(adminSocket, ROOM_SYNC_EVENT, {});
    assert.equal(refreshed.success, true);
    if (refreshed.success) {
      assert.equal(refreshed.data.room.themeId, 'cat-cafe');
      assert.equal(refreshed.data.room.isThemePreview, true);
      assert.equal(JSON.stringify(refreshed.data).includes('__experimentalThemePreview'), false);
      assert.equal(JSON.stringify(refreshed.data).includes(admin.id), false);
    }

    const guestSocket = await connect(baseUrl);
    sockets.push(guestSocket);
    const joined = await ack<RoomSessionData>(guestSocket, JOIN_ROOM_EVENT, {
      roomCode: created.data.room.code,
      playerName: 'Theme guest',
    });
    assert.equal(joined.success, true);
    if (joined.success) {
      assert.equal(joined.data.room.themeId, 'cat-cafe');
      assert.equal(joined.data.room.isThemePreview, true);
    }
    const previewStart = await ack<unknown>(adminSocket, GAME_SHELL_START_FROM_LOBBY_EVENT, {
      gameId: 'fast-answer',
    });
    assert.equal(previewStart.success, false);
    if (!previewStart.success) assert.equal(previewStart.error.code, 'FORBIDDEN');
    const forbidden = await ack<unknown>(guestSocket, SELECT_EXPERIMENTAL_THEME_PREVIEW_EVENT, {
      themeId: 'space',
    });
    assert.equal(forbidden.success, false);
    if (!forbidden.success) assert.equal(forbidden.error.code, 'NOT_HOST');

    const left = await ack<unknown>(adminSocket, LEAVE_ROOM_EVENT, {});
    assert.equal(left.success, true);
    const transferred = await ack<RoomSessionData>(guestSocket, ROOM_SYNC_EVENT, {});
    assert.equal(transferred.success, true);
    if (transferred.success) {
      assert.equal(transferred.data.room.themeId, 'default');
      assert.equal(transferred.data.room.isThemePreview, false);
    }
    const newHostDenied = await ack<unknown>(guestSocket, SELECT_EXPERIMENTAL_THEME_PREVIEW_EVENT, {
      themeId: 'arcade',
    });
    assert.equal(newHostDenied.success, false);
    if (!newHostDenied.success) assert.equal(newHostDenied.error.code, 'FORBIDDEN');
    console.log(
      'PASS admin preview socket flow, guest view, forged payload, and host-transfer reset',
    );
  } finally {
    for (const socket of sockets) socket.disconnect();
    stopDisconnectedPlayerExpirySweep();
    stopExpiredAuthSessionCleanup();
    setSocketServer(null);
    io.close();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    if (roomId) {
      await prisma.room.deleteMany({ where: { id: roomId } });
      await prisma.roomHistory.deleteMany({ where: { liveRoomId: roomId } });
    }
    await prisma.user.delete({ where: { id: admin.id } });
    await prisma.$disconnect();
  }
}

void main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
