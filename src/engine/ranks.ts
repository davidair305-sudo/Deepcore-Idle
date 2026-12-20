import { getLivery } from '../data/liveries';
import { RANK_PERKS } from '../data/ranks';
import { TIERS } from '../data/ship';
import type { SkillId } from '../data/types';
import { HOME_COLONY, KIT_TRADER_RANK, getColony } from '../data/world';
import { MAX_RANK, feeAtRank, repForRank } from './reputation';

// What each Deepcore Colony rank gives you, for the City Center rank ladder
// (playtest 2026-12-19: "ranks are meaningless to me"). Built from the real
// gates so the ladder can't drift from the rules.

export interface RankPerks {
  rank: number;
  /** Reputation needed to reach this rank. */
  rep: number;
  /** Share of mined ore the colony keeps at this rank (0.6 = 60%). */
  fee: number;
  /** Perks and unlocks that arrive at this rank, beyond the lower fee (D29, D30). */
  unlocks: string[];
}

const SKILL_WORD: Record<SkillId, string> = { mining: 'mining', refining: 'refining', crafting: 'crafting', trading: 'stall' };

/** "+5% refining and crafting speed" from a perk's speed table. */
function speedText(speed: Partial<Record<SkillId, number>>): string[] {
  const byPct = new Map<number, SkillId[]>();
  for (const [k, v] of Object.entries(speed) as [SkillId, number][]) byPct.set(v, [...(byPct.get(v) ?? []), k]);
  return [...byPct].map(([v, ks]) => `+${Math.round(v * 100)}% ${ks.map((k) => SKILL_WORD[k]).join(' and ').replace(/ and (?=.* and )/g, ', ')} speed`);
}

export function rankPerks(rank: number): RankPerks {
  const unlocks: string[] = [];
  const perk = RANK_PERKS[rank];
  if (perk?.speed) unlocks.push(...speedText(perk.speed));
  if (perk?.offlineHours) unlocks.push(`+${perk.offlineHours} h of full-rate offline time`);
  if (perk?.livery) unlocks.push(`${getLivery(perk.livery).name} livery`);
  if (rank === KIT_TRADER_RANK) unlocks.push('Kit trader opens (better mining kits)');
  for (const t of Object.values(TIERS)) if (t.homeRank === rank && rank > 0) unlocks.push(`${t.name} ship parts`);
  if (rank === MAX_RANK) unlocks.push('With the oil depot open: full prestige, a government vessel, a work robot (+25% speed) and the Prestige Gold livery');
  return { rank, rep: repForRank(rank), fee: feeAtRank(getColony(HOME_COLONY).startingFee, rank), unlocks };
}

export const RANK_LADDER: readonly RankPerks[] = Array.from({ length: MAX_RANK + 1 }, (_, r) => rankPerks(r));

/** The next rank with perks beyond a lower fee, or null at the top. */
export function nextUnlockRank(rank: number): RankPerks | null {
  return RANK_LADDER.find((p) => p.rank > rank && p.unlocks.length > 0) ?? null;
}
