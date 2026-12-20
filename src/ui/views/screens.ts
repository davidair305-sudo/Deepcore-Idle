import { FRESH_SPEED, MILESTONE_EVERY, MILESTONE_SPEED, perkSpeed, speedParts } from '../../engine/perks';
import type { SkillId } from '../../data/types';
import { ACHIEVEMENTS } from '../../engine/records';
import { getLivery } from '../../data/liveries';
import { UPGRADES, UPGRADE_LEVEL_STEP } from '../../data/upgrades';
import { upgradeBlockReason, upgradeLevel } from '../../engine/upgrades';
import { CRAFTABLES, getItem, isReachable } from '../../data/items';
import type { ColonyId } from '../../data/types';
import { COLONIES, HOME_COLONY, KITS, KIT_TRADER_RANK, OIL_CHAIN, SKILLS, getColony } from '../../data/world';
import { MINE_TIME_MS, actionTimeMs, blockReason, equippedKit, getBar, getOre, keptOrePerAction, level } from '../../engine/actions';
import { CONTRACT_COOLDOWN_MS, STARTER, boardFor, contractCooldownMs, currentOilStep, msToNextBoard, oilBlockReason, starterBlockReason } from '../../engine/contracts';
import { countItem, qualitiesOf } from '../../engine/inventory';
import { qualityTier } from '../../engine/quality';
import { colonyFee, rankForRep, rankProgress } from '../../engine/reputation';
import { MAX_WARES, currentWare, normalSpeedPrice, saleSpeed } from '../../engine/stall';
import type { ActionKind, GameState, QueueStep } from '../../engine/state';
import { marketValue, unitValue } from '../../engine/value';
import { esc, fmt, money, pct } from '../format';
import { drawItem, itemIcon } from '../icons';
import { P, Px, asteroidScene, cityCenterScene, craftingScene, hangarScene, miningScene, refiningScene, tradeRingScene } from '../pixel';
import { ui, type MapSite } from '../uiState';
import { actionButtons, banner, iconBox, itemHead, qualityLabel, rankLadder, standingPanel } from './common';
import { shipPartsList } from './hangar';

const fakeStep = (s: GameState, kind: ActionKind, target: string): QueueStep => ({
  kind,
  target,
  colony: s.colony,
  durationMs: null,
  pick: 'lowest',
  elapsedMs: 0,
  done: 0,
});

const perHour = (ms: number) => 3_600_000 / ms;
const running = (s: GameState, kind: ActionKind) => s.queue[0]?.kind === kind;
const colonyLabel = (id: ColonyId) => getColony(id).name;

function tabs<T extends string>(act: string, current: T, list: [T, string][]): string {
  return `<div class="tabs" role="tablist">${list
    .map(([id, name]) => `<button role="tab" aria-selected="${id === current}" class="tab${id === current ? ' on' : ''}" data-act="${act}" data-tab="${id}">${name}</button>`)
    .join('')}</div>`;
}

// ---------- Asteroid map (mood board "Asteroid map") ----------

interface Site {
  id: MapSite;
  name: string;
  /** Position on the map, percent. */
  x: number;
  y: number;
}

const SITES: Site[] = [
  { id: 'authority', name: 'Deepcore Base', x: 27, y: 52 },
  { id: 'union', name: "Miners' Union Base", x: 40, y: 30 },
  { id: 'corporate', name: 'Corporate Base', x: 62, y: 66 },
  { id: 'oil', name: 'Oil fields', x: 22, y: 77 },
  { id: 'abandoned', name: 'Abandoned colony', x: 92, y: 29 },
];

/** Map marker style: the main base, an export destination, a locked site, or off-asteroid. */
function siteState(s: GameState, id: MapSite): 'here' | 'open' | 'locked' | 'ship' {
  if (id === 'abandoned') return 'ship';
  if (id === 'oil') return s.oil.oilDepot ? 'open' : 'locked';
  return getColony(id).open ? 'here' : 'open';
}

function demandLine(id: ColonyId): string {
  const d = getColony(id).demand;
  const names: Record<string, string> = { ore: 'ore', bar: 'bars', part: 'ship parts', gem: 'gems', jewelry: 'jewelry' };
  return Object.entries(d)
    .filter(([, m]) => (m ?? 1) > 1)
    .map(([k, m]) => `${names[k] ?? k} (+${Math.round(((m ?? 1) - 1) * 100)}%)`)
    .join(', ');
}

