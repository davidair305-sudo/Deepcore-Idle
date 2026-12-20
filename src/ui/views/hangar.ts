import { getItem } from '../../data/items';
import { PARTS, PART_RECIPES, SYSTEMS, TIERS, TIER_ORDER, TRIPS, partTarget, systemTarget, type PartSlot, type SystemId, type Tier } from '../../data/ship';
import { assemblyBlockReason, level } from '../../engine/actions';
import { rankForRep } from '../../engine/reputation';
import { HOME_COLONY, getColony } from '../../data/world';
import { EXPORT_BASES, EXPORT_TRIP_MS, exportBlockReason, exportBoard, exportFuel, msToNextExports, shipExportBlock } from '../../engine/exports';
import { countItem } from '../../engine/inventory';
import { qualityTier } from '../../engine/quality';
import { arrivalChance, launchBlockReason, missingRequired, shipRating, tripFuel } from '../../engine/ship';
import type { GameState } from '../../engine/state';
import { duration, esc, fmt } from '../format';
import { hangarScene, shipPreview } from '../pixel';
import { LIVERIES, getLivery } from '../../data/liveries';
import { liveryLockReason, unlockedLiveries } from '../../engine/upgrades';
import { ui } from '../uiState';
import { actionButtons, banner } from './common';

// The hangar (mood board "Hangar"; docs/SHIP.md section 5): the ship on the
// pad, its 9 exterior parts and 2 systems, building parts, and launching.

const pct = (f: number) => `${Math.round(f * 100)}%`;

function recipeLine(s: GameState, recipe: Readonly<Record<string, number>>): string {
  return Object.entries(recipe)
    .map(([id, n]) => {
      const have = countItem(s.inventory, id);
      return `<span class="${have >= n ? '' : 'short'}">${n} ${esc(getItem(id).name)} (${fmt(have)})</span>`;
    })
    .join(' + ');
}

function slotTile(s: GameState, id: PartSlot | SystemId, sys: boolean, toWorkshop = false): string {
  const sel = !toWorkshop && ui.hangarSlot === id;
  const act = toWorkshop ? 'build-slot' : 'hangar-slot';
  if (sys) {
    const def = SYSTEMS.find((x) => x.id === id)!;
    const on = s.ship.systems.includes(def.id);
    return `<button class="partslot${sel ? ' on' : ''}${on ? ' done' : ''}" data-act="${act}" data-slot="${id}"><small>System</small><span>${esc(def.name)}</span><em>${on ? 'Installed' : 'Not installed'}</em></button>`;
  }
  const def = PARTS.find((p) => p.id === id)!;
  const part = s.ship.parts[def.id];
  return `<button class="partslot${sel ? ' on' : ''}${part ? ' done' : ''}" data-act="${act}" data-slot="${id}">
    <small>${esc(def.name)}${def.required ? ' · needed' : ''}</small>
    <span>${part ? `${TIERS[part.tier].name} · q${part.quality}` : 'Empty'}</span>
    ${part ? `<i class="qbar"><b style="width:${part.quality}%"></b></i>` : '<em>Not built</em>'}
  </button>`;
}

