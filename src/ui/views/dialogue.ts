import { esc } from '../format';
import { administratorPortrait, superintendentPortrait } from '../pixel';

// Story dialogues: a character talks, you tap your reply to move on.
// - Superintendent Hale's welcome plays once on a new game.
// - Administrator Varn's briefing plays the first time you open the Mission desk.
// Settings can replay both; the Mission desk can replay Varn's.

export interface Beat {
  /** What the character says. */
  line: string;
  /** Your reply, tapped to move on. The last beat has none: it ends on the dialogue's end button. */
  reply?: string;
}

export type DialogueId = 'hale' | 'varn';

export interface Dialogue {
  id: DialogueId;
  /** Short name on each line. */
  speaker: string;
  name: string;
  kicker: string;
  subtitle: string;
  portrait: () => string;
  beats: readonly Beat[];
  end: string;
}

export const DIALOGUES: Record<DialogueId, Dialogue> = {
  hale: {
    id: 'hale',
    speaker: 'Hale',
    name: 'Superintendent Hale',
    kicker: 'Deepcore Colony // Arrivals deck',
    subtitle: 'Mine superintendent · twenty-two years on the rock',
    portrait: superintendentPortrait,
    end: 'Start mining copper',
    beats: [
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
        line: 'Fuel. The oil depot never got finished, so nothing on this rock flies. That’s Administrator Varn’s project: once you’ve got some ore, go see him at the Mission desk in City Center. Smelt ore at the refinery, craft at the workshop, sell what you don’t need at your stall in the Trade ring.',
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
    ],
  },
  varn: {
    id: 'varn',
    speaker: 'Varn',
    name: 'Administrator Silas Varn',
    kicker: 'Deepcore Colony // City Center',
    subtitle: 'Colony Administrator · gives the colony’s missions',
    portrait: administratorPortrait,
    end: 'Accept the mission',
    beats: [
      {
        line: 'Ah, the new contract. Silas Varn, Colony Administrator. I keep this rock fed, breathing and on the Combine’s good side, mostly in that order. Hale tells me you can swing a drill.',
        reply: 'He said you’d have work for me.',
      },
      {
        line: 'First, know where you stand. Deepcore is one colony with three bases. This one, Deepcore Base, is the heart: every seam, every furnace, the Trade ring, and the only hangar bay worth the name.',
        reply: 'And the other two?',
      },
      {
        line: 'The Miners’ Union Base, an hour and a half round trip along the belt. They live on bars and ship parts and pay above market for both. Stubborn people, honest weights.',
        reply: 'And the third?',
      },
      {
        line: 'The Corporate Base, three hours out. The Combine built this colony and has never let us forget it. They pay well for raw ore and for anything that sparkles: gems, jewelry. Their orders come and go, so check them often.',
        reply: 'How do I get goods out there?',
      },
      {
        line: 'You fly them. Which is the problem. Every hull in this sky belongs to the Combine: the hauler that brought you, their shuttles, all of it. They lease, they never sell. And the colony charter is plain: a colonist’s ship is built here, by colonist hands, part by part.',
        reply: 'So I build my own.',
      },
      {
        line: 'Nine parts: hull, engines, cockpit, landing gear, nose, wings, mining rig, paint and lights, plus the systems that run them. Scrap metal gets you a Basic frame; Improved and Advanced parts take skill and standing. Hull, engines and cockpit will carry cargo to the other bases. Leaving the rock takes the lot.',
        reply: 'And fuel?',
      },
      {
        line: 'That’s the rub. The oil depot by the fields was half built when the money ran out. No depot, no fuel. No fuel, no flights. Finishing it is your mission.',
        reply: 'What do you need?',
      },
      {
        line: 'Copper and tin for the foundations. Bronze for the scaffold. Fittings and plating for the pumps. Then show me you can trade: sell twenty-five thousand credits of your own goods and the depot token is yours. Every step opens something: mining kits, the hangar, the oil fields.',
        reply: 'And if I see it through?',
      },
      {
        line: 'Then you’ll have the colony’s standing, and that counts for more than credits. Reach rank ten and I’ll sign over the vessel the colony keeps in reserve, with a work robot besides. Now: copper and tin. The desk is yours.',
      },
    ],
  },
};

export function dialogueView(id: DialogueId, step: number): string {
  const d = DIALOGUES[id];
  const n = Math.min(step, d.beats.length - 1);
  const beat = d.beats[n]!;
  // Only your last reply stays on screen, so the speaker's face and new line stay in view.
  const said = n > 0 ? `<p class="in-line you dim-line"><b>You</b>${esc(d.beats[n - 1]!.reply ?? '')}</p>` : '';
  const act = beat.reply
    ? `<button class="btn ghost in-reply" data-act="dlg-next">${esc(beat.reply)}</button>`
    : `<button class="btn amber" data-act="dlg-end">${esc(d.end)}</button>`;
  return `<div class="rs" role="dialog" aria-modal="true" aria-label="${esc(d.name)}"><div class="rs-panel in-panel">
    <div class="in-top">
      <div class="in-face">${d.portrait()}</div>
      <div><small class="kicker">${esc(d.kicker)}</small>
        <h2 class="rs-title">${esc(d.name)}</h2>
        <p class="dim">${esc(d.subtitle)}</p></div>
      <button class="btn ghost sm in-skip" data-act="dlg-skip">Skip</button>
    </div>
    <div class="in-log">${said}<p class="in-line hale" aria-live="polite"><b>${esc(d.speaker)}</b>${esc(beat.line)}</p></div>
    <div class="in-acts"><span class="dim num">${n + 1} / ${d.beats.length}</span><button class="btn ghost sm in-skip-m" data-act="dlg-skip">Skip</button>${act}</div>
  </div></div>`;
}
