# Deepcore — Game Design Document

Nov 21, 2026 · @David Alvarez · **Updated Dec 6, 2026 for v0.1 "The Colony"**

## Overview

Deepcore is a single-player browser idle game: you start as a miner on a far-sector asteroid colony and work toward your first starship. It plays like Melvor Idle, with a Star Citizen-inspired original universe. This doc is the rules source of truth for every coding session; `docs/PLAN.md` holds the decisions log (D1–D24) and `docs/SHIP.md` the full starship spec.

**Design pillars**

- **Every skill feeds another.** Mining feeds Refining, Refining feeds Crafting and Trading, and all of it feeds reputation and the ship.
- **Where you work matters.** Each colony has its own fee, reputation, ores and prices. You act only where you are, and you move on the map.
- **Zero friction when you return.** Players open the game now and then; every visit should pay off in seconds.
- **Credits speed you up, reputation unlocks you.** No one can buy their way through the game: there is no market buying and no buying ships or modules.

**Scope**

- **Phase 1 (v0.1, this release):** the colony loop (Mining, Refining, Crafting, Trading), quality, reputation, contracts, the queue, export runs to the other bases, and building a ship that launches off the asteroid. Arriving at the abandoned colony ends Phase 1 with a "Phase 2 is coming" screen; the save carries on.
- **Phase 2:** other asteroids (the better your ship, the further it goes), ship customization and interior, travel routes, Piloting, travel events, a robot crew member, and a crafting menu built for many more items. See the roadmap.

