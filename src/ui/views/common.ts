import { FRESH_SPEED } from '../../engine/perks';
import { getItem } from '../../data/items';
import type { SkillId } from '../../data/types';
import { HOME_COLONY, SKILLS, getColony } from '../../data/world';
import { EXPORT_BASES, EXPORT_TRIP_MS, exportBlockReason, exportBoard, shipExportBlock } from '../../engine/exports';
import { actionTimeMs, level, momentum, skillOf, targetName } from '../../engine/actions';
import { averageQuality, countItem } from '../../engine/inventory';
import { qualityTier } from '../../engine/quality';
import { colonyFee, rankForRep, rankProgress, repForRank } from '../../engine/reputation';
import { RANK_LADDER, nextUnlockRank } from '../../engine/ranks';
import type { ActionKind, GameState, QueueStep } from '../../engine/state';
import { levelProgress } from '../../engine/xp';
import { duration, esc, fmt, pct } from '../format';
import { itemIcon as icon } from '../icons';
import { store } from '../store';
import type { Goal } from '../goals';
import { ui, type Route } from '../uiState';
import { GATED, isNew, isUnlocked } from '../unlocks';

// Pieces shared by every screen: header, sidebar, right column, cards.

export const ROUTE_NAMES: Record<Route, string> = {
  map: 'Asteroid map',
  mining: 'Mining quarter',
  refining: 'Refinery',
  crafting: 'Workshop',
  stall: 'Trade ring',
  city: 'City Center',
  inventory: 'Inventory',
  hangar: 'Hangar',
  settings: 'Settings',
  queue: 'Shift queue',
  records: 'Records',
};

const SKILL_ROUTE: Record<SkillId, Route> = { mining: 'mining', refining: 'refining', crafting: 'crafting', trading: 'stall' };

export function header(s: GameState): string {
  const rep = s.rep[HOME_COLONY];
  const r = rankForRep(rep);
  return `<header class="hud">
    <div class="hud-top">
      <div class="brand"><span class="logo" aria-hidden="true"></span>DEEPCORE</div>
      <div class="where"><b>${ROUTE_NAMES[ui.route]}</b></div>
      <div class="badge">Fee ${pct(colonyFee(HOME_COLONY, rep))} · Rank ${r}</div>
      ${ui.route === 'map' ? '<button class="btn ghost" data-act="back-to-work">Close map</button>' : '<button class="btn amber" data-act="route" data-to="map">Map</button>'}
      <button class="btn ghost gear" data-act="route" data-to="settings" aria-label="Settings">☰</button>
      <div class="credits"><small>Credits</small><b class="num" data-live="credits">${fmt(s.credits)} CR</b></div>
    </div>
    ${actionBar(s)}
  </header>`;
}