function sitePanel(s: GameState, id: MapSite): string {
  const st = siteState(s, id);
  if (id === 'oil')
    return `<small class="kicker">Deepcore Colony</small><h2 class="site-h">Oil fields</h2><span class="tag ${st === 'open' ? 'cyan' : 'grey'}">${st === 'open' ? 'Open' : 'Locked'}</span>
      <p>The only oil on the asteroid. ${s.oil.oilDepot ? 'Your depot is pumping: mine <b>crude oil</b> on the Mining page, then refine it into ship fuel.' : 'It opens when you finish the <b>oil depot</b> mission at City Center.'}</p>`;
  if (id === 'abandoned')
    return `<small class="kicker">Off the asteroid</small><h2 class="site-h">Abandoned colony</h2>${s.ship.arrived ? '<span class="tag cyan">Visited</span>' : '<span class="tag grey">Needs a ship</span>'}
      <p>An empty claim on a small rock past the night side: no fees, no rules, no one to ask. You'll need a ship that can launch, and some luck, to get there.</p>
      <p class="dim">It's your first step into space. Other asteroids, with their own ores, open in Phase 2: the better your ship, the further it goes.</p>`;
  const c = getColony(id);
  const rep = s.rep[HOME_COLONY];
  if (!c.open)
    return `<small class="kicker">Export destination</small><h2 class="site-h">${esc(c.name)}</h2><span class="tag cyan">Exports</span>
      <p>Another base of Deepcore Colony, across the asteroid. It posts <b>export orders</b>: fly the goods over in your ship and get paid well above market, plus standing.</p>
      <p>Pays extra for: <b>${esc(demandLine(id) || 'nothing in particular')}</b>.</p>
      <p class="dim">Exports run alongside your queue and don't use a queue slot. Send them from the Hangar once your ship has a hull, engines and cockpit.</p>`;
  const r = rankForRep(rep);
  const cells = Array.from({ length: 16 }, (_, i) => `<i${i < Math.round(rankProgress(rep) * 16) ? ' class="on"' : ''}></i>`).join('');
  const can = [
    'Mining: every ore on the asteroid',
    'Refining: every bar',
    'Workshop: items and ship parts',
    `Trade ring: your stall${c.hasBroker ? ' and the broker' : ''}`,
    'City Center: missions, task board, presenting goods',
    'Hangar: build the ship, launch, send exports',
  ];
  return `<small class="kicker">Main base</small><h2 class="site-h">${esc(c.name)}</h2>
    <div class="duo"><div class="stat"><small>Colony fee</small><b class="num amber-t">${pct(colonyFee(HOME_COLONY, rep))}</b></div><div class="stat"><small>Your standing</small><b class="num cyan-t">Rank ${r}</b></div></div>
    <div class="cells big">${cells}</div>
    <h3 class="kicker amber-k">What happens here</h3>
    <ul class="can">${can.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>
    <p class="dim">${esc(c.note)}</p>`;
}

export function mapScreen(s: GameState): string {
  const sel = ui.mapSite ?? HOME_COLONY;
  const markers = SITES.map((site) => {
    const st = siteState(s, site.id);
    return `<button class="site ${st}${sel === site.id ? ' sel' : ''}" style="left:${site.x}%;top:${site.y}%" data-act="site" data-site="${site.id}">
      <i aria-hidden="true"></i><span>${esc(site.name)}</span></button>`;
  }).join('');
  return `<div class="mapwrap">
    <div class="mapcol">
      <div class="mapbox">${asteroidScene()}${markers}</div>
      <div class="legend"><span><i class="d here"></i>Main base</span><span><i class="d open"></i>Export / open</span><span><i class="d locked"></i>Locked</span><span><i class="d ship"></i>Needs a ship</span></div>
    </div>
    <aside class="sitepanel">${sitePanel(s, sel)}</aside>
  </div>`;
}

// ---------- Skill screens ----------