function slotDetail(s: GameState): string {
  const id = ui.hangarSlot;
  const sys = SYSTEMS.find((x) => x.id === id);
  if (sys) {
    const target = systemTarget(sys.id);
    const on = s.ship.systems.includes(sys.id);
    return `<small class="kicker">System</small><h3 class="pix">${esc(sys.name)}</h3><p>${esc(sys.effect)}</p>
      ${on ? '<p class="cyan-t">Installed.</p>' : `<div class="tiercard">
        <p>${recipeLine(s, sys.recipe)}</p>
        <p class="dim">Crafting ${sys.craftingLevel} · fee ${fmt(sys.fee)} cr · ${sys.minutes} min at Crafting 1</p>
        ${actionButtons(s, 'assemble', target, assemblyBlockReason(s, target))}</div>`}`;
  }
  const def = PARTS.find((p) => p.id === id) ?? PARTS[0]!;
  const part = s.ship.parts[def.id];
  const tiers = TIER_ORDER.map((t) => {
    const tier = TIERS[t];
    const target = partTarget(def.id, t);
    const block = assemblyBlockReason(s, target);
    return `<div class="tiercard${part?.tier === t ? ' cur' : ''}">
      <div class="tier-h"><b class="pix">${tier.name}</b><span class="num">${tier.qualityBonus ? `+${tier.qualityBonus} quality` : ''}</span></div>
      <p>${recipeLine(s, PART_RECIPES[def.id][t])}</p>
      <p class="dim">Crafting ${tier.craftingLevel}${tier.homeRank ? ` · rank ${tier.homeRank}` : ''} · fee ${fmt(tier.fee)} cr · ${tier.minutes} min at Crafting 1</p>
      ${actionButtons(s, 'assemble', target, block)}
    </div>`;
  }).join('');
  return `<small class="kicker">${def.required ? 'Needed to launch' : def.weight ? 'Launch part' : 'Colony bonus'}${def.weight ? ` · ${Math.round(def.weight * 100)}% of arrival odds` : ''}</small>
    <h3 class="pix">${esc(def.name)}</h3><p>${esc(def.effect)}</p>
    <p class="${part ? 'cyan-t' : 'dim'}">${part ? `Installed: ${TIERS[part.tier].name}, quality ${part.quality} (${qualityTier(part.quality).name})` : 'Nothing installed.'}</p>
    <p class="dim">A new part replaces the installed one. Quality comes from your materials and a Crafting roll.</p>
    ${tiers}`;
}


/** The best tier you can build now (Crafting level and home rank), or Basic. */
function bestTier(s: GameState): Tier {
  return [...TIER_ORDER].reverse().find((t) => !TIERS[t].phase2 && level(s, 'crafting') >= TIERS[t].craftingLevel && rankForRep(s.rep[HOME_COLONY]) >= TIERS[t].homeRank) ?? 'basic';
}

function tierBuild(s: GameState, slot: PartSlot, t: Tier, compact: boolean): string {
  const tier = TIERS[t];
  const target = partTarget(slot, t);
  const need = [`Crafting ${tier.craftingLevel}`, tier.homeRank ? `rank ${tier.homeRank}` : '', `${fmt(tier.fee)} cr`].filter(Boolean).join(' · ');
  return `<div class="tierline${compact ? '' : ' full'}"><span class="tier-name pix">${tier.name}${tier.qualityBonus ? ` <em>+${tier.qualityBonus}q</em>` : ''}</span>
    <span class="tier-rec"><span>${recipeLine(s, PART_RECIPES[slot][t])}</span><small class="dim">${need}</small></span>
    ${actionButtons(s, 'assemble', target, assemblyBlockReason(s, target))}</div>`;
}

