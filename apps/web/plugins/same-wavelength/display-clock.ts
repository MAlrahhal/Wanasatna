import type { SameWavelengthPlayerView } from '@wanasatna/shared';

export type SameWavelengthDisplayClock = {
  phaseKey: string;
  deadlineAtMs: number;
};

/** Translate the server deadline into this browser's clock without changing game state. */
export function sameWavelengthDisplayClock(
  current: SameWavelengthDisplayClock | null,
  view: SameWavelengthPlayerView,
  clientNowMs: number,
): SameWavelengthDisplayClock | null {
  if (view.deadlineAtMs === null) return null;
  const phaseKey = `${view.matchId}:${view.turnId}:${view.phase}:${view.deadlineAtMs}`;
  const remainingMs = Math.max(0, view.deadlineAtMs - view.serverNowMs);
  const candidate = clientNowMs + remainingMs;
  return {
    phaseKey,
    deadlineAtMs:
      current?.phaseKey === phaseKey ? Math.min(current.deadlineAtMs, candidate) : candidate,
  };
}