export function miningScreen(s: GameState): string {
  const c = getColony(s.colony);
  const cards = c.ores
    .map((id) => {
      const ore = getOre(id)!;
      const blocked = blockReason(s, fakeStep(s, 'mine', id));
      const kept = keptOrePerAction(s, s.colony, ore) * perHour(MINE_TIME_MS);
      const on = s.queue[0]?.kind === 'mine' && s.queue[0].target === id && s.queue[0].colony === s.colony;
      const dep = s.depletion[`${s.colony}:${id}`] ?? 0;
      return `<article class="card${on ? ' on' : ''}${blocked ? ' lock' : ''}">
        ${itemHead(id, `${ore.xp} XP · ${fmt(kept)}/h kept`)}
        <p class="dim">Value ${ore.value} cr · depletion ${pct(dep)} · banked ${fmt(countItem(s.inventory, id))}</p>
        ${actionButtons(s, 'mine', id, blocked)}
      </article>`;
    })
    .join('');
  const colours = c.ores.map((o) => ({ copper: P.copper, tin: P.plate, iron: P.rust, nickel: P.bone, cobalt: P.cyan, silicate: P.bone, ferrocite: P.red, titanium: P.plate, gravium: P.cyan, cryolite: P.cyan, palladium: P.molten, nullstone: P.gunmetal })[o] ?? P.copper);
  return `${banner(`${colonyLabel(s.colony)} // Deep shaft`, 'Mining', ['Colony fee', pct(colonyFee(s.colony, s.rep[s.colony]))], miningScene(colours, running(s, 'mine')))}
    ${speedLine(s, 'mining')}
    <p class="note">Kit: <b>${esc(equippedKit(s).name)}</b> ×${equippedKit(s).yieldMultiplier} · The colony takes its fee from your ore, never your XP. Higher Mining level means better ore quality.</p>
    <div class="cards">${cards}</div>`;
}

/** Where a skill's speed bonus comes from (D30), and the next milestone. */
function speedLine(s: GameState, skill: SkillId): string {
  const p = speedParts(s, skill);
  const bits = [
    p.rank ? `rank +${Math.round(p.rank * 100)}%` : '',
    p.upgrades ? `upgrades +${Math.round(p.upgrades * 100)}%` : '',
    p.milestones ? `milestones +${Math.round(p.milestones * 100)}%` : '',
    p.fresh ? `fresh shift ×${FRESH_SPEED}` : '',
  ].filter(Boolean);
  const lv = level(s, skill);
  const next = lv >= 99 ? '' : ` Next milestone: level ${(Math.floor(lv / MILESTONE_EVERY) + 1) * MILESTONE_EVERY} (+${Math.round(MILESTONE_SPEED * 100)}% speed).`;
  const total = Math.round((perkSpeed(s, skill) - 1) * 100);
  return `<p class="speedline">Speed bonus <b>+${total}%</b>${bits.length ? ` (${bits.join(' · ')})` : ''}.${next}</p>`;
}

function recipeLine(s: GameState, recipe: Readonly<Record<string, number>>): string {
  return Object.entries(recipe)
    .map(([id, n]) => {
      const ok = countItem(s.inventory, id) >= n;
      return `<span class="${ok ? '' : 'short'}">${n} ${esc(getItem(id).name)} (${fmt(countItem(s.inventory, id))})</span>`;
    })
    .join(' + ');
}

export function refiningScreen(s: GameState): string {
  const c = getColony(s.colony);
  const cards = c.bars
    .map((id) => {
      const bar = getBar(id)!;
      const blocked = level(s, 'refining') < bar.refiningLevel ? `Needs Refining ${bar.refiningLevel}` : null;
      const on = s.queue[0]?.kind === 'refine' && s.queue[0].target === id;
      const t = actionTimeMs(s, fakeStep(s, 'refine', id));
      return `<article class="card${on ? ' on' : ''}${blocked ? ' lock' : ''}">
        ${itemHead(id, `${bar.xp} XP · ${fmt(perHour(t))}/h`)}
        <p>${recipeLine(s, bar.recipe)}</p>
        <p class="dim">Value ${bar.value} cr · banked ${fmt(countItem(s.inventory, id))} ${qualityLabel(s.inventory[id])}</p>
        ${actionButtons(s, 'refine', id, blocked)}
        ${blocked ? '' : `<button class="btn ghost sm" data-act="npc" data-target="${id}">NPC refines all (keeps 40%)</button>`}
      </article>`;
    })
    .join('');
  return `${banner(`${colonyLabel(s.colony)} // Smelter`, 'Refining', undefined, refiningScene(running(s, 'refine')))}
    ${speedLine(s, 'refining')}
    <p class="note">Bars keep 70% of their ore's quality at the level requirement, rising to 100% with skill. The NPC refiner is instant but keeps 40% of the bars, pours worse bars and gives no XP.</p>
    <div class="cards">${cards}</div>`;
}

export function craftingScreen(s: GameState): string {
  const cl = level(s, 'crafting');
  const card = (id: string) => {
    const item = CRAFTABLES.find((x) => x.id === id)!;
    const blocked = cl < item.craftingLevel ? `Needs Crafting ${item.craftingLevel}` : null;
    const on = s.queue[0]?.kind === 'craft' && s.queue[0].target === id;
    return `<article class="card${on ? ' on' : ''}${blocked ? ' lock' : ''}">
      ${itemHead(id, `${item.xp} XP · value ${item.value}`)}
      <p>${recipeLine(s, item.recipe)}</p>
      ${countItem(s.inventory, id) ? `<p class="dim">You have ${fmt(countItem(s.inventory, id))} · ${qualityLabel(s.inventory[id])}</p>` : ''}
      ${actionButtons(s, 'craft', id, blocked)}
    </article>`;
  };
  /** Craftable now (ready-to-make first), then the next two to aim for; the rest fold away. */
  const group = (title: string, kind: 'part' | 'jewelry') => {
    const all = CRAFTABLES.filter((c) => c.kind === kind && isReachable(c.id));
    const ready = (c: (typeof all)[number]) => Object.entries(c.recipe).every(([r, n]) => countItem(s.inventory, r) >= n);
    const open = all.filter((c) => c.craftingLevel <= cl).sort((x, y) => Number(ready(y)) - Number(ready(x)));
    const locked = all.filter((c) => c.craftingLevel > cl);
    const shown = ui.showAllCraft ? locked : locked.slice(0, 2);
    const hidden = locked.length - shown.length;
    return `<h2>${title}</h2><div class="cards">${[...open, ...shown].map((c) => card(c.id)).join('')}</div>
      ${hidden > 0 ? `<button class="linkbtn morelink" data-act="craft-more">+${hidden} more unlock at Crafting ${locked[2]!.craftingLevel === locked[locked.length - 1]!.craftingLevel ? locked[2]!.craftingLevel : `${locked[2]!.craftingLevel}–${locked[locked.length - 1]!.craftingLevel}`}</button>` : ''}`;
  };
  const tab = ui.craftTab;
  const body =
    tab === 'parts'
      ? shipPartsList(s)
      : `<p class="note">Crafting turns bars and gems into ship components and jewelry. Higher Crafting means fewer botched crafts and better quality.</p>
         ${group('Ship components', 'part')}${group('Gems and jewelry', 'jewelry')}`;
  return `${banner('Workshop // Fabrication bay', 'Crafting', undefined, craftingScene(running(s, 'craft') || running(s, 'assemble')))}
    ${speedLine(s, 'crafting')}
    <div class="tabs" role="tablist"><button role="tab" class="tab${tab === 'items' ? ' on' : ''}" aria-selected="${tab === 'items'}" data-act="craft-tab" data-tab="items">Items</button>
      <button role="tab" class="tab${tab === 'parts' ? ' on' : ''}" aria-selected="${tab === 'parts'}" data-act="craft-tab" data-tab="parts">Ship parts${s.oil.hangar ? '' : ' · locked'}</button></div>
    ${body}`;
}

// ---------- Trade (clarity pass: one list of goods, a stall strip, sell now) ----------

function oilTokenStat(s: GameState): string {
  const step = currentOilStep(s);
  if (!step?.salesValue) return '';
  return `<div class="stat wide"><small>Oil depot mission · stall token</small><b class="num cyan-t">${fmt(s.oil.sales)} / ${fmt(step.salesValue)} CR sold</b><span class="thin"><i style="width:${Math.min(100, (s.oil.sales / step.salesValue) * 100)}%"></i></span></div>`;
}

/** One stall slot: the ware, its price slider and what that price means. */
function stallSlot(s: GameState, i: number): string {
  const w = s.stall[i];
  if (!w) return `<div class="slot empty"><span class="pix">${i + 1}</span><span class="dim">Empty slot</span><small class="dim">Use “Put on stall” below</small></div>`;
  const tl = level(s, 'trading');
  const n = countItem(s.inventory, w.item);
  const q = qualitiesOf(s.inventory, w.item, w.pick)[0] ?? 1;
  const each = marketValue(s.colony, w.item, q) * w.price;
  const speed = saleSpeed(w.price, tl);
  const pct100 = Math.round(w.price * 100);
  return `<div class="slot${n ? '' : ' out'}">
    <div class="slot-h"><span class="pix">${i + 1}</span>${itemIcon(w.item)}<b>${esc(getItem(w.item).name)}</b><span class="num dim">×${fmt(n)}</span></div>
    <label class="slider"><span class="sr">Price for ${esc(getItem(w.item).name)}</span>
      <input type="range" min="25" max="300" step="5" value="${pct100}" data-act="price" data-item="${w.item}"></label>
    <div class="slot-price"><b class="num amber-t">${money(each)} cr</b><span>${pct100}% of market · ${speed >= 1.005 ? `sells ${speed.toFixed(1)}× faster` : speed <= 0.995 ? `sells ${(1 / speed).toFixed(1)}× slower` : 'normal speed'}</span></div>
    <div class="slot-btns">
      <button class="btn ghost sm" data-act="ware-up" data-item="${w.item}" ${i === 0 ? 'disabled' : ''} aria-label="Sell earlier">◀</button>
      <button class="btn ghost sm" data-act="ware-reset" data-item="${w.item}">100%</button>
      <button class="btn ghost sm" data-act="ware-down" data-item="${w.item}" ${i === s.stall.length - 1 ? 'disabled' : ''} aria-label="Sell later">▶</button>
      <button class="btn ghost sm" data-act="unlist" data-item="${w.item}" aria-label="Take ${esc(getItem(w.item).name)} off the stall">✕</button>
    </div>
  </div>`;
}

/**
 * The stall as a picture (playtest 2026-12-19): an awning over a counter with
 * six display spots. Tapping a spot shows its price controls, or a picker to
 * fill it. Spot order is sell order (spot 1 sells first); nothing else changes.
 */
function stallPicture(s: GameState): string {
  const open = running(s, 'sell');
  const sel = Math.min(ui.stallSpot, MAX_WARES - 1);
  const spots = Array.from({ length: MAX_WARES }, (_, i) => {
    const w = s.stall[i];
    const on = i === sel ? ' on' : '';
    if (!w) return `<button class="spot empty${on}" data-act="stall-spot" data-i="${i}" aria-label="Spot ${i + 1}: empty, tap to fill"><span class="spot-n pix">${i + 1}</span><span class="spot-plus">+</span></button>`;
    const n = countItem(s.inventory, w.item);
    const q = qualitiesOf(s.inventory, w.item, w.pick)[0] ?? 1;
    const each = marketValue(s.colony, w.item, q) * w.price;
    return `<button class="spot${on}${n ? '' : ' out'}" data-act="stall-spot" data-i="${i}" aria-label="Spot ${i + 1}: ${esc(getItem(w.item).name)}">
      <span class="spot-n pix">${i + 1}</span>${iconBox(w.item)}<span class="spot-qty num">×${fmt(n)}</span><span class="spot-tag num">${money(each)}</span></button>`;
  }).join('');
  return `<div class="stallviz${open ? ' open' : ''}">
      <div class="awning" aria-hidden="true"></div>
      <div class="stall-sign pix">${open ? 'Open' : 'Closed'} · your stall</div>
      <div class="stall-shelf">${spots}</div>
      <div class="stall-counter" aria-hidden="true"></div>
    </div>
    <div class="spot-panel">${stallSpotPanel(s, sel)}</div>`;
}

/** Under the picture: the picked spot's price controls, or goods to put there. */
function stallSpotPanel(s: GameState, i: number): string {
  if (s.stall[i]) return stallSlot(s, i);
  const goods = Object.keys(s.inventory).filter((id) => !s.stall.some((w) => w.item === id) && countItem(s.inventory, id) > 0);
  if (!goods.length) return '<p class="note">Nothing to put out yet. Mine or make something first.</p>';
  const at = s.stall.length + 1;
  return `<p class="note">Pick something to display${at !== i + 1 ? ` (it goes in spot ${at}, next to your other goods)` : ''}:</p>
    <div class="spot-pick">${goods
      .map((id) => `<button class="btn ghost sm" data-act="list" data-item="${id}">${iconBox(id)} ${esc(getItem(id).name)} <span class="num dim">×${fmt(countItem(s.inventory, id))}</span></button>`)
      .join('')}</div>`;
}

function kitSection(s: GameState): string {
  const rank = rankForRep(s.rep[s.colony]);
  const rows = KITS.filter((k) => k.price > 0)
    .map((k) => {
      const own = s.kits.includes(k.id);
      const btn = own
        ? '<span class="cyan-t">Owned</span>'
        : rank < KIT_TRADER_RANK
          ? `<span class="dim">Rank ${KIT_TRADER_RANK}</span>`
          : `<button class="btn ${s.credits >= k.price ? 'amber' : 'ghost'} sm" data-act="buykit" data-kit="${k.id}" ${s.credits < k.price ? 'disabled' : ''}>Buy</button>`;
      return `<tr><td>${esc(k.name)}</td><td class="n">×${k.yieldMultiplier}</td><td class="n">${k.miningLevel}</td><td class="n">${fmt(k.price)}</td><td>${btn}</td></tr>`;
    })
    .join('');
  return `<h2>Kit trader</h2>
    <p class="note">Mining kits raise your yield; the best one you can use is equipped automatically.${rank < KIT_TRADER_RANK ? ` The trader deals with rank ${KIT_TRADER_RANK} miners here (you're rank ${rank}).` : ''}</p>
    <div class="scroll"><table><thead><tr><th>Kit</th><th>Yield</th><th>Mining</th><th>Price</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>`;
}

export function stallScreen(s: GameState): string {
  const c = getColony(s.colony);
  const tl = level(s, 'trading');
  const cur = currentWare(s);
  const open = running(s, 'sell');
  const est = cur ? perHour(actionTimeMs(s, fakeStep(s, 'sell', 'stall'))) * marketValue(s.colony, cur.item, qualitiesOf(s.inventory, cur.item, cur.pick)[0] ?? 1) * cur.price : 0;
  const customers = open ? Math.max(2, Math.round(3 + (s.stall.length ? s.stall.reduce((a, w) => a + saleSpeed(w.price, tl), 0) / s.stall.length : 0) * 5)) : 2;

  const ids = Object.keys(s.inventory);
  const rows = ids
    .map((id) => {
      const n = countItem(s.inventory, id);
      const q = qualitiesOf(s.inventory, id, 'lowest')[0] ?? 1;
      const listed = s.stall.some((w) => w.item === id);
      const amt = Math.min(n, ui.amounts[id] ?? n);
      const put = listed
        ? '<span class="tag amber">On stall</span>'
        : `<button class="btn ghost sm" data-act="list" data-item="${id}" ${s.stall.length >= MAX_WARES ? 'disabled title="All 6 slots are full"' : ''}>Put on stall</button>`;
      const sellNow = c.hasBroker
        ? `<span class="sellnow"><label class="sr" for="amt-${id}">How many ${esc(getItem(id).name)} to sell now</label><input class="amt" id="amt-${id}" type="number" min="1" max="${n}" value="${amt}" data-act="amount" data-item="${id}"><button class="btn ghost sm" data-act="broker" data-item="${id}">Sell now</button></span>`
        : '';
      return `<tr><td>${iconBox(id)} ${esc(getItem(id).name)}</td><td class="n">${fmt(n)}</td><td>${qualityLabel(s.inventory[id])}</td><td class="n">${money(marketValue(s.colony, id, q))}</td><td><div class="acts">${put}${sellNow}</div></td></tr>`;
    })
    .join('');
  const banner2 = banner(`${colonyLabel(s.colony)} // Trade ring`, 'Market', [open ? 'Your stall earns' : 'Your stall would earn', `${fmt(est)} CR/H`], tradeRingScene(s.stall.map((w) => (p: Px, x: number, y: number) => drawItem(p, w.item, x, y)), customers, open));
  return `${banner2}
    ${speedLine(s, 'trading')}
    <section class="stallbar">
      <div class="stallbar-h"><div><h2>Your stall</h2><p class="dim">Tap a spot to fill it or set its price. Spot 1 sells first; each sale also earns reputation.</p></div>
        <div class="stallbar-go">${actionButtons(s, 'sell', 'stall', s.stall.length && cur ? null : 'Put goods on the stall first')}</div></div>
      ${stallPicture(s)}
      ${oilTokenStat(s)}
    </section>
    <h2>Your goods</h2>
    <p class="note">Put goods on the stall to sell at your price (slower, more credits). ${c.hasBroker ? '<b>Sell now</b> pays 60% of value instantly through the broker.' : 'Only Deepcore Colony has a broker for instant sales.'} To trade goods for standing instead, present them at City Center.</p>
    ${ids.length ? `<div class="scroll"><table class="goods"><thead><tr><th>Item</th><th>Qty</th><th>Quality</th><th>Price here</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>` : '<p class="note">Nothing to sell yet. Mine something first.</p>'}
    ${kitSection(s)}`;
}

