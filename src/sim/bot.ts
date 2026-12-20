import { EXPORT_BASES, exportBlockReason, exportBoard, exportFuel, sendExport, shipExportBlock } from '../engine/exports';
import { BARS, CRAFTABLES, ORES, getItem, isReachable } from '../data/items';
import type { ColonyId } from '../data/types';
import { COLONIES, HOME_COLONY, KITS, OIL_CHAIN } from '../data/world';
import {
  CRAFT_TIME_MS,
  MINE_TIME_MS,
  REFINE_TIME_MS,
  enqueue,
  getBar,
  getCraftable,
  getOre,
  keptOrePerAction,
  level,
  stopAll,
  type StepInput,
} from '../engine/actions';
import { boardFor, currentOilStep, deliverContract, turnInOilStep, turnInStarter } from '../engine/contracts';
import { UPGRADES } from '../data/upgrades';
import { buyUpgrade, upgradeBlockReason, upgradeLevel } from '../engine/upgrades';
import { countItem } from '../engine/inventory';
import { buyKit, donate, sellToBroker } from '../engine/market';
import { colonyFee, rankForRep } from '../engine/reputation';
import { listWare } from '../engine/stall';
import type { GameState } from '../engine/state';
import { LAUNCH_PARTS, PARTS, TIERS, TIER_ORDER, parseAssembly, partTarget, systemTarget, type Tier } from '../data/ship';
import { assemblyBlockReason } from '../engine/actions';
import type { Rng } from '../engine/rng';
import { launch, launchBlockReason, payRepairs, tripFuel, type LaunchResult } from '../engine/ship';

// A heuristic player who checks in twice a day (PLAN.md decision D5). At each
// check-in it hands in what it can, donates its output for reputation, and
// queues up the next 12 hours with the slots it has. It isn't optimal; it's a
// reasonable, repeatable player so pacing changes show up as numbers.

/** Ores per unit of an item, expanding bar recipes (gems are skipped). */
function oresPer(item: string, out: Map<string, number> = new Map(), mult = 1): Map<string, number> {
  if (getOre(item)) out.set(item, (out.get(item) ?? 0) + mult);
  const recipe = getBar(item)?.recipe ?? getCraftable(item)?.recipe;
  if (recipe) for (const [id, n] of Object.entries(recipe)) oresPer(id, out, mult * n);
  return out;
}

const hasGemInput = (item: string): boolean => {
  const recipe = getBar(item)?.recipe ?? getCraftable(item)?.recipe ?? {};
  return Object.keys(recipe).some((id) => id === 'roughGem' || id === 'polishedGem' || hasGemInput(id));
};

/** Colony with the lowest fee that mines this ore. */
function bestMine(s: GameState, ore: string): ColonyId {
  const options = COLONIES.filter((c) => c.open && c.ores.includes(ore));
  return options.reduce((a, b) => (colonyFee(b.id, s.rep[b.id]) < colonyFee(a.id, s.rep[a.id]) ? b : a)).id;
}

const refineColony = (bar: string): ColonyId => {
  const home = COLONIES.find((c) => c.id === HOME_COLONY)!;
  return home.bars.includes(bar) ? HOME_COLONY : COLONIES.find((c) => c.bars.includes(bar))!.id;
};

/** Ms of mining per kept ore at today's rates. */
function mineMsPerOre(s: GameState, ore: string): number {
  return MINE_TIME_MS / keptOrePerAction(s, bestMine(s, ore), getOre(ore)!);
}

/** Total player time to make one unit from scratch. */
function msPerUnit(s: GameState, item: string): number {
  let ms = 0;
  for (const [ore, n] of oresPer(item)) ms += n * mineMsPerOre(s, ore);
  const walk = (id: string, mult: number): void => {
    const bar = getBar(id);
    const craft = getCraftable(id);
    if (bar) ms += (mult * REFINE_TIME_MS) / (1 + 0.02 * (level(s, 'refining') - 1));
    if (craft) ms += (mult * CRAFT_TIME_MS) / (1 + 0.02 * (level(s, 'crafting') - 1));
    for (const [sub, n] of Object.entries(bar?.recipe ?? craft?.recipe ?? {})) walk(sub, mult * n);
  };
  walk(item, 1);
  return ms;
}

