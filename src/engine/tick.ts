import type { Ore, SkillId } from '../data/types';
import { ROUGH_GEM, gemChance } from '../data/items';
import {
  DEPLETION_MAX,
  DEPLETION_PER_MS,
  DEPLETION_RECOVERY_PER_MS,
  RICH_VEIN_YIELD,
  actionTimeMs,
  advanceQueue,
  blockReason,
  getBar,
  getCraftable,
  getOre,
  keptOrePerAction,
  level,
} from './actions';
import { addItem, averageQualityOf, removeRecipe } from './inventory';
import { rollBarQuality, rollCraftQuality, rollOreQuality } from './qualityRules';
import { rollRandomEvent, type RandomEvent } from './randomEvents';
import type { Rng } from './rng';
import { colonyFee } from './reputation';
import { TIERS, parseAssembly } from '../data/ship';
import { clampQuality } from './quality';
import { getItem } from '../data/items';
import { checkPrestige } from './ship';
import { advanceExport, type ExportDone } from './exports';
import { checkAchievements, noteMade } from './records';

/** Crafting XP for assembling: half the value of the parts used. */
export const ASSEMBLY_XP_SHARE = 0.5;
import { sellOne, tradingXpForSale } from './stall';
import { recordSale } from './contracts';
import { mineKey, type GameState, type QueueStep } from './state';

// The time loop. advance() moves the game forward by any amount of time,
// online or offline, one action at a time.

export type GameEvent =
  | { type: 'levelUp'; skill: SkillId; level: number }
  | { type: 'stepDone'; target: string; made: number }
  | { type: 'stepStopped'; target: string; reason: string }
  | { type: 'random'; event: RandomEvent }
  | { type: 'gem'; quality: number }
  | { type: 'assembled'; target: string; quality: number }
  | { type: 'prestige' }
  | { type: 'exported'; run: ExportDone }
  | { type: 'achievement'; id: string; name: string; credits: number };

export interface AdvanceResult {
  events: GameEvent[];
  actions: number;
  /** Ore mined per ore id: `gross` before the colony's fee, `kept` whole units banked. For the return screen. */
  mined: Record<string, { gross: number; kept: number }>;
  /** Credits earned at the stall. */
  sales: number;
}

/** Safety cap on actions processed in one call (72 h offline is well under it). */
export const MAX_ACTIONS_PER_ADVANCE = 500_000;

export function advance(s: GameState, ms: number, rng: Rng): AdvanceResult {
  const result: AdvanceResult = { events: [], actions: 0, mined: {}, sales: 0 };
  let left = Math.max(0, ms);
  while (left > 0) {
    const step = s.queue[0];
    if (!step) {
      passTime(s, left, null);
      break;
    }
    const blocked = blockReason(s, step);
    if (blocked) {
      result.events.push({ type: 'stepStopped', target: step.target, reason: blocked });
      advanceQueue(s);
      continue;
    }
    if (result.actions >= MAX_ACTIONS_PER_ADVANCE) {
      passTime(s, left, null);
      break;
    }
    const need = actionTimeMs(s, step) - s.progressMs;
    const timeLeft = step.durationMs == null ? Infinity : step.durationMs - step.elapsedMs;
    if (timeLeft < need && timeLeft <= left) {
      // The time limit runs out mid-action: that action is abandoned.
      passTime(s, timeLeft, step);
      left -= timeLeft;
      finishStep(s, step, result);
      continue;
    }
    if (left < need) {
      passTime(s, left, step);
      s.progressMs += left;
      break;
    }
    passTime(s, need, step);
    left -= need;
    s.progressMs = 0;
    result.actions++;
    completeAction(s, step, rng, result);
    // An assembly step builds one part, then the queue moves on.
    if (step.kind === 'assemble' || (step.durationMs != null && step.elapsedMs >= step.durationMs)) finishStep(s, step, result);
  }
  // The export run flies alongside the queue (no slot, D28).
  const run = advanceExport(s, Math.max(0, ms));
  if (run) result.events.push({ type: 'exported', run });
  if (checkPrestige(s)) result.events.push({ type: 'prestige' });
  for (const a of checkAchievements(s)) result.events.push({ type: 'achievement', id: a.id, name: a.name, credits: a.credits });
  return result;
}

function finishStep(s: GameState, step: QueueStep, result: AdvanceResult): void {
  result.events.push({ type: 'stepDone', target: step.target, made: step.done });
  advanceQueue(s);
}

/** Time passing: buffs run down, momentum builds, mines deplete or recover. */
function passTime(s: GameState, ms: number, step: QueueStep | null): void {
  s.buffs.richVein = Math.max(0, s.buffs.richVein - ms);
  s.buffs.slowed = Math.max(0, s.buffs.slowed - ms);
  s.buffs.fresh = Math.max(0, s.buffs.fresh - ms);
  if (step) {
    s.momentumMs += ms;
    step.elapsedMs += ms;
  }
  const active = step?.kind === 'mine' ? mineKey(step.colony, step.target) : null;
  for (const key of Object.keys(s.depletion)) {
    if (key === active) continue;
    const v = s.depletion[key]! - ms * DEPLETION_RECOVERY_PER_MS;
    if (v <= 0) delete s.depletion[key];
    else s.depletion[key] = v;
  }
  if (active) s.depletion[active] = Math.min(DEPLETION_MAX, (s.depletion[active] ?? 0) + ms * DEPLETION_PER_MS);
}