/** Ship parts in the Workshop (clarity pass): one row per part with the tier worth building now. */
export function shipPartsList(s: GameState): string {
  if (!s.oil.hangar)
    return `<p class="note">Ship parts are built once Deepcore Colony opens a hangar bay to you: <b>oil depot mission, step 2</b> (City Center → Mission desk).</p>`;
  const best = bestTier(s);
  const rows = PARTS.map((def) => {
    const part = s.ship.parts[def.id];
    const curIdx = part ? TIER_ORDER.indexOf(part.tier) : -1;
    const rec: Tier = curIdx >= TIER_ORDER.indexOf(best) ? best : best;
    const role = def.required ? 'Needed to launch' : def.weight ? `${Math.round(def.weight * 100)}% of odds` : def.effect.replace(/\.$/, '');
    const upToDate = part && curIdx >= TIER_ORDER.indexOf(best);
    const nextTier = TIER_ORDER[TIER_ORDER.indexOf(best) + 1];
    const next = nextTier && !TIERS[nextTier].phase2 ? nextTier : undefined;
    const open = ui.openTiers[def.id];
    return `<li class="partrow${part ? ' has' : ''}">
      <div class="partrow-h"><b>${esc(def.name)}</b><small class="dim">${esc(role)}</small>
        <span class="partrow-cur">${part ? `${TIERS[part.tier].name} · <b class="num">q${part.quality}</b>` : '<span class="short">Not built</span>'}</span></div>
      ${upToDate && !open ? `<p class="dim">Best tier you can build now.${next ? ` Next: ${TIERS[next].name} at Crafting ${TIERS[next].craftingLevel}, rank ${TIERS[next].homeRank}.` : ''} Rebuild to try for better quality:</p>` : ''}
      ${open ? TIER_ORDER.map((t) => tierBuild(s, def.id, t, false)).join('') : tierBuild(s, def.id, rec, true)}
      <button class="linkbtn morelink" data-act="toggle-tiers" data-slot="${def.id}">${open ? 'Show less' : 'Other tiers'}</button>
    </li>`;
  }).join('');
  const systems = SYSTEMS.map((sys) => {
    const on = s.ship.systems.includes(sys.id);
    const target = systemTarget(sys.id);
    return `<li class="partrow${on ? ' has' : ''}"><div class="partrow-h"><b>${esc(sys.name)}</b><small class="dim">${esc(sys.effect)}</small><span class="partrow-cur">${on ? '<b class="cyan-t">Installed</b>' : '<span class="short">Not built</span>'}</span></div>
      ${on ? '' : `<div class="tierline"><span class="tier-name pix">System</span><span class="tier-rec"><span>${recipeLine(s, sys.recipe)}</span><small class="dim">Crafting ${sys.craftingLevel} · ${fmt(sys.fee)} cr</small></span>${actionButtons(s, 'assemble', target, assemblyBlockReason(s, target))}</div>`}</li>`;
  }).join('');
  return `<p class="note">Build parts here; they install on your ship in the Hangar. Arrival odds with today's parts: <b class="amber-t">${pct(arrivalChance(s, 'abandoned'))}</b>. <button class="linkbtn" data-act="route" data-to="hangar">Go to the Hangar</button></p>
    <h2>Systems</h2><ul class="partrows">${systems}</ul>
    <h2>Exterior parts</h2><ul class="partrows">${rows}</ul>`;
}

/** Export runs (D28): the other bases' orders. The ship flies them alongside your queue, no slot needed. */
function exportsPanel(s: GameState): string {
  const now = Date.now();
  const run = s.exports.run;
  const shipBlock = shipExportBlock(s);
  const fuel = exportFuel(s);
  const head = `<div class="panel-h"><span>Export runs</span><span class="num">${s.exports.done} done</span></div>
    <p class="dim">The other bases buy goods above market. Fly an order over (${fuel} fuel) and get paid when the ship is back. It runs alongside your queue and doesn't use a slot. New orders every 8 h (next in ${duration(msToNextExports(now))}).</p>`;
  const runBox = run
    ? `<div class="ex-run"><b class="cyan-t">On its way: ${fmt(run.amount)} ${esc(getItem(run.item).name)} → ${esc(getColony(run.base).name)}</b><small class="dim"> · back in ${duration(run.remainingMs)} · +${fmt(run.credits)} CR, +${fmt(run.rep)} standing</small></div>`
    : shipBlock
      ? `<p class="note">${esc(shipBlock)}. Exports need a hull, engines and cockpit (no landing gear: the ship docks).</p>`
      : '';
  const bases = EXPORT_BASES.map((b) => {
    const rows = exportBoard(s, b, now).offers
      .map((o, i) => {
        const why = exportBlockReason(s, b, i, now);
        const have = countItem(s.inventory, o.item);
        const btn = o.done
          ? '<span class="tag grey">Delivered</span>'
          : `<button class="btn ${why ? 'locked' : 'amber'} sm" data-act="send-export" data-base="${b}" data-i="${i}" ${why ? `disabled title="${esc(why)}"` : ''}>Send</button>`;
        return `<li class="ex-row${o.done ? ' done' : ''}"><span><b>${fmt(o.amount)} ${esc(getItem(o.item).name)}</b> <span class="dim">(have ${fmt(have)})</span>
          <small>+${fmt(o.credits)} CR · +${fmt(o.rep)} standing · ${duration(EXPORT_TRIP_MS[b] ?? 0)} trip${!o.done && why && !run && !shipBlock ? ` · ${esc(why)}` : ''}</small></span>${btn}</li>`;
      })
      .join('');
    return `<div class="ex-base"><h3>${esc(getColony(b).name)}</h3><ul class="exlist">${rows || '<li class="dim">No orders you can fill yet.</li>'}</ul></div>`;
  }).join('');
  return `<section class="panel exports">${head}${runBox}${bases}</section>`;
}

