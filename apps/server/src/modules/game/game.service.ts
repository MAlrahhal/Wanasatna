import { randomUUID } from 'node:crypto';
import { PlayerStatus, type Prisma } from '@prisma/client';
import {
  DEFAULT_GAME_SHELL_COUNTDOWN_SECONDS,
  DEFAULT_GAME_SHELL_TIMER_SECONDS,
  GAME_DISABLED_MESSAGE,
  GUESSING_CHALLENGE_GAME_ID,
  type GameActionResponse,
  type GameErrorCode,
  type GamePhase,
  type GameShellPlayer,
  type GameShellState,
  type InitGameShellPayload,
} from '@wanasatna/shared';
import { prisma } from '../../lib/prisma.js';
import { env } from '../../config/env.js';
import {
  abortPersistedMatch,
  beginPersistedMatch,
  forgetKnownActivePersistedMatchId,
} from '../match/match-history.service.js';
import { clearAnswerLogContext } from './runtime/answer-attempt-log.js';
import { hydrateRoomGameSettings } from '../room/room-game-settings.store.js';
import { getRoomPreviewTheme } from '../room/services/experimental-theme-preview.js';
import {
  isRetryableTransactionError,
  lockRoomRow,
  ROOM_TX_RETRY_LIMIT,
} from '../room/services/room-tx.js';
import { resolveGameEnabledForStart } from './game-availability.service.js';
import { validateGameStart } from './runtime/validate-game-start.js';
import {
  authorizeExperimentalGameStartLocked,
  consumeExperimentalGameSelectionLocked,
  forgetConsumedExperimentalGameSelection,
  type ExperimentalGameAuthority,
} from './experimental/experimental-game-access.service.js';
import {
  getExperimentalGameRegistration,
  isRegisteredExperimentalGameId,
} from './experimental/experimental-game.registry.js';

export type GameShellRecord = GameShellState;

type InitGameShellOptions = {
  participantPlayerIds?: readonly string[];
  validateCurrentRoster?: boolean;
  experimentalAuthority?: ExperimentalGameAuthority;
};

const shellsByRoomId = new Map<string, GameShellRecord>();
let beforeStartGameShellInitForTests: (() => void | Promise<void>) | null = null;

export function getGameShellByRoomId(roomId: string): GameShellRecord | null {
  return shellsByRoomId.get(roomId) ?? null;
}

export function countLiveGameShells(): number {
  return shellsByRoomId.size;
}

export function deleteGameShell(roomId: string): void {
  shellsByRoomId.delete(roomId);
  clearAnswerLogContext(roomId);
  forgetKnownActivePersistedMatchId(roomId);
}

/** Test-only: install an in-memory shell without Prisma. */
export function replaceGameShellForTests(shell: GameShellRecord): void {
  saveShell(shell);
}

/** Test-only gate for proving roster changes between prevalidation and the lock. */
export function setBeforeStartGameShellInitForTests(
  hook: (() => void | Promise<void>) | null,
): void {
  beforeStartGameShellInitForTests = hook;
}

export function gameServiceError(
  code: GameErrorCode,
  message: string,
): Extract<GameActionResponse<never>, { success: false }> {
  return {
    success: false,
    error: { code, message },
  };
}

const GAME_AVAILABILITY_UNVERIFIED_MESSAGE = 'تعذر بدء اللعبة حالياً. حاول مرة أخرى.';

async function rejectIfGameDisabled(
  gameId: string | null | undefined,
): Promise<Extract<GameActionResponse<never>, { success: false }> | null> {
  if (!gameId) {
    return null;
  }

  if (isRegisteredExperimentalGameId(gameId)) {
    return env.experimentalGamesEnabled
      ? null
      : gameServiceError('GAME_DISABLED', GAME_DISABLED_MESSAGE);
  }

  const availability = await resolveGameEnabledForStart(gameId);
  if (!availability.ok) {
    return gameServiceError('INTERNAL_ERROR', GAME_AVAILABILITY_UNVERIFIED_MESSAGE);
  }
  if (!availability.enabled) {
    return gameServiceError('GAME_DISABLED', GAME_DISABLED_MESSAGE);
  }
  return null;
}

