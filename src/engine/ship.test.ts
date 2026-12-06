import { describe, expect, it } from 'vitest';
import { LAUNCH_PARTS, PARTS, PART_RECIPES, SYSTEMS, TIERS, partTarget, systemTarget } from '../data/ship';
import { isItemId } from '../data/items';
import { assemblyBlockReason, enqueue, startAction, actionTimeMs } from './actions';
import { addItem, countItem } from './inventory';
import { repForRank } from './reputation';
import { seededRng } from './rng';
import {
  MAX_ARRIVAL,
  MIN_ARRIVAL,
  arrivalChance,
  checkPrestige,
  launch,
  launchBlockReason,
  payRepairs,
  shipRating,
  tripFuel,
} from './ship';
import { newGame, type GameState } from './state';
import { advance } from './tick';
import { xpForLevel } from './xp';

const HOUR = 3_600_000;
const quietRng = () => 0.999;

function hangarReady(): GameState {
  const s = newGame();
  s.oil.hangar = true;
  s.oil.oilDepot = true;
  s.credits = 1_000_000;
  s.xp.crafting = xpForLevel(40);
  return s;
}

function fullShip(s: GameState, q: number): void {
  for (const slot of LAUNCH_PARTS) s.ship.parts[slot] = { tier: 'basic', quality: q };
}

describe('ship data', () => {
  it('has 9 parts with launch weights summing to 1', () => {
    expect(PARTS).toHaveLength(9);
    expect(PARTS.some((p) => p.id === 'landingGear' && p.required)).toBe(true);
    expect(PARTS.reduce((a, p) => a + p.weight, 0)).toBeCloseTo(1);
  });

  it('only uses real items in recipes', () => {
    for (const tiers of Object.values(PART_RECIPES)) for (const r of Object.values(tiers)) for (const id of Object.keys(r)) expect(isItemId(id), id).toBe(true);
    for (const sys of SYSTEMS) for (const id of Object.keys(sys.recipe)) expect(isItemId(id), id).toBe(true);
  });
});

describe('assembling', () => {
  it('builds a part: uses inputs and the fee, gives XP, installs it, then the queue moves on', () => {
    const s = hangarReady();
    addItem(s.inventory, 'steel', 40, 10);
    addItem(s.inventory, 'bronze', 20, 10);
    startAction(s, { kind: 'assemble', target: partTarget('hull', 'basic') });
    const xp0 = s.xp.crafting;
    const r = advance(s, HOUR, quietRng);
    expect(s.ship.parts.hull?.tier).toBe('basic');
    expect(s.ship.parts.hull!.quality).toBeGreaterThan(0);
    expect(s.ship.parts.hull!.quality).toBeLessThanOrEqual(45);
    expect(s.credits).toBe(1_000_000 - TIERS.basic.fee);
    expect(countItem(s.inventory, 'steel')).toBe(0);
    expect(s.xp.crafting - xp0).toBe((10 * 34 + 10 * 10) * 0.5);
    expect(s.queue).toEqual([]);
    expect(r.events.some((e) => e.type === 'assembled')).toBe(true);
  });

  it('takes longer for higher tiers', () => {
    const s = hangarReady();
    const t = (target: string) => actionTimeMs(s, { kind: 'assemble', target, colony: 'authority', durationMs: null, pick: 'lowest', elapsedMs: 0, done: 0 });
    expect(t(partTarget('hull', 'advanced'))).toBeGreaterThan(t(partTarget('hull', 'basic')));
  });

  it('is gated by the hangar, Crafting level, home rank, credits and inputs', () => {
    const s = newGame();
    expect(assemblyBlockReason(s, partTarget('hull', 'basic'))).toBe('You need a hangar bay first');
    s.oil.hangar = true;
    expect(assemblyBlockReason(s, partTarget('hull', 'basic'))).toBe('Needs Crafting 10');
    s.xp.crafting = xpForLevel(40);
    expect(assemblyBlockReason(s, partTarget('hull', 'improved'))).toBe('Needs rank 4 at Deepcore Colony');
    s.rep.authority = repForRank(4);
    expect(assemblyBlockReason(s, partTarget('hull', 'improved'))).toBe('Needs 50,000 cr for the install fee');
    s.credits = 60_000;
    expect(assemblyBlockReason(s, partTarget('hull', 'improved'))).toMatch(/^Out of materials/);
    expect(assemblyBlockReason(s, 'warp:drive')).toBe("warp:drive isn't a ship part");
    s.colony = 'union';
    expect(assemblyBlockReason(s, partTarget('hull', 'basic'))).toBe('Assemble in the hangar at Deepcore Colony');
  });

  it('installs systems that add queue slots, once each', () => {
    const s = hangarReady();
    addItem(s.inventory, 'bronzeFittings', 20, 40);
    addItem(s.inventory, 'steelPlating', 20, 10);
    startAction(s, { kind: 'assemble', target: systemTarget('shiftScheduler') });
    advance(s, HOUR, quietRng);
    expect(s.ship.systems).toEqual(['shiftScheduler']);
    expect(s.queueSlots).toBe(2);
    expect(assemblyBlockReason(s, systemTarget('shiftScheduler'))).toBe('Shift Scheduler is already installed');
  });

  it('can be queued after other work', () => {
    const s = hangarReady();
    s.queueSlots = 2;
    addItem(s.inventory, 'bronze', 40, 12);
    expect(enqueue(s, { kind: 'mine', target: 'copper', durationMs: HOUR })).toBeNull();
    expect(enqueue(s, { kind: 'assemble', target: partTarget('nose', 'basic') })).toBeNull();
    advance(s, 2 * HOUR, quietRng);
    expect(s.ship.parts.nose).toBeDefined();
  });
});