function canMake(s: GameState, item: string, allowGems = false): boolean {
  if (!isReachable(item)) return false;
  if (hasGemInput(item) && !allowGems) return false;
  if ((getOre(item)?.needsOilDepot || getBar(item)?.needsOilDepot) && !s.oil.oilDepot) return false;
  for (const ore of oresPer(item).keys()) if (level(s, 'mining') < getOre(ore)!.miningLevel) return false;
  const ok = (id: string): boolean => {
    const bar = getBar(id);
    const craft = getCraftable(id);
    if (bar && level(s, 'refining') < bar.refiningLevel) return false;
    if (craft && level(s, 'crafting') < craft.craftingLevel) return false;
    return Object.keys(bar?.recipe ?? craft?.recipe ?? {}).every(ok);
  };
  return ok(item);
}

/** What to work toward: an oil chain delivery, or the best value per hour. */
export function chooseGoal(s: GameState): { item: string; units: number | null } {
  const step = currentOilStep(s);
  if (step?.deliver) {
    for (const [id, n] of Object.entries(step.deliver)) {
      const short = n - countItem(s.inventory, id);
      if (short > 0 && canMake(s, id)) return { item: id, units: short };
    }
    // Can't make what's needed yet (e.g. steel plating before Refining 15): train toward it.
  }
  const candidates = [...ORES.map((o) => o.id), ...BARS.map((b) => b.id), ...CRAFTABLES.map((c) => c.id)].filter((id) => canMake(s, id));
  let best = candidates[0]!;
  let bestRate = 0;
  for (const id of candidates) {
    const rate = getItem(id).value / msPerUnit(s, id);
    if (rate > bestRate) {
      best = id;
      bestRate = rate;
    }
  }
  return { item: best, units: null };
}

/** Steps to make `units` of an item, using stock first. Mining steps get time limits. */
export function planSteps(s: GameState, item: string, units: number): StepInput[] {
  const stock = new Map<string, number>();
  const avail = (id: string): number => stock.get(id) ?? countItem(s.inventory, id);
  const mined = new Map<string, number>();
  const bars: string[] = [];
  const crafts: string[] = [];
  const need = (id: string, n: number): void => {
    const use = Math.min(avail(id), n);
    stock.set(id, avail(id) - use);
    const rest = n - use;
    if (rest <= 0) return;
    if (getOre(id)) return void mined.set(id, (mined.get(id) ?? 0) + rest);
    const bar = getBar(id);
    const craft = getCraftable(id);
    const recipe = bar?.recipe ?? craft?.recipe ?? {};
    for (const [sub, k] of Object.entries(recipe)) need(sub, rest * k);
    // Dependencies first: a bar's own inputs are planned before it.
    if (bar && !bars.includes(id)) bars.push(id);
    if (craft && !crafts.includes(id)) crafts.push(id);
  };
  need(item, units);
  const steps: StepInput[] = [];
  for (const [ore, n] of mined) steps.push({ kind: 'mine', target: ore, colony: bestMine(s, ore), durationMs: Math.max(60_000, n * mineMsPerOre(s, ore)) });
  for (const bar of bars) steps.push({ kind: 'refine', target: bar, colony: refineColony(bar) });
  for (const c of crafts) steps.push({ kind: 'craft', target: c });
  return steps;
}

export const CHECK_IN_MS = 12 * 60 * 60 * 1000;

