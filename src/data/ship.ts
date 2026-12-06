import type { Recipe } from './types';

// The starship (docs/SHIP.md). Numbers marked (tune) in the spec are first
// passes that the S6 balance sim adjusts.

export type PartSlot = 'hull' | 'engines' | 'cockpit' | 'landingGear' | 'nose' | 'wings' | 'miningRig' | 'paint' | 'lights';
export type SystemId = 'shiftScheduler' | 'navComputer';
export type Tier = 'basic' | 'improved' | 'advanced';
export type TripId = 'beltHop' | 'abandoned';

export interface PartDef {
  readonly id: PartSlot;
  readonly name: string;
  /** Share of the ship rating (launch parts sum to 1); 0 for parts that don't fly the ship. */
  readonly weight: number;
  /** No launch without it. */
  readonly required: boolean;
  readonly effect: string;
}

export const PARTS: readonly PartDef[] = [
  { id: 'hull', name: 'Hull', weight: 0.25, required: true, effect: 'Structure. Needed to launch.' },
  { id: 'engines', name: 'Engines', weight: 0.25, required: true, effect: 'Thrust. Needed to launch. Better engines burn less fuel.' },
  { id: 'cockpit', name: 'Cockpit', weight: 0.15, required: true, effect: 'Life support and controls. Needed to launch.' },
  { id: 'landingGear', name: 'Landing gear', weight: 0.15, required: true, effect: 'Takeoff and landing. Needed to launch. Softens crash damage.' },
  { id: 'nose', name: 'Nose', weight: 0.1, required: false, effect: 'Heat shield.' },
  { id: 'wings', name: 'Wings', weight: 0.1, required: false, effect: 'Stability.' },
  { id: 'miningRig', name: 'Mining rig', weight: 0, required: false, effect: 'Up to +15% mining speed on the asteroid.' },
  { id: 'paint', name: 'Paint', weight: 0, required: false, effect: 'Up to −50% on repair bills.' },
  { id: 'lights', name: 'Lights', weight: 0, required: false, effect: 'Turns up to 60% of crashes into turn-backs.' },
];

export const LAUNCH_PARTS: readonly PartSlot[] = PARTS.filter((p) => p.weight > 0).map((p) => p.id);

export interface TierDef {
  readonly id: Tier;
  readonly name: string;
  readonly craftingLevel: number;
  /** Credits paid when the part is installed. */
  readonly fee: number;
  /** Rank needed at Deepcore Colony. */
  readonly homeRank: number;
  /** Assembly time at Crafting 1, minutes (faster with level). */
  readonly minutes: number;
  /** Quality a better design adds on top of what the materials give. */
  readonly qualityBonus: number;
  /** Not buildable in this release (needs Phase 2 materials; decision D27). */
  readonly phase2?: boolean;
}

export const TIERS: Record<Tier, { -readonly [K in keyof TierDef]: TierDef[K] }> = {
  basic: { id: 'basic', name: 'Basic', craftingLevel: 10, fee: 2_500, homeRank: 0, minutes: 10, qualityBonus: 0 },
  improved: { id: 'improved', name: 'Improved', craftingLevel: 25, fee: 50_000, homeRank: 4, minutes: 30, qualityBonus: 12 },
  advanced: { id: 'advanced', name: 'Advanced', craftingLevel: 45, fee: 250_000, homeRank: 7, minutes: 60, qualityBonus: 25, phase2: true },
};
export const TIER_ORDER: readonly Tier[] = ['basic', 'improved', 'advanced'];

