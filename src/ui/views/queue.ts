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

function limitSelect(i: number, current: number | null): string {
  const opts = LIMITS.map((h) => {
    const ms = h == null ? null : h * 3_600_000;
    const label = h == null ? 'Until stopped' : h < 1 ? '30 min' : `${h} h`;
    return `<option value="${h ?? ''}"${ms === current ? ' selected' : ''}>${label}</option>`;
  });
  if (current != null && !LIMITS.some((h) => h != null && h * 3_600_000 === current)) opts.push(`<option selected value="${current / 3_600_000}">${duration(current)}</option>`);
  return `<label class="qp-limit"><span>Time limit</span><select data-act="step-dur" data-i="${i}" aria-label="Time limit for step ${i + 1}">${opts.join('')}</select></label>`;
}

function stepCard(s: GameState, p: StepProjection, count: number, now: number): string {
  const st = p.step;
  const running = p.index === 0;
  const icon = st.kind === 'sell' || st.kind === 'assemble' ? '' : itemIcon(st.target);
  const when =
    p.endMs != null
      ? `${clock(now, p.startMs)} → ${clock(now, p.endMs)} <span class="dim">(${duration(p.endMs - p.startMs)})</span>`
      : `${clock(now, p.startMs)} → ${st.durationMs == null ? 'until you stop it' : 'past the forecast'}`;
  const out = p.output
    ? p.output.item === 'credits'
      ? `≈ <b>+${fmt(p.output.count)} credits</b>`
      : `≈ <b>+${fmt(p.output.count)} ${esc(outputName(p.output.item))}</b>${p.output.quality ? ` · q~${p.output.quality}` : ''}`
    : st.kind === 'assemble'
      ? 'Installs the part when it finishes'
      : '';
  const used = Object.entries(p.used).length ? `uses ${Object.entries(p.used).map(([id, n]) => `${fmt(n)} ${esc(outputName(id))}`).join(', ')}` : '';
  let warn = '';
  if (p.end === 'blocked') warn = `<p class="qp-warn bad">Won't run: ${esc(p.reason ?? 'blocked')}. The queue skips to the next step.</p>`;
  else if (p.end === 'outOfInputs' && p.shortInput) warn = `<p class="qp-warn">Runs out of ${esc(outputName(p.shortInput))} at ${clock(now, p.endMs ?? 0)}${st.durationMs != null && p.endMs != null && p.endMs - p.startMs < st.durationMs ? `, before its ${duration(st.durationMs)} limit` : ''}.</p>`;
  else if (p.end === 'outOfInputs') warn = `<p class="qp-warn">Stops at ${clock(now, p.endMs ?? 0)}: ${esc(p.reason ?? 'out of materials')}.</p>`;
  return `<li class="qp-step${running ? ' run' : ''}${p.end === 'blocked' ? ' blocked' : ''}">
    <div class="qp-num pix">${String(p.index + 1).padStart(2, '0')}</div>
    <div class="qp-main">
      <div class="qp-h"><span class="qp-name">${icon}<b>${VERB[st.kind]} ${esc(targetName(st))}</b><small class="dim">${esc(getColony(st.colony).shortName === 'Authority' ? 'Deepcore Colony' : getColony(st.colony).shortName)}</small></span>
        <span class="tag ${running ? 'amber' : 'grey'}">${running ? 'Running' : 'Queued'}</span></div>
      <p class="num qp-when">${when}</p>
      ${out || used ? `<p class="qp-out">${[out, used].filter(Boolean).join(' · ')}</p>` : ''}
      ${warn}
    </div>
    <div class="qp-ctl">
      ${limitSelect(p.index, st.durationMs)}
      <div class="qp-btns">
        <button class="btn ghost sm" data-act="step-up" data-i="${p.index}" ${p.index === 0 ? 'disabled' : ''} aria-label="Move step ${p.index + 1} up">▲</button>
        <button class="btn ghost sm" data-act="step-down" data-i="${p.index}" ${p.index === count - 1 ? 'disabled' : ''} aria-label="Move step ${p.index + 1} down">▼</button>
        <button class="btn ghost sm" data-act="unqueue" data-i="${p.index}" aria-label="Remove step ${p.index + 1}">✕</button>
      </div>
    </div>
  </li>`;
}

export function queueScreen(s: GameState, now: number): string {
  const p = forecast(s, now);
  const rows: string[] = [];
  for (let i = 0; i < MAX_SLOTS; i++) {
    const proj = p.steps[i];
    if (proj) rows.push(stepCard(s, proj, s.queue.length, now));
    else if (i < s.queueSlots)
      rows.push(`<li class="qp-step empty"><div class="qp-num pix">${String(i + 1).padStart(2, '0')}</div><div class="qp-main"><b>Empty slot</b>
        <p class="dim">Add a step with <b>+ Queue</b> on a skill screen${s.queueSlots > 1 ? '' : ', or start one with Start'}.</p>
        <div class="acts"><button class="btn ghost sm" data-act="route" data-to="mining">Mining</button><button class="btn ghost sm" data-act="route" data-to="refining">Refining</button><button class="btn ghost sm" data-act="route" data-to="crafting">Crafting</button><button class="btn ghost sm" data-act="route" data-to="stall">Trade ring</button></div></div></li>`);
    else rows.push(`<li class="qp-step locked"><div class="qp-num pix">${String(i + 1).padStart(2, '0')}</div><div class="qp-main"><b>Locked slot</b><p class="dim">${esc(UNLOCKS[i] ?? '')}</p></div></li>`);
  }
  const idle =
    s.queue.length === 0
      ? `<p class="qp-sum bad">Nothing is running. Every hour idle is an hour of production lost.</p>`
      : p.idleAtMs != null
        ? `<p class="qp-sum${p.idleAtMs < 8 * 3_600_000 ? ' bad' : ''}">This plan finishes at <b>${clock(now, p.idleAtMs)}</b> (in ${duration(p.idleAtMs)}). After that you're idle until you check in.</p>`
        : `<p class="qp-sum good">This plan keeps you busy past the next 24 hours.</p>`;
  const right: [string, string] = s.queue.length === 0 ? ['Plan', 'Idle'] : p.idleAtMs != null ? ['Busy until', clock(now, p.idleAtMs)] : ['Busy for', '24 h+'];
  return `${banner('Operations // Shift planner', 'Shift queue', right)}
    <p class="note">Your queue runs while you're away: the first 24 hours count fully, the next 48 at half speed. Steps run top to bottom. A mining step needs a time limit when steps come after it, since mining never runs out. The forecast uses average rolls; random events and gem finds can change it.</p>
    ${idle}
    <ol class="qp">${rows.join('')}</ol>
    <div class="qp-foot"><label>Time limit for steps you add
      <select data-act="qhours">${[0, 1, 2, 4, 6, 8, 12].map((h) => `<option value="${h}"${ui.queueHours === h ? ' selected' : ''}>${h === 0 ? 'Until stopped' : `${h} h`}</option>`).join('')}</select></label>
      ${s.queue.length ? '<button class="btn ghost sm" data-act="stopall">Stop all</button>' : ''}</div>`;
}
