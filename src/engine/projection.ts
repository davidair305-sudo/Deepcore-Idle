import { getItem } from '../data/items';
import { parseAssembly } from '../data/ship';
import { blockReason, getBar, getCraftable, queueProblem } from './actions';
import { averageQuality, countItem } from './inventory';
import type { GameState, QueueStep } from './state';
import { advance } from './tick';

// Queue planner (decision D23): play the queue forward on a copy of the game
// to show what each step will make, when it ends and where it runs dry. The
// copy uses an "expected" roll (no random events, no gems, middling quality),
// so the numbers are a forecast, not a promise.

/** Rolls the middle of every range and never triggers random events or gems. */
const expectedRng = () => 0.5;
const SLICE_MS = 15_000;

export type StepEnd = 'timeLimit' | 'outOfInputs' | 'blocked' | 'stillRunning' | 'done';

export interface StepProjection {
  index: number;
  step: QueueStep;
  /** Ms from now. */
  startMs: number;
  /** Ms from now; null if it's still running at the end of the horizon. */
  endMs: number | null;
  end: StepEnd;
  /** Why it stopped (engine wording), for blocked or out-of-inputs steps. */
  reason: string | null;
  /** The input that ran out, if any. */
  shortInput: string | null;
  /** Item gained (or credits for the stall) and how much; average quality where it applies. */
  output: { item: string; count: number; quality: number | null } | null;
  /** Inputs used, by item id. */
  used: Record<string, number>;
}

export interface QueueProjection {
  steps: StepProjection[];
  /** Ms from now when the queue runs out; null if a step runs past the horizon. */
  idleAtMs: number | null;
  horizonMs: number;
}

function outputItem(step: QueueStep): string | null {
  if (step.kind === 'sell') return 'credits';
  if (step.kind === 'assemble') return null;
  return step.target;
}

function inputsOf(step: QueueStep): string[] {
  if (step.kind === 'refine') return Object.keys(getBar(step.target)?.recipe ?? {});
  if (step.kind === 'craft') return Object.keys(getCraftable(step.target)?.recipe ?? {});
  if (step.kind === 'assemble') return Object.keys(parseAssembly(step.target)?.recipe ?? {});
  if (step.kind === 'sell') return []; // wares vary
  return [];
}

const amountOf = (s: GameState, id: string): number => (id === 'credits' ? s.credits : countItem(s.inventory, id));

/** Forecast the current queue for up to `horizonMs` (default: the 24 h that count fully offline). */
export function projectQueue(s: GameState, horizonMs = 24 * 3_600_000): QueueProjection {
  const sim: GameState = structuredClone(s);
  const out: StepProjection[] = [];
  let t = 0;
  let index = 0;
  while (sim.queue.length > 0 && t < horizonMs) {
    const step = sim.queue[0]!;
    const startQueueLen = sim.queue.length;
    const outId = outputItem(step);
    const ins = inputsOf(step);
    const before = new Map<string, number>([...(outId ? [outId] : []), ...ins].map((id) => [id, amountOf(sim, id)]));
    const qBefore = outId && outId !== 'credits' ? { ...(sim.inventory[outId] ?? {}) } : null;
    const blockedAtStart = blockReason(sim, step);
    const startMs = t;
    let end: StepEnd = 'stillRunning';
    let reason: string | null = null;
    // Run in one-minute slices until this step leaves the queue.
    while (t < horizonMs && sim.queue.length === startQueueLen && sim.queue[0] === step) {
      const r = advance(sim, Math.min(SLICE_MS, horizonMs - t), expectedRng);
      t += Math.min(SLICE_MS, horizonMs - t);
      const stop = r.events.find((e) => e.type === 'stepStopped' && e.target === step.target);
      const done = r.events.find((e) => e.type === 'stepDone' && e.target === step.target);
      if (stop && stop.type === 'stepStopped') {
        reason = stop.reason;
        end = blockedAtStart ? 'blocked' : stop.reason.startsWith('Out of materials') || stop.reason === 'Your stall is sold out' ? 'outOfInputs' : 'blocked';
      } else if (done) end = step.kind === 'assemble' ? 'done' : 'timeLimit';
      if (stop || done) break;
    }
    const used: Record<string, number> = {};
    for (const id of ins) {
      const d = before.get(id)! - amountOf(sim, id);
      if (d > 0) used[id] = d;
    }
    let output: StepProjection['output'] = null;
    if (outId) {
      const gained = amountOf(sim, outId) - before.get(outId)!;
      let quality: number | null = null;
      if (qBefore && gained > 0) {
        const now = sim.inventory[outId] ?? {};
        const added: Record<number, number> = {};
        for (const [q, n] of Object.entries(now)) {
          const d = n - (qBefore[Number(q)] ?? 0);
          if (d > 0) added[Number(q)] = d;
        }
        quality = Math.round(averageQuality(added));
      }
      output = { item: outId, count: Math.max(0, Math.round(gained)), quality };
    }
    const shortInput = end === 'outOfInputs' ? (ins.find((id) => amountOf(sim, id) < (needPer(step)[id] ?? 1)) ?? null) : null;
    out.push({ index, step: s.queue[index]!, startMs, endMs: end === 'stillRunning' ? null : t, end, reason, shortInput, output, used });
    index++;
  }
  // Steps the forecast never reached (horizon hit first).
  for (; index < s.queue.length; index++) out.push({ index, step: s.queue[index]!, startMs: t, endMs: null, end: 'stillRunning', reason: null, shortInput: null, output: null, used: {} });
  const last = out[out.length - 1];
  return { steps: out, idleAtMs: out.length === 0 ? 0 : last && last.endMs != null && out.every((p) => p.endMs != null) ? last.endMs : null, horizonMs };
}

function needPer(step: QueueStep): Record<string, number> {
  if (step.kind === 'refine') return { ...(getBar(step.target)?.recipe ?? {}) };
  if (step.kind === 'craft') return { ...(getCraftable(step.target)?.recipe ?? {}) };
  if (step.kind === 'assemble') return { ...(parseAssembly(step.target)?.recipe ?? {}) };
  return {};
}

// ---------- Editing the queue ----------

/** Change one step's time limit (null = until stopped). Returns why not, or null on success. */
export function setStepDuration(s: GameState, index: number, durationMs: number | null): string | null {
  const step = s.queue[index];
  if (!step) return 'No such step';
  if (durationMs != null && !(durationMs > 0)) return 'Bad time limit';
  const next = s.queue.map((q, i) => (i === index ? { ...q, durationMs } : q));
  const problem = queueProblem(next);
  if (problem) return problem;
  s.queue = next;
  return null;
}

/** Move a step up (-1) or down (+1). Moving the running step restarts it from the beginning. */
export function moveStep(s: GameState, index: number, by: -1 | 1): string | null {
  const j = index + by;
  if (!s.queue[index] || j < 0 || j >= s.queue.length) return 'Can’t move that way';
  const next = [...s.queue];
  [next[index], next[j]] = [next[j]!, next[index]!];
  const problem = queueProblem(next);
  if (problem) return problem;
  if (index === 0 || j === 0) {
    s.progressMs = 0;
    s.momentumMs = 0;
  }
  s.queue = next;
  return null;
}

/** Display name for an output id. */
export const outputName = (id: string): string => (id === 'credits' ? 'credits' : getItem(id).name);