function nowIso(): string {
  return new Date().toISOString();
}

function assertPhase(
  shell: GameShellRecord,
  allowedPhases: GamePhase[],
  message: string,
): Extract<GameActionResponse<never>, { success: false }> | null {
  if (!allowedPhases.includes(shell.phase)) {
    return gameServiceError('INVALID_PHASE', message);
  }

  return null;
}

type RoomPlayerQueryDb = {
  player: Pick<Prisma.TransactionClient['player'], 'findMany'>;
};

async function loadRoomPlayers(
  roomId: string,
  hostPlayerId: string,
  db: RoomPlayerQueryDb = prisma,
): Promise<GameShellPlayer[]> {
  const players = await db.player.findMany({
    where: {
      roomId,
      status: {
        in: [PlayerStatus.CONNECTED, PlayerStatus.DISCONNECTED],
      },
    },
    orderBy: { joinedAt: 'asc' },
  });

  return players.map((player) => ({
    id: player.id,
    name: player.name,
    isHost: player.id === hostPlayerId,
    isConnected: player.status === PlayerStatus.CONNECTED,
    isReady: false,
    isSpectator: player.isSpectator,
  }));
}

function withUpdatedPlayers(shell: GameShellRecord, players: GameShellPlayer[]): GameShellRecord {
  const readySet = new Set(shell.readyPlayerIds);

  return {
    ...shell,
    players: players.map((player) => ({
      ...player,
      isReady: readySet.has(player.id),
    })),
    updatedAt: nowIso(),
  };
}

function reconcileMatchSpectatorFlags(shell: GameShellRecord): GameShellRecord {
  const locked = shell.matchParticipantIds;
  if (!locked || locked.length === 0) {
    return shell;
  }

  const lockedSet = new Set(locked);
  let changed = false;
  const players = shell.players.map((player) => {
    if (!lockedSet.has(player.id) || player.isSpectator !== true) {
      return player;
    }
    changed = true;
    return { ...player, isSpectator: false };
  });

  if (!changed) {
    return shell;
  }

  return { ...shell, players, updatedAt: nowIso() };
}

function saveShell(shell: GameShellRecord): GameShellRecord {
  const next = reconcileMatchSpectatorFlags(shell);
  shellsByRoomId.set(next.roomId, next);
  return next;
}

/**
 * Promote connected current-round spectators into the locked match roster.
 * In-memory shell is authoritative immediately; callers persist DB flags.
 */
export function promoteConnectedSpectatorsIntoMatch(roomId: string): {
  shell: GameShellRecord | null;
  absorbedPlayerIds: string[];
} {
  const shell = getGameShellByRoomId(roomId);
  if (!shell || shell.phase !== 'PLAYING' || !shell.matchParticipantIds) {
    return { shell, absorbedPlayerIds: [] };
  }

  const locked = new Set(shell.matchParticipantIds);
  const absorbedPlayerIds = shell.players
    .filter((player) => player.isSpectator === true && player.isConnected && !locked.has(player.id))
    .map((player) => player.id);

  if (absorbedPlayerIds.length === 0) {
    return { shell, absorbedPlayerIds: [] };
  }

  return {
    shell: saveShell({
      ...shell,
      matchParticipantIds: [...shell.matchParticipantIds, ...absorbedPlayerIds],
      updatedAt: nowIso(),
    }),
    absorbedPlayerIds,
  };
}

/** Adds one connected guest to an experimental match's authoritative participant lock. */
export function promotePlayerIntoActiveMatch(
  roomId: string,
  playerId: string,
  maximumParticipants: number,
): GameShellRecord | null {
  const shell = getGameShellByRoomId(roomId);
  if (!shell || shell.phase !== 'PLAYING' || !shell.matchParticipantIds) return null;
  if (shell.matchParticipantIds.includes(playerId)) return shell;
  if (shell.matchParticipantIds.length >= maximumParticipants) return null;
  const player = shell.players.find((candidate) => candidate.id === playerId);
  if (!player?.isConnected) return null;

  return saveShell({
    ...shell,
    matchParticipantIds: [...shell.matchParticipantIds, playerId],
    players: shell.players.map((candidate) =>
      candidate.id === playerId ? { ...candidate, isSpectator: false } : candidate,
    ),
    updatedAt: nowIso(),
  });
}

