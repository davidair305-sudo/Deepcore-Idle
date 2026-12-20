import { HOME_COLONY } from '../data/world';
import { level } from '../engine/actions';
import { rankForRep } from '../engine/reputation';
import { seededRng } from '../engine/rng';
import { newGame, type GameState } from '../engine/state';
import { applyOffline } from '../engine/offline';
import { CHECK_IN_MS, checkIn } from './bot';
import { LAUNCH_PARTS } from '../data/ship';
import { shipRating } from '../engine/ship';

// Runs the twice-a-day bot and records when milestones happen.

export interface Milestones {
  /** Day (from 0) each oil chain step was finished. */
  oilSteps: number[];
  /** Day each home rank was reached, indexed by rank. */
  homeRanks: (number | undefined)[];
  /** Skill levels at the end of each day. */
  daily: { day: number; mining: number; refining: number; crafting: number; trading: number; credits: number; homeRank: number; rating: number; parts: number }[];
  /** Ship milestones, in days. */
  ship: {
    scheduler?: number;
    navComputer?: number;
    allLaunchParts?: number;
    firstLaunch?: number;
    firstLaunchChance?: number;
    prestige?: number;
    arrived?: number;
    /** Day the ship rating first reached 25 / 50 counting only parts the player built. */
    ownRating25?: number;
    ownRating50?: number;
    launches: number;
    outcomes: Record<string, number>;
  };
  final: GameState;
}

export function runSim(days: number, seed = 1): Milestones {
  const s = newGame();
  const rng = seededRng(seed);
  const m: Milestones = { oilSteps: [], homeRanks: [], daily: [], ship: { launches: 0, outcomes: {} }, final: s };
  let now = 0;
  const checkIns = Math.round((days * 24 * 3_600_000) / CHECK_IN_MS);
  for (let i = 0; i < checkIns; i++) {
    const day = now / 86_400_000;
    const before = s.oil.step;
    checkIn(s, now, rng, (r) => {
      m.ship.launches++;
      m.ship.outcomes[r.outcome] = (m.ship.outcomes[r.outcome] ?? 0) + 1;
      if (m.ship.firstLaunch == null) {
        m.ship.firstLaunch = day;
        m.ship.firstLaunchChance = r.chance;
      }
      if (r.outcome === 'arrived') m.ship.arrived ??= day;
    });
    if (s.ship.systems.includes('shiftScheduler')) m.ship.scheduler ??= day;
    if (s.ship.systems.includes('navComputer')) m.ship.navComputer ??= day;
    if (LAUNCH_PARTS.every((p) => s.ship.parts[p])) m.ship.allLaunchParts ??= day;
    if (s.ship.awarded) m.ship.prestige ??= day;
    if (!s.ship.awarded) {
      if (shipRating(s) >= 25) m.ship.ownRating25 ??= day;
      if (shipRating(s) >= 50) m.ship.ownRating50 ??= day;
    }
    for (let k = before; k < s.oil.step; k++) m.oilSteps[k] = day;
    const r = rankForRep(s.rep[HOME_COLONY]);
    for (let k = 1; k <= r; k++) m.homeRanks[k] ??= day;
    // The real offline path: the cap, rank perks and the fresh-shift boost (D30) all apply.
    applyOffline(s, CHECK_IN_MS, rng);
    now += CHECK_IN_MS;
    if (now % 86_400_000 === 0) {
      m.daily.push({
        day: now / 86_400_000,
        mining: level(s, 'mining'),
        refining: level(s, 'refining'),
        crafting: level(s, 'crafting'),
        trading: level(s, 'trading'),
        credits: Math.round(s.credits),
        homeRank: rankForRep(s.rep[HOME_COLONY]),
        rating: Math.round(shipRating(s)),
        parts: LAUNCH_PARTS.filter((p) => s.ship.parts[p]).length,
      });
    }
  }
  return m;
}
