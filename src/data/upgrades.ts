import type { SkillId } from './types';

// Colony works upgrades (D30): a credit sink once the stall starts paying.
// Each level makes one skill's actions faster. Level n needs that skill at
// level 10 × n, so upgrades follow your play instead of replacing it.

export interface Upgrade {
  readonly id: string;
  readonly name: string;
  readonly skill: SkillId;
  readonly text: string;
  /** Speed added per level (0.05 = actions 5% faster). */
  readonly speedPerLevel: number;
  /** Price of each level, credits. Its length is the max level. */
  readonly prices: readonly number[];
}

const PRICES = [1_500, 6_000, 20_000, 50_000, 120_000] as const;

export const UPGRADES: readonly Upgrade[] = [
  { id: 'drill', name: 'Drill bits', skill: 'mining', text: 'Harder bits for the shaft crews.', speedPerLevel: 0.05, prices: PRICES },
  { id: 'furnace', name: 'Furnace lining', skill: 'refining', text: 'A hotter, steadier pour.', speedPerLevel: 0.05, prices: PRICES },
  { id: 'bench', name: 'Workbench', skill: 'crafting', text: 'Better jigs and clamps.', speedPerLevel: 0.05, prices: PRICES },
  { id: 'sign', name: 'Stall sign', skill: 'trading', text: 'A lit sign draws the crowd.', speedPerLevel: 0.05, prices: PRICES },
];

/** Skill level needed for an upgrade's level n (1-based). */
export const UPGRADE_LEVEL_STEP = 10;

export const getUpgrade = (id: string): Upgrade | undefined => UPGRADES.find((u) => u.id === id);