/**
 * A permanent leave before PLAYING must not leave an impossible lock pointing
 * at an absent player. PLAYING memberships stay historical and are handled by
 * game-specific departure logic instead.
 */
export function removePrePlayingMatchParticipant(
  roomId: string,
  playerId: string,
): GameShellRecord | null {
  const shell = getGameShellByRoomId(roomId);

  if (!shell || (shell.phase !== 'WAITING' && shell.phase !== 'COUNTDOWN')) {
    return null;
  }

  const isKnownToShell =
    shell.players.some((player) => player.id === playerId) ||
    shell.readyPlayerIds.includes(playerId) ||
    shell.matchParticipantIds?.includes(playerId) === true;

  if (!isKnownToShell) {
    return null;
  }

  const players = shell.players.filter((player) => player.id !== playerId);
  const readyPlayerIds = shell.readyPlayerIds.filter((readyPlayerId) => readyPlayerId !== playerId);
  const matchParticipantIds =
    shell.matchParticipantIds?.filter((participantPlayerId) => participantPlayerId !== playerId) ??
    null;

  return saveShell({
    ...shell,
    players,
    readyPlayerIds,
    matchParticipantIds,
    updatedAt: nowIso(),
  });
}

/**
 * Before a plugin state exists, permanently absent room rows cannot remain in
 * the authoritative lock. DISCONNECTED players are still present in the
 * loaded roster and therefore retain their reconnect-grace seats.
 */
export function reconcileUninitializedMatchParticipants(roomId: string): GameShellRecord | null {
  const shell = getGameShellByRoomId(roomId);

  if (shell?.phase !== 'PLAYING' || !shell.matchParticipantIds) {
    return null;
  }

  const matchParticipantIds = retainPresentMatchParticipantIds(
    shell.matchParticipantIds,
    shell.players,
  );

  if (matchParticipantIds.length === shell.matchParticipantIds.length) {
    return null;
  }

  return saveShell({
    ...shell,
    matchParticipantIds,
    updatedAt: nowIso(),
  });
}

function lockMatchParticipantIds(players: GameShellPlayer[], gameId?: string | null): string[] {
  return players
    .filter(
      (player) =>
        !player.isSpectator && (gameId !== GUESSING_CHALLENGE_GAME_ID || player.isConnected),
    )
    .map((player) => player.id);
}

function retainPresentMatchParticipantIds(
  participantPlayerIds: readonly string[],
  players: GameShellPlayer[],
): string[] {
  const presentPlayerIds = new Set(players.map((player) => player.id));

  return [...new Set(participantPlayerIds)].filter((playerId) => presentPlayerIds.has(playerId));
}

async function persistLockedMatch(shell: GameShellRecord): Promise<void> {
  if (!shell.gameId || !shell.matchParticipantIds?.length) {
    return;
  }

  await beginPersistedMatch({
    roomId: shell.roomId,
    gameId: shell.gameId,
    participantPlayerIds: shell.matchParticipantIds,
    displayNameByPlayerId: Object.fromEntries(
      shell.players.map((player) => [player.id, player.name]),
    ),
  });
}

async function assertHost(
  roomId: string,
  playerId: string,
): Promise<
  { success: true; hostPlayerId: string } | Extract<GameActionResponse<never>, { success: false }>
> {
  const room = await prisma.room.findUnique({
    where: { id: roomId },
    select: { hostPlayerId: true },
  });

  if (!room) {
    return gameServiceError('NOT_IN_ROOM', 'Room not found.');
  }

  if (room.hostPlayerId !== playerId) {
    return gameServiceError('NOT_HOST', 'Only the host can perform this action.');
  }

  return { success: true, hostPlayerId: room.hostPlayerId };
}