/** The hangar (clarity pass): a launch checklist with a fix for every missing item, one Launch button, and the ship below. */
export function hangarScreen(s: GameState): string {
  if (!s.oil.hangar)
    return `${banner('Deepcore Base // Bay 02', 'Hangar')}
      <div class="scene-box slim">${hangarScene(false)}</div>
      <p class="note">Deepcore Colony opens a hangar bay to you at <b>oil depot mission step 2: Bronze for the scaffold</b> (City Center → Mission desk).</p>`;
  const trip = 'abandoned' as const;
  const odds = arrivalChance(s, trip);
  const block = launchBlockReason(s, trip);
  const fuelNeed = tripFuel(s, trip);
  const fuelHave = countItem(s.inventory, 'fuel');
  const check = (ok: boolean, label: string, detail: string, fix = '') =>
    `<li class="ck${ok ? ' ok' : ''}"><span class="ck-mark" aria-hidden="true">${ok ? '✓' : '✗'}</span><span class="ck-txt"><b>${label}</b><small>${detail}</small></span>${ok ? '' : fix}</li>`;
  const partItems = PARTS.filter((p) => p.weight > 0)
    .map((def) => {
      const part = s.ship.parts[def.id];
      const fix = `<button class="btn ghost sm" data-act="build-slot" data-slot="${def.id}">Build</button>`;
      if (!def.required) {
        const li = check(!!part, def.name, part ? `${TIERS[part.tier].name}, quality ${part.quality}` : `Optional: adds up to ${Math.round(def.weight * 100)}% to your odds`, fix);
        return part ? li : li.replace('class="ck"', 'class="ck opt"').replace('✗', '○');
      }
      return check(!!part, def.name, part ? `${TIERS[part.tier].name}, quality ${part.quality}` : 'Needed to launch', fix);
    })
    .join('');
  const fuelFix = !s.oil.oilDepot
    ? '<button class="btn ghost sm" data-act="goto-mission">Mission desk</button>'
    : `<button class="btn ghost sm" data-act="route" data-to="${countItem(s.inventory, 'crudeOil') >= 2 ? 'refining' : 'mining'}">${countItem(s.inventory, 'crudeOil') >= 2 ? 'Refine fuel' : 'Mine oil'}</button>`;
  const fuelDetail = !s.oil.oilDepot ? 'Fuel comes from crude oil, which opens at oil depot mission step 5' : 'Mine crude oil, refine 2 oil into 1 fuel. Better engines burn less';
  const items = [
    partItems,
    check(fuelHave >= fuelNeed, `Fuel ${fmt(fuelHave)} / ${fmt(fuelNeed)}`, fuelDetail, fuelFix),
    s.ship.repairBill > 0
      ? check(false, `Repairs due: ${fmt(Math.ceil(s.ship.repairBill))} cr`, 'From your last crash', `<button class="btn ghost sm" data-act="pay-repairs" ${s.credits < s.ship.repairBill ? 'disabled' : ''}>Pay</button>`)
      : '',
  ].join('');
  const parts = [...PARTS.map((def) => {
    const part = s.ship.parts[def.id];
    return `<li><span>${esc(def.name)}</span>${part ? `<i class="qbar"><b style="width:${part.quality}%"></b></i><span class="num">${TIERS[part.tier].name[0]} · q${part.quality}</span>` : '<i class="qbar"></i><span class="dim">empty</span>'}</li>`;
  }), ...SYSTEMS.map((x) => `<li><span>${esc(x.name)}</span><i class="qbar"><b style="width:${s.ship.systems.includes(x.id) ? 100 : 0}%"></b></i><span class="${s.ship.systems.includes(x.id) ? 'cyan-t' : 'dim'}">${s.ship.systems.includes(x.id) ? 'on' : 'off'}</span></li>`)].join('');
  return `${banner('Deepcore Base // Bay 02', s.ship.awarded ? 'Government vessel' : 'Starter hauler', ['Arrival odds', pct(odds)])}
    <div class="scene-box slim">${hangarScene(Object.keys(s.ship.parts).length > 0, getLivery(s.ship.livery))}</div>
    <div class="hangar2">
      <section class="panel launchcheck">
        <div class="panel-h"><span>Ready to launch?</span><span class="num">${s.ship.launches} launch${s.ship.launches === 1 ? '' : 'es'} · ${s.ship.crashes} crash${s.ship.crashes === 1 ? '' : 'es'}</span></div>
        <p class="dim">Destination: the abandoned colony. Your odds are your ship's rating (${Math.round(shipRating(s))}): better parts, better odds. Fuel is spent either way; a failure means turning back, an encounter or a crash.</p>
        <ul class="cklist">${items}</ul>
        <button class="btn ${block ? 'locked' : 'amber'} wide launch-btn" data-act="launch" ${block ? 'disabled' : ''}>${block ? esc(block) : `Launch · ${pct(odds)} to arrive`}</button>
        ${s.ship.arrived ? '<p class="cyan-t">You\'ve reached the abandoned colony. Phase 2 continues from there.</p>' : ''}
      </section>
      ${exportsPanel(s)}
      <section class="panel shipcard">
        <div class="panel-h"><span>Your ship</span></div>
        <ul class="shiplist">${parts}</ul>
        <button class="btn ghost sm" data-act="route-parts">Build or upgrade parts</button>
      </section>
      ${paintShop(s)}
    </div>`;
}

