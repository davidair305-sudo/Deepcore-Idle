import { PARTS, TIERS, TRIPS } from '../../data/ship';
import type { LaunchResult } from '../../engine/ship';
import type { GameState } from '../../engine/state';
import { esc, fmt } from '../format';
import { travelScene } from '../pixel';
import { getLivery } from '../../data/liveries';
import { store } from '../store';

/** The ship flies in its livery (D30). */
const paint = () => getLivery(store.state.ship.livery);

// Launch overlay (docs/SHIP.md section 5): the travel roll, then the result.
// Crashes get the "Ooopsie, we crashed" damage report (D20); arriving shows
// the Phase 2 screen (D19).

const pct = (f: number) => `${Math.round(f * 100)}%`;
const partName = (slot: string) => PARTS.find((p) => p.id === slot)!.name;

export function rollingView(chance: number): string {
  return `<div class="lp-scene rolling">${travelScene('roll', paint())}</div>
    <div class="lp-body"><small class="kicker">Launch // ${esc(TRIPS.abandoned.name)}</small>
      <h2 class="rs-title">Burning for orbit…</h2>
      <p class="num rs-away">Arrival odds ${pct(chance)}</p>
      <div class="lp-roll"><i></i></div></div>`;
}

export function resultView(s: GameState, r: LaunchResult): string {
  const fuel = `<div class="rs-stat"><div><small>Fuel burned</small><b class="num red-t">−${fmt(r.fuelUsed)}</b></div></div>`;
  const odds = `<div class="rs-stat"><div><small>Arrival odds</small><b class="num">${pct(r.chance)}</b></div></div>`;
  if (r.outcome === 'arrived') return phase2View(s, r);
  if (r.outcome === 'crash') {
    const rows = r.damage
      .map(
        (d) => `<tr><td>${esc(partName(d.slot))}</td><td class="n">${d.before}</td><td class="n red-t">${d.after}</td><td class="n red-t">−${d.before - d.after}</td></tr>`,
      )
      .join('');
    const bill = Math.ceil(s.ship.repairBill);
    return `<div class="lp-scene">${travelScene('crash', paint())}</div>
      <div class="lp-body"><small class="kicker red-k">Crash landing // Deepcore Colony</small>
        <h2 class="rs-title">Ooopsie, we crashed.</h2>
        <p class="lp-sub pix">Damage report</p>
        <p class="dim">The ship came down hard back at the colony pad. Nobody's hurt, but the parts took a beating.</p>
        <div class="rs-stats">${odds}${fuel}<div class="rs-stat keep"><div><small>Repair bill</small><b class="num amber-t">${fmt(r.repairBill)} CR</b></div></div></div>
        <div class="scroll"><table><thead><tr><th>Part</th><th>Before</th><th>After</th><th>Damage</th></tr></thead><tbody>${rows}</tbody></table></div>
        <p class="dim">You can't launch again until repairs are paid. Paint lowers repair bills; landing gear softens the damage; lights turn some crashes into turn-backs.</p>
        <div class="rs-actions">
          <button class="btn amber" data-act="launch-pay" ${s.credits < bill ? 'disabled' : ''}>${s.credits < bill ? `Repairs need ${fmt(bill)} cr` : `Pay repairs · ${fmt(bill)} cr`}</button>
          <button class="btn ghost" data-act="launch-close">Later</button>
        </div></div>`;
  }
  if (r.outcome === 'encounter' && r.encounter)
    return `<div class="lp-scene">${travelScene('back', paint())}</div>
      <div class="lp-body"><small class="kicker">Encounter // ${esc(TRIPS.abandoned.name)} route</small>
        <h2 class="rs-title">Something out there.</h2>
        <div class="rs-card ${r.encounter.good ? 'good' : 'bad'}">${esc(r.encounter.text)}</div>
        <p class="dim">By the time it was over, the fuel margin was gone. You turned back to Deepcore Colony.</p>
        <div class="rs-stats">${odds}${fuel}</div>
        ${again()}</div>`;
  return `<div class="lp-scene">${travelScene('back', paint())}</div>
    <div class="lp-body"><small class="kicker">Turned back // Deepcore Colony</small>
      <h2 class="rs-title">Not this time.</h2>
      <p class="dim">The burn wasn't clean enough to make the crossing, so you brought her home safe. Better parts mean better odds.</p>
      <div class="rs-stats">${odds}${fuel}</div>
      ${again()}</div>`;
}

const again = () => `<div class="rs-actions"><button class="btn amber" data-act="launch-close">Back to the hangar</button><button class="btn ghost" data-act="launch-again">Launch again</button></div>`;

export function phase2View(s: GameState, r: LaunchResult): string {
  const tier = s.ship.parts.hull ? TIERS[s.ship.parts.hull.tier].name.toLowerCase() : 'scrap';
  return `<div class="lp-scene">${travelScene('arrived', paint())}</div>
    <div class="lp-body phase2"><small class="kicker">First Flight // Abandoned colony</small>
      <h2 class="rs-title">You made it off the rock.</h2>
      <p>Your ${tier} hauler touched down on the abandoned colony: no fees, no rules, no one waiting. ${
        [
          s.ship.launches === 1 ? 'Made it on the first launch.' : `Launch ${s.ship.launches}${s.ship.crashes ? `, after ${s.ship.crashes} crash${s.ship.crashes === 1 ? '' : 'es'}` : ''}.`,
          r.chance < 0.3 ? `At ${pct(r.chance)} odds, that took nerve.` : '',
        ].join(' ')
      }</p>
      <div class="rs-best"><small>Phase 1 complete</small><b class="pix">Phase 2 is coming</b><span>Thanks for playing the first release of Deepcore.</span></div>
      <h3 class="kicker amber-k">Coming in Phase 2</h3>
      <ul class="can">
        <li>Deeper ship customization, and the interior</li>
        <li>Travel routes, Piloting and events in transit</li>
        <li>New asteroids and worlds, starting with this colony</li>
        <li>Export contracts flown by your ship's AI pilot</li>
        <li>A robot crew member who travels with you</li>
      </ul>
      <p class="dim">Your save is kept. The colony keeps running: level your skills and build a better ship for what's next.</p>
      <div class="rs-actions"><button class="btn amber" data-act="launch-close">Back to Deepcore Colony</button></div></div>`;
}
