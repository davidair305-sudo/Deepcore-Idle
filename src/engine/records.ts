import { BARS, ORES, ROUGH_GEM } from '../data/items';
import { OIL_CHAIN } from '../data/world';
import { UPGRADES } from '../data/upgrades';
import { level } from './actions';
import { homeRank } from './perks';
import type { GameState } from './state';

// Records and achievements (D30): best quality and amounts made, and a list
// of milestones that pay a small reward when earned. Checked at the end of
// every advance(), so they're earned online and offline alike.

/** Called whenever items are made: mined, refined, crafted or found. */
export function noteMade(s: GameState, item: string, quality: number, count: number): void {
  if (count <= 0) return;
  s.records.made[item] = (s.records.made[item] ?? 0) + count;
  if (quality > (s.records.best[item] ?? 0)) s.records.best[item] = quality;
}

const bestQuality = (s: GameState): number => Math.max(0, ...Object.values(s.records.best));
const oresMined = (s: GameState): number => ORES.filter((o) => (s.records.made[o.id] ?? 0) > 0).length;
const madeOfKind = (s: GameState, ids: Set<string>): number => Object.entries(s.records.made).reduce((a, [id, n]) => a + (ids.has(id) ? n : 0), 0);
const BAR_IDS = new Set(BARS.map((b) => b.id));

export interface Achievement {
  readonly id: string;
  readonly name: string;
  readonly text: string;
  /** Credits paid when earned. */
  readonly credits: number;
  /** Also unlocks this livery (data/liveries.ts). */
  readonly livery?: string;
  /** Progress 0–1 (1 = earned). */
  readonly progress: (s: GameState) => number;
}

const frac = (have: number, need: number): number => Math.min(1, have / need);

export const ACHIEVEMENTS: readonly Achievement[] = [
  { id: 'firstHaul', name: 'First haul', text: 'Mine your first ore', credits: 50, progress: (s) => frac(s.records.made.copper ?? 0, 1) },
  { id: 'proven', name: 'Proven', text: "Hand in Hale's starter task", credits: 100, progress: (s) => (s.starterDone ? 1 : 0) },
  { id: 'copperHauler', name: 'Copper hauler', text: 'Mine 1,000 copper', credits: 500, progress: (s) => frac(s.records.made.copper ?? 0, 1_000) },
  { id: 'firstPour', name: 'First pour', text: 'Refine a bar', credits: 200, progress: (s) => frac(madeOfKind(s, BAR_IDS), 1) },
  { id: 'luckyStrike', name: 'Lucky strike', text: 'Find a rough gem', credits: 300, progress: (s) => frac(s.records.made[ROUGH_GEM.id] ?? 0, 1) },
  { id: 'prospector', name: 'Prospector', text: 'Mine 5 different ores', credits: 1_000, progress: (s) => frac(oresMined(s), 5) },
  { id: 'fineWork', name: 'Fine work', text: 'Make anything at quality 60 or better', credits: 1_000, progress: (s) => frac(bestQuality(s), 60) },
  { id: 'masterwork', name: 'Masterwork', text: 'Make anything at quality 80 or better', credits: 5_000, livery: 'hazard', progress: (s) => frac(bestQuality(s), 80) },
  { id: 'openForBusiness', name: 'Open for business', text: 'Earn 25,000 credits at your stall', credits: 1_000, progress: (s) => frac(s.records.sold, 25_000) },
  { id: 'merchant', name: 'Merchant', text: 'Earn 250,000 credits at your stall', credits: 10_000, progress: (s) => frac(s.records.sold, 250_000) },
  { id: 'depot', name: 'Depot open', text: 'Finish the oil depot mission', credits: 2_000, progress: (s) => frac(s.oil.step, OIL_CHAIN.length) },
  { id: 'respected', name: 'Respected', text: 'Reach rank 5', credits: 5_000, progress: (s) => frac(homeRank(s), 5) },
  { id: 'journeyman', name: 'Journeyman', text: 'Reach level 50 in any skill', credits: 5_000, progress: (s) => frac(Math.max(level(s, 'mining'), level(s, 'refining'), level(s, 'crafting'), level(s, 'trading')), 50) },
  { id: 'tooledUp', name: 'Tooled up', text: 'Max out any colony works upgrade', credits: 10_000, progress: (s) => frac(Math.max(0, ...UPGRADES.map((u) => s.upgrades[u.id] ?? 0)), 5) },
  { id: 'liftoff', name: 'Liftoff', text: 'Launch your ship', credits: 1_000, progress: (s) => frac(s.ship.launches, 1) },
  { id: 'geologist', name: 'Geologist', text: 'Mine every ore on the asteroid', credits: 20_000, progress: (s) => frac(oresMined(s), ORES.length) },
  { id: 'arrived', name: 'Beyond the belt', text: 'Reach the abandoned colony', credits: 10_000, progress: (s) => (s.ship.arrived ? 1 : 0) },
];

/** Earn any achievements that are now complete, paying their rewards. Returns the new ones. */
export function checkAchievements(s: GameState): Achievement[] {
  const fresh: Achievement[] = [];
  for (const a of ACHIEVEMENTS) {
    if (s.records.achievements.includes(a.id) || a.progress(s) < 1) continue;
    s.records.achievements.push(a.id);
    s.credits += a.credits;
    fresh.push(a);
  }
  return fresh;
}
