import { describe, expect, it } from 'vitest';
import { runSim } from './run';

// Pacing guard rails for the twice-a-day bot (docs/SHIP.md section 7). They
// catch big accidental changes; the sweep (src/sim/sweep.ts) is where tuning happens.
describe('pacing (twice-a-day bot, 21 days)', () => {
  const m = runSim(21);

  it('finishes the oil depot chain in the first week', () => {
    expect(m.oilSteps).toHaveLength(5);
    expect(m.oilSteps[4]!).toBeLessThanOrEqual(7);
  });

  it('installs the Shift Scheduler within the first week', () => {
    expect(m.ship.scheduler).toBeDefined();
    expect(m.ship.scheduler!).toBeLessThanOrEqual(7);
  });

  it('flies a first (junk) launch within about two and a half weeks', () => {
    expect(m.ship.firstLaunch).toBeDefined();
    expect(m.ship.firstLaunch!).toBeLessThanOrEqual(18);
    expect(m.ship.firstLaunchChance!).toBeLessThan(0.3);
  });

  it('improves the ship over three weeks', () => {
    const rating = (day: number) => m.daily[day - 1]!.rating;
    expect(rating(21)).toBeGreaterThan(rating(14));
    expect(rating(21)).toBeGreaterThanOrEqual(20);
  });

  it('is deterministic', () => {
    expect(runSim(3).daily).toEqual(runSim(3).daily);
  });
});
