import { getColony } from '../../data/world';
import { targetName } from '../../engine/actions';
import { outputName, projectQueue, type QueueProjection, type StepProjection } from '../../engine/projection';
import type { GameState } from '../../engine/state';
import { duration, esc, fmt } from '../format';
import { itemIcon } from '../icons';
import { ui } from '../uiState';
import { banner } from './common';

// Shift planner (decision D23): every queue slot with its own time limit,
// reorder and remove, and a forecast of what each step makes, when it ends
// and where it runs dry.

const MAX_SLOTS = 3;
const LIMITS: (number | null)[] = [null, 0.5, 1, 2, 4, 6, 8, 12, 24];
const VERB = { mine: 'Mine', refine: 'Refine', craft: 'Craft', sell: 'Sell at', assemble: 'Assemble' } as const;
const UNLOCKS = ['', 'Build the Shift Scheduler (Workshop → Ship assembly)', 'Build the Nav Computer (Workshop → Ship assembly)'];

let cache: { key: string; p: QueueProjection } | null = null;

/** Forecast, recomputed when the queue changes or once a minute. */
function forecast(s: GameState, now: number): QueueProjection {
  const key = JSON.stringify([s.queue.map((q) => [q.kind, q.target, q.colony, q.durationMs, Math.floor(q.elapsedMs / 60_000)]), Math.floor(now / 60_000), Object.keys(s.inventory).length]);
  if (cache?.key !== key) cache = { key, p: projectQueue(s) };
  return cache.p;
}

function clock(now: number, ms: number): string {
  const d = new Date(now + ms);
  const t = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  const days = Math.floor((new Date(d).setHours(0, 0, 0, 0) - new Date(now).setHours(0, 0, 0, 0)) / 86_400_000);
  return days === 0 ? t : days === 1 ? `tomorrow ${t}` : `in ${days} days, ${t}`;
}

function limitSelect(i: number, current: number | null, kind: string = 'mine'): string {
  const opts = LIMITS.map((h) => {
    const ms = h == null ? null : h * 3_600_000;
    const label = h == null ? (kind === 'mine' ? 'Until stopped' : 'Until done') : h < 1 ? '30 min' : `${h} h`;
    return `<option value="${h ?? ''}"${ms === current ? ' selected' : ''}>${label}</option>`;
  });
  if (current != null && !LIMITS.some((h) => h != null && h * 3_600_000 === current)) opts.push(`<option selected value="${current / 3_600_000}">${duration(current)}</option>`);
  return `<label class="qp-limit"><span>Time limit</span><select data-act="step-dur" data-i="${i}" aria-label="Time limit for step ${i + 1}">${opts.join('')}</select></label>`;
}

const KIND_CLASS = { mine: 'k-mine', refine: 'k-refine', craft: 'k-craft', sell: 'k-sell', assemble: 'k-craft' } as const;

/** The plan as blocks on a 24-hour bar, with hour ticks and a marker for when you'd go idle. */
function timeline(p: QueueProjection, now: number): string {
  const H = p.horizonMs;
  const blocks = p.steps
    .map((st) => {
      const left = (st.startMs / H) * 100;
      const width = (((st.endMs ?? H) - st.startMs) / H) * 100;
      if (width <= 0) return '';
      return `<span class="tl-block ${KIND_CLASS[st.step.kind]}${st.end === 'blocked' ? ' blocked' : ''}" style="left:${left}%;width:${Math.max(width, 0.8)}%" title="${esc(`${st.index + 1}. ${VERB[st.step.kind]} ${targetName(st.step)}`)}"><b>${st.index + 1}</b></span>`;
    })
    .join('');
  const ticks = [0, 6, 12, 18, 24].map((h) => `<span class="tl-tick" style="left:${(h / 24) * 100}%">${h === 0 ? 'Now' : clock(now, h * 3_600_000)}</span>`).join('');
  const idle = p.idleAtMs != null && p.idleAtMs < H ? `<span class="tl-idle" style="left:${(p.idleAtMs / H) * 100}%"></span>` : '';
  return `<div class="timeline" aria-hidden="true"><div class="tl-bar">${blocks}${idle}</div><div class="tl-ticks">${ticks}</div></div>`;
}