// Basic parts are scrap-metal builds straight from bars (decision P5, option 3):
// fewer production stages, so a junk ship can fly early.
export const PART_RECIPES: Record<PartSlot, Record<Tier, Recipe>> = {
  hull: {
    basic: { steel: 10, bronze: 10 },
    improved: { hullFrameSection: 20, steelPlating: 10 },
    advanced: { hullFrameSection: 30, gravsteel: 10 },
  },
  engines: {
    basic: { bronze: 15, steel: 8 },
    improved: { powerCoreCell: 15, cobaltSteel: 10 },
    advanced: { engineCoil: 20, powerCoreCell: 10 },
  },
  cockpit: {
    basic: { steel: 6, polishedGem: 2 },
    // D27: Deepcore-only materials in v0.1 (was 10 life support modules + 10 steel plating).
    improved: { powerCoreCell: 5, steelPlating: 10, polishedGem: 4 },
    advanced: { lifeSupportModule: 15, navCircuit: 5 },
  },
  landingGear: {
    basic: { steel: 12, bronze: 4 },
    // D27: Deepcore-only materials in v0.1 (was 10 ferro-titanium + 10 steel plating).
    improved: { cobaltSteel: 12, steelPlating: 8 },
    advanced: { gravsteel: 10, ferroTitanium: 10 },
  },
  nose: {
    basic: { bronze: 12 },
    improved: { cobaltSteel: 15, steelPlating: 5 },
    advanced: { ferroTitanium: 15, cryolite: 30 },
  },
  wings: {
    basic: { bronze: 8, steel: 4 },
    improved: { hullFrameSection: 10 },
    advanced: { ferroTitanium: 20, gravsteel: 5 },
  },
  miningRig: {
    basic: { bronze: 10, steel: 4 },
    improved: { powerCoreCell: 10, cobaltSteel: 10 },
    advanced: { engineCoil: 10, gravsteel: 10 },
  },
  paint: {
    basic: { polishedGem: 2, bronze: 8 },
    improved: { polishedGem: 10, cobaltSteel: 5 },
    advanced: { gravsteelGemCirclet: 2, polishedGem: 10 },
  },
  lights: {
    basic: { polishedGem: 2, bronze: 4 },
    improved: { steelGemAmulet: 3, powerCoreCell: 3 },
    advanced: { navCircuit: 3, polishedGem: 10 },
  },
};

export interface SystemDef {
  readonly id: SystemId;
  readonly name: string;
  readonly recipe: Recipe;
  readonly craftingLevel: number;
  readonly fee: number;
  readonly minutes: number;
  readonly effect: string;
}

// PLAN.md 3a: queue slots come from the ship's computer.
export const SYSTEMS: readonly SystemDef[] = [
  { id: 'shiftScheduler', name: 'Shift Scheduler', recipe: { bronzeFittings: 20, steelPlating: 5 }, craftingLevel: 10, fee: 2_000, minutes: 10, effect: 'Queue slot 2.' },
  { id: 'navComputer', name: 'Nav Computer', recipe: { cargoHoldSection: 10, steelGemAmulet: 2 }, craftingLevel: 25, fee: 10_000, minutes: 20, effect: 'Queue slot 3. Shows which colony pays best.' },
];

export interface TripDef {
  readonly id: TripId;
  readonly name: string;
  /** Fuel at average engines; better engines burn less. */
  readonly fuel: number;
  /** Arrival chance = rating ÷ danger. */
  readonly danger: number;
  /** Launchable in v0.1. Belt hops arrive with export contracts in Phase 2. */
  readonly open: boolean;
}

export const TRIPS: Record<TripId, TripDef> = {
  beltHop: { id: 'beltHop', name: 'Belt hop between colonies', fuel: 20, danger: 0.5, open: false },
  abandoned: { id: 'abandoned', name: 'Abandoned colony', fuel: 200, danger: 1, open: true },
};

/** Assembly step targets are `slot:tier` for parts or `system:id` for systems. */
export const partTarget = (slot: PartSlot, tier: Tier): string => `${slot}:${tier}`;
export const systemTarget = (id: SystemId): string => `system:${id}`;

export type AssemblyTarget =
  | { kind: 'part'; slot: PartSlot; tier: Tier; recipe: Recipe; craftingLevel: number; fee: number; homeRank: number; minutes: number; name: string }
  | { kind: 'system'; id: SystemId; recipe: Recipe; craftingLevel: number; fee: number; homeRank: number; minutes: number; name: string };

export function parseAssembly(target: string): AssemblyTarget | null {
  const [a, b] = target.split(':');
  if (a === 'system') {
    const sys = SYSTEMS.find((x) => x.id === b);
    return sys ? { kind: 'system', id: sys.id, recipe: sys.recipe, craftingLevel: sys.craftingLevel, fee: sys.fee, homeRank: 0, minutes: sys.minutes, name: sys.name } : null;
  }
  const part = PARTS.find((p) => p.id === a);
  const tier = TIERS[b as Tier];
  if (!part || !tier) return null;
  return {
    kind: 'part',
    slot: part.id,
    tier: tier.id,
    recipe: PART_RECIPES[part.id][tier.id],
    craftingLevel: tier.craftingLevel,
    fee: tier.fee,
    homeRank: tier.homeRank,
    minutes: tier.minutes,
    name: `${tier.name} ${part.name.toLowerCase()}`,
  };
}