**Look and feel** come from the [mood board](https://claude.ai/artifact/RGDFRU2vuGAdGyoLCfPCyj): gritty industrial, retro pixel art, command-deck UI. Twelve colours, no exceptions (Void #07090D, Hull #121821, Steel #1E2733, Gunmetal #2F3B4A, Plate #5B6B7C, Bone #E6E0D2, Rust #A9532C, Copper #D9793F, Amber #F2A93B, HUD Cyan #4FD1E8, Signal Red #E0453A, Molten #FFD66B); Silkscreen for headings, VT323 for numbers, Chakra Petch for text; cut corners, no rounded cards. Deepcore is a working title.

## Screen structure (D22, D28)

- **Header:** DEEPCORE, the screen's name, the colony fee and your rank, Map, Settings, credits. There's no location: you're always at the main base (D28).
- **Action bar** under the header: what's running with live progress, level, momentum, amount made and time left; what's next in the queue; **Queue** (opens the Shift planner), **Log** (drop-down) and **Stop**. Red when idle. A second line shows the **export run** in flight, or that the ship is in the bay with orders ready.
- **Menu:** navigation only, revealed gradually (D29): a new player sees Mining, City Center and Inventory; Refining opens at oil mission step 2 (or Mining 5), Crafting and the Trade ring at step 3, the Hangar with the hangar bay, each with a toast and a NEW badge. Skills (Mining, Refining, Crafting, Trading) and Colony (City Center, Trade ring, Inventory, Hangar). Tapping a skill opens its page.
- **Screen:** each skill page shows every action for that skill as cards, first on the page. The map shows the bases and what each one is for; it doesn't move you.
- **Return screen** after time away, **launch overlay** for flights, and **Settings** (saves, preferences) sit on top of this.

## Core loop and skills

The loop is mine → refine → craft → sell, present or build. It ends at launching your ship. Every action repeats on a timer until it's stopped, runs out of inputs, or hits its time limit in the queue.

| Skill | What it does | Action time | Levels up |
| --- | --- | --- | --- |
| Mining | Ore, plus rough gems (1%, or 3% in level-50+ mines) | 3 s | +2% yield per level |
| Refining | Ore into bars; crude oil into ship fuel | 2 s | +2% speed per level |
| Crafting | Ship components, polished gems, jewelry, and **ship parts** (assembly) | 3 s (parts 10–60 min) | +2% speed per level |
| Trading | Runs your market stall | 3 s per sale | +3% stall speed per level; sells above market at normal speed |

**Shared rules**

- XP curve: RuneScape-style, scaled ×12; level cap 99. XP is per action and counts ore before the fee.
- **Momentum:** +5% output per 30 min on the same step, max +25%, from skill level 10; resets when the step changes.
- **Mine depletion:** 2% yield lost per 30 min in one mine, up to 15%; recovers 5% per 20 min while you work elsewhere.
- **Random events:** about 0.3% per action (3–4 an hour), 60% good, always small. Mining: rich vein, gem pocket, inspector visit, broken wheelbarrow, cave-in, tunnel critter. Refining: perfect pour, flare-up. Crafting: steady hands, tool slip. Assembly: steady hands (+3 quality), stripped bolt (−3). Stall: generous haggler, short-changed.

## Quality (D9)

Every mined, refined or crafted item has a **quality from 1 to 100**; inventory stacks by item and quality. Tiers for display: Crude 1–19, Rough 20–39, Standard 40–59, Fine 60–79, Superior 80–94, Masterwork 95–99, Perfect craft 100.

- **Ore:** each ore has a ceiling from 35 (copper) rising to 100 at palladium (Mining 75). At its level requirement, ore averages 65% of the ceiling; at mastery (40 levels above, never past 99) about 98%. Rolls spread ±15% of the ceiling.
- **Bars:** start from the average quality of the inputs. Refining keeps 80% at the requirement and 100% at mastery, with a 5–20% chance of a better pour (+5).
- **Crafted items:** start from the input average; Crafting rolls botched (×0.6), standard (×0.9), fine (×1.0) or masterwork (×1.0, +5). Low skill botches about 30% of the time; at mastery (50 levels above) fine and masterwork dominate. A **perfect craft** needs inputs of 95+ and a masterwork roll.
- **NPC refiner:** instant, keeps 40% of the bars, pours at 70% of input quality, no XP.
- **Value:** quality scales an item's value from ×0.75 (quality 1) to ×1.25 (quality 100).
- Recipes use the worst units first by default.

## Colonies, map and reputation

**One colony, three bases (D28).** The whole asteroid is **Deepcore Colony**, with one reputation and one fee. Its three **bases**:

- **Deepcore Base** (the main base): where everything happens. Every ore and bar on the asteroid, the Workshop, the Trade ring (stall and broker), City Center and the hangar.
- **Miners' Union Base** and **Corporate Base**: export destinations. They post export orders and pay above market; you don't work there.

The **asteroid map** (D15) shows the three bases, the **oil fields** (open with the oil depot) and the **abandoned colony** on a small rock off the night side (needs a ship). **Other asteroids**, with new ores and materials, are Phase 2: a reason to build a better ship.

| Base | Role | Pays extra for |
| --- | --- | --- |
| Deepcore Base (main) | Mining (all 13 ores, crude oil* included), refining (all 6 bars, ship fuel* included), crafting, trading, missions, hangar. Starting fee 60% | Only base with a broker; bars ×0.9 at the stall |
| Miners' Union Base | Export orders, 1.5 h round trip | Bars ×1.1, ship parts ×1.15 |
| Corporate Base | Export orders, 3 h round trip | Ore ×1.05, gems and jewelry ×1.3 |

\* Once the oil depot is open.

**Reputation** is one number for the whole colony: rank n needs 25,000 × n² (rank 10 = 2.5M). The fee falls in even steps from 60% to 10% at rank 10. Rank 4 opens the kit trader; home ranks 4 and 7 open Improved and Advanced ship parts. **Every rank also has a perk (D30, `src/data/ranks.ts`):** 1: +5% stall speed, Colony Rust livery · 2: +5% refining and crafting speed · 3: +4 h full-rate offline, Burnished Copper livery · 4: +5% mining speed · 5: +5% stall speed, Bone White livery · 6: +5% refining and crafting · 7: +4 h full-rate offline · 8: +5% mining, Signal Red livery · 9: +5% refining, crafting and stall · 10: the prestige award and, with it, Prestige Gold.

**Earning reputation**

- **Present goods** (City Center): 80% of value as reputation there, 20% back as credits.
- **Stall sales:** 20% of the item's value (not your price) as reputation there.
- **Broker** (home only): 60% of value in credits, 20% as home reputation.
- **Contracts:** repeatable contracts pay 80% of value as reputation; the oil depot chain pays 10k–40k per step.
- **Export runs:** 80% of value as reputation when the ship is back.
- Inspector visits (random event): +150.

**Prestige reward (D7, D11):** home rank 10 **and** the oil depot chain done award a **government vessel** (hull, engines, cockpit, landing gear, nose and wings at Improved tier, quality 50, where better than yours: about 50% arrival odds) and a **work robot** (+25% speed on every action).

## Economy

There's **no market buying** in v0.1 (D3): every good is self-made, so reputation can't be bought. Kits are the one thing for sale.

**Ways to cash out**

| Channel | Credits | Reputation | Speed | Where |
| --- | --- | --- | --- | --- |
| Stall | Your price × local demand × quality | 20% of value | One sale at a time | Trade ring, any colony |
| Broker | 60% of value | 20%, to home | Instant | Trade ring, home only |
| Present | 20% of value | 80% of value | Instant | City Center, any colony |
| Contracts | 130% of value | 80% of value | When filled | City Center task board |
| Export runs | 150% of value × the base's demand | 80% of value | 1.5–3 h flight, alongside the queue | Hangar |

**The stall (D14)**

- Up to **six wares** on display, sold one unit at a time **in list order**.
- Shown as a **stall picture** (D29): striped awning, counter and six spots (spot 1 sells first). Tap a spot to set its price or pick goods for it.
- Each ware has a **price slider** that starts at market price (100%), from 25% to 300%.
- Sale speed = e^((n − p) / n), capped at 3×, where p is your price and n the **normal-speed price**: 100% at Trading 1, rising 0.25% per level to about 124.5% at 99. Credits per hour peak at n; lower sells faster, higher slower.
- Each sale gives 5 + 10% of its credits as Trading XP.
- Running the stall is an action (it can be queued).

**Kits** multiply mining yield; the best one you can use is equipped. Bronze and Steel kits come from the oil depot chain; the kit trader (rank 4 in a colony) sells them all:

| Kit | Mining level | Yield | Price |
| --- | --- | --- | --- |
| Starter | 1 | ×1.0 | — |
| Bronze | 12 | ×1.1 | 2,500 |
| Steel | 28 | ×1.2 | 8,000 |
| Cobalt Steel | 50 | ×1.3 | 25,000 |
| Ferro-Titanium | 75 | ×1.4 | 60,000 |
| Gravsteel | 85 | ×1.5 | 150,000 |

**Credit sinks:** kits, ship install fees (2,500 / 50,000 / 250,000 per part by tier, plus systems), crash repairs, **colony works upgrades** and **bought liveries** (D30).

**Colony works upgrades (D30, City Center → Upgrades, `src/data/upgrades.ts`):** Drill bits (mining), Furnace lining (refining), Workbench (crafting), Stall sign (stall). Five levels each, +5% speed per level; prices 1,500 / 6,000 / 20,000 / 50,000 / 120,000. Level n needs that skill at 10 × n.

**Speed bonuses (D30, `src/engine/perks.ts`):** rank perks, upgrades and skill milestones (+2% for that skill every 10 levels) add together; the fresh-shift boost (×1.25) and the robot (×1.25) multiply on top.

## City Center and contracts

City Center (mood board) has four desks (Mission desk, Task board, Present ore, and Upgrades, D30):

- **Mission desk:** the **oil depot chain**, the Authority's story contract. It teaches every skill and opens the hangar and the oil fields.

  | Step | Deliver | Reward |
  | --- | --- | --- |
  | 1. Ore for the depot | 600 copper + 600 tin | 10,000 rep, 2,000 Mining XP, Bronze Kit |
  | 2. Bronze for the scaffold | 300 bronze bars | 15,000 rep, 1,500 credits, 3,000 Refining XP, **hangar bay opens** |
  | 3. Fittings for the pumps | 100 bronze fittings + 40 steel plating | 25,000 rep, 4,000 credits, 3,000 Crafting XP, Steel Kit |
  | 4. Open for business | Sell 25,000 credits of self-made goods at your stall (sales during this step count) | Depot token |
  | 5. Hand in the token | The depot token | 40,000 rep, **oil depot + oil fields** |

- **Task board:** 3 repeatable contracts every 8 hours (300 ore or 100 bars of things you can already make). After a delivery the board **rests 1 hour**: nothing else can be delivered, then the delivered slot gets a new contract (D29). Reward 130% of value in credits plus 80% as reputation.
- **Present ore:** donating, presented to the colony government. Amounts start at 1; All fills in the stack.
- **Your standing:** the colony rank, the fee as "the colony keeps X% of your ore", the next rank's unlock, and a **rank ladder** (every rank's standing, fee and unlocks) (D29).