export async function assertGameShellHost(
  roomId: string,
  playerId: string,
): ReturnType<typeof assertHost> {
  return assertHost(roomId, playerId);
}

export async function initGameShell(
  roomId: string,
  playerId: string,
  payload: InitGameShellPayload,
  options?: InitGameShellOptions,
): Promise<GameActionResponse<{ state: GameShellState }>> {
  const hostCheck = await assertHost(roomId, playerId);

  if (!hostCheck.success) {
    return hostCheck;
  }

  if (shellsByRoomId.has(roomId)) {
    return gameServiceError('SHELL_ALREADY_EXISTS', 'A game shell already exists for this room.');
  }

  const disabled = await rejectIfGameDisabled(payload.gameId);
  if (disabled) {
    return disabled;
  }

  let installedShellId: string | null = null;
  let consumedExperimentalSelection = false;

  for (let attempt = 0; attempt < ROOM_TX_RETRY_LIMIT; attempt += 1) {
    installedShellId = null;
    consumedExperimentalSelection = false;

    try {
      const result = await prisma.$transaction(async (tx) => {
        const locked = await lockRoomRow(tx, roomId);

        if (!locked) {
          return gameServiceError('NOT_IN_ROOM', 'Room not found.');
        }

        const room = await tx.room.findUnique({
          where: { id: roomId },
          select: { hostPlayerId: true, gameSettings: true },
        });

        if (!room) {
          return gameServiceError('NOT_IN_ROOM', 'Room not found.');
        }

        if (room.hostPlayerId !== playerId) {
          return gameServiceError('NOT_HOST', 'Only the host can perform this action.');
        }

        if (getRoomPreviewTheme(room.gameSettings, room.hostPlayerId).isThemePreview) {
          return gameServiceError('FORBIDDEN', 'Theme preview rooms stay in the lobby.');
        }

        if (payload.gameId && isRegisteredExperimentalGameId(payload.gameId)) {
          const denied = await authorizeExperimentalGameStartLocked(tx, {
            roomId,
            playerId,
            gameId: payload.gameId,
            authority: options?.experimentalAuthority,
          });
          if (denied) return denied;
        }

        // Re-check after the room lock: a concurrent start may have installed a
        // shell during rejectIfGameDisabled / the previous attempt.
        if (shellsByRoomId.has(roomId)) {
          return gameServiceError(
            'SHELL_ALREADY_EXISTS',
            'A game shell already exists for this room.',
          );
        }

        const players = await loadRoomPlayers(roomId, room.hostPlayerId, tx);

        if (!players.some((player) => player.id === playerId)) {
          return gameServiceError('PLAYER_NOT_FOUND', 'Player not found in room.');
        }

        if (options?.validateCurrentRoster && payload.gameId) {
          const startValidationError = validateGameStart(
            payload.gameId,
            roomId,
            room.hostPlayerId,
            players,
          );
          if (startValidationError) {
            return startValidationError;
          }
        }

        let participantPlayerIds = options?.participantPlayerIds;
        if (payload.gameId && isRegisteredExperimentalGameId(payload.gameId)) {
          const resolver = getExperimentalGameRegistration(
            payload.gameId,
          )?.resolveStartParticipantIds;
          if (resolver) {
            const resolved = resolver(roomId, players);
            if (!resolved) {
              return gameServiceError(
                'VALIDATION_ERROR',
                'Experimental match participants are no longer valid.',
              );
            }
            participantPlayerIds = resolved;
          }

          const adminUserId = options?.experimentalAuthority?.accountUserId;
          if (
            !adminUserId ||
            !(await consumeExperimentalGameSelectionLocked(tx, {
              roomId,
              playerId,
              gameId: payload.gameId,
              adminUserId,
            }))
          ) {
            return gameServiceError(
              'FORBIDDEN',
              'Select this experimental game from the protected admin flow before starting it.',
            );
          }
          consumedExperimentalSelection = true;
        }

        const shell: GameShellRecord = {
          shellId: randomUUID(),
          roomId,
          gameId: payload.gameId ?? null,
          phase: 'WAITING',
          hostPlayerId: room.hostPlayerId,
          players,
          readyPlayerIds: [],
          countdownSeconds: payload.countdownSeconds ?? DEFAULT_GAME_SHELL_COUNTDOWN_SECONDS,
          countdownRemainingSeconds: null,
          gameTimerSeconds: payload.gameTimerSeconds ?? DEFAULT_GAME_SHELL_TIMER_SECONDS,
          gameTimerRemainingSeconds: null,
          startedAt: null,
          finishedAt: null,
          updatedAt: nowIso(),
          matchParticipantIds: participantPlayerIds
            ? retainPresentMatchParticipantIds(participantPlayerIds, players)
            : lockMatchParticipantIds(players, payload.gameId),
        };

        // Hold the in-memory shell before FOR UPDATE releases so join/start serialize.
        saveShell(shell);
        installedShellId = shell.shellId;

        return {
          success: true as const,
          data: { state: shell },
        };
      });

      if (result.success && consumedExperimentalSelection) {
        forgetConsumedExperimentalGameSelection(roomId);
      }
      return result;
    } catch (error) {
      if (installedShellId && getGameShellByRoomId(roomId)?.shellId === installedShellId) {
        deleteGameShell(roomId);
      }

      if (!isRetryableTransactionError(error) || attempt === ROOM_TX_RETRY_LIMIT - 1) {
        break;
      }
    }
  }

  return gameServiceError('INTERNAL_ERROR', GAME_AVAILABILITY_UNVERIFIED_MESSAGE);
}

