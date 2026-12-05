import type { Server } from 'socket.io';
import './room.types.js';
import {
  registerCreateRoomHandler,
  registerExperimentalThemePreviewHandler,
  registerDisconnectHandler,
  registerEndRoomHandler,
  registerJoinRoomHandler,
  registerKickPlayerHandler,
  registerLeaveRoomHandler,
  registerLockRoomHandler,
  registerReconnectHandler,
  registerRoomSyncHandler,
  registerUnlockRoomHandler,
  registerUpdateRoomGameSettingsHandler,
  registerUpdatePlayerAvatarHandler,
} from './room.socket.handlers.js';
import { registerRoomChatHandlers } from './room-chat.socket.handlers.js';

export function registerRoomSockets(io: Server): void {
  io.on('connection', (socket) => {
    registerCreateRoomHandler(io, socket);
    registerJoinRoomHandler(io, socket);
    registerLeaveRoomHandler(io, socket);
    registerEndRoomHandler(io, socket);
    registerKickPlayerHandler(io, socket);
    registerLockRoomHandler(io, socket);
    registerUnlockRoomHandler(io, socket);
    registerUpdateRoomGameSettingsHandler(io, socket);
    registerExperimentalThemePreviewHandler(io, socket);
    registerUpdatePlayerAvatarHandler(io, socket);
    registerReconnectHandler(io, socket);
    registerRoomSyncHandler(io, socket);
    registerRoomChatHandlers(io, socket);
    registerDisconnectHandler(io, socket);
  });
}