## The queue and the Shift planner (D13, D23, PLAN.md 3a)

- Actions are start/stop. Queued steps can have a **time limit**; a mining step needs one when steps follow it, since mining never runs out. Refining, crafting and selling also end when inputs or wares run out.
- **Slots:** 1 at the start; the **Shift Scheduler** adds a 2nd and the **Nav Computer** a 3rd (both built in Ship assembly).
- **Export runs** are the secondary action: they fly alongside the queue and never take a slot (D28).
- The **Shift planner** (Queue button) shows each slot with its own time limit, reorder and remove, and a forecast per step (start → end, expected output and quality, inputs used) with warnings ("runs out of Tin at 08:39", "won't run: needs Crafting 10") and the plan's finish time. The forecast uses average rolls.

## The starship (summary; full spec in `docs/SHIP.md`)

- **9 exterior parts:** hull, engines, cockpit, landing gear (needed to launch), nose, wings (also count toward odds), mining rig (up to +15% mining speed), paint (up to −50% repair bills), lights (turn up to 60% of crashes into turn-backs). Plus 2 systems: Shift Scheduler and Nav Computer. Interior comes later.
- **Building:** Ship assembly in the Workshop, once the hangar is open. Three tiers: **Basic** (Crafting 10, 2,500 cr, scrap-metal builds straight from bronze and steel bars), **Improved** (Crafting 25, home rank 4, 50,000 cr, +12 quality) and **Advanced** (Crafting 45, home rank 7, 250,000 cr, +25 quality). Assembly is a Crafting action that rolls quality from the inputs.
- **Fuel:** mine **crude oil** (Mining 10, after the oil depot), refine 2 oil → 1 **ship fuel** (Refining 10). Fuel per trip: leaving the asteroid 200, an export run 20, × (1.3 − 0.6 × engine quality %).
- **Launching** (Hangar flight deck): arrival chance = ship rating (weighted quality of the six flight parts) ÷ trip danger, from 5% to 95%. One roll; fuel always spent. Failures: 75% turn back, 15% encounter (salvage, ore cache, debris, pirates), 10% crash. A crash shows **"Ooopsie, we crashed. Damage report"**: flight parts lose 3–10 quality (landing gear softens it) and a repair bill (10% of each part's fee, cut by paint) must be paid before launching again.
- **Arriving** at the abandoned colony shows the **Phase 2 screen**; the save is kept.

## Export runs (D28)

The secondary action: it runs alongside the queue without a slot and finishes offline.

- **Orders:** the Miners' Union Base and the Corporate Base each post 3 orders every 8 hours, for things you can already make, of the kinds that base pays extra for (Union: bars and ship parts; Corporate: ore, gems, jewelry). Sizes: 300 ore, 80 bars, 25 parts, 8 gems or jewelry.
- **Needs:** a ship with hull, engines and cockpit installed (no landing gear: it docks), no repairs due, the goods, and belt-hop fuel (20 × the engine factor). One run at a time.
- **Flight:** Miners' Union 1.5 h, Corporate 3 h, round trip. Always safe in v0.1. You can't launch off the asteroid while the ship is out.
- **Pay:** when the ship is back: 150% of the goods' value × the base's demand in credits, plus 80% of value as reputation.
- **Where:** the Hangar's Export runs panel; the action bar's second line shows the run.

## Idle systems and the return screen

**Offline progress:** on return, time away is played through the engine (first 24 h fully, +4 h at ranks 3 and 7; the next 48 h at half; nothing after that).

**Fresh shift (D30):** back after 4 h or more, every action runs 25% faster for 30 minutes. The return screen and the action bar show it.

**Notifications (D30):** opt-in in Settings: a browser notification when the queue runs out while the tab is in the background. A background tab that wakes after more than a minute counts the gap the same way.

**Return screen** (mood board "While you were away"), about 4 s, tap to skip:

1. "Welcome back, miner." and time away (noting any half-speed time).
2. Credits earned; ore mined / colony fee / you keep; other items made or used.
3. Skill bars fill; a level-up turns the card amber with a "LEVEL N!" burst and a sound.
4. Event cards flip in: good ones bright, bad ones grey with "Already taken"; repeats grouped.
5. Best of the shift.
6. Next goal with progress, timers, then **Collect all**, go to the goal, or **Change action**.

**Intro:** a new game opens with Superintendent Hale's welcome, a short dialogue on the arrivals deck: you're a new contract miner; the rig mines while you're away; the Colony's 60% fee and how standing lowers it; the unfinished oil depot means nothing flies; build a ship and cross to the abandoned colony on the night-side rock, which went quiet years ago. You tap your replies; Skip is always there, and Settings can replay it. It ends on "Start mining copper".

**Mission briefing:** the first time you open the Mission desk, **Administrator Silas Varn** (Colony Administrator, who gives the colony's missions) briefs you: one colony with three bases (Deepcore Base is the heart; the Miners' Union pays for bars and ship parts; the Corporate Base belongs to **the Combine**, the company that built the colony, and pays for ore and gems); every ship in the sky is a Combine lease, and the colony charter says a colonist's ship is built here, part by part (why ships can't be bought, D6); the nine parts and tiers; hull, engines and cockpit fly exports; no depot, no fuel; the oil depot steps; and the reserve vessel at rank 10 (the prestige reward). Replayable from the Mission desk and Settings. Both dialogues live in `src/ui/views/dialogue.ts`.