export async function syncGameShell(
  roomId: string,
): Promise<GameActionResponse<{ state: GameShellState | null }>> {
  if (!getGameShellByRoomId(roomId)) {
    return {
      success: true,
      data: { state: null },
    };
  }

  const state = await prisma.$transaction(async (tx) => {
    // Host transfer owns this same row lock. Holding it through the in-memory
    // shell write prevents an older reconnect SYNC from finishing later and
    // restoring the departed host over the newly assigned one.
    const roomLocked = await lockRoomRow(tx, roomId);
    const shellBeforeLoad = getGameShellByRoomId(roomId);

    if (!roomLocked || !shellBeforeLoad) {
      return null;
    }

    const room = await tx.room.findUnique({
      where: { id: roomId },
      select: { hostPlayerId: true },
    });
    if (!room) return null;
    const hostPlayerId = room.hostPlayerId;
    const players = await loadRoomPlayers(roomId, hostPlayerId, tx);

    // Re-read after DB awaits so timer/lifecycle progress is never rolled back.
    const currentShell = getGameShellByRoomId(roomId);
    if (!currentShell) {
      return null;
    }

    return saveShell(
      withUpdatedPlayers(
        {
          ...currentShell,
          hostPlayerId,
          players,
        },
        players,
      ),
    );
  });

  return {
    success: true,
    data: { state },
  };
}

export async function setGameShellReady(
  roomId: string,
  playerId: string,
  isReady: boolean,
): Promise<GameActionResponse<{ state: GameShellState }>> {
  const shell = getGameShellByRoomId(roomId);

  if (!shell) {
    return gameServiceError('SHELL_NOT_FOUND', 'Game shell not found.');
  }

  const phaseError = assertPhase(shell, ['WAITING'], 'Ready status can only change while waiting.');
  if (phaseError) {
    return phaseError;
  }

  const playerExists = shell.players.some((player) => player.id === playerId);

  if (!playerExists) {
    return gameServiceError('PLAYER_NOT_FOUND', 'Player not found in game shell.');
  }

  const readyPlayerIds = isReady
    ? [...new Set([...shell.readyPlayerIds, playerId])]
    : shell.readyPlayerIds.filter((id) => id !== playerId);

  const nextShell = saveShell({
    ...shell,
    readyPlayerIds,
    players: shell.players.map((player) => ({
      ...player,
      isReady: readyPlayerIds.includes(player.id),
    })),
    updatedAt: nowIso(),
  });

  return {
    success: true,
    data: { state: nextShell },
  };
}