// ---------- City Center (mood board "City Center") ----------

function cashOutTable(s: GameState, mode: 'donate' | 'broker'): string {
  const ids = Object.keys(s.inventory);
  if (!ids.length) return '<p class="note">Your hold is empty.</p>';
  const rows = ids
    .map((id) => {
      const n = countItem(s.inventory, id);
      // Presenting starts at 1 (playtest 2026-12-19); All fills in the whole stack.
      const amt = Math.min(n, ui.amounts[id] ?? 1);
      const worst = qualitiesOf(s.inventory, id, 'lowest')[0] ?? 1;
      return `<tr>
        <td>${iconBox(id)} ${esc(getItem(id).name)}</td>
        <td class="n">${fmt(n)}</td>
        <td>${qualityLabel(s.inventory[id])}</td>
        <td class="n">${money(unitValue(id, worst))}+</td>
        <td><div class="acts">
          <label class="sr" for="amt-${id}">Amount of ${esc(getItem(id).name)}</label>
          <input class="amt" id="amt-${id}" type="number" min="1" max="${n}" value="${amt}" data-act="amount" data-item="${id}">
          <button class="btn ghost sm" data-act="amt-all" data-item="${id}">All</button>
          <button class="btn sm amber" data-act="${mode}" data-item="${id}">${mode === 'donate' ? 'Present' : 'Sell'}</button>
        </div></td>
      </tr>`;
    })
    .join('');
  return `<div class="scroll"><table><thead><tr><th>Item</th><th>Qty</th><th>Quality</th><th>Value each</th><th>${mode === 'donate' ? 'Present' : 'Sell'}</th></tr></thead><tbody>${rows}</tbody></table></div>`;
}