/** Paint shop (D30): cosmetic liveries earned from ranks and achievements, bought, or from full prestige. */
function paintShop(s: GameState): string {
  const cards = LIVERIES.map((l) => {
    const lock = liveryLockReason(s, l);
    const on = s.ship.livery === l.id;
    const btn = on
      ? '<span class="tag amber">On your ship</span>'
      : lock === null
        ? `<button class="btn ghost sm" data-act="livery" data-id="${l.id}">Paint</button>`
        : l.source.kind === 'buy'
          ? `<button class="btn ${s.credits >= l.source.price ? 'amber' : 'ghost'} sm" data-act="livery-buy" data-id="${l.id}" ${s.credits < l.source.price ? 'disabled' : ''}>Buy · ${fmt(l.source.price)} cr</button>`
          : `<small class="dim">${esc(lock)}</small>`;
    return `<li class="livery${on ? ' on' : ''}${lock && l.source.kind !== 'buy' ? ' locked' : ''}${l.source.kind === 'prestige' ? ' prestige' : ''}">
      <span class="livery-ship">${shipPreview(l)}</span><b>${esc(l.name)}</b>${btn}</li>`;
  }).join('');
  return `<section class="panel paintshop">
      <div class="panel-h"><span>Paint shop</span><span class="num">${unlockedLiveries(s).length} / ${LIVERIES.length}</span></div>
      <p class="dim">Liveries change how your ship looks, nothing else. Earn them with ranks and achievements, buy a few, and paint it <b class="amber-t">Prestige Gold</b> once you reach full prestige.</p>
      <ul class="liveries">${cards}</ul>
    </section>`;
}