/** The action bar (header, under DEEPCORE): what's running, what's queued, and the queue and log drop-downs. */
export function actionBar(s: GameState): string {
  const cur = s.queue[0];
  const now = cur
    ? `<div class="ab-now"><small class="kicker">Working on</small><b>${esc(stepLabel(cur))}</b>
        <span class="seg" data-live="progress"><i style="width:${Math.min(100, (s.progressMs / actionTimeMs(s, cur)) * 100).toFixed(1)}%"></i></span>
        <span class="dim">${SKILLS.find((k) => k.id === skillOf(cur.kind))!.name} ${level(s, skillOf(cur.kind))} · momentum +${Math.round((momentum(s) - 1) * 100)}% · made ${fmt(cur.done)}${
          cur.durationMs != null ? ` · <span data-live="timeleft">${duration(cur.durationMs - cur.elapsedMs)}</span> left` : ' · until stopped'
        }</span></div>`
    : `<div class="ab-now idle"><small class="kicker">Working on</small><b>Nothing: you're idle</b><span class="dim">Tap a skill in the menu and pick an action.</span></div>`;
  const next = s.queue.slice(1);
  const nextTxt = next.length
    ? `<small class="kicker">Next</small>${next.map((st) => `<span class="chip">${esc(stepLabel(st))}${st.durationMs != null ? ` · ${duration(st.durationMs)}` : ''}</span>`).join('')}`
    : `<small class="kicker">Next</small><span class="dim">${s.queueSlots > 1 ? 'Nothing queued' : 'One slot: the Shift Scheduler adds a queue'}</span>`;
  const btn = (id: 'log', label: string) =>
    `<button class="btn ghost sm${ui.panel === id ? ' on' : ''}" data-act="panel" data-panel="${id}" aria-expanded="${ui.panel === id}">${label} ${ui.panel === id ? '▴' : '▾'}</button>`;
  return `<div class="abar${cur ? '' : ' is-idle'}">
      ${now}
      <div class="ab-next">${nextTxt}${s.buffs.fresh > 0 ? `<span class="chip fresh" title="Back after 4 h or more: every action runs faster">Fresh shift ×${FRESH_SPEED} · <span data-live="fresh">${duration(s.buffs.fresh)}</span></span>` : ''}</div>
      <div class="ab-btns"><button class="btn ghost sm${ui.route === 'queue' ? ' on' : ''}" data-act="route" data-to="queue">Queue ${s.queue.length}/${s.queueSlots}</button>${btn('log', 'Log')}${cur ? '<button class="btn ghost sm" data-act="stopall">Stop</button>' : ''}</div>
      ${exportLine(s)}
    </div>
    ${ui.panel === 'log' ? `<div class="ab-drop">${logPanel()}</div>` : ''}`;
}

/** The second line of the action bar: the export run, which flies alongside the queue (D28). */
function exportLine(s: GameState): string {
  const run = s.exports.run;
  if (run) {
    const total = EXPORT_TRIP_MS[run.base] ?? 1;
    return `<button class="ab-ex" data-act="route" data-to="hangar"><small class="kicker">Export</small><b>${fmt(run.amount)} ${esc(getItem(run.item).name)} → ${esc(getColony(run.base).name)}</b>
      <span class="seg"><i style="width:${Math.min(100, ((total - run.remainingMs) / total) * 100).toFixed(1)}%"></i></span><span class="dim">${duration(run.remainingMs)} left · +${fmt(run.credits)} CR</span></button>`;
  }
  if (shipExportBlock(s)) return '';
  const now = Date.now();
  const ready = EXPORT_BASES.reduce((n, b) => n + exportBoard(s, b, now).offers.filter((_, i) => exportBlockReason(s, b, i, now) === null).length, 0);
  return `<button class="ab-ex idle" data-act="route" data-to="hangar"><small class="kicker">Export</small><b>Ship in the bay</b><span class="dim">${ready ? `${ready} order${ready > 1 ? 's' : ''} ready to send` : 'No order you can fill yet'} · Hangar</span></button>`;
}

export function sidebar(s: GameState): string {
  const seen = store.settings.seenUnlocks;
  const badge = (r: Route) => (isNew(s, r, seen) ? ' <em class="new-tag">New</em>' : '');
  const skills = SKILLS.filter(({ id }) => isUnlocked(s, SKILL_ROUTE[id])).map(({ id, name }) => {
    const on = ui.route === SKILL_ROUTE[id];
    const working = s.queue[0] && skillOf(s.queue[0].kind) === id;
    return `<button class="side-skill${on ? ' on' : ''}" data-act="route" data-to="${SKILL_ROUTE[id]}">
      <span>${name}${badge(SKILL_ROUTE[id])}${working ? ' <i class="live-dot" aria-label="working"></i>' : ''}</span><b class="num">${level(s, id)}/99</b>
      <span class="thin"><i style="width:${(levelProgress(s.xp[id]) * 100).toFixed(1)}%"></i></span>
    </button>`;
  }).join('');
  const links = ([
    ['city', 'City Center'],
    ['stall', 'Trade ring'],
    ['inventory', 'Inventory'],
    ['hangar', 'Hangar'],
    ['records', 'Records'],
  ] as [Route, string][]).filter(([r]) => isUnlocked(s, r));
  const more = GATED.some((r) => !isUnlocked(s, r)) ? '<p class="side-more">More opens as the oil depot mission goes on.</p>' : '';
  return `<nav class="side" aria-label="Game sections">
    <div class="label">Skills</div>${skills}
    <div class="label">Colony</div>
    ${links.map(([r, n]) => `<button class="side-link${ui.route === r ? ' on' : ''}${r === 'stall' ? ' dup' : ''}" data-act="route" data-to="${r}">${n}${badge(r)}</button>`).join('')}
    ${more}
  </nav>`;
}