/** Hale's starter task (D30), shown above the oil depot chain until it's handed in. */
function starterCard(s: GameState): string {
  if (s.starterDone) return '';
  const need = STARTER.deliver.copper ?? 25;
  const have = countItem(s.inventory, 'copper');
  const reason = starterBlockReason(s);
  return `<aside class="panel stepcard starter"><small class="kicker">First job · Superintendent Hale</small>
    <h3 class="pix">${esc(STARTER.name)}</h3><p>${esc(STARTER.text)}</p>
    <div class="stat"><small>Progress</small><b class="num cyan-t"><span class="${have >= need ? '' : 'short'}">${fmt(Math.min(have, need))} / ${fmt(need)} Copper</span></b></div>
    <small class="kicker">Reward</small><p class="amber-t">+${fmt(STARTER.reward.credits)} cr · +${fmt(STARTER.reward.rep)} Deepcore Colony rep · +${fmt(STARTER.reward.miningXp)} mining XP</p>
    <button class="btn amber wide" data-act="starter" ${reason ? 'disabled' : ''}>${reason ? esc(reason) : 'Turn in'}</button></aside>`;
}

function missionTab(s: GameState): string {
  const rows = OIL_CHAIN.map((step, i) => {
    const done = i < s.oil.step;
    const cur = i === s.oil.step;
    let prog = done ? 1 : 0;
    let label = done ? 'Done' : cur ? '' : 'Locked';
    if (cur && step.deliver) {
      const parts = Object.entries(step.deliver);
      prog = parts.reduce((a, [id, n]) => a + Math.min(1, countItem(s.inventory, id) / n), 0) / parts.length;
      label = `${Math.round(prog * 100)}%`;
    } else if (cur && step.salesValue) {
      prog = Math.min(1, s.oil.sales / step.salesValue);
      label = `${fmt(s.oil.sales)} / ${fmt(step.salesValue)} CR`;
    } else if (cur) {
      prog = s.oil.token ? 1 : 0;
      label = s.oil.token ? 'Ready' : '';
    }
    return `<li class="mstep${done ? ' done' : ''}${cur ? ' cur' : ''}"><b class="pix">${String(i + 1).padStart(2, '0')}</b><div><span>${esc(step.name)}</span><span class="thin"><i style="width:${(prog * 100).toFixed(0)}%"></i></span></div><em class="num">${label}</em></li>`;
  }).join('');
  const step = currentOilStep(s);
  const reason = oilBlockReason(s);
  const r = step?.reward;
  const reward = r
    ? [r.rep && `+${fmt(r.rep)} Deepcore Colony rep`, r.credits && `+${fmt(r.credits)} cr`, r.xp && `+${fmt(r.xp.amount)} ${r.xp.skill} XP`, r.kit && KITS.find((k) => k.id === r.kit)?.name, r.hangar && 'Hangar opens', r.token && 'Depot token', r.oilDepot && 'Oil depot + oil depot kit']
        .filter(Boolean)
        .join(' · ')
    : '';
  const need = step?.deliver
    ? Object.entries(step.deliver)
        .map(([id, n]) => `<span class="${countItem(s.inventory, id) >= n ? '' : 'short'}">${fmt(Math.min(countItem(s.inventory, id), n))} / ${fmt(n)} ${esc(getItem(id).name)}</span>`)
        .join('<br>')
    : step?.salesValue
      ? `${fmt(s.oil.sales)} / ${fmt(step.salesValue)} CR`
      : 'Depot token';
  const card = step
    ? `<aside class="panel stepcard"><small class="kicker">Step ${String(s.oil.step + 1).padStart(2, '0')} of ${String(OIL_CHAIN.length).padStart(2, '0')}</small>
        <h3 class="pix">${esc(step.name)}</h3><p>${esc(step.text)}</p>
        <div class="stat"><small>Progress</small><b class="num cyan-t">${need}</b></div>
        <small class="kicker">Reward</small><p class="amber-t">${esc(reward)}</p>
        <button class="btn amber wide" data-act="oil" ${reason ? 'disabled' : ''}>${reason ? esc(reason) : 'Turn in'}</button></aside>`
    : `<aside class="panel stepcard"><h3 class="pix">Oil depot open</h3><p>The oil fields are yours. Extracting oil and refining fuel arrive with the ship build.</p></aside>`;
  return `${starterCard(s)}<div class="row-h"><h2>Mission · Open the oil depot</h2><span class="num cyan-t">${Math.min(s.oil.step, OIL_CHAIN.length)} of ${OIL_CHAIN.length} steps done</span></div>
    <p class="note">Given by Administrator Silas Varn. <button class="linkbtn" data-act="dlg-replay" data-id="varn">Hear his briefing again</button></p>
    <div class="missiongrid"><ol class="msteps">${rows}</ol>${card}</div>`;
}

