import type { ColonyId, SkillId } from '../data/types';
import { HOME_COLONY } from '../data/world';
import type { Inventory, PickOrder } from './inventory';
import type { Ware } from './stall';
import type { PartSlot, SystemId, Tier } from '../data/ship';

/** `sell` runs the market stall (decision D14); `assemble` builds a ship part in the hangar (docs/SHIP.md). */
export type ActionKind = 'mine' | 'refine' | 'craft' | 'sell' | 'assemble';

/** One step of the action queue. The first step in the queue is the one running. */
export interface QueueStep {
  readonly kind: ActionKind;
  /** Ore, bar or craftable id; `stall` for a sell step. */
  readonly target: string;
  /** Where the step runs (colonies switch freely, decision D2). */
  readonly colony: ColonyId;
  /**
   * Run for this long, then move to the next step (decision D13). null runs
   * until the player stops it or, for refining and crafting, inputs run out.
   * A mining step that has steps after it must have one, or they'd never start.
   */
  readonly durationMs: number | null;
  /** Time spent on this step so far, ms. */
  elapsedMs: number;
  /** Which input units to use first when refining or crafting. */
  readonly pick: PickOrder;
  /** Outputs made so far in this step (for the return screen). */
  done: number;
}

export interface GameState {
  version: 1;
  xp: Record<SkillId, number>;
  credits: number;
  rep: Record<ColonyId, number>;
  /** Colony the player is looking at. */
  colony: ColonyId;
  inventory: Inventory;
  /** Owned kit ids. The best usable one is equipped automatically. */
  kits: string[];
  queue: QueueStep[];
  /** 1 at the start; the Shift Scheduler and Nav Computer raise it (PLAN.md 3a). */
  queueSlots: number;
  /** Time into the current action, ms. */
  progressMs: number;
  /** Time spent on the current step, ms (drives momentum). */
  momentumMs: number;
  /** Yield lost per mine, keyed `colony:ore`, 0–0.15. */
  depletion: Record<string, number>;
  /** Fractional kept ore carried between actions, keyed by ore id. */
  oreCarry: Record<string, number>;
  /** Remaining time on timed effects from random events, ms. */
  buffs: { richVein: number; slowed: number; fresh: number };
  /** Wares on the market stall, in selling order. */
  stall: Ware[];
  /** Oil depot story contract (GDD "Contracts"). */
  oil: OilProgress;
  /** Each colony's task board for the current 8 h window (generated when first viewed). */
  boards: Partial<Record<ColonyId, ContractBoard>>;
  /** Superintendent Hale's starter task (25 copper) has been handed in (D30). */
  starterDone: boolean;
  /** Colony works upgrades bought, by id: levels 0–5 (D30, engine/upgrades.ts). */
  upgrades: Record<string, number>;
  /** Records and achievements (D30, engine/records.ts). */
  records: Records;
  /** The starship (docs/SHIP.md). */
  ship: ShipState;
  /** Export contracts (D28): the other bases' orders and the run in flight. */
  exports: ExportState;
}

export interface ExportOrder {
  readonly item: string;
  readonly amount: number;
  readonly credits: number;
  readonly rep: number;
  done: boolean;
}

export interface ExportBoard {
  readonly window: number;
  readonly offers: ExportOrder[];
}

export interface ExportRun {
  base: ColonyId;
  item: string;
  amount: number;
  credits: number;
  rep: number;
  /** Time left until the ship is back and you're paid, ms. */
  remainingMs: number;
}

export interface ExportState {
  boards: Partial<Record<ColonyId, ExportBoard>>;
  run: ExportRun | null;
  /** Runs completed. */
  done: number;
}

export interface Records {
  /** Best quality ever made, by item id. */
  best: Record<string, number>;
  /** Units ever made (mined, refined, crafted), by item id. */
  made: Record<string, number>;
  /** Credits earned at the stall, all time. */
  sold: number;
  /** Achievement ids earned (their rewards are paid when earned). */
  achievements: string[];
}

export const newRecords = (): Records => ({ best: {}, made: {}, sold: 0, achievements: [] });

export interface InstalledPart {
  tier: Tier;
  quality: number;
}

export interface ShipState {
  parts: Partial<Record<PartSlot, InstalledPart>>;
  systems: SystemId[];
  /** Unpaid repairs after a crash, credits. No launching until it's 0. */
  repairBill: number;
  /** Reached the abandoned colony: the v0.1 ending (decision D19). */
  arrived: boolean;
  launches: number;
  crashes: number;
  /** Prestige robot: +25% speed on every action (decision D7). */
  robot: boolean;
  /** The prestige reward has been given. */
  awarded: boolean;
  /** Livery (cosmetic paint scheme) on the ship (D30, data/liveries.ts). */
  livery: string;
  /** Liveries bought with credits. Rank, achievement and prestige liveries are unlocked by those. */
  liveries: string[];
}

export const newShip = (): ShipState => ({ parts: {}, systems: [], repairBill: 0, arrived: false, launches: 0, crashes: 0, robot: false, awarded: false, livery: 'standard', liveries: [] });

export interface Contract {
  readonly item: string;
  readonly amount: number;
  readonly credits: number;
  readonly rep: number;
  done: boolean;
}

export interface ContractBoard {
  /** floor(time / 8 h) when the board was posted. */
  readonly window: number;
  readonly offers: Contract[];
  /** After a delivery, no other contract can be delivered until this time (ms). */
  cooldownUntil?: number;
  /** Delivered slots refilled so far this window; seeds the new offers. */
  refills?: number;
}

export interface OilProgress {
  /** Index of the current step in OIL_CHAIN; equal to its length when finished. */
  step: number;
  /** Stall sales (credits) counted toward step 4, self-made goods only. */
  sales: number;
  token: boolean;
  hangar: boolean;
  oilDepot: boolean;
}

export function newGame(): GameState {
  return {
    version: 1,
    xp: { mining: 0, refining: 0, crafting: 0, trading: 0 },
    credits: 0,
    rep: { authority: 0, union: 0, corporate: 0 },
    colony: HOME_COLONY,
    inventory: {},
    kits: ['starterKit'],
    queue: [],
    queueSlots: 1,
    progressMs: 0,
    momentumMs: 0,
    depletion: {},
    oreCarry: {},
    buffs: { richVein: 0, slowed: 0, fresh: 0 },
    stall: [],
    oil: { step: 0, sales: 0, token: false, hangar: false, oilDepot: false },
    boards: {},
    starterDone: false,
    upgrades: {},
    records: newRecords(),
    ship: newShip(),
    exports: { boards: {}, run: null, done: 0 },
  };
}

export const mineKey = (colony: ColonyId, ore: string): string => `${colony}:${ore}`;
