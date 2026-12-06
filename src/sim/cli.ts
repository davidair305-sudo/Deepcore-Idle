// Pacing report: `npm run sim` (optionally `npm run sim -- 21` for days).
declare const process: { argv: string[] };
import { runSim } from './run';

const days = Number(process.argv[2] ?? 21);
const m = runSim(days);
const d = (x: number | undefined) => (x == null ? '—' : `day ${x.toFixed(1)}`);

console.log(`Twice-a-day bot, ${days} days\n`);
console.log('Oil depot chain:');
m.oilSteps.forEach((x, i) => console.log(`  step ${i + 1}: ${d(x)}`));
console.log('\nHome rank reached:');
m.homeRanks.forEach((x, r) => r > 0 && console.log(`  rank ${r}: ${d(x)}`));
const sh = m.ship;
console.log('\nShip:');
console.log(`  Shift Scheduler: ${d(sh.scheduler)} · Nav Computer: ${d(sh.navComputer)}`);
console.log(`  All 6 launch parts: ${d(sh.allLaunchParts)} · first launch: ${d(sh.firstLaunch)}${sh.firstLaunchChance != null ? ` at ${Math.round(sh.firstLaunchChance * 100)}%` : ''}`);
console.log(`  Own ship rating 25: ${d(sh.ownRating25)} · 50: ${d(sh.ownRating50)} · prestige award: ${d(sh.prestige)} · arrived: ${d(sh.arrived)}`);
console.log(`  Launches: ${sh.launches} ${JSON.stringify(sh.outcomes)}`);
console.log(`  Export runs: ${m.final.exports.done}`);
console.log('\nDay | Mining Refining Crafting Trading | Home rank | Credits | Parts Rating');
for (const r of m.daily)
  console.log(
    `${String(r.day).padStart(3)} | ${String(r.mining).padStart(6)} ${String(r.refining).padStart(8)} ${String(r.crafting).padStart(8)} ${String(r.trading).padStart(7)} | ${String(r.homeRank).padStart(9)} | ${r.credits.toLocaleString('en-US').padStart(9)} | ${r.parts}/6 ${String(r.rating).padStart(4)}`,
  );