function tasksTab(s: GameState, now: number): string {
  const board = boardFor(s, s.colony, now);
  const wait = contractCooldownMs(s, s.colony, now);
  const waitTxt = `${Math.floor(wait / 3_600_000) ? `${Math.floor(wait / 3_600_000)}h ` : ''}${Math.ceil((wait % 3_600_000) / 60_000)}m`;
  const offers = board.offers
    .map((o, i) => {
      const n = countItem(s.inventory, o.item);
      const label = o.done ? (wait > 0 ? `New contract in ${waitTxt}` : 'Delivered') : wait > 0 ? `Board resting · ${waitTxt}` : 'Deliver';
      return `<article class="card${o.done ? ' on' : ''}">${itemHead(o.item, `${getItem(o.item).kind === 'ore' ? 'Mining' : 'Refinery'} contract`)}
        <p class="num">${fmt(Math.min(n, o.amount))} / ${fmt(o.amount)} ${esc(getItem(o.item).name)}</p>
        <p class="dim">Pays ${fmt(o.credits)} cr · +${fmt(o.rep)} rep</p>
        <button class="btn${o.done || wait > 0 ? ' ghost' : ' amber'}" data-act="contract" data-i="${i}" ${o.done || wait > 0 || n < o.amount ? 'disabled' : ''}>${label}</button></article>`;
    })
    .join('');
  const left = msToNextBoard(now);
  return `<p class="note">${wait > 0 ? `<b>The board is resting: next delivery in ${waitTxt}.</b> ` : ''}After each delivery the board rests for ${CONTRACT_COOLDOWN_MS / 3_600_000} hour, then the delivered slot gets a new contract. A fresh board in ${Math.floor(left / 3_600_000)}h ${Math.floor((left % 3_600_000) / 60_000)}m. Contracts pay 130% of value plus 80% as reputation. Only goods you made count.</p>
    <div class="cards">${offers || '<p class="note">Nothing you can fill here yet. Level Mining or Refining.</p>'}</div>`;
}

