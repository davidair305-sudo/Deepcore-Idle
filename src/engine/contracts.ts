import { BARS, ORES, getItem } from '../data/items';
import type { ColonyId } from '../data/types';
import { HOME_COLONY, OIL_CHAIN, getColony, type OilStep } from '../data/world';
import { countItem, removeItem } from './inventory';
import { seededRng } from './rng';
import type { Contract, ContractBoard, GameState } from './state';
import { levelForXp } from './xp';

// Task boards (GDD "Contracts"): the Authority's oil depot story chain, plus
// repeatable mining and refinery contracts in every colony. Everything a
// player delivers is self-made now that market buying is gone (decision D3).

export type Outcome = { ok: true } | { ok: false; reason: string };
const fail = (reason: string): Outcome => ({ ok: false, reason });

// ---------- Oil depot chain ----------

export const currentOilStep = (s: GameState): OilStep | null => OIL_CHAIN[s.oil.step] ?? null;

// ---------- Starter task (D30) ----------

/**
 * Superintendent Hale's first job: a quick win in the first few minutes
 * (about 3 minutes of copper at the starting fee) before the long oil depot
 * chain. It pays right away.
 */
export const STARTER = {
  name: 'Prove your worth',
  text: 'Hale wants to see you can swing a pick. Bring 25 copper.',
  deliver: { copper: 25 } as Readonly<Record<string, number>>,
  reward: { credits: 250, rep: 2_500, miningXp: 1_500 },
} as const;

export function starterBlockReason(s: GameState): string | null {
  if (s.starterDone) return 'Already handed in';
  for (const [id, n] of Object.entries(STARTER.deliver)) {
    const have = countItem(s.inventory, id);
    if (have < n) return `Need ${n - have} more ${getItem(id).name}`;
  }
  return null;
}

export function turnInStarter(s: GameState): Outcome {
  const reason = starterBlockReason(s);
  if (reason) return fail(reason);
  for (const [id, n] of Object.entries(STARTER.deliver)) removeItem(s.inventory, id, n, 'lowest');
  s.credits += STARTER.reward.credits;
  s.rep[HOME_COLONY] += STARTER.reward.rep;
  s.xp.mining += STARTER.reward.miningXp;
  s.starterDone = true;
  return { ok: true };
}

/** Index of the "Open for business" step, whose stall sales count toward the token. */
const SALES_STEP = OIL_CHAIN.findIndex((st) => st.salesValue != null);

/** Called on every stall sale. Only sales made during the sales step count. */
export function recordSale(s: GameState, credits: number): void {
  if (s.oil.step === SALES_STEP) s.oil.sales += credits;
}

/** Why the current oil step can't be turned in yet, or null if it can. */
export function oilBlockReason(s: GameState): string | null {
  const step = currentOilStep(s);
  if (!step) return 'The oil depot chain is finished';
  if (s.colony !== HOME_COLONY) return `Turn in at the ${getColony(HOME_COLONY).name}`;
  for (const [id, n] of Object.entries(step.deliver ?? {})) {
    const have = countItem(s.inventory, id);
    if (have < n) return `Need ${n - have} more ${getItem(id).name}`;
  }
  if (step.salesValue != null && s.oil.sales < step.salesValue)
    return `Sell ${Math.ceil(step.salesValue - s.oil.sales).toLocaleString('en-US')} more credits of goods at your stall`;
  if (step.handInToken && !s.oil.token) return 'You need the depot token';
  return null;
}

export function turnInOilStep(s: GameState): Outcome {
  const reason = oilBlockReason(s);
  if (reason) return fail(reason);
  const step = currentOilStep(s)!;
  // Deliver the worst units first, so players keep their best materials.
  for (const [id, n] of Object.entries(step.deliver ?? {})) removeItem(s.inventory, id, n, 'lowest');
  if (step.handInToken) s.oil.token = false;
  const r = step.reward;
  if (r.rep) s.rep[HOME_COLONY] += r.rep;
  if (r.credits) s.credits += r.credits;
  if (r.xp) s.xp[r.xp.skill] += r.xp.amount;
  if (r.kit && !s.kits.includes(r.kit)) s.kits.push(r.kit);
  if (r.token) s.oil.token = true;
  if (r.hangar) s.oil.hangar = true;
  if (r.oilDepot) s.oil.oilDepot = true;
  s.oil.step++;
  return { ok: true };
}

// ---------- Repeatable contracts ----------

export const CONTRACT_WINDOW_MS = 8 * 60 * 60 * 1000;
export const CONTRACTS_PER_BOARD = 3;
export const ORE_CONTRACT_AMOUNT = 300;
export const BAR_CONTRACT_AMOUNT = 100;
/** Reward: 130% of the goods' value in credits, plus 80% of the value as reputation. */
export const CONTRACT_CREDIT_SHARE = 1.3;
export const CONTRACT_REP_SHARE = 0.8;