/** Banner at the top of each screen (mood board "scene header"), optionally over a pixel scene. */
export function banner(kicker: string, title: string, right?: [string, string], scene?: string): string {
  return `<section class="banner${scene ? ' has-scene' : ''}">${scene ? `<div class="banner-scene">${scene}</div>` : ''}<div class="banner-l"><small>${esc(kicker)}</small><h1>${esc(title)}</h1></div>${
    right ? `<div class="banner-r"><small>${esc(right[0])}</small><b class="num">${esc(right[1])}</b></div>` : ''
  }</section>`;
}

export function qualityLabel(stacks: Record<number, number> | undefined): string {
  if (!stacks || Object.keys(stacks).length === 0) return '';
  const avg = averageQuality(stacks);
  return `q${Math.round(avg)} ${qualityTier(avg).name}`;
}

export function have(s: GameState, id: string): string {
  return `${fmt(countItem(s.inventory, id))}`;
}

const VERB: Record<ActionKind, string> = { mine: 'Mining', refine: 'Refining', craft: 'Crafting', sell: 'Selling at', assemble: 'Assembling' };

function stepLabel(step: Pick<QueueStep, 'kind' | 'target' | 'colony'>): string {
  return `${VERB[step.kind]} ${targetName(step)}`;
}

export function standingPanel(s: GameState): string {
  const rep = s.rep[HOME_COLONY];
  const r = rankForRep(rep);
  const p = rankProgress(rep);
  const cells = Array.from({ length: 12 }, (_, i) => `<i${i < Math.round(p * 12) ? ' class="on"' : ''}></i>`).join('');
  const fee = colonyFee(HOME_COLONY, rep);
  const next = nextUnlockRank(r);
  return `<section class="panel">
    <div class="panel-h"><span>Colony standing</span></div>
    <div class="stand here">
      <div class="stand-h"><span>Deepcore Colony</span><b class="num">Rank ${r}${r < 10 ? ` · ${Math.floor(p * 100)}%` : ' · max'}</b></div>
      <div class="cells">${cells}</div>
      <small>The colony keeps ${pct(fee)} of the ore you mine; you keep ${pct(1 - fee)}.${r < 10 ? ` Next rank: ${fmt(Math.max(0, repForRank(r + 1) - rep))} more standing → fee ${pct(colonyFee(HOME_COLONY, repForRank(r + 1)))}.` : ''}</small>
      ${next ? `<small class="stand-next">Rank ${next.rank} unlocks: <b>${esc(next.unlocks.join(' · '))}</b></small>` : ''}
    </div>
  </section>`;
}