function presentTab(s: GameState): string {
  return `<p class="note">Present goods to the ${esc(colonyLabel(s.colony))} government: 80% of their value becomes standing here, and you get 20% back in credits. Higher standing lowers this colony's mining fee. The worst-quality units go first.</p>${cashOutTable(s, 'donate')}`;
}

/** Colony works (D30): credit upgrades that speed up one skill each. */
function worksTab(s: GameState): string {
  const cards = UPGRADES.map((u) => {
    const lv = upgradeLevel(s, u.id);
    const max = u.prices.length;
    const reason = upgradeBlockReason(s, u.id);
    const skill = SKILLS.find((k) => k.id === u.skill)!.name;
    const pips = Array.from({ length: max }, (_, i) => `<i${i < lv ? ' class="on"' : ''}></i>`).join('');
    const btn = lv >= max
      ? '<span class="tag amber">Maxed</span>'
      : `<button class="btn ${reason ? 'ghost' : 'amber'}" data-act="upgrade" data-id="${u.id}" ${reason ? 'disabled' : ''}>${reason ? esc(reason) : `Buy · ${fmt(u.prices[lv]!)} cr`}</button>`;
    return `<article class="card works">
      <div class="ihead"><div><h3>${esc(u.name)}</h3><p class="num">${skill} · level ${lv}/${max}</p></div></div>
      <p class="dim">${esc(u.text)} Each level: ${skill.toLowerCase()} actions ${Math.round(u.speedPerLevel * 100)}% faster.</p>
      <div class="cells pips">${pips}</div>
      <p class="num cyan-t">Now +${Math.round(u.speedPerLevel * lv * 100)}%${lv < max ? ` → +${Math.round(u.speedPerLevel * (lv + 1) * 100)}%` : ''}</p>
      ${btn}</article>`;
  }).join('');
  return `<p class="note">Spend credits on the colony's workshops. Level <b>n</b> of an upgrade needs that skill at level <b>${UPGRADE_LEVEL_STEP} × n</b>. Ship liveries are in the Hangar's paint shop.</p>
    <div class="cards">${cards}</div>`;
}