/** One line per step: what, how long, what it makes; warnings below. */
function stepRow(p: StepProjection, count: number, now: number): string {
  const st = p.step;
  const icon = st.kind === 'sell' || st.kind === 'assemble' ? '' : itemIcon(st.target);
  const when = p.endMs != null ? `${clock(now, p.startMs)}–${clock(now, p.endMs)}` : `from ${clock(now, p.startMs)}`;
  const out = p.output
    ? p.output.item === 'credits'
      ? `≈ +${fmt(p.output.count)} credits`
      : `≈ +${fmt(p.output.count)} ${esc(outputName(p.output.item))}`
    : st.kind === 'assemble'
      ? 'installs the part'
      : '';
  let warn = '';
  if (p.end === 'blocked') warn = `<p class="qp-warn bad">Won't run: ${esc(p.reason ?? 'blocked')}</p>`;
  else if (p.end === 'outOfInputs') warn = `<p class="qp-warn">Runs out of ${esc(p.shortInput ? outputName(p.shortInput) : 'materials')} at ${clock(now, p.endMs ?? 0)}</p>`;
  return `<li class="qrow${p.index === 0 ? ' run' : ''}${p.end === 'blocked' ? ' blocked' : ''}">
    <span class="qrow-n pix">${p.index + 1}</span>
    <span class="qrow-what">${icon}<b>${VERB[st.kind]} ${esc(targetName(st))}</b>${p.index === 0 ? '<span class="tag amber">Now</span>' : ''}</span>
    ${limitSelect(p.index, st.durationMs, st.kind)}
    <span class="qrow-out num">${when}${out ? ` · <b>${out}</b>` : ''}</span>
    <span class="qrow-btns">
      <button class="btn ghost sm" data-act="step-up" data-i="${p.index}" ${p.index === 0 ? 'disabled' : ''} aria-label="Move up">▲</button>
      <button class="btn ghost sm" data-act="step-down" data-i="${p.index}" ${p.index === count - 1 ? 'disabled' : ''} aria-label="Move down">▼</button>
      <button class="btn ghost sm" data-act="unqueue" data-i="${p.index}" aria-label="Remove">✕</button>
    </span>
    ${warn}
  </li>`;
}

export function queueScreen(s: GameState, now: number): string {
  const p = forecast(s, now);
  const rows = p.steps.map((st) => stepRow(st, s.queue.length, now));
  for (let i = s.queue.length; i < MAX_SLOTS; i++)
    rows.push(
      i < s.queueSlots
        ? `<li class="qrow empty"><span class="qrow-n pix">${i + 1}</span><span class="dim">Free slot: tap <b>+ Queue</b> on any action to add a step.</span></li>`
        : `<li class="qrow locked"><span class="qrow-n pix">${i + 1}</span><span class="dim">Locked: ${esc(UNLOCKS[i] ?? '')}</span></li>`,
    );
  const summary =
    s.queue.length === 0
      ? `<p class="qp-sum bad">Nothing is running. Start an action on a skill page.</p>`
      : p.idleAtMs != null
        ? `<p class="qp-sum${p.idleAtMs < 8 * 3_600_000 ? ' bad' : ''}">Busy until <b>${clock(now, p.idleAtMs)}</b>, then idle until you check in.</p>`
        : `<p class="qp-sum good">Busy for the next 24 hours or more.</p>`;
  return `${banner('Operations // Shift planner', 'Queue', s.queue.length === 0 ? ['Plan', 'Idle'] : p.idleAtMs != null ? ['Busy until', clock(now, p.idleAtMs)] : ['Busy for', '24 h+'])}
    ${summary}
    ${timeline(p, now)}
    <ol class="qrows">${rows.join('')}</ol>
    <p class="note">Steps run top to bottom while you're away (24 h at full speed, then 48 h at half). A mining step needs a time limit when steps come after it. Forecasts use average rolls.</p>
    ${s.queue.length ? '<button class="btn ghost sm" data-act="stopall">Clear the queue</button>' : ''}`;
}
