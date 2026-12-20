import { TIERS } from '../data/ship';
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
  /** Unlocks that arrive at this rank, beyond the lower fee. */
  unlocks: string[];
}

export function rankPerks(rank: number): RankPerks {
  const unlocks: string[] = [];
  if (rank === KIT_TRADER_RANK) unlocks.push('Kit trader opens (better mining kits)');
  for (const t of Object.values(TIERS)) if (t.homeRank === rank && rank > 0) unlocks.push(`${t.name} ship parts`);
  if (rank === MAX_RANK) unlocks.push('With the oil depot open: a government vessel and a work robot (+25% speed)');
  return { rank, rep: repForRank(rank), fee: feeAtRank(getColony(HOME_COLONY).startingFee, rank), unlocks };
}

export const RANK_LADDER: readonly RankPerks[] = Array.from({ length: MAX_RANK + 1 }, (_, r) => rankPerks(r));

/** The next rank that unlocks something beyond a lower fee, or null at the top. */
export function nextUnlockRank(rank: number): RankPerks | null {
  return RANK_LADDER.find((p) => p.rank > rank && p.unlocks.length > 0) ?? null;
}
