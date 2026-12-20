import { describe, expect, it } from 'vitest';
import { RANK_LADDER, nextUnlockRank, rankPerks } from './ranks';

describe('rank ladder', () => {
  it('has ranks 0–10 with falling fees from 60% to 10%', () => {
    expect(RANK_LADDER).toHaveLength(11);
    expect(RANK_LADDER[0]!.fee).toBeCloseTo(0.6);
    expect(RANK_LADDER[10]!.fee).toBeCloseTo(0.1);
    for (let r = 1; r <= 10; r++) expect(RANK_LADDER[r]!.fee).toBeLessThan(RANK_LADDER[r - 1]!.fee);
  });

  it('lists the real gates: kit trader and Improved parts at 4, Advanced at 7, the award at 10', () => {
    expect(rankPerks(4).unlocks.join(' ')).toMatch(/Kit trader/);
    expect(rankPerks(4).unlocks.join(' ')).toMatch(/Improved ship parts/);
    expect(rankPerks(7).unlocks.join(' ')).toMatch(/Advanced ship parts/);
    expect(rankPerks(10).unlocks.join(' ')).toMatch(/government vessel/);
    expect(rankPerks(0).unlocks).toEqual([]);
  });

  it('gives every rank from 1 to 10 a perk (D30)', () => {
    for (let r = 1; r <= 10; r++) expect(rankPerks(r).unlocks.length, `rank ${r}`).toBeGreaterThan(0);
    expect(rankPerks(1).unlocks).toEqual(['+5% stall speed', 'Colony Rust livery']);
    expect(rankPerks(2).unlocks).toEqual(['+5% refining and crafting speed']);
    expect(rankPerks(3).unlocks).toEqual(['+4 h of full-rate offline time', 'Burnished Copper livery']);
    expect(rankPerks(9).unlocks).toEqual(['+5% refining, crafting and stall speed']);
    expect(rankPerks(10).unlocks.join(' ')).toMatch(/Prestige Gold/);
  });

  it('points at the next rank with a perk', () => {
    expect(nextUnlockRank(0)?.rank).toBe(1);
    expect(nextUnlockRank(4)?.rank).toBe(5);
    expect(nextUnlockRank(9)?.rank).toBe(10);
    expect(nextUnlockRank(10)).toBeNull();
  });
});