describe('rating, odds and fuel', () => {
  it('weights the launch parts and clamps odds to 5–95%', () => {
    const s = newGame();
    expect(shipRating(s)).toBe(0);
    expect(arrivalChance(s, 'abandoned')).toBe(MIN_ARRIVAL);
    fullShip(s, 40);
    expect(shipRating(s)).toBeCloseTo(40);
    expect(arrivalChance(s, 'abandoned')).toBeCloseTo(0.4);
    fullShip(s, 100);
    expect(arrivalChance(s, 'abandoned')).toBe(MAX_ARRIVAL);
    s.ship.parts.wings = undefined;
    expect(shipRating(s)).toBeCloseTo(90);
  });

  it('burns fuel by trip, less with better engines (D18)', () => {
    const s = newGame();
    expect(tripFuel(s, 'abandoned')).toBe(260);
    expect(tripFuel(s, 'beltHop')).toBe(26);
    s.ship.parts.engines = { tier: 'basic', quality: 100 };
    expect(tripFuel(s, 'abandoned')).toBe(140);
    expect(tripFuel(s, 'beltHop')).toBeGreaterThan(0);
  });

  it('needs the hangar, the required parts, fuel and paid repairs', () => {
    const s = hangarReady();
    expect(launchBlockReason(s, 'abandoned')).toMatch(/^Install hull, engines, cockpit, landing gear/);
    fullShip(s, 30);
    expect(launchBlockReason(s, 'abandoned')).toMatch(/^Need \d+ more fuel/);
    addItem(s.inventory, 'fuel', 10, 1000);
    expect(launchBlockReason(s, 'abandoned')).toBeNull();
    s.ship.repairBill = 1200;
    expect(launchBlockReason(s, 'abandoned')).toBe('Pay 1,200 cr of repairs first');
    expect(launchBlockReason(s, 'beltHop')).toBe('Belt hop between colonies trips arrive in Phase 2');
  });
});

describe('launching', () => {
  function ready(q: number): GameState {
    const s = hangarReady();
    fullShip(s, q);
    addItem(s.inventory, 'fuel', 10, 2_000_000);
    return s;
  }

  it('arrives on a good roll and always spends the fuel', () => {
    const s = ready(50);
    const r = launch(s, 'abandoned', () => 0.1);
    expect(r).toMatchObject({ outcome: 'arrived', chance: 0.5 });
    expect(s.ship.arrived).toBe(true);
    expect(countItem(s.inventory, 'fuel')).toBe(2_000_000 - tripFuel(s, 'abandoned'));
  });

  it('splits failures ~75% turn back, 15% encounter, 10% crash', () => {
    const s = ready(5);
    const rng = seededRng(3);
    const n = { arrived: 0, turnBack: 0, encounter: 0, crash: 0 };
    for (let i = 0; i < 4000; i++) {
      s.ship.repairBill = 0;
      fullShip(s, 5);
      const r = launch(s, 'abandoned', rng);
      if ('outcome' in r) n[r.outcome]++;
    }
    const fails = 4000 - n.arrived;
    expect(n.arrived / 4000).toBeGreaterThan(0.03);
    expect(n.arrived / 4000).toBeLessThan(0.07);
    expect(n.turnBack / fails).toBeCloseTo(0.75, 1);
    expect(n.encounter / fails).toBeCloseTo(0.15, 1);
    expect(n.crash / fails).toBeCloseTo(0.1, 1);
  });

  it('crash: parts lose quality and a repair bill blocks the next launch (D20)', () => {
    const s = ready(40);
    // 0.99 fails the roll, 0.99 lands in the crash share, 0.99 = heaviest damage.
    const r = launch(s, 'abandoned', () => 0.99);
    expect(r).toMatchObject({ outcome: 'crash' });
    if (!('damage' in r)) return;
    expect(r.damage).toHaveLength(6);
    // Max damage is 10; quality-40 landing gear cuts it by 20% → 8.
    for (const d of r.damage) expect(d.after).toBe(d.before - 8);
    expect(r.repairBill).toBe(6 * TIERS.basic.fee * 0.1);
    expect(s.ship.crashes).toBe(1);
    expect(launchBlockReason(s, 'abandoned')).toMatch(/^Pay/);
    expect(payRepairs(s)).toEqual({ ok: true });
    expect(launchBlockReason(s, 'abandoned')).toBeNull();
  });

  it('landing gear, paint and lights soften crashes', () => {
    const s = ready(40);
    s.ship.parts.landingGear = { tier: 'basic', quality: 100 };
    s.ship.parts.paint = { tier: 'basic', quality: 100 };
    const r = launch(s, 'abandoned', () => 0.99);
    if (!('damage' in r)) throw new Error('expected a crash');
    expect(r.damage[0]!.before - r.damage[0]!.after).toBe(5);
    expect(r.repairBill).toBe(6 * TIERS.basic.fee * 0.1 * 0.5);
    // Perfect lights move 60% of the crash share into turn-backs: a 0.78 roll
    // is an encounter without them (turn-back share 0.75) and a turn-back with them (0.81).
    const seq = () => { const v = [0.99, 0.78]; let i = 0; return () => v[i++] ?? 0.5; };
    expect(launch(ready(40), 'abandoned', seq())).toMatchObject({ outcome: 'encounter' });
    const t = ready(40);
    t.ship.parts.lights = { tier: 'basic', quality: 100 };
    expect(launch(t, 'abandoned', seq())).toMatchObject({ outcome: 'turnBack' });
  });
});