/** Everything a player does at one check-in. */
export function checkIn(s: GameState, now: number, rng: Rng, log?: (r: LaunchResult) => void): void {
  // Hand in the oil chain and contracts wherever possible (colonies switch freely).
  s.colony = HOME_COLONY;
  turnInStarter(s);
  while (turnInOilStep(s).ok);
  for (const c of COLONIES.filter((x) => x.open)) {
    s.colony = c.id;
    boardFor(s, c.id, now).offers.forEach((_, i) => deliverContract(s, c.id, i, now));
  }
  s.colony = HOME_COLONY;

  // Kits: buy the next one once it's usable and affordable (rank 4 at home).
  for (const k of KITS) if (!s.kits.includes(k.id) && k.price > 0 && level(s, 'mining') >= k.miningLevel && s.credits >= k.price) buyKit(s, k.id);

  // Colony works upgrades (D30): buy the cheapest one available, keeping a reserve for install fees.
  buyUpgrades(s);

  // Launch whenever the ship is ready (one roll per launch; fuel is spent either way).
  while (!s.ship.arrived && launchBlockReason(s, 'abandoned') === null) {
    const r = launch(s, 'abandoned', rng);
    if ('outcome' in r) log?.(r);
  }
  if (s.ship.repairBill > 0) payRepairs(s);

  // Oil chain deliveries come first; then the ship; then plain value.
  const oilStep = currentOilStep(s);
  const oilShort = oilStep?.deliver && Object.entries(oilStep.deliver).some(([id, n]) => countItem(s.inventory, id) < n && canMake(s, id));
  const salesNow = oilStep?.salesValue != null;
  const ship = oilShort ? null : shipGoal(s);
  // While earning the depot token, make goods to sell unless the ship needs something specific.
  const goal = (salesNow ? null : ship?.need) ?? chooseGoal(s);
  const keep = new Set<string>([goal.item, ...oresPer(goal.item).keys(), ...Object.keys(currentOilStep(s)?.deliver ?? {})]);
  const addInputs = (id: string): void => {
    for (const sub of Object.keys(getBar(id)?.recipe ?? getCraftable(id)?.recipe ?? {})) {
      keep.add(sub);
      addInputs(sub);
    }
  };
  addInputs(goal.item);
  for (const id of Object.keys(currentOilStep(s)?.deliver ?? {})) addInputs(id);
  // Never give away ship materials, fuel or gems (cockpit, paint, lights and the Nav Computer use them).
  if (ship) for (const id of Object.keys(parseAssembly(ship.target)?.recipe ?? {})) {
    keep.add(id);
    addInputs(id);
  }
  for (const id of ['fuel', 'crudeOil', 'roughGem', 'polishedGem']) keep.add(id);

  // Exports (D28): send one if the goods aren't needed and fuel for a launch stays in the tank.
  if (!s.exports.run && !shipExportBlock(s) && countItem(s.inventory, 'fuel') - exportFuel(s) >= (s.ship.arrived ? 0 : tripFuel(s, 'abandoned')))
    for (const base of EXPORT_BASES) {
      const i = exportBoard(s, base, now).offers.findIndex((o, k) => !keep.has(o.item) && exportBlockReason(s, base, k, now) === null);
      if (i >= 0 && sendExport(s, base, i, now).ok) break;
    }

  const salesStep = OIL_CHAIN[s.oil.step]?.salesValue != null;
  const steps: StepInput[] = [];
  if (salesStep) {
    // "Open for business": sell output at market price instead of donating it.
    s.stall = [];
    for (const id of Object.keys(s.inventory)) if (!keep.has(id) || (id === goal.item && !ship)) listWare(s, id);
    if (s.stall.length) steps.push({ kind: 'sell', target: '' });
  } else if (ship?.needCredits) {
    // Saving for an install fee: the broker pays credits instead of reputation.
    for (const id of Object.keys(s.inventory)) if (!keep.has(id)) sellToBroker(s, id, countItem(s.inventory, id));
  } else {
    // Donate everything that isn't an input for current work: reputation is the gate.
    for (const id of Object.keys(s.inventory)) if (!keep.has(id) || (id === goal.item && !ship)) donate(s, id, countItem(s.inventory, id));
  }
  // An assembly that's ready goes first in the queue.
  // Every assembly that's ready goes first in the queue (materials and fees counted together).
  steps.unshift(...readyAssemblies(s, ship?.target).map((target): StepInput => ({ kind: 'assemble', target, colony: HOME_COLONY })));

  const units = goal.units ?? Math.max(1, Math.floor(CHECK_IN_MS / msPerUnit(s, goal.item)));
  if (canMake(s, goal.item, true)) steps.push(...planSteps(s, goal.item, units));
  else {
    const fallback = chooseGoal(s);
    steps.push(...planSteps(s, fallback.item, fallback.units ?? Math.max(1, Math.floor(CHECK_IN_MS / msPerUnit(s, fallback.item)))));
  }

  stopAll(s);
  const taken = steps.slice(0, s.queueSlots);
  // A final mining step has nothing after it, so it can run until the next check-in.
  const last = taken[taken.length - 1];
  if (last?.kind === 'mine') taken[taken.length - 1] = { ...last, durationMs: null };
  for (const st of taken) {
    s.colony = st.colony ?? HOME_COLONY;
    enqueue(s, st);
  }
  s.colony = HOME_COLONY;
}

/** Credits the bot keeps for ship install fees before buying upgrades. */
export const UPGRADE_RESERVE = 60_000;

function buyUpgrades(s: GameState): void {
  const reserve = s.oil.hangar ? UPGRADE_RESERVE : 2_000;
  for (;;) {
    const options = UPGRADES.filter((u) => upgradeBlockReason(s, u.id) === null)
      .map((u) => ({ id: u.id, price: u.prices[upgradeLevel(s, u.id)]! }))
      .filter((o) => s.credits - o.price >= reserve)
      .sort((a, b) => a.price - b.price);
    if (!options.length || !buyUpgrade(s, options[0]!.id).ok) return;
  }
}