export async function startGameShellCountdown(
  roomId: string,
  playerId: string,
): Promise<GameActionResponse<{ state: GameShellState }>> {
  const hostCheck = await assertHost(roomId, playerId);
  if (!hostCheck.success) {
    return hostCheck;
  }

  const shell = getGameShellByRoomId(roomId);

  if (!shell) {
    return gameServiceError('SHELL_NOT_FOUND', 'Game shell not found.');
  }

  const phaseError = assertPhase(
    shell,
    ['WAITING'],
    'Countdown can only start from the waiting phase.',
  );
  if (phaseError) {
    return phaseError;
  }

  if (!shell.gameId) {
    return gameServiceError('GAME_NOT_SELECTED', 'A game must be selected before starting.');
  }

  const players = await loadRoomPlayers(roomId, hostCheck.hostPlayerId);

  const currentShell = getGameShellByRoomId(roomId);

  if (!currentShell || currentShell.shellId !== shell.shellId) {
    return gameServiceError('SHELL_NOT_FOUND', 'Game shell not found.');
  }

  if (currentShell.phase === 'COUNTDOWN' || currentShell.phase === 'PLAYING') {
    return {
      success: true,
      data: { state: currentShell },
    };
  }

  if (currentShell.phase !== 'WAITING') {
    return gameServiceError('INVALID_PHASE', 'Countdown can only start from the waiting phase.');
  }

  const syncedShell = withUpdatedPlayers(
    {
      ...currentShell,
      hostPlayerId: hostCheck.hostPlayerId,
      players,
    },
    players,
  );

  const nextShell = saveShell({
    ...syncedShell,
    phase: 'COUNTDOWN',
    matchParticipantIds:
      currentShell.matchParticipantIds === null
        ? lockMatchParticipantIds(players, currentShell.gameId)
        : retainPresentMatchParticipantIds(currentShell.matchParticipantIds, players),
    countdownRemainingSeconds: currentShell.countdownSeconds,
    updatedAt: nowIso(),
  });

  await persistLockedMatch(nextShell);

  return {
    success: true,
    data: { state: nextShell },
  };
}

export async function advanceShellToCountdownFromLobby(
  roomId: string,
  expectedShellId: string,
): Promise<GameActionResponse<{ state: GameShellState }>> {
  const shell = getGameShellByRoomId(roomId);

  if (!shell) {
    return gameServiceError('SHELL_NOT_FOUND', 'Game shell not found.');
  }

  if (shell.shellId !== expectedShellId) {
    return gameServiceError('INVALID_PHASE', 'Game shell is no longer active for this room.');
  }

  if (shell.phase === 'FINISHED') {
    return gameServiceError('INVALID_PHASE', 'Game shell has already finished.');
  }

  if (shell.phase !== 'WAITING') {
    if (shell.phase === 'COUNTDOWN' || shell.phase === 'PLAYING') {
      return {
        success: true,
        data: { state: shell },
      };
    }

    return gameServiceError('INVALID_PHASE', 'Countdown can only start from the waiting phase.');
  }

  if (!shell.gameId) {
    return gameServiceError('GAME_NOT_SELECTED', 'A game must be selected before starting.');
  }

  const room = await prisma.room.findUnique({
    where: { id: roomId },
    select: { hostPlayerId: true },
  });
  const hostPlayerId = room?.hostPlayerId ?? shell.hostPlayerId;
  const players = await loadRoomPlayers(roomId, hostPlayerId);

  // Re-check after the async reads: the shell may have been aborted or
  // replaced (e.g. host ended the game) while player data was loading.
  const currentShell = getGameShellByRoomId(roomId);

  if (!currentShell || currentShell.shellId !== expectedShellId) {
    return gameServiceError('INVALID_PHASE', 'Game shell is no longer active for this room.');
  }

  if (currentShell.phase !== 'WAITING') {
    if (currentShell.phase === 'COUNTDOWN' || currentShell.phase === 'PLAYING') {
      return {
        success: true,
        data: { state: currentShell },
      };
    }

    return gameServiceError('INVALID_PHASE', 'Countdown can only start from the waiting phase.');
  }

  const syncedShell = withUpdatedPlayers(
    {
      ...currentShell,
      hostPlayerId,
      players,
    },
    players,
  );

  const nextShell = saveShell({
    ...syncedShell,
    phase: 'COUNTDOWN',
    matchParticipantIds:
      currentShell.matchParticipantIds === null
        ? lockMatchParticipantIds(players, currentShell.gameId)
        : retainPresentMatchParticipantIds(currentShell.matchParticipantIds, players),
    countdownRemainingSeconds: syncedShell.countdownSeconds,
    updatedAt: nowIso(),
  });

  await persistLockedMatch(nextShell);

  return {
    success: true,
    data: { state: nextShell },
  };
}

