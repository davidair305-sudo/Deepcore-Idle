import { LAUNCH_PARTS, PARTS, TIERS, TRIPS, type PartSlot, type TripId } from '../data/ship';
import { HOME_COLONY, OIL_CHAIN } from '../data/world';
import type { Outcome } from './contracts';
import { addItem, countItem, removeItem } from './inventory';
import { clampQuality } from './quality';
import { MAX_RANK, rankForRep } from './reputation';
import type { Rng } from './rng';
import type { GameState, InstalledPart } from './state';

// Ship rules (docs/SHIP.md): rating, arrival odds, fuel by trip, the launch
// roll and its outcomes, repairs, part effects and the prestige award.

export const MIN_ARRIVAL = 0.05;
export const MAX_ARRIVAL = 0.95;
/** Share of the failure chance (GDD "Travel"). */
export const FAIL_SPLIT = { turnBack: 0.75, encounter: 0.15, crash: 0.1 } as const;
export const ROBOT_SPEED = 1.25;
export const MINING_RIG_MAX = 0.15;
export const PAINT_REPAIR_CUT = 0.5;
export const LIGHTS_CRASH_CUT = 0.6;
export const GEAR_DAMAGE_CUT = 0.5;
export const REPAIR_SHARE = 0.1;
export const CRASH_DAMAGE = [3, 10] as const;
export const GOV_VESSEL_QUALITY = 50;

export const partQuality = (s: GameState, slot: PartSlot): number => s.ship.parts[slot]?.quality ?? 0;

/** 0–100: weighted quality of the parts that fly the ship. */
export function shipRating(s: GameState): number {
  return PARTS.reduce((sum, p) => sum + p.weight * partQuality(s, p.id), 0);
}

export const missingRequired = (s: GameState): PartSlot[] => PARTS.filter((p) => p.required && !s.ship.parts[p.id]).map((p) => p.id);

export function arrivalChance(s: GameState, trip: TripId): number {
  return Math.max(MIN_ARRIVAL, Math.min(MAX_ARRIVAL, shipRating(s) / 100 / TRIPS[trip].danger));
}

/** Fuel this trip burns: junk engines ~25% more than average, perfect ones ~30% less. */
export function tripFuel(s: GameState, trip: TripId): number {
  return Math.ceil(TRIPS[trip].fuel * (1.3 - (0.6 * partQuality(s, 'engines')) / 100));
}

/** Multiplier on mining speed from the mining rig. */
export const miningRigBonus = (s: GameState): number => 1 + (MINING_RIG_MAX * partQuality(s, 'miningRig')) / 100;
/** Multiplier on every action's speed from the prestige robot. */
export const robotBonus = (s: GameState): number => (s.ship.robot ? ROBOT_SPEED : 1);

export function launchBlockReason(s: GameState, trip: TripId): string | null {
  const t = TRIPS[trip];
  if (!t.open) return `${t.name} trips arrive in Phase 2`;
  if (!s.oil.hangar) return 'You need a hangar bay first';
  if (s.colony !== HOME_COLONY) return 'Launch from the hangar at Deepcore Colony';
  const missing = missingRequired(s);
  if (missing.length) return `Install ${missing.map((m) => PARTS.find((p) => p.id === m)!.name.toLowerCase()).join(', ')} first`;
  if (s.ship.repairBill > 0) return `Pay ${Math.ceil(s.ship.repairBill).toLocaleString('en-US')} cr of repairs first`;
  const need = tripFuel(s, trip);
  const have = countItem(s.inventory, 'fuel');
  if (have < need) return `Need ${need - have} more fuel`;
  return null;
}

export type LaunchOutcome = 'arrived' | 'turnBack' | 'encounter' | 'crash';

export interface PartDamage {
  slot: PartSlot;
  before: number;
  after: number;
}

export interface Encounter {
  id: string;
  text: string;
  good: boolean;
}

export interface LaunchResult {
  trip: TripId;
  outcome: LaunchOutcome;
  chance: number;
  fuelUsed: number;
  damage: PartDamage[];
  /** Repair bill added by this launch. */
  repairBill: number;
  encounter: Encounter | null;
}

