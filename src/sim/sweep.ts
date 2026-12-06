// Tuning sweep: `npx vite-node src/sim/sweep.ts`. Runs the twice-a-day bot under
// several quality/XP settings and prints the ship milestones side by side.
import { QUALITY_TUNING } from '../engine/qualityRules';
import { setXpMultiplierForSim } from '../engine/xp';
import { runSim } from './run';
import { TIERS } from '../data/ship';

interface Variant {
  name: string;
  q?: Partial<typeof QUALITY_TUNING>;
  xp?: number;
  /** [improved crafting, improved rank, advanced crafting, advanced rank] */
  gates?: [number, number, number, number];
  /** Quality bonus for [improved, advanced]. */
  bonus?: [number, number];
}

const BASE = { ...QUALITY_TUNING };
// Settings tried in S6 (defaults are now 'kinder + gates + bonus'):
//   S2 numbers            rating d7/d14/d21 =  5 / 12 / 15
//   kinder+gates+bonus    rating d7/d14/d21 =  9 / 20 / 35
//   + XP x8               rating d7/d14/d21 = 10 / 24 / 29 (more levels, less time on parts)
const S2 = { capFloor: 20, oreMeanAtReq: 0.5, oreMeanGain: 0.45, barKeepAtReq: 0.7, standardMult: 0.85 };
const variants: Variant[] = [
  { name: 'S2 numbers', q: S2, gates: [35, 5, 60, 8], bonus: [0, 0] },
  { name: 'current defaults' },
  { name: 'current + XP x8', xp: 8 },
];
const TIER_BASE = structuredClone(TIERS);

const d = (x: number | undefined) => (x == null ? '  —  ' : x.toFixed(1).padStart(5));
console.log('variant             | sched | 6 parts | 1st launch | rating d7 d14 d21 | own 25 | own 50 | prestige | rank10 | crafting d21');
for (const v of variants) {
  Object.assign(QUALITY_TUNING, BASE, v.q ?? {});
  setXpMultiplierForSim(v.xp ?? 12);
  Object.assign(TIERS.improved, TIER_BASE.improved);
  Object.assign(TIERS.advanced, TIER_BASE.advanced);
  if (v.gates) {
    [TIERS.improved.craftingLevel, TIERS.improved.homeRank, TIERS.advanced.craftingLevel, TIERS.advanced.homeRank] = v.gates;
  }
  if (v.bonus) [TIERS.improved.qualityBonus, TIERS.advanced.qualityBonus] = v.bonus;
  const runs = [1, 2, 3].map((seed) => runSim(21, seed));
  const m = runs[0]!;
  const at = (day: number) => Math.round(runs.reduce((a, r) => a + (r.daily[day - 1]?.rating ?? 0), 0) / runs.length);
  console.log(
    `${v.name.padEnd(19)} | ${d(m.ship.scheduler)} | ${d(m.ship.allLaunchParts)}   | ${d(m.ship.firstLaunch)} ${m.ship.firstLaunchChance != null ? `${Math.round(m.ship.firstLaunchChance * 100)}%`.padStart(4) : '    '} | ${String(at(7)).padStart(9)} ${String(at(14)).padStart(3)} ${String(at(21)).padStart(3)} | ${d(m.ship.ownRating25)}  | ${d(m.ship.ownRating50)}  | ${d(m.ship.prestige)}    | ${d(m.homeRanks[10])}  | ${m.daily[20]?.crafting}`,
  );
}
Object.assign(QUALITY_TUNING, BASE);
Object.assign(TIERS.improved, TIER_BASE.improved);
Object.assign(TIERS.advanced, TIER_BASE.advanced);
setXpMultiplierForSim(12);