**Lore names:** Superintendent Hale (mine superintendent), Administrator Silas Varn (Colony Administrator), the Combine (the corporation behind the Corporate Base and every leased hull).

**Starter task (D30):** Superintendent Hale's first job, *Prove your worth*: 25 copper (about 3 minutes) for 250 credits, 2,500 standing and 1,500 Mining XP. It sits above the oil depot chain on the Mission desk.

**First-run guidance:** a "Next goal" card follows the starter task, then the oil depot chain, then the Shift Scheduler, the ship's parts, fuel and the launch, then home rank. It can be hidden in Settings. **One-tap goals (D30):** when you're idle, its button starts the action it names ("▶ Mine Copper"); turn-ins hand in from the card.

**Records (D30, menu → Records, opens with the first achievement):** best quality and amount made per item, stall sales, and 17 achievements that pay credits when earned (`src/engine/records.ts`). Masterwork (quality 80+) also unlocks the Hazard Amber livery.

**Liveries (D30, Hangar → Paint shop, `src/data/liveries.ts`):** cosmetic ship colours from the 12-colour palette; they change only the look (the Paint *part* still cuts repair bills). Yard Grey (free); Colony Rust, Burnished Copper, Bone White, Signal Red (ranks 1, 3, 5, 8); HUD Cyan 20,000 cr and Void Black 75,000 cr; Hazard Amber (Masterwork); **Prestige Gold** (full prestige: rank 10 and the oil depot). The ship shows its livery in the hangar and in flight.

