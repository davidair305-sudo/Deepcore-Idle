import { CRAFTABLES, getItem } from '../../data/items';
import type { Bar, Ore, SkillId } from '../../data/types';
import { COLONIES, SKILLS, getColony } from '../../data/world';
import { MINE_TIME_MS, actionTimeMs, blockReason, keptOrePerAction, level, momentum, skillOf, targetName } from '../../engine/actions';
import { averageQuality, countItem } from '../../engine/inventory';
import { qualityTier } from '../../engine/quality';
import { colonyFee, rankForRep, rankProgress } from '../../engine/reputation';
import type { ActionKind, GameState, QueueStep } from '../../engine/state';
import { levelProgress } from '../../engine/xp';
import { duration, esc, fmt, pct } from '../format';
import { itemIcon as icon } from '../icons';
import { store } from '../store';
import type { Goal } from '../goals';
import { ui, type Route } from '../uiState';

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
};

const SKILL_ROUTE: Record<SkillId, Route> = { mining: 'mining', refining: 'refining', crafting: 'crafting', trading: 'stall' };

export function header(s: GameState): string {
  const c = getColony(s.colony);
  const r = rankForRep(s.rep[s.colony]);
  return `<header class="hud">
    <div class="hud-top">
      <div class="brand"><span class="logo" aria-hidden="true"></span>DEEPCORE</div>
      <div class="where"><small>You are here</small><b>${esc(c.shortName === 'Authority' ? 'Deepcore Colony' : c.name)} <i>›</i> ${ROUTE_NAMES[ui.route]}</b></div>
      <div class="badge">Fee ${pct(colonyFee(s.colony, s.rep[s.colony]))} · Rank ${r}</div>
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
    : `<div class="ab-now idle"><small class="kicker">Working on</small><b>Nothing: you're idle</b><span class="dim">Tap a skill in the menu to pick an action.</span></div>`;
  const next = s.queue.slice(1);
  const nextTxt = next.length
    ? `<small class="kicker">Next</small>${next.map((st) => `<span class="chip">${esc(stepLabel(st))}${st.durationMs != null ? ` · ${duration(st.durationMs)}` : ''}</span>`).join('')}`
    : `<small class="kicker">Next</small><span class="dim">${s.queueSlots > 1 ? 'Nothing queued' : 'One slot: the Shift Scheduler adds a queue'}</span>`;
  const btn = (id: 'log', label: string) =>
    `<button class="btn ghost sm${ui.panel === id ? ' on' : ''}" data-act="panel" data-panel="${id}" aria-expanded="${ui.panel === id}">${label} ${ui.panel === id ? '▴' : '▾'}</button>`;
  return `<div class="abar${cur ? '' : ' is-idle'}">
      ${now}
      <div class="ab-next">${nextTxt}</div>
      <div class="ab-btns"><button class="btn ghost sm${ui.route === 'queue' ? ' on' : ''}" data-act="route" data-to="queue">Queue ${s.queue.length}/${s.queueSlots}</button>${btn('log', 'Log')}${cur ? '<button class="btn ghost sm" data-act="stopall">Stop</button>' : ''}</div>
    </div>
    ${ui.panel === 'log' ? `<div class="ab-drop">${logPanel()}</div>` : ''}`;
}

