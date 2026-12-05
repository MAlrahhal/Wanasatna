export const CREATE_ROOM_EVENT = 'create-room' as const;
export const JOIN_ROOM_EVENT = 'join-room' as const;
export const LEAVE_ROOM_EVENT = 'leave-room' as const;
export const END_ROOM_EVENT = 'end-room' as const;
export const KICK_PLAYER_EVENT = 'kick-player' as const;
export const LOCK_ROOM_EVENT = 'lock-room' as const;
export const UNLOCK_ROOM_EVENT = 'unlock-room' as const;
export const RECONNECT_EVENT = 'reconnect' as const;
/** Re-bind + return authoritative room session for an already-authenticated socket. */
export const ROOM_SYNC_EVENT = 'room-sync' as const;
export const UPDATE_PLAYER_AVATAR_EVENT = 'update-player-avatar' as const;

export const HOST_CHANGED_EVENT = 'host-changed' as const;
export const ROOM_UPDATED_EVENT = 'room-updated' as const;
export const ROOM_PLAYERS_SNAPSHOT_EVENT = 'room-players-snapshot' as const;
export const PLAYER_KICKED_EVENT = 'player-kicked' as const;
export const ROOM_CLOSED_EVENT = 'room-closed' as const;

export const UPDATE_ROOM_GAME_SETTINGS_EVENT = 'update-room-game-settings' as const;
export const ROOM_GAME_SETTINGS_UPDATED_EVENT = 'room-game-settings-updated' as const;
export const SELECT_EXPERIMENTAL_THEME_PREVIEW_EVENT = 'select-experimental-theme-preview' as const;
export const ROOM_THEME_UPDATED_EVENT = 'room-theme-updated' as const;

export const ROOM_CHAT_SEND_EVENT = 'room-chat-send' as const;
export const ROOM_CHAT_MESSAGE_EVENT = 'room-chat-message' as const;
export const ROOM_CHAT_SYNC_EVENT = 'room-chat-sync' as const;