**Saves:** saved in the browser every second; versioned format with migration; damaged saves fall back to a backup slot (refreshed every 30 min and before any import or reset); export/import as a `DEEPCORE:` code. Clock changes on the device can cheat offline time; accepted for now.

## Data tables

Values are in credits. First-pass numbers; the balance sim (`npm run sim`) checks pacing.

**Ores**

| Ore | Mining level | Yield per action | XP | Value | Use |
| --- | --- | --- | --- | --- | --- |
| Copper | 1 | 1.0 | 5 | 2 | Wiring, starter ore |
| Tin | 5 | 0.95 | 7 | 3 | Bronze, with copper |
| Iron | 12 | 0.85 | 10 | 5 | Steel, hull plating |
| Nickel | 20 | 0.8 | 13 | 7 | Steel alloys |
| Cobalt | 28 | 0.7 | 17 | 9 | Power cells |
| Silicate | 33 | 0.65 | 19 | 4 | Viewport glass |
| Ferrocite | 40 | 0.55 | 24 | 15 | Engine coils |
| Titanium | 50 | 0.4 | 30 | 20 | Ship frames |
| Gravium | 58 | 0.35 | 36 | 30 | Gravity drives |
| Cryolite | 65 | 0.3 | 40 | 12 | Coolant |
| Palladium | 75 | 0.22 | 50 | 45 | Electronics, jewelry |
| Nullstone | 85 | 0.1 | 75 | 1 | Joke ore: XP and bragging rights |
| Crude oil | 10 | 1.0 | 8 | 2 | Ship fuel (after the oil depot) |