export async function cancelGameShellCountdown(
  roomId: string,
  playerId: string,
): Promise<GameActionResponse<{ state: GameShellState }>> {
  const hostCheck = await assertHost(roomId, playerId);
  if (!hostCheck.success) {
    return hostCheck;
  }

  const shell = getGameShellByRoomId(roomId);

  if (!shell) {
    return gameServiceError('SHELL_NOT_FOUND', 'Game shell not found.');
  }

  const phaseError = assertPhase(
    shell,
    ['COUNTDOWN'],
    'Countdown can only be cancelled during countdown.',
  );
  if (phaseError) {
    return phaseError;
  }

  const nextShell = saveShell({
    ...shell,
    phase: 'WAITING',
    matchParticipantIds: null,
    countdownRemainingSeconds: null,
    updatedAt: nowIso(),
  });

  await abortPersistedMatch(roomId);

  return {
    success: true,
    data: { state: nextShell },
  };
}

export function applyCountdownTick(roomId: string): GameShellRecord | null {
  const shell = getGameShellByRoomId(roomId);

  if (!shell || shell.phase !== 'COUNTDOWN' || shell.countdownRemainingSeconds === null) {
    return null;
  }

  const remaining = shell.countdownRemainingSeconds - 1;

  if (remaining > 0) {
    return saveShell({
      ...shell,
      countdownRemainingSeconds: remaining,
      updatedAt: nowIso(),
    });
  }

  return saveShell({
    ...shell,
    phase: 'PLAYING',
    countdownRemainingSeconds: 0,
    gameTimerRemainingSeconds: shell.gameTimerSeconds,
    startedAt: shell.startedAt ?? nowIso(),
    updatedAt: nowIso(),
  });
}

export function applyGameTimerTick(roomId: string): GameShellRecord | null {
  const shell = getGameShellByRoomId(roomId);

  if (!shell || shell.phase !== 'PLAYING' || shell.gameTimerRemainingSeconds === null) {
    return null;
  }

  const remaining = shell.gameTimerRemainingSeconds - 1;

  if (remaining > 0) {
    return saveShell({
      ...shell,
      gameTimerRemainingSeconds: remaining,
      updatedAt: nowIso(),
    });
  }

  return saveShell({
    ...shell,
    phase: 'FINISHED',
    gameTimerRemainingSeconds: 0,
    finishedAt: nowIso(),
    updatedAt: nowIso(),
  });
}

export function finishGameShellForRoom(roomId: string): GameShellRecord | null {
  const shell = getGameShellByRoomId(roomId);

  if (!shell || shell.phase !== 'PLAYING') {
    return null;
  }

  return saveShell({
    ...shell,
    phase: 'FINISHED',
    gameTimerRemainingSeconds: 0,
    finishedAt: nowIso(),
    updatedAt: nowIso(),
  });
}

export async function requestAbortGameShellByHost(
  roomId: string,
  playerId: string,
): Promise<GameActionResponse<{ path: '/lobby' }>> {
  const hostCheck = await assertHost(roomId, playerId);
  if (!hostCheck.success) {
    return hostCheck;
  }

  const shell = getGameShellByRoomId(roomId);

  if (!shell) {
    return gameServiceError('SHELL_NOT_FOUND', 'Game shell not found.');
  }

  const phaseError = assertPhase(
    shell,
    ['WAITING', 'COUNTDOWN', 'PLAYING'],
    'The game can only be ended before it has finished.',
  );
  if (phaseError) {
    return phaseError;
  }

  return {
    success: true,
    data: { path: '/lobby' },
  };
}