export function sidebar(s: GameState): string {
  const skills = SKILLS.map(({ id, name }) => {
    const on = ui.route === SKILL_ROUTE[id];
    const working = s.queue[0] && skillOf(s.queue[0].kind) === id;
    return `<button class="side-skill${on || ui.picker === id ? ' on' : ''}" data-act="picker" data-skill="${id}" aria-expanded="${ui.picker === id}">
      <span>${name}${working ? ' <i class="live-dot" aria-label="working"></i>' : ''}</span><b class="num">${level(s, id)}/99</b>
      <span class="thin"><i style="width:${(levelProgress(s.xp[id]) * 100).toFixed(1)}%"></i></span>
    </button>`;
  }).join('');
  const links: [Route, string][] = [
    ['city', 'City Center'],
    ['stall', 'Trade ring'],
    ['inventory', 'Inventory'],
    ['hangar', 'Hangar'],
  ];
  return `<nav class="side" aria-label="Game sections">
    <div class="label">Skills</div>${skills}
    <div class="label">Colony</div>
    ${links.map(([r, n]) => `<button class="side-link${ui.route === r ? ' on' : ''}${r === 'stall' ? ' dup' : ''}" data-act="route" data-to="${r}">${n}</button>`).join('')}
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
  return `${VERB[step.kind]} ${targetName(step)} · ${getColony(step.colony).shortName}`;
}

/** The running action plus the rest of the queue. */
export function queuePanel(s: GameState): string {
  const head = s.queue.length ? '' : `<div class="now idle">Nothing queued. Start an action on a skill screen.</div>`;
  const rows = s.queue
    .map(
      (st, i) => `<li${i === 0 ? ' class="run"' : ''}><span>${i + 1}. ${esc(stepLabel(st))}${
        st.durationMs != null ? ` · ${duration(st.durationMs)}` : ''
      }</span><button class="x" data-act="unqueue" data-i="${i}" aria-label="Remove step ${i + 1}">✕</button></li>`,
    )
    .join('');
  const hours = [0, 1, 2, 4, 6, 8, 12];
  return `<section class="panel queue">
    <div class="panel-h"><span>Shift queue</span><span class="num">${s.queue.length}/${s.queueSlots} slots</span></div>
    ${head}
    ${s.queue.length ? `<ol class="qlist">${rows}</ol>` : ''}
    <div class="qctl">
      <label>Time limit for steps you add
        <select data-act="qhours">${hours
          .map((h) => `<option value="${h}"${ui.queueHours === h ? ' selected' : ''}>${h === 0 ? 'Until stopped' : `${h} h`}</option>`)
          .join('')}</select>
      </label>
      ${s.queue.length ? '<button class="btn ghost sm" data-act="stopall">Stop all</button>' : ''}
    </div>
    ${s.queueSlots < 2 ? '<p class="note">More queue slots come from your ship: the Shift Scheduler and the Nav Computer.</p>' : ''}
  </section>`;
}

export function standingPanel(s: GameState): string {
  return `<section class="panel">
    <div class="panel-h"><span>Colony standing</span></div>
    ${COLONIES.map((c) => {
      const rep = s.rep[c.id];
      const r = rankForRep(rep);
      const p = rankProgress(rep);
      const cells = Array.from({ length: 12 }, (_, i) => `<i${i < Math.round(p * 12) ? ' class="on"' : ''}></i>`).join('');
      return `<div class="stand${c.id === s.colony ? ' here' : ''}">
        <div class="stand-h"><span>${esc(c.shortName)}</span><b class="num">Rank ${r}${r < 10 ? ` · ${Math.floor(p * 100)}%` : ' · max'}</b></div>
        <div class="cells">${cells}</div>
        <small>Fee ${pct(colonyFee(c.id, rep))}${r < 10 ? ` → ${pct(colonyFee(c.id, 25_000 * (r + 1) ** 2))} at next rank` : ''}</small>
      </div>`;
    }).join('')}
  </section>`;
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

export function rightColumn(s: GameState): string {
  return `<aside class="rcol">${queuePanel(s)}${standingPanel(s)}${logPanel()}</aside>`;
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
  if (blocked) return `<button class="btn locked" disabled>${esc(blocked)}</button>`;
  const start = running
    ? `<button class="btn ghost" data-act="stopall">Stop</button>`
    : `<button class="btn amber" data-act="start" data-kind="${kind}" data-target="${target}">Start</button>`;
  const queue = s.queueSlots > 1 ? `<button class="btn ghost" data-act="enqueue" data-kind="${kind}" data-target="${target}">+ Queue</button>` : '';
  return `<div class="acts">${start}${queue}</div>`;
}

/** First-run guidance: the next goal, with a button that goes there. */
export function coachCard(g: Goal): string {
  return `<section class="coach"><div><small class="kicker amber-k">Next goal</small><b>${esc(g.title)}</b><p class="dim">${esc(g.detail)}</p>${
    g.progress != null ? `<span class="thin"><i style="width:${(g.progress * 100).toFixed(0)}%"></i></span>` : ''
  }</div><div class="coach-btns"><button class="btn amber sm" data-act="goal">${esc(g.go)}</button><button class="btn ghost sm" data-act="hide-tips">Hide tips</button></div></section>`;
}

// ---------- Action picker (tap a skill in the menu) ----------

const PAGE_NAME: Record<SkillId, string> = { mining: 'Mining quarter', refining: 'Refinery', crafting: 'Workshop', trading: 'Trade ring' };

function pickRow(s: GameState, kind: ActionKind, target: string, name: string, meta: string): string {
  const step = { kind, target, colony: s.colony, durationMs: null, pick: 'lowest' as const, elapsedMs: 0, done: 0 };
  const block = blockReason(s, step);
  const running = s.queue[0]?.kind === kind && s.queue[0].target === target && s.queue[0].colony === s.colony;
  const locked = !!block && !block.startsWith('Out of materials') && block !== 'Your stall is sold out';
  const btns = running
    ? '<button class="btn ghost sm" data-act="stopall">Stop</button>'
    : locked
      ? `<span class="pk-lock">${esc(block!)}</span>`
      : `<button class="btn amber sm" data-act="start" data-kind="${kind}" data-target="${target}" ${block ? 'disabled' : ''}>Start</button>${
          s.queueSlots > 1 ? `<button class="btn ghost sm" data-act="enqueue" data-kind="${kind}" data-target="${target}">+ Queue</button>` : ''
        }`;
  return `<li class="pk-row${running ? ' run' : ''}${locked ? ' lock' : ''}">${kind === 'sell' ? '' : icon(target)}
    <div><b>${esc(name)}</b><small>${running ? 'Running now' : block && !locked ? esc(block) : meta}</small></div>
    <div class="pk-btns">${btns}</div></li>`;
}

export function actionPicker(s: GameState): string {
  const skill = ui.picker;
  if (!skill) return '';
  const c = getColony(s.colony);
  const here = c.id === 'authority' ? 'Deepcore Colony' : c.name;
  let rows = '';
  if (skill === 'mining')
    rows = c.ores
      .map((id) => {
        const ore = getItem(id) as Ore;
        const kept = keptOrePerAction(s, s.colony, ore) * (3_600_000 / MINE_TIME_MS);
        return pickRow(s, 'mine', id, ore.name, `${ore.xp} XP · ${fmt(kept)}/h kept`);
      })
      .join('');
  else if (skill === 'refining')
    rows = c.bars
      .map((id) => {
        const bar = getItem(id) as Bar;
        const recipe = Object.entries(bar.recipe).map(([r, n]) => `${n} ${getItem(r).name} (${fmt(countItem(s.inventory, r))})`).join(' + ');
        return pickRow(s, 'refine', id, bar.name, recipe);
      })
      .join('');
  else if (skill === 'crafting')
    rows = CRAFTABLES.map((it) => {
      const recipe = Object.entries(it.recipe).map(([r, n]) => `${n} ${getItem(r).name} (${fmt(countItem(s.inventory, r))})`).join(' + ');
      return pickRow(s, 'craft', it.id, it.name, recipe);
    }).join('');
  else rows = pickRow(s, 'sell', 'stall', 'Run your stall', s.stall.length ? `${s.stall.length} ware${s.stall.length === 1 ? '' : 's'} listed` : 'List wares in the Trade ring first');
  return `<div class="picker" role="dialog" aria-label="${SKILLS.find((k) => k.id === skill)!.name} actions">
    <div class="pk-h"><div><small class="kicker">${SKILLS.find((k) => k.id === skill)!.name} · level ${level(s, skill)}</small><b>${esc(here)}</b>
      <span class="dim">You are here. <button class="linkbtn" data-act="picker-map">Move on the map</button> to work somewhere else.</span></div>
      <button class="x" data-act="picker-close" aria-label="Close">✕</button></div>
    <ul class="pk-list">${rows}</ul>
    <button class="sub-more" data-act="picker-page" data-to="${SKILL_ROUTE[skill]}">Open the ${PAGE_NAME[skill]}${skill === 'crafting' ? ' (ship assembly is there too)' : ''} →</button>
  </div>`;
}