Rough gem: value 40 (from mining).

**Bars**

| Bar | Refined from | Refining level | XP | Value |
| --- | --- | --- | --- | --- |
| Bronze | 1 Copper + 1 Tin | 1 | 10 | 10 |
| Steel | 2 Iron + 1 Nickel | 15 | 25 | 34 |
| Cobalt Steel | 1 Steel + 2 Cobalt | 30 | 45 | 104 |
| Ferro-Titanium | 2 Titanium + 1 Ferrocite | 50 | 70 | 110 |
| Gravsteel | 1 Palladium + 2 Gravium | 70 | 110 | 210 |
| Ship fuel | 2 Crude oil | 10 | 12 | 8 |

**Crafting recipes** (ship components and jewelry; ship parts are in `docs/SHIP.md`)

| Item | Type | Crafting level | Made from | XP | Value |
| --- | --- | --- | --- | --- | --- |
| Bronze fittings | Ship component | 1 | 2 Bronze | 15 | 30 |
| Steel plating | Ship component | 10 | 2 Steel | 35 | 90 |
| Cargo hold section | Ship component | 15 | 3 Bronze + 2 Steel | 50 | 140 |
| Hull frame section | Ship component | 30 | 2 Steel + 2 Cobalt Steel | 95 | 360 |
| Power core cell | Ship component | 35 | 3 Cobalt + 1 Cobalt Steel | 70 | 190 |
| Life support module | Ship component | 50 | 1 Ferro-Titanium + 3 Silicate | 85 | 180 |
| Engine coil | Ship component | 65 | 1 Ferro-Titanium + 2 Cryolite | 105 | 200 |
| Nav circuit | Ship component | 75 | 1 Palladium + 2 Silicate | 120 | 120 |
| Polished gem | Jewelry | 1 | 1 Rough gem | 20 | 90 |
| Bronze gem ring | Jewelry | 10 | 1 Polished gem + 1 Bronze | 40 | 150 |
| Steel gem amulet | Jewelry | 25 | 1 Polished gem + 2 Steel | 65 | 240 |
| Gravsteel gem circlet | Jewelry | 70 | 2 Polished gems + 1 Gravsteel | 160 | 600 |

## Pacing (twice-a-day player, balance sim)

| Milestone | Sim result (5 seeds) |
| --- | --- |
| Oil depot chain done | day 5 |
| Shift Scheduler | day 4.5 |
| Basic ship (all six flight parts) | day 9.5 |
| First launch | day 10 at ~30% |
| Arrival (Phase 1 ending) | ~day 10–11 (kept for v0.1, D25) |
| Skills at day 21 | Mining 53, Refining 45, Crafting 29, Trading 20 |

## Roadmap

1. **The Colony (v0.1):** everything above.
2. **First Flight:** travel routes and odds by destination, Piloting, events in transit, the abandoned colony and new asteroids, the ship interior, deeper ship customization, a buyable robot crew member who travels with you, and a Workshop built for many items (categories, filters, search).
3. **Three paths:** trader empire (inward to the rich center), explorer (outward past the belt, survival tools), fighter (bounties, monster hunts, conquering asteroids); weapons and armor to craft.
4. **War events:** opt-in wars between advanced races; a combat score unlocks the hidden General skill.

Later ideas: 30–40 more ores found by traveling, rare-ore asteroids with a rich-vein bonus, limited ship cargo that grows with upgrades, a possible multiplayer economy, market buying (needs a "bought goods" tagging design first).

## Open decisions

- [x] Arrival pacing: keep ~10–11 days for v0.1 (D25).
- [ ] Should a running action keep going when you move to another colony? (It does today.)
- [ ] Final game title.
- [ ] Task board bids for NPC refining jobs.
- [ ] Encounter tables and destinations for Phase 2 travel.