function gainXp(s: GameState, skill: SkillId, xp: number, result: AdvanceResult): void {
  const before = level(s, skill);
  s.xp[skill] += xp;
  const after = level(s, skill);
  if (after > before) result.events.push({ type: 'levelUp', skill, level: after });
}

function completeAction(s: GameState, step: QueueStep, rng: Rng, result: AdvanceResult): void {
  if (step.kind === 'mine') mine(s, step, getOre(step.target)!, rng, result);
  else if (step.kind === 'refine') refine(s, step, rng, result);
  else if (step.kind === 'craft') craft(s, step, rng, result);
  else if (step.kind === 'assemble') assemble(s, step, rng, result);
  else sell(s, step, result);

  const ev = rollRandomEvent(s, step, rng);
  if (ev) result.events.push({ type: 'random', event: ev });
}

function mine(s: GameState, step: QueueStep, ore: Ore, rng: Rng, result: AdvanceResult): void {
  const ml = level(s, 'mining');
  const kept = keptOrePerAction(s, step.colony, ore) * (s.buffs.richVein > 0 ? RICH_VEIN_YIELD : 1);
  const carry = (s.oreCarry[ore.id] ?? 0) + kept;
  const whole = Math.floor(carry);
  s.oreCarry[ore.id] = carry - whole;
  if (whole > 0) {
    const q = rollOreQuality(ore, ml, rng);
    addItem(s.inventory, ore.id, q, whole);
    noteMade(s, ore.id, q, whole);
    step.done += whole;
  }
  const m = (result.mined[ore.id] ??= { gross: 0, kept: 0 });
  m.gross += kept / (1 - colonyFee(step.colony, s.rep[step.colony]));
  m.kept += whole;
  // XP is per action and ignores the fee (GDD).
  gainXp(s, 'mining', ore.xp, result);
  if (rng() < gemChance(ore)) {
    const q = rollOreQuality(ore, ml, rng);
    addItem(s.inventory, ROUGH_GEM.id, q, 1);
    noteMade(s, ROUGH_GEM.id, q, 1);
    result.events.push({ type: 'gem', quality: q });
  }
}

function refine(s: GameState, step: QueueStep, rng: Rng, result: AdvanceResult): void {
  const bar = getBar(step.target)!;
  const taken = removeRecipe(s.inventory, bar.recipe, 1, step.pick)!;
  const q = rollBarQuality(averageQualityOf(Object.values(taken)), level(s, 'refining'), bar.refiningLevel, rng);
  addItem(s.inventory, bar.id, q, 1);
  noteMade(s, bar.id, q, 1);
  step.done++;
  gainXp(s, 'refining', bar.xp, result);
}

function sell(s: GameState, step: QueueStep, result: AdvanceResult): void {
  const sale = sellOne(s, step.colony)!;
  step.done++;
  result.sales += sale.credits;
  s.records.sold += sale.credits;
  recordSale(s, sale.credits);
  gainXp(s, 'trading', tradingXpForSale(sale.credits), result);
}

/** Build a ship part or system: pay the fee, use the inputs, roll quality, install it. */
function assemble(s: GameState, step: QueueStep, rng: Rng, result: AdvanceResult): void {
  const a = parseAssembly(step.target)!;
  const taken = removeRecipe(s.inventory, a.recipe, 1, step.pick)!;
  s.credits -= a.fee;
  const inputValue = Object.entries(a.recipe).reduce((sum, [id, n]) => sum + getItem(id).value * n, 0);
  step.done++;
  gainXp(s, 'crafting', inputValue * ASSEMBLY_XP_SHARE, result);
  if (a.kind === 'system') {
    s.ship.systems.push(a.id);
    s.queueSlots = 1 + s.ship.systems.length;
    result.events.push({ type: 'assembled', target: step.target, quality: 100 });
    return;
  }
  const rolled = rollCraftQuality(averageQualityOf(Object.values(taken)), level(s, 'crafting'), a.craftingLevel, rng).quality;
  const quality = clampQuality(rolled + TIERS[a.tier].qualityBonus);
  s.ship.parts[a.slot] = { tier: a.tier, quality };
  result.events.push({ type: 'assembled', target: step.target, quality });
}

function craft(s: GameState, step: QueueStep, rng: Rng, result: AdvanceResult): void {
  const item = getCraftable(step.target)!;
  const taken = removeRecipe(s.inventory, item.recipe, 1, step.pick)!;
  const { quality } = rollCraftQuality(averageQualityOf(Object.values(taken)), level(s, 'crafting'), item.craftingLevel, rng);
  addItem(s.inventory, item.id, quality, 1);
  noteMade(s, item.id, quality, 1);
  step.done++;
  gainXp(s, 'crafting', item.xp, result);
}
