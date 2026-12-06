import { getItem } from '../../data/items';
import { PARTS, PART_RECIPES, SYSTEMS, TIERS, TIER_ORDER, TRIPS, partTarget, systemTarget, type PartSlot, type SystemId, type Tier } from '../../data/ship';
import { assemblyBlockReason, level } from '../../engine/actions';
import { rankForRep } from '../../engine/reputation';
import { HOME_COLONY } from '../../data/world';
import { countItem } from '../../engine/inventory';
import { qualityTier } from '../../engine/quality';
import { arrivalChance, launchBlockReason, missingRequired, shipRating, tripFuel } from '../../engine/ship';
import type { GameState } from '../../engine/state';
import { esc, fmt } from '../format';
import { hangarScene } from '../pixel';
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


/** Where fuel comes from, with buttons that go there. */
function fuelHelp(s: GameState): string {
  if (!s.oil.oilDepot)
    return `<div class="fuelhelp"><p class="dim">Fuel is refined from crude oil, which opens with the <b>oil depot</b>: City Center → Mission desk, step 5.</p>
      <button class="btn ghost sm" data-act="goto-mission">Mission desk</button></div>`;
  return `<div class="fuelhelp"><p class="dim">Make fuel: mine <b>crude oil</b>, then refine it (2 oil → 1 fuel). Queue both to do it while you're away.</p>
    <div class="acts"><button class="btn ghost sm" data-act="route" data-to="mining">Mine crude oil</button><button class="btn ghost sm" data-act="route" data-to="refining">Refine fuel</button></div></div>`;
}

function launchPanel(s: GameState): string {
  const trip = 'abandoned' as const;
  const block = launchBlockReason(s, trip);
  const fuelNeed = tripFuel(s, trip);
  const fuelHave = countItem(s.inventory, 'fuel');
  const missing = missingRequired(s);
  return `<section class="panel launchpanel side-launch">
    <div class="panel-h"><span>Flight deck</span><span class="num">${s.ship.launches} launch${s.ship.launches === 1 ? '' : 'es'} · ${s.ship.crashes} crash${s.ship.crashes === 1 ? '' : 'es'}</span></div>
    <div class="duo">
      <div class="stat"><small>Ship rating</small><b class="num">${Math.round(shipRating(s))}</b></div>
      <div class="stat"><small>Arrival odds</small><b class="num amber-t">${pct(arrivalChance(s, trip))}</b></div>
    </div>
    <div class="trips">
      <div class="trip on"><b>${esc(TRIPS.abandoned.name)}</b><span class="num">${fmt(fuelNeed)} fuel · you have <span class="${fuelHave >= fuelNeed ? 'cyan-t' : 'short'}">${fmt(fuelHave)}</span></span></div>
      <div class="trip locked"><b>${esc(TRIPS.beltHop.name)}</b><span class="num">${fmt(tripFuel(s, 'beltHop'))} fuel · Phase 2</span></div>
    </div>
    ${s.ship.repairBill > 0 ? `<div class="repair"><span>Repairs due: <b class="num red-t">${fmt(Math.ceil(s.ship.repairBill))} cr</b></span><button class="btn ghost sm" data-act="pay-repairs" ${s.credits < s.ship.repairBill ? 'disabled' : ''}>Pay repairs</button></div>` : ''}
    ${missing.length ? `<p class="dim">Still needed to launch: ${missing.map((m) => PARTS.find((p) => p.id === m)!.name.toLowerCase()).join(', ')}.</p>` : ''}
    ${fuelHave < fuelNeed ? fuelHelp(s) : ''}
    <button class="btn ${block ? 'locked' : 'amber'} wide launch-btn" data-act="launch" ${block ? 'disabled' : ''}>${block ? esc(block) : `Launch · ${pct(arrivalChance(s, trip))} to arrive`}</button>
    ${s.ship.arrived ? '<p class="cyan-t">You\'ve reached the abandoned colony. Phase 2 continues from here.</p>' : ''}
  </section>`;
}

/** The best tier you can build now (Crafting level and home rank), or Basic. */
function bestTier(s: GameState): Tier {
  return [...TIER_ORDER].reverse().find((t) => level(s, 'crafting') >= TIERS[t].craftingLevel && rankForRep(s.rep[HOME_COLONY]) >= TIERS[t].homeRank) ?? 'basic';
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
    return `<p class="note">Ship parts are built once the Authority opens a hangar bay to you: <b>oil depot mission, step 2</b> (City Center → Mission desk).</p>`;
  const best = bestTier(s);
  const rows = PARTS.map((def) => {
    const part = s.ship.parts[def.id];
    const curIdx = part ? TIER_ORDER.indexOf(part.tier) : -1;
    const rec: Tier = curIdx >= TIER_ORDER.indexOf(best) ? best : best;
    const role = def.required ? 'Needed to launch' : def.weight ? `${Math.round(def.weight * 100)}% of odds` : def.effect.replace(/\.$/, '');
    const upToDate = part && curIdx >= TIER_ORDER.indexOf(best);
    const next = TIER_ORDER[TIER_ORDER.indexOf(best) + 1];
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
  return `<p class="note">Build parts here at Deepcore Colony; they install on your ship in the Hangar. Arrival odds with today's parts: <b class="amber-t">${pct(arrivalChance(s, 'abandoned'))}</b>. <button class="linkbtn" data-act="route" data-to="hangar">Go to the Hangar</button></p>
    <h2>Systems</h2><ul class="partrows">${systems}</ul>
    <h2>Exterior parts</h2><ul class="partrows">${rows}</ul>`;
}

export function hangarScreen(s: GameState): string {
  if (!s.oil.hangar)
    return `${banner('Deepcore Colony // Bay 02', 'Hangar')}
      <div class="scene-box">${hangarScene(false)}</div>
      <p class="note">The Authority opens a hangar bay to you after <b>oil depot step 2: Bronze for the scaffold</b> (City Center → Mission desk).</p>`;
  const any = Object.keys(s.ship.parts).length > 0;
  const name = s.ship.awarded ? 'Government vessel' : 'Starter hauler';
  return `${banner('Deepcore Colony // Bay 02', name, ['Arrival odds', pct(arrivalChance(s, 'abandoned'))])}
    <div class="tabs"><span class="tab on">Exterior</span><span class="tab dis">Interior · later</span></div>
    <div class="scene-box">${hangarScene(any)}</div>
    <div class="hangargrid">
      <section>
        <h2>Exterior parts</h2>
        <div class="partslots">${PARTS.map((p) => slotTile(s, p.id, false, true)).join('')}</div>
        <h2>Systems</h2>
        <div class="partslots">${SYSTEMS.map((x) => slotTile(s, x.id, true, true)).join('')}</div>
        <p class="dim">Parts are built in the Workshop. <button class="btn ghost sm" data-act="route" data-to="crafting">Build or upgrade parts</button></p>
      </section>
      ${launchPanel(s)}
    </div>`;
}
