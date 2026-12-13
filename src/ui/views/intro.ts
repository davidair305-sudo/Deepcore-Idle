import { esc } from '../format';
import { superintendentPortrait } from '../pixel';

// The superintendent's welcome: a short dialogue that sets up the story and
// the basics (mining runs while you're away, the fee, standing, the oil
// depot, the ship). Plays once on a new game; Settings can replay it.

export interface IntroBeat {
  /** What Superintendent Hale says. */
  line: string;
  /** Your reply, tapped to move on. The last beat has none: it ends on "Start". */
  reply?: string;
}

export const INTRO: readonly IntroBeat[] = [
  {
    line: 'So you’re the new contract miner off the ore hauler. Welcome to Deepcore Colony, the last rock in the sector with a working smelter. I’m Hale, mine superintendent.',
    reply: 'Glad to be here. Where do I start?',
  },
  {
    line: 'Where everyone starts: the copper seam. Set your rig on a seam in the Mining quarter and it keeps cutting whether you’re standing over it or not.',
    reply: 'Even while I’m off shift?',
  },
  {
    line: 'A full day at full pace, then two more at half before the rig idles out. Check in twice a day and you’ll do fine. Mind you, the Colony takes its cut of every load. Sixty percent, for a nobody.',
    reply: 'Sixty percent?!',
  },
  {
    line: 'Earn some standing and it comes down, all the way to ten. You earn it by presenting goods at City Center and doing the Colony’s work. Credits make you comfortable. Standing is what opens doors here.',
    reply: 'What work needs doing?',
  },
  {
    line: 'Fuel. The oil depot never got finished, so nothing on this rock flies. The Mission desk needs copper and tin, then bronze bars from the refinery, then fittings from the workshop. Sell what you don’t need at your stall in the Trade ring.',
    reply: 'And once the depot’s pumping?',
  },
  {
    line: 'The hangar opens. Half this colony is hoarding scrap for a ship of their own. Build one, burn some fuel, and you’re off this rock.',
    reply: 'Off to where?',
  },
  {
    line: 'See that smaller rock out the window, on the night side? There was a colony there. It went quiet years back: no beacons, no calls. A few have tried the crossing since. None called home. A junk ship might make it. Probably won’t.',
    reply: 'Then I’ll build a better one.',
  },
  {
    line: 'Now you sound like a lifer. Better ore makes better bars, better bars make better parts, and better parts get you there alive. Go swing a drill, miner.',
  },
];

export function introView(step: number): string {
  const n = Math.min(step, INTRO.length - 1);
  const beat = INTRO[n]!;
  // Only your last reply stays on screen, so Hale's face and his new line stay in view.
  const said = n > 0 ? [`<p class="in-line you dim-line"><b>You</b>${esc(INTRO[n - 1]!.reply ?? '')}</p>`] : [];
  const act = beat.reply
    ? `<button class="btn ghost in-reply" data-act="intro-next">${esc(beat.reply)}</button>`
    : `<button class="btn amber" data-act="intro-start">Start mining copper</button>`;
  return `<div class="rs" role="dialog" aria-modal="true" aria-label="Welcome to Deepcore Colony"><div class="rs-panel in-panel">
    <div class="in-top">
      <div class="in-face">${superintendentPortrait()}</div>
      <div><small class="kicker">Deepcore Colony // Arrivals deck</small>
        <h2 class="rs-title">Superintendent Hale</h2>
        <p class="dim">Twenty-two years on the rock</p></div>
      <button class="btn ghost sm in-skip" data-act="intro-skip">Skip</button>
    </div>
    <div class="in-log">${said.join('')}<p class="in-line hale" aria-live="polite"><b>Hale</b>${esc(beat.line)}</p></div>
    <div class="in-acts"><span class="dim num">${n + 1} / ${INTRO.length}</span><button class="btn ghost sm in-skip-m" data-act="intro-skip">Skip</button>${act}</div>
  </div></div>`;
}