const ENCOUNTERS: { id: string; good: boolean; apply: (s: GameState, rng: Rng) => string }[] = [
  {
    id: 'salvage',
    good: true,
    apply: (s, rng) => {
      const cr = Math.round(500 + rng() * 1500);
      s.credits += cr;
      return `Derelict salvage: sold the scrap for ${cr.toLocaleString('en-US')} credits`;
    },
  },
  {
    id: 'oreCache',
    good: true,
    apply: (s, rng) => {
      addItem(s.inventory, 'palladium', clampQuality(40 + rng() * 30), 10);
      return 'Stray ore cache: hauled in 10 palladium';
    },
  },
  {
    id: 'debris',
    good: false,
    apply: (s, rng) => {
      const slots = LAUNCH_PARTS.filter((p) => s.ship.parts[p]);
      const slot = slots[Math.floor(rng() * slots.length)];
      if (!slot) return 'Debris field: scraped through without damage';
      const part = s.ship.parts[slot]!;
      part.quality = Math.max(1, part.quality - 3);
      return `Debris field: ${PARTS.find((p) => p.id === slot)!.name.toLowerCase()} lost 3 quality`;
    },
  },
  {
    id: 'pirates',
    good: false,
    apply: (s) => {
      const lost = Math.min(s.credits, Math.round(Math.min(2000, s.credits * 0.05)));
      s.credits -= lost;
      return `Pirates: paid ${lost.toLocaleString('en-US')} credits to be left alone`;
    },
  },
];

/** Damage every installed launch part; returns the damage and the repair bill. */
function crash(s: GameState, rng: Rng): { damage: PartDamage[]; bill: number } {
  const gear = partQuality(s, 'landingGear');
  const paint = partQuality(s, 'paint');
  const damage: PartDamage[] = [];
  let bill = 0;
  for (const slot of LAUNCH_PARTS) {
    const part: InstalledPart | undefined = s.ship.parts[slot];
    if (!part) continue;
    const raw = CRASH_DAMAGE[0] + rng() * (CRASH_DAMAGE[1] - CRASH_DAMAGE[0]);
    const dmg = Math.max(1, Math.round(raw * (1 - (GEAR_DAMAGE_CUT * gear) / 100)));
    const before = part.quality;
    part.quality = Math.max(1, part.quality - dmg);
    damage.push({ slot, before, after: part.quality });
    bill += TIERS[part.tier].fee * REPAIR_SHARE * (1 - (PAINT_REPAIR_CUT * paint) / 100);
  }
  return { damage, bill: Math.round(bill) };
}

/** Launch: burn fuel, roll once, apply the outcome (docs/SHIP.md section 4). */
export function launch(s: GameState, trip: TripId, rng: Rng): LaunchResult | { error: string } {
  const blocked = launchBlockReason(s, trip);
  if (blocked) return { error: blocked };
  const chance = arrivalChance(s, trip);
  const fuelUsed = tripFuel(s, trip);
  removeItem(s.inventory, 'fuel', fuelUsed, 'lowest');
  s.ship.launches++;
  const result: LaunchResult = { trip, outcome: 'arrived', chance, fuelUsed, damage: [], repairBill: 0, encounter: null };
  if (rng() < chance) {
    if (trip === 'abandoned') s.ship.arrived = true;
    return result;
  }
  // Lights turn part of the crash share into turn-backs.
  const crashShare = FAIL_SPLIT.crash * (1 - (LIGHTS_CRASH_CUT * partQuality(s, 'lights')) / 100);
  const turnShare = FAIL_SPLIT.turnBack + (FAIL_SPLIT.crash - crashShare);
  const u = rng();
  if (u < turnShare) result.outcome = 'turnBack';
  else if (u < turnShare + FAIL_SPLIT.encounter) {
    result.outcome = 'encounter';
    const e = ENCOUNTERS[Math.floor(rng() * ENCOUNTERS.length)]!;
    result.encounter = { id: e.id, good: e.good, text: e.apply(s, rng) };
  } else {
    result.outcome = 'crash';
    const { damage, bill } = crash(s, rng);
    result.damage = damage;
    result.repairBill = bill;
    s.ship.repairBill += bill;
    s.ship.crashes++;
  }
  return result;
}

export function payRepairs(s: GameState): Outcome {
  const bill = Math.ceil(s.ship.repairBill);
  if (bill <= 0) return { ok: false, reason: 'Nothing to repair' };
  if (s.credits < bill) return { ok: false, reason: `Repairs cost ${bill.toLocaleString('en-US')} cr` };
  s.credits -= bill;
  s.ship.repairBill = 0;
  return { ok: true };
}

/**
 * Prestige reward (decisions D7, D11): home rank 10 and the oil depot chain
 * done award a government vessel (launch parts at Improved, quality 50, where
 * better than what you have) and the robot. Returns true when it's given.
 */
export function checkPrestige(s: GameState): boolean {
  if (s.ship.awarded || rankForRep(s.rep[HOME_COLONY]) < MAX_RANK || s.oil.step < OIL_CHAIN.length) return false;
  for (const slot of LAUNCH_PARTS) {
    const cur = s.ship.parts[slot];
    if (!cur || cur.quality < GOV_VESSEL_QUALITY) s.ship.parts[slot] = { tier: 'improved', quality: GOV_VESSEL_QUALITY };
  }
  s.ship.robot = true;
  s.ship.awarded = true;
  return true;
}