export function cityScreen(s: GameState, now: number): string {
  const r = rankForRep(s.rep[s.colony]);
  const tab = ui.cityTab;
  const body = tab === 'mission' ? missionTab(s) : tab === 'tasks' ? tasksTab(s, now) : tab === 'works' ? worksTab(s) : presentTab(s);
  return `${banner(`${colonyLabel(s.colony)} // City Center`, 'City Center', ['Gov. standing', `Rank ${r}`])}
    <div class="scene-box">${cityCenterScene()}</div>
    ${tabs('city-tab', tab, [
      ['tasks', 'Task board'],
      ['mission', 'Mission desk'],
      ['present', 'Present ore'],
      ['works', 'Upgrades'],
    ])}
    ${body}
    <h2>Your standing</h2>
    <div class="standing-wide">${standingPanel(s)}</div>
    ${rankLadder(s)}`;
}

// ---------- Records (D30) ----------

export function recordsScreen(s: GameState): string {
  const earned = s.records.achievements.length;
  const ach = ACHIEVEMENTS.map((a) => {
    const done = s.records.achievements.includes(a.id);
    const p = done ? 1 : a.progress(s);
    const reward = [a.credits ? `${fmt(a.credits)} cr` : '', a.livery ? `${getLivery(a.livery).name} livery` : ''].filter(Boolean).join(' + ');
    return `<li class="ach${done ? ' done' : ''}"><span class="ach-mark" aria-hidden="true">${done ? '★' : '☆'}</span>
      <div><b>${esc(a.name)}</b><small>${esc(a.text)} · ${esc(reward)}</small>${done ? '' : `<span class="thin"><i style="width:${(p * 100).toFixed(0)}%"></i></span>`}</div></li>`;
  }).join('');
  const ids = Object.keys(s.records.made).sort((a, b) => (s.records.best[b] ?? 0) - (s.records.best[a] ?? 0));
  const rows = ids
    .map((id) => {
      const q = s.records.best[id] ?? 0;
      return `<tr><td>${iconBox(id)} ${esc(getItem(id).name)}</td><td class="n">${fmt(s.records.made[id] ?? 0)}</td><td>q${q} ${qualityTier(q).name}</td></tr>`;
    })
    .join('');
  return `${banner('Deepcore Base // Records office', 'Records', ['Achievements', `${earned} / ${ACHIEVEMENTS.length}`])}
    <h2>Achievements</h2>
    <p class="note">Each pays a reward when you earn it, online or offline.</p>
    <ul class="achlist">${ach}</ul>
    <h2>Your best work</h2>
    <p class="note">Everything you've made, and the best quality you've reached. Stall sales so far: <b>${fmt(s.records.sold)} cr</b>.</p>
    ${rows ? `<div class="scroll"><table><thead><tr><th>Item</th><th>Made</th><th>Best quality</th></tr></thead><tbody>${rows}</tbody></table></div>` : '<p class="note">Nothing made yet.</p>'}`;
}

// ---------- Inventory ----------

export function inventoryScreen(s: GameState): string {
  const groups: [string, string[]][] = [
    ['Ores', []],
    ['Bars', []],
    ['Gems', []],
    ['Ship parts', []],
    ['Jewelry', []],
  ];
  const idx = { ore: 0, bar: 1, gem: 2, part: 3, jewelry: 4 } as const;
  for (const id of Object.keys(s.inventory)) groups[idx[getItem(id).kind]]![1].push(id);
  let total = 0;
  const body = groups
    .map(([title, ids]) => {
      const rows = ids
        .map((id) => {
          const stacks = s.inventory[id]!;
          const value = Object.entries(stacks).reduce((a, [q, n]) => a + unitValue(id, Number(q)) * n, 0);
          total += value;
          const open = ui.openItem === id;
          const detail = open
            ? `<ul class="stacks">${qualitiesOf(s.inventory, id, 'highest')
                .map((q) => `<li><span>Quality ${q} · ${qualityTier(q).name}</span><b class="num">×${fmt(stacks[q]!)}</b></li>`)
                .join('')}</ul>`
            : '';
          return `<li><button class="inv-row" data-act="open-item" data-item="${id}" aria-expanded="${open}">${iconBox(id)}<span>${esc(getItem(id).name)}<small>${qualityLabel(stacks)} · ${fmt(value)} cr</small></span><b class="num">${fmt(countItem(s.inventory, id))}</b></button>${detail}</li>`;
        })
        .join('');
      return `<section class="inv"><h2>${title}</h2>${rows ? `<ul>${rows}</ul>` : '<p class="note">None yet.</p>'}</section>`;
    })
    .join('');
  const kits = KITS.filter((k) => s.kits.includes(k.id))
    .map((k) => `${esc(k.name)}${k.id === equippedKit(s).id ? ' (equipped)' : ''}`)
    .join(', ');
  return `${banner('Cargo // Storage', 'Inventory', ['Hold value', `${fmt(total)} CR`])}
    <p class="note">Tap an item to see its quality stacks. Kits: ${kits}.</p>
    <div class="invgrid">${body}</div>`;
}