/**
 * Playtest 2026-12-19: after a delivery the board rests for an hour. Nothing
 * else can be delivered until then; when it ends, delivered slots refill with
 * new contracts.
 */
export const CONTRACT_COOLDOWN_MS = 60 * 60 * 1000;

export const windowAt = (now: number): number => Math.floor(now / CONTRACT_WINDOW_MS);

/** Ms until the next board is posted. */
export const msToNextBoard = (now: number): number => CONTRACT_WINDOW_MS - (now % CONTRACT_WINDOW_MS);

/** Everything the player can fill at this colony right now. */
function contractPool(s: GameState, colony: ColonyId): [string, number][] {
  const c = getColony(colony);
  const ml = levelForXp(s.xp.mining);
  const rl = levelForXp(s.xp.refining);
  return [
    ...ORES.filter((o) => c.ores.includes(o.id) && o.miningLevel <= ml && !o.needsOilDepot).map((o): [string, number] => [o.id, ORE_CONTRACT_AMOUNT]),
    ...BARS.filter((b) => c.bars.includes(b.id) && b.refiningLevel <= rl && !b.needsOilDepot).map((b): [string, number] => [b.id, BAR_CONTRACT_AMOUNT]),
  ];
}

function makeOffer(item: string, amount: number): Contract {
  const value = getItem(item).value * amount;
  return { item, amount, credits: Math.round(value * CONTRACT_CREDIT_SHARE), rep: Math.round(value * CONTRACT_REP_SHARE), done: false };
}

const boardSeed = (colony: ColonyId, window: number): number => window * 7919 + colony.length * 104729 + colony.charCodeAt(0);

function generateOffers(s: GameState, colony: ColonyId, window: number): Contract[] {
  // Only things the player can already make there.
  const pool = contractPool(s, colony);
  const rng = seededRng(boardSeed(colony, window));
  const offers: Contract[] = [];
  while (offers.length < CONTRACTS_PER_BOARD && pool.length > 0) {
    const [item, amount] = pool.splice(Math.floor(rng() * pool.length), 1)[0]!;
    offers.push(makeOffer(item, amount));
  }
  return offers;
}

/** Once the cooldown is over, swap each delivered contract for a new one not already on the board. */
function refillDelivered(s: GameState, colony: ColonyId, board: ContractBoard, now: number): void {
  if (now < (board.cooldownUntil ?? 0)) return;
  board.offers.forEach((o, i) => {
    if (!o.done) return;
    const open = new Set(board.offers.filter((x) => !x.done).map((x) => x.item));
    const pool = contractPool(s, colony).filter(([item]) => !open.has(item));
    if (!pool.length) return;
    board.refills = (board.refills ?? 0) + 1;
    const rng = seededRng(boardSeed(colony, board.window) + board.refills * 31337);
    const [item, amount] = pool[Math.floor(rng() * pool.length)]!;
    board.offers[i] = makeOffer(item, amount);
  });
}

/** The colony's board for the current window, posting a new one if the window changed. */
export function boardFor(s: GameState, colony: ColonyId, now: number): ContractBoard {
  const window = windowAt(now);
  const existing = s.boards[colony];
  if (existing && existing.window === window) {
    refillDelivered(s, colony, existing, now);
    return existing;
  }
  const board: ContractBoard = { window, offers: generateOffers(s, colony, window) };
  s.boards[colony] = board;
  return board;
}

/** Ms until the board can take another delivery (0 when it can). */
export function contractCooldownMs(s: GameState, colony: ColonyId, now: number): number {
  const b = s.boards[colony];
  return b && b.window === windowAt(now) ? Math.max(0, (b.cooldownUntil ?? 0) - now) : 0;
}

export function deliverContract(s: GameState, colony: ColonyId, index: number, now: number): Outcome {
  if (s.colony !== colony) return fail(`Deliver at ${getColony(colony).name}`);
  const board = boardFor(s, colony, now);
  const offer = board.offers[index];
  if (!offer) return fail('No such contract');
  if (offer.done) return fail('Already delivered');
  const wait = contractCooldownMs(s, colony, now);
  if (wait > 0) return fail(`The board is resting: next delivery in ${Math.ceil(wait / 60_000)} min`);
  const have = countItem(s.inventory, offer.item);
  if (have < offer.amount) return fail(`Need ${offer.amount - have} more ${getItem(offer.item).name}`);
  removeItem(s.inventory, offer.item, offer.amount, 'lowest');
  s.credits += offer.credits;
  s.rep[colony] += offer.rep;
  offer.done = true;
  board.cooldownUntil = now + CONTRACT_COOLDOWN_MS;
  return { ok: true };
}
