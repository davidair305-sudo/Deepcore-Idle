import type { SkillId } from './types';

// A perk at every Deepcore Colony rank (D30; playtest 2026-12-19 found ranks
// that only lowered the fee meaningless). The fee still falls every rank, and
// the gates in world.ts and ship.ts (kit trader, ship tiers, prestige) still
// apply; these come on top.

export interface RankPerk {
  /** Speed added to each skill's actions (0.05 = 5% faster). */
  readonly speed?: Partial<Record<SkillId, number>>;
  /** Hours added to the full-rate offline window (24 h at the start). */
  readonly offlineHours?: number;
  /** Livery unlocked at this rank (data/liveries.ts lists the same rank). */
  readonly livery?: string;
}

export const RANK_PERKS: Readonly<Record<number, RankPerk>> = {
  1: { speed: { trading: 0.05 }, livery: 'rust' },
  2: { speed: { refining: 0.05, crafting: 0.05 } },
  3: { offlineHours: 4, livery: 'copper' },
  4: { speed: { mining: 0.05 } },
  5: { speed: { trading: 0.05 }, livery: 'bone' },
  6: { speed: { refining: 0.05, crafting: 0.05 } },
  7: { offlineHours: 4 },
  8: { speed: { mining: 0.05 }, livery: 'signal' },
  9: { speed: { refining: 0.05, crafting: 0.05, trading: 0.05 } },
};