export async function resetGameShell(
  roomId: string,
  playerId: string,
): Promise<GameActionResponse<{ state: GameShellState }>> {
  const hostCheck = await assertHost(roomId, playerId);
  if (!hostCheck.success) {
    return hostCheck;
  }

  const shell = getGameShellByRoomId(roomId);

  if (!shell) {
    return gameServiceError('SHELL_NOT_FOUND', 'Game shell not found.');
  }

  const phaseError = assertPhase(
    shell,
    ['FINISHED'],
    'The shell can only be reset after finishing.',
  );
  if (phaseError) {
    return phaseError;
  }

  if (shell.gameId && isRegisteredExperimentalGameId(shell.gameId)) {
    return gameServiceError(
      'FORBIDDEN',
      'Experimental games must return to the lobby and pass admin authorization again.',
    );
  }

  const players = await loadRoomPlayers(roomId, shell.hostPlayerId);

  const nextShell = saveShell({
    ...shell,
    phase: 'WAITING',
    players,
    readyPlayerIds: [],
    matchParticipantIds: null,
    countdownRemainingSeconds: null,
    gameTimerRemainingSeconds: null,
    startedAt: null,
    finishedAt: null,
    updatedAt: nowIso(),
  });

  return {
    success: true,
    data: { state: nextShell },
  };
}

export async function startGameShellFromLobby(
  roomId: string,
  playerId: string,
  gameId: string,
  options?: {
    skipSettingsHydration?: boolean;
    participantPlayerIds?: readonly string[];
    experimentalAuthority?: ExperimentalGameAuthority;
  },
): Promise<GameActionResponse<{ state: GameShellState }>> {
  const hostCheck = await assertHost(roomId, playerId);

  if (!hostCheck.success) {
    return hostCheck;
  }

  const players = await loadRoomPlayers(roomId, hostCheck.hostPlayerId);
  const startValidationError = validateGameStart(gameId, roomId, hostCheck.hostPlayerId, players);

  if (startValidationError) {
    return startValidationError;
  }

  const disabled = await rejectIfGameDisabled(gameId);
  if (disabled) {
    return disabled;
  }

  if (!options?.skipSettingsHydration) {
    await hydrateRoomGameSettings(roomId);
  }

  if (beforeStartGameShellInitForTests) {
    await beforeStartGameShellInitForTests();
  }

  // Normal starts derive the lock inside initGameShell's room transaction.
  // Passing this pre-transaction roster would allow a concurrently joined
  // non-spectator to be present in the shell but absent from the match lock.
  // Marathon is the sole explicit caller with a preselected roster contract.
  const initOptions: InitGameShellOptions = {
    validateCurrentRoster: true,
    ...(options?.experimentalAuthority
      ? { experimentalAuthority: options.experimentalAuthority }
      : {}),
    ...(options?.participantPlayerIds
      ? { participantPlayerIds: options.participantPlayerIds }
      : {}),
  };
  const initResponse = await initGameShell(roomId, playerId, { gameId }, initOptions);

  if (!initResponse.success) {
    return initResponse;
  }

  return initResponse;
}

export async function returnGameShellToLobby(
  roomId: string,
  playerId: string,
): Promise<GameActionResponse<{ path: '/lobby' }>> {
  const hostCheck = await assertHost(roomId, playerId);

  if (!hostCheck.success) {
    return hostCheck;
  }

  const shell = getGameShellByRoomId(roomId);

  if (!shell) {
    return gameServiceError('SHELL_NOT_FOUND', 'Game shell not found.');
  }

  const phaseError = assertPhase(
    shell,
    ['FINISHED'],
    'Players can only return to the lobby after the game finishes.',
  );

  if (phaseError) {
    return phaseError;
  }

  deleteGameShell(roomId);

  return {
    success: true,
    data: { path: '/lobby' },
  };
}