/** Every rank, what it costs and what it gives (playtest 2026-12-19: make ranks mean something). */
export function rankLadder(s: GameState): string {
  const r = rankForRep(s.rep[HOME_COLONY]);
  const rows = RANK_LADDER.map((p) => {
    const cls = p.rank === r ? ' class="cur"' : p.rank < r ? ' class="past"' : '';
    const perks = p.unlocks.length ? `<b>${esc(p.unlocks.join(' · '))}</b>` : '<span class="dim">Lower fee</span>';
    return `<tr${cls}><td class="pix">${p.rank}</td><td class="n">${fmt(p.rep)}</td><td class="n">${pct(p.fee)}</td><td>${p.rank === 0 ? '<span class="dim">Where everyone starts</span>' : perks}</td></tr>`;
  }).join('');
  return `<details class="ladder"${r < 4 ? ' open' : ''}><summary>What ranks give you</summary>
    <p class="note">Earn standing by delivering missions and task-board contracts, presenting goods, and selling at your stall. Each rank lowers the colony's cut of your ore.</p>
    <div class="scroll"><table><thead><tr><th>Rank</th><th>Standing</th><th>Fee</th><th>Unlocks</th></tr></thead><tbody>${rows}</tbody></table></div></details>`;
}

export function logPanel(): string {
  const rows = store.log
    .slice(0, 12)
    .map((e) => {
      const t = new Date(e.at);
      const hh = `${String(t.getHours()).padStart(2, '0')}:${String(t.getMinutes()).padStart(2, '0')}`;
      return `<li class="${e.tone}">[${hh}] ${esc(e.text)}</li>`;
    })
    .join('');
  return `<section class="panel log"><div class="panel-h"><span>Ops log</span></div><ul>${rows || '<li>Nothing yet.</li>'}</ul></section>`;
}

/** An item card's icon + name block. */
export function itemHead(id: string, sub: string): string {
  return `<div class="ihead">${iconBox(id)}<div><h3>${esc(getItem(id).name)}</h3><p class="num">${sub}</p></div></div>`;
}

export function iconBox(id: string): string {
  return `<span class="icbox">${icon(id)}</span>`;
}


/** Start and (when slots allow) queue buttons for an action. */
export function actionButtons(s: GameState, kind: ActionKind, target: string, blocked: string | null): string {
  const running = s.queue[0]?.kind === kind && s.queue[0]?.target === target && s.queue[0]?.colony === s.colony;
  if (blocked) return `<button class="btn locked" disabled title="${esc(blocked)}">${esc(blocked.startsWith('Out of materials') ? 'Need materials' : blocked)}</button>`;
  // "+ Queue" asks how long, right here (D26): mining needs a limit unless it's the last step.
  if (ui.queuePick === `${kind}:${target}`) {
    const ends = kind === 'mine' ? 'Until stopped' : 'Until done';
    const chips = [[0, ends], [1, '1 h'], [2, '2 h'], [4, '4 h'], [8, '8 h']] as const;
    return `<div class="qchips"><small class="dim">Queue for how long?</small>${chips
      .map(([h, label]) => `<button class="btn ${h === 0 ? 'ghost' : 'amber'} sm" data-act="enqueue" data-kind="${kind}" data-target="${target}" data-hours="${h}">${label}</button>`)
      .join('')}<button class="btn ghost sm" data-act="queue-cancel" aria-label="Cancel">✕</button></div>`;
  }
  const start = running
    ? `<button class="btn ghost" data-act="stopall">Stop</button>`
    : `<button class="btn amber" data-act="start" data-kind="${kind}" data-target="${target}">Start</button>`;
  const queue =
    s.queueSlots > 1 && s.queue.length < s.queueSlots
      ? `<button class="btn ghost" data-act="queue-pick" data-kind="${kind}" data-target="${target}">+ Queue</button>`
      : '';
  return `<div class="acts">${start}${queue}</div>`;
}

/** First-run guidance: the next goal, with a button that goes there. */
export function coachCard(g: Goal): string {
  return `<section class="coach"><div><small class="kicker amber-k">Next goal</small><b>${esc(g.title)}</b><p class="dim">${esc(g.detail)}</p>${
    g.progress != null ? `<span class="thin"><i style="width:${(g.progress * 100).toFixed(0)}%"></i></span>` : ''
  }</div><div class="coach-btns"><button class="btn amber sm" data-act="goal">${esc(g.go)}</button><button class="btn ghost sm" data-act="hide-tips">Hide tips</button></div></section>`;
}
