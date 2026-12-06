import { BARS, CRAFTABLES, ORES, ROUGH_GEM, getItem, isReachable } from '../data/items';
import type { ColonyId, ItemKind } from '../data/types';
import { HOME_COLONY, getColony } from '../data/world';
import { countItem, removeItem } from './inventory';
import { seededRng } from './rng';
import { tripFuel } from './ship';
import type { ExportBoard, ExportOrder, GameState } from './state';
import { levelForXp } from './xp';

// Export contracts (decision D28). The Miners' Union and Corporate bases post
// orders; you fly the goods over in your own ship. An export run is the
// secondary action: it runs alongside the queue without taking a slot, keeps
// going offline, and is always safe in v0.1.

export type Outcome = { ok: true } | { ok: false; reason: string };
const fail = (reason: string): Outcome => ({ ok: false, reason });

/** Bases that post export orders. */
export const EXPORT_BASES: readonly ColonyId[] = ['union', 'corporate'];
export const EXPORT_WINDOW_MS = 8 * 60 * 60 * 1000;
export const EXPORTS_PER_BOARD = 3;
/** Flight time, there and back. */
export const EXPORT_TRIP_MS: Readonly<Partial<Record<ColonyId, number>>> = { union: 1.5 * 3_600_000, corporate: 3 * 3_600_000 };
/** Order size by item kind. */
export const EXPORT_AMOUNT: Readonly<Record<ItemKind, number>> = { ore: 300, bar: 80, part: 25, gem: 8, jewelry: 8 };
/** Credits: this share of the goods' value, times the base's demand for that kind. */
export const EXPORT_CREDIT_SHARE = 1.5;
/** Colony standing: this share of the goods' value. */
export const EXPORT_REP_SHARE = 0.8;
/** Parts the ship needs for a belt hop (no landing gear needed: it docks). */
export const EXPORT_PARTS = ['hull', 'engines', 'cockpit'] as const;

const windowAt = (now: number): number => Math.floor(now / EXPORT_WINDOW_MS);
export const msToNextExports = (now: number): number => EXPORT_WINDOW_MS - (now % EXPORT_WINDOW_MS);

/** Kinds a base wants: those it pays more than market for. */
const wanted = (base: ColonyId): ItemKind[] =>
  (Object.entries(getColony(base).demand) as [ItemKind, number][]).filter(([, m]) => m > 1).map(([k]) => k);

/** Items the player can make right now, of the kinds this base wants. */
function pool(s: GameState, base: ColonyId): string[] {
  const kinds = wanted(base);
  const ml = levelForXp(s.xp.mining);
  const rl = levelForXp(s.xp.refining);
  const cl = levelForXp(s.xp.crafting);
  const out: string[] = [];
  if (kinds.includes('ore')) out.push(...ORES.filter((o) => o.miningLevel <= ml && !o.needsOilDepot).map((o) => o.id));
  if (kinds.includes('bar')) out.push(...BARS.filter((b) => b.refiningLevel <= rl && !b.needsOilDepot).map((b) => b.id));
  for (const kind of ['part', 'jewelry'] as const)
    if (kinds.includes(kind)) out.push(...CRAFTABLES.filter((c) => c.kind === kind && c.craftingLevel <= cl && isReachable(c.id)).map((c) => c.id));
  if (kinds.includes('gem') && countItem(s.inventory, ROUGH_GEM.id) > 0) out.push(ROUGH_GEM.id);
  return out;
}

export function exportOrder(base: ColonyId, item: string): ExportOrder {
  const it = getItem(item);
  const amount = EXPORT_AMOUNT[it.kind];
  const value = it.value * amount;
  const demand = getColony(base).demand[it.kind] ?? 1;
  return { item, amount, credits: Math.round(value * demand * EXPORT_CREDIT_SHARE), rep: Math.round(value * EXPORT_REP_SHARE), done: false };
}

function generate(s: GameState, base: ColonyId, window: number): ExportOrder[] {
  const items = pool(s, base);
  const rng = seededRng(window * 6151 + base.length * 92821 + base.charCodeAt(0) * 31);
  const offers: ExportOrder[] = [];
  while (offers.length < EXPORTS_PER_BOARD && items.length > 0) offers.push(exportOrder(base, items.splice(Math.floor(rng() * items.length), 1)[0]!));
  return offers;
}

/** A base's export orders for the current 8 h window, posting new ones if the window changed. */
export function exportBoard(s: GameState, base: ColonyId, now: number): ExportBoard {
  const window = windowAt(now);
  const existing = s.exports.boards[base];
  if (existing && existing.window === window) return existing;
  const board: ExportBoard = { window, offers: generate(s, base, window) };
  s.exports.boards[base] = board;
  return board;
}

/** Why no export run can leave right now (ship-level reasons), or null. */
export function shipExportBlock(s: GameState): string | null {
  if (!s.oil.hangar) return 'You need a hangar bay first';
  const missing = EXPORT_PARTS.filter((p) => !s.ship.parts[p]);
  if (missing.length) return `Install ${missing.map((p) => (p === 'engines' ? 'engines' : p)).join(', ')} first`;
  if (s.ship.repairBill > 0) return `Pay ${Math.ceil(s.ship.repairBill).toLocaleString('en-US')} cr of repairs first`;
  if (s.exports.run) return `Your ship is out on an export run`;
  return null;
}

export const exportFuel = (s: GameState): number => tripFuel(s, 'beltHop');

/** Why this order can't be sent, or null. */
export function exportBlockReason(s: GameState, base: ColonyId, index: number, now: number): string | null {
  const ship = shipExportBlock(s);
  if (ship) return ship;
  const offer = exportBoard(s, base, now).offers[index];
  if (!offer) return 'No such order';
  if (offer.done) return 'Already delivered';
  const have = countItem(s.inventory, offer.item);
  if (have < offer.amount) return `Need ${offer.amount - have} more ${getItem(offer.item).name}`;
  const fuel = exportFuel(s);
  const f = countItem(s.inventory, 'fuel');
  if (f < fuel) return `Need ${fuel - f} more fuel`;
  return null;
}

/** Load the goods and fuel and send the ship. Pays out when the run comes back. */
export function sendExport(s: GameState, base: ColonyId, index: number, now: number): Outcome {
  const reason = exportBlockReason(s, base, index, now);
  if (reason) return fail(reason);
  const offer = exportBoard(s, base, now).offers[index]!;
  removeItem(s.inventory, offer.item, offer.amount, 'lowest');
  removeItem(s.inventory, 'fuel', exportFuel(s), 'lowest');
  offer.done = true;
  s.exports.run = { base, item: offer.item, amount: offer.amount, credits: offer.credits, rep: offer.rep, remainingMs: EXPORT_TRIP_MS[base] ?? 3_600_000 };
  return { ok: true };
}

export interface ExportDone {
  base: ColonyId;
  item: string;
  amount: number;
  credits: number;
  rep: number;
}

/** Move the export run forward. Returns the finished run, if it came back. */
export function advanceExport(s: GameState, ms: number): ExportDone | null {
  const run = s.exports.run;
  if (!run) return null;
  run.remainingMs -= ms;
  if (run.remainingMs > 0) return null;
  s.exports.run = null;
  s.credits += run.credits;
  s.rep[HOME_COLONY] += run.rep;
  s.exports.done++;
  return { base: run.base, item: run.item, amount: run.amount, credits: run.credits, rep: run.rep };
}
