import type { Rng } from './rng';
import type { GameState } from './state';
import { advance, type AdvanceResult } from './tick';
import { FRESH_AWAY_MS, FRESH_MS, fullOfflineMs } from './perks';

// GDD "Offline progress": the first 24 hours count fully (more with rank
// perks, D30), the next 48 at half, nothing after that. Dev speed settings never apply here (PLAN.md A2).

const HOUR = 60 * 60 * 1000;
export const FULL_OFFLINE_MS = 24 * HOUR;
export const HALF_OFFLINE_MS = 48 * HOUR;

/** Game time earned for a real time away. Rank perks lengthen the full-rate window (D30). */
export function effectiveOfflineMs(awayMs: number, fullMs: number = FULL_OFFLINE_MS): number {
  const away = Math.max(0, awayMs);
  const full = Math.min(away, fullMs);
  const half = Math.min(Math.max(away - fullMs, 0), HALF_OFFLINE_MS);
  return full + half / 2;
}

export interface OfflineResult extends AdvanceResult {
  awayMs: number;
  effectiveMs: number;
  /** Away long enough for a fresh shift (D30): every action runs faster for a while. */
  fresh: boolean;
}

export function applyOffline(s: GameState, awayMs: number, rng: Rng): OfflineResult {
  const effectiveMs = effectiveOfflineMs(awayMs, fullOfflineMs(s));
  const result = advance(s, effectiveMs, rng);
  const fresh = awayMs >= FRESH_AWAY_MS;
  if (fresh) s.buffs.fresh = FRESH_MS;
  return { ...result, awayMs: Math.max(0, awayMs), effectiveMs, fresh };
}