describe('effects and the prestige award', () => {
  it('mining rig and robot speed actions up', () => {
    const s = newGame();
    const step = { kind: 'mine' as const, target: 'copper', colony: 'authority' as const, durationMs: null, pick: 'lowest' as const, elapsedMs: 0, done: 0 };
    const base = actionTimeMs(s, step);
    s.ship.parts.miningRig = { tier: 'basic', quality: 100 };
    expect(actionTimeMs(s, step)).toBeCloseTo(base / 1.15);
    s.ship.robot = true;
    expect(actionTimeMs(s, step)).toBeCloseTo(base / 1.15 / 1.25);
  });

  it('awards the government vessel and robot at home rank 10 with the oil chain done', () => {
    const s = newGame();
    s.rep.authority = repForRank(10);
    expect(checkPrestige(s)).toBe(false); // oil chain not done
    s.oil.step = 5;
    s.ship.parts.hull = { tier: 'basic', quality: 70 };
    expect(checkPrestige(s)).toBe(true);
    expect(s.ship.parts.hull).toEqual({ tier: 'basic', quality: 70 }); // better part kept
    expect(s.ship.parts.engines).toEqual({ tier: 'improved', quality: 50 });
    expect(s.ship.robot).toBe(true);
    expect(arrivalChance(s, 'abandoned')).toBeCloseTo(0.55);
    expect(checkPrestige(s)).toBe(false);
  });

  it('crude oil and fuel open with the oil depot', () => {
    const s = newGame();
    s.xp.mining = xpForLevel(10);
    startAction(s, { kind: 'mine', target: 'crudeOil' });
    expect(advance(s, 10_000, quietRng).events[0]).toMatchObject({ reason: 'Opens with the oil depot (mission step 5)' });
    s.oil.oilDepot = true;
    startAction(s, { kind: 'mine', target: 'crudeOil' });
    advance(s, HOUR, quietRng);
    expect(countItem(s.inventory, 'crudeOil')).toBeGreaterThan(300);
  });
});

describe('v0.1 is Deepcore-only (D27)', () => {
  it('closes the other colonies', () => {
    const s = newGame();
    s.xp.mining = xpForLevel(60);
    s.colony = 'union';
    startAction(s, { kind: 'mine', target: 'titanium' });
    expect(advance(s, 10_000, quietRng).events[0]).toMatchObject({ reason: "Miners' Union Deepshafts opens in Phase 2" });
  });

  it('only counts items made from Deepcore ores as reachable', async () => {
    const { isReachable } = await import('../data/items');
    expect(isReachable('cobaltSteel')).toBe(true);
    expect(isReachable('hullFrameSection')).toBe(true);
    expect(isReachable('bronzeGemRing')).toBe(true);
    expect(isReachable('ferroTitanium')).toBe(false);
    expect(isReachable('lifeSupportModule')).toBe(false);
    expect(isReachable('navCircuit')).toBe(false);
  });

  it('keeps every Basic and Improved ship part buildable; Advanced waits for Phase 2', async () => {
    const { isReachable } = await import('../data/items');
    for (const tiers of Object.values(PART_RECIPES)) {
      for (const id of Object.keys(tiers.basic)) expect(isReachable(id), id).toBe(true);
      for (const id of Object.keys(tiers.improved)) expect(isReachable(id), id).toBe(true);
    }
    const s = hangarReady();
    s.rep.authority = repForRank(10);
    s.xp.crafting = xpForLevel(80);
    expect(assemblyBlockReason(s, partTarget('hull', 'advanced'))).toBe('Advanced parts arrive in Phase 2');
  });
});
