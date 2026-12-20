import { RANK_PERKS } from '../data/ranks';
import type { SkillId } from '../data/types';
import { UPGRADES } from '../data/upgrades';
import { HOME_COLONY } from '../data/world';
import type { GameState } from './state';
import { levelForXp } from './xp';
import { rankForRep } from './reputation';

// Every speed bonus from D30 in one place: rank perks, colony works upgrades,
// skill milestones and the fresh-shift boost. actionTimeMs divides by this.

/** Skill milestones: every 10 levels, that skill's actions get 2% faster. */
export const MILESTONE_EVERY = 10;
export const MILESTONE_SPEED = 0.02;

/** Back after this long away: a fresh shift. */
export const FRESH_AWAY_MS = 4 * 60 * 60 * 1000;
/** How long the fresh-shift boost lasts, and how much faster it makes every action. */
export const FRESH_MS = 30 * 60 * 1000;
export const FRESH_SPEED = 1.25;

const HOUR = 60 * 60 * 1000;

export const homeRank = (s: GameState): number => rankForRep(s.rep[HOME_COLONY]);

/** Speed from ranks up to and including `rank`. */
export function rankSpeed(rank: number, skill: SkillId): number {
  let total = 0;
  for (let r = 1; r <= rank; r++) total += RANK_PERKS[r]?.speed?.[skill] ?? 0;
  return total;
}

export function upgradeSpeed(s: GameState, skill: SkillId): number {
  return UPGRADES.filter((u) => u.skill === skill).reduce((a, u) => a + u.speedPerLevel * (s.upgrades[u.id] ?? 0), 0);
}

export function milestoneSpeed(s: GameState, skill: SkillId): number {
  return MILESTONE_SPEED * Math.floor(levelForXp(s.xp[skill]) / MILESTONE_EVERY);
}

/** The pieces, for the UI to explain where a speed comes from. */
export function speedParts(s: GameState, skill: SkillId): { rank: number; upgrades: number; milestones: number; fresh: boolean } {
  return { rank: rankSpeed(homeRank(s), skill), upgrades: upgradeSpeed(s, skill), milestones: milestoneSpeed(s, skill), fresh: s.buffs.fresh > 0 };
}

/** Multiplier on a skill's action speed (1 = no bonus). */
export function perkSpeed(s: GameState, skill: SkillId): number {
  const p = speedParts(s, skill);
  return (1 + p.rank + p.upgrades + p.milestones) * (p.fresh ? FRESH_SPEED : 1);
}

/** Full-rate offline window for this player: 24 h plus rank perks. */
export function fullOfflineMs(s: GameState): number {
  let hours = 24;
  for (let r = 1; r <= homeRank(s); r++) hours += RANK_PERKS[r]?.offlineHours ?? 0;
  return hours * HOUR;
}