// ---------- Ship building ----------

export interface ShipGoal {
  /** Assembly target to build next. */
  target: string;
  /** What to produce for it (its first missing input), if anything. */
  need: { item: string; units: number } | null;
  /** Short of the install fee. */
  needCredits: boolean;
}

const tierOpen = (s: GameState, t: Tier): boolean =>
  !TIERS[t].phase2 && level(s, 'crafting') >= TIERS[t].craftingLevel && rankForRep(s.rep[HOME_COLONY]) >= TIERS[t].homeRank;

/** Best tier the player can build now. */
function bestTier(s: GameState): Tier {
  return [...TIER_ORDER].reverse().find((t) => tierOpen(s, t)) ?? 'basic';
}

/** The next thing to build for the ship: Scheduler, launch parts, fuel, Nav Computer, then upgrades. */
const FUEL_LAUNCHES_PER_PLAN = 4;

export function nextShipTarget(s: GameState): string | 'fuel' | null {
  if (!s.oil.hangar) return null;
  if (!s.ship.systems.includes('shiftScheduler')) return systemTarget('shiftScheduler');
  const byWeight = [...LAUNCH_PARTS].sort((a, b) => PARTS.find((p) => p.id === b)!.weight - PARTS.find((p) => p.id === a)!.weight);
  // A cheap Basic ship first, for an early (junk) launch; upgrades come later.
  for (const slot of byWeight) if (!s.ship.parts[slot]) return partTarget(slot, 'basic');
  if (s.oil.oilDepot && !s.ship.arrived && countItem(s.inventory, 'fuel') < tripFuel(s, 'abandoned')) return 'fuel';
  if (!s.ship.systems.includes('navComputer') && level(s, 'crafting') >= 25) return systemTarget('navComputer');
  const best = bestTier(s);
  for (const slot of byWeight) if (TIER_ORDER.indexOf(s.ship.parts[slot]!.tier) < TIER_ORDER.indexOf(best)) return partTarget(slot, best);
  if (!s.ship.parts.miningRig) return partTarget('miningRig', best);
  return null;
}

export function shipGoal(s: GameState): ShipGoal | null {
  const t = nextShipTarget(s);
  if (!t) return null;
  // `units` is the total wanted: planSteps() counts what's already in the hold.
  // Enough fuel for several launches, so a check-in's queue isn't mostly idle.
  if (t === 'fuel') return { target: '', need: { item: 'fuel', units: tripFuel(s, 'abandoned') * FUEL_LAUNCHES_PER_PLAN }, needCredits: false };
  const a = parseAssembly(t)!;
  const short = Object.entries(a.recipe).find(([id, n]) => countItem(s.inventory, id) < n);
  // While building the first (Basic) ship, make enough of an input for every missing part at once.
  let units = short?.[1] ?? 0;
  if (short && a.kind === 'part' && a.tier === 'basic') {
    units = LAUNCH_PARTS.filter((p) => !s.ship.parts[p]).reduce((sum, p) => sum + (parseAssembly(partTarget(p, 'basic'))!.recipe[short[0]] ?? 0), 0);
  }
  return {
    target: t,
    need: short ? { item: short[0], units } : null,
    needCredits: s.credits < a.fee,
  };
}

/** Assemblies the player can afford together right now: the goal first, then other missing Basic parts. */
function readyAssemblies(s: GameState, first: string | undefined): string[] {
  const order = [first, ...LAUNCH_PARTS.filter((p) => !s.ship.parts[p]).map((p) => partTarget(p, 'basic'))].filter((t): t is string => !!t && t !== '');
  const used = new Map<string, number>();
  let credits = s.credits;
  const out: string[] = [];
  for (const t of [...new Set(order)]) {
    if (out.length >= s.queueSlots) break;
    if (assemblyBlockReason(s, t) !== null) continue;
    const a = parseAssembly(t)!;
    const fits = Object.entries(a.recipe).every(([id, n]) => countItem(s.inventory, id) - (used.get(id) ?? 0) >= n) && credits >= a.fee;
    if (!fits) continue;
    for (const [id, n] of Object.entries(a.recipe)) used.set(id, (used.get(id) ?? 0) + n);
    credits -= a.fee;
    out.push(t);
  }
  return out;
}
