import { level } from '../engine/actions';
import type { GameState } from '../engine/state';
import type { Route } from './uiState';

// Gradual unlocks (playtest 2026-12-19: "a bit deep for someone who wants to
// jump in and idle"). A new player sees Mining, City Center and Inventory;
// the rest of the menu appears as the oil depot mission (or their own play)
// reaches it. This only hides menu entries: no rule changes, and a screen
// reached another way (a goal button, a link) still works.

/** Menu sections that start hidden, in the order they usually appear. */
export const GATED: readonly Route[] = ['refining', 'stall', 'crafting', 'hangar', 'records'];

export function isUnlocked(s: GameState, r: Route): boolean {
  switch (r) {
    case 'refining':
      // The mission's second step asks for bronze; mining level 5 opens it for players who skip the mission.
      return s.oil.step >= 1 || s.xp.refining > 0 || level(s, 'mining') >= 5;
    case 'crafting':
      return s.oil.step >= 2 || s.xp.crafting > 0;
    case 'stall':
      return s.oil.step >= 2 || s.xp.trading > 0 || s.stall.length > 0;
    case 'hangar':
      return s.oil.hangar || s.ship.awarded;
    case 'records':
      // D30: opens with the first achievement (usually the first ore mined).
      return s.records.achievements.length > 0;
    default:
      return true;
  }
}

export const unlockedGated = (s: GameState): Route[] => GATED.filter((r) => isUnlocked(s, r));

/** Unlocked but not visited yet: shows a NEW badge in the menu. */
export const isNew = (s: GameState, r: Route, seen: readonly string[]): boolean =>
  GATED.includes(r) && isUnlocked(s, r) && !seen.includes(r);
