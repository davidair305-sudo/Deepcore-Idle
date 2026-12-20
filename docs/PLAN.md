# Deepcore — Release Plan (v0.1 "The Colony")

Written 2026-11-23 in a planning session. Read this together with `docs/GDD.md` (the rules source of truth) at the start of every work session. Where this plan and the GDD disagree, **this plan's decisions log (section 6) wins** until the GDD is updated. Update the checkboxes as sessions finish.

Sources reviewed: the GDD, the v9 playable prototype (single HTML artifact), the mood board, and a pacing simulation (`tools/pacing_sim.py`).

---

## 1. Review findings

> **Historical (sections 1–3a):** this is the planning-session snapshot from Nov 23. Many proposals here changed later; the **decisions log (section 6)**, `docs/GDD.md` and `docs/SHIP.md` describe the game as built. Read those first.

### A. Release blockers

| # | Problem | Fix |
| --- | --- | --- |
| A1 | **No codebase.** The game is a single HTML artifact and the repo is empty. | S1: scaffold the TypeScript project and port the engine. |
| A2 | **Debug controls ship to players.** "+1 hour", ×10/×100 speed and "Fast-forward" are in the main UI, and offline time is multiplied by the saved test speed (`step(el*S.speed)`). | Dev-only flag; speed never touches offline time. |
| A3 | **Saves are fragile.** One localStorage key, no versioning, export or backup. | Versioned save, migrations, export/import, backup slot. |
| A4 | **The depot token is nearly free** via resold bought goods. | Resolved: market buying removed (D3). |
| A5 | **Credits can buy reputation** (buy → refine → donate). | Resolved: market buying removed (D3). |
| A6 | **Credits have nothing to buy.** | Module installation fees, launch repairs and kits become the credit sinks (section 2). |
| A7 | **The ship is the v0.1 goal but isn't designed yet.** | Quality system (section 3) + S6 design pass. |
| A8 | **The ship takes too long at current numbers.** With XP ×12, Mining 65 (cryolite, for engine coils) is ~155 h of pure mining and Mining 75 (palladium) ~345 h. | The quality system splits "can launch" from "likely to arrive". Tune so a decent-odds ship lands in 2–3 weeks (see A9). |
| A9 | **Twice-a-day play means only ~2 action switches a day.** You have one action slot, so a 12 h stretch is all mining *or* all refining. Mine → refine → craft would advance one step per check-in, and the 2–3 week target becomes ~30–40 decisions in total. | **Proposed: an action queue** (e.g. "mine 3,000 copper → refine all bronze → craft fittings"), 3 slots at the start, offline-aware. Without it the target pacing doesn't work. |

Hours of pure mining to reach a level, by XP multiplier:

| Multiplier | Level 30 | Level 50 | Level 65 | Level 75 | Level 99 |
| --- | --- | --- | --- | --- | --- |
| ×12 (current) | 12 | 51 | 155 | 345 | 2,058 |
| ×8 | 8 | 34 | 103 | 230 | 1,372 |
| ×6 | 6 | 26 | 77 | 173 | 1,029 |

### B. Doc vs prototype

| # | Issue | Ruling |
| --- | --- | --- |
| B1 | The doc says the engine unlocks belt hops; the prototype switches freely. | **Free switching in Phase 1** (D2). |
| B2 | The prototype makes selling your one action. | Keep for v0.1; the action queue (A9) softens it. |
| B3 | Offline replays each action instead of using formulas. | Acceptable; cap steps. |
| B4 | Rough gem value isn't in the GDD (prototype: 40). | Add to GDD. |
| B5 | GDD open-decision checkboxes are stale. | Tidy at S8. |
| B6 | GDD robots live in bunks and mine at half rate; the new reward robot gives +25% speed to every action. | The reward robot replaces bunk robots for v0.1 (D8). |

### C. Pacing that already works (from the sim, 24/7 play)

- Oil chain step 1: ~2.6 h. Step 3 level gates: ~11 h.
- Max home rank: ~122 h of game time if you donate everything (~7–10 days at twice-a-day check-ins).

### D. Smaller issues (fix during the port)

- Prune old `tasks.done` keys; remove the `window.claude.hot` hooks; add first-run guidance; replace the text-line return screen.

---

## 2. v0.1 scope

**Goal of v0.1:** the player levels every skill, builds a spacecraft and **launches off the home asteroid**. A junk ship can launch but almost never arrives; arriving triggers the v0.1 ending and the start of Phase 2.

**In:**
- Mining, Refining, Crafting, Trading at the main base; export runs to the two other bases (D28).
- Reputation and fees; ranks gate the kit trader (rank 4) and the launch modules.
- Selling: stall, broker, donate. **No market buying** (D3).
- Kit trader (kits can't be resold or donated, so this is safe).
- Oil depot chain, repeatable contracts.
- Depletion, momentum, random events, offline progress (24 h + 48 h).
- **Action queue** (A9, proposed).
- **Item quality 1–100** on everything mined, refined and crafted (section 3).
- **Starship:** hangar, the 4 launch modules built from crafted parts (+ a credit install fee), ship quality, and a launch roll.
- **Minimal fuel:** extract oil at the depot, refine it into fuel; every launch burns fuel.
- **Prestige reward:** home rank 10 **and** the oil depot chain done → an awarded ship and a robot (+25% speed on every action) (D7).
- Return screen, first-run guidance, save export/import, mobile layout.
- Launch screen, failure outcomes, and an "arrived — Phase 2 coming" ending that keeps the save.

**Parked (backlog, not v0.1):**
- Ship interior.
- Buying a robot companion that travels with you (Phase 2).
- Ship customization depth, travel methods, travel random events, other asteroids and worlds, Piloting, export contracts, task board bids.
- **Crafting menu at scale** (raised 2026-12-06): once weapons, armor and more arrive in Phase 2, the Workshop needs grouping (categories, collapsible sections), filters (craftable now, by material, by tier) and search, plus clear item identity (icons, tags). Phase 1 keeps simple sections.
- Market buying (if it returns, it needs the tagging design).

---

## 3. Quality system (proposed — finalize numbers in S6)

Every mined, refined or crafted item has a **quality from 1 to 100**. Same item, different quality: inventory stacks by item + quality.

**Quality tiers** (names for display; the number is what counts):

| Quality | Tier |
| --- | --- |
| 1–19 | Crude |
| 20–39 | Rough |
| 40–59 | Standard |
| 60–79 | Fine |
| 80–94 | Superior |
| 95–99 | Masterwork |
| 100 | Perfect craft |

**Where quality comes from:**
1. **Ore:** each ore has a **quality ceiling** set by its level (copper is low, palladium high; only top ores can feed a 100). Mining skill above the ore's requirement moves your rolls toward that ceiling.
2. **Bars:** start from the average quality of the input ores. Refining skill sets how much quality is kept, with a chance of a better pour.
3. **Parts and modules:** start from the average quality of the inputs. Crafting skill rolls an outcome tier, which gives a chance of a better result within the same item:

   | Outcome | Quality vs inputs | Chance at low skill | Chance at high skill |
   | --- | --- | --- | --- |
   | Botched | ×0.6 | high | ~0 |
   | Standard | ×0.85 | most | some |
   | Fine | ×1.0 | low | most |
   | Masterwork | ×1.0, +5 | ~0 | some |

   **Perfect craft (100)** needs top-ceiling materials *and* a masterwork roll at very high skill.
4. **Module material tiers:** each launch module can be built from parts of any metal tier (a bronze hull frame up to a gravsteel hull frame). The tier sets the ceiling, so a full early ship is buildable but capped low. This adds variants to the recipe table (S6).
5. **Recipe input choice:** when crafting, the player picks "lowest quality first" or "highest quality first".

**Ship quality → launch odds:**
- Ship quality = the average quality of the 4 launch modules (hull frame, power core, life support, engine).
- **Arrival chance = ship quality %, never below 5% and capped at 95%.** A junk ship is a 5% gamble; a perfect ship is 95%.
- Every launch burns fuel and rolls once at launch (the GDD's travel rule).
- **Failures** (using the GDD failure split): turn back (lose the fuel); encounter (a small good or bad event); crash (back at home, and a module loses quality or needs a credit repair).
- Sale value scales with quality (e.g. ×0.75 at 1 to ×1.25 at 100; tune in S6).

**Pacing target** (D5: 2–3 weeks, checking in twice a day):

| Milestone | Target |
| --- | --- |
| First (junk) launch possible | ~3–5 days |
| Awarded ship (rank 10 + oil chain) | ~1.5–2 weeks |
| A self-crafted ship at ~50% odds | ~2–3 weeks |
| Perfect ship | long-term chase, Phase 2+ |

### 3a. Action queue slots come from the ship (proposed specifics)

The ship's computer runs your shift schedule, so queue slots are ship upgrades. You build them in the hangar like any module.

| Slots | Unlocked by | When (target) |
| --- | --- | --- |
| 1 (no queue) | Start | Day 1, hands-on |
| 2 | **Shift Scheduler**: the first hangar install, built from early parts (bronze fittings + steel plating) | ~Day 2, around oil chain step 3 |
| 3 | **Nav Computer** upgrade (the GDD module: shows which colony pays best per item) | ~Week 1 |

- Actions are start/stop. A queued step can have a **time limit** (e.g. "mine copper for 6 h"); a mining step needs one when steps come after it, since mining never runs out. Refining and crafting can also end when inputs run out. The queue obeys the 24 h + 48 h offline cap (decision D13).
- So the hangar must open early (proposed: after oil chain step 2, not at rank 5); the launch modules are where the rank gates sit.
- Export runs are in v0.1 (D28): the secondary action, flown by your own ship alongside the queue.

---

## 4. Tech plan (decided: TypeScript)

- **Vite + TypeScript**, no framework. Deploy as a static site to **GitHub Pages** via GitHub Actions.
- `src/engine/`: pure, deterministic rules (injectable RNG and clock), unit-tested with Vitest. Items are modeled with quality from day one.
- `src/ui/`: the screens. `src/data/*.ts`: data tables from the GDD.
- Balance sim in TypeScript on the real engine (`src/sim/`, `npm run sim`), run in CI. It simulates a twice-a-day player, not 24/7 play.
- Save: `{ version, state }` JSON, migrations, export/import, backup slot.
- Dev panel only in dev builds or with `?dev=1`.

---

## 5. Work sessions

Each session ends with tests passing, a commit and push, and these checkboxes updated.

- [x] **S1 — Scaffold + data.** Vite/TS/Vitest, lint, CI, Pages deploy, `CLAUDE.md`, data tables, XP curve, ranks and fees, item-with-quality model and inventory stacks, with tests.
  - Done 2026-11-23. Lint is TypeScript strict mode for now (no ESLint). The GitHub Pages deploy needs Pages enabled (Settings → Pages → Source: GitHub Actions) and runs from `main`. The page is a placeholder that shows the data tables.
- [x] **S2 — Core engine.** Action loop + **action queue**, mining (yield, fee, kit, momentum, depletion, gems, ore quality), refining and crafting with quality rolls, NPC refiner, random events, offline progress with the cap.
  - Done 2026-11-23. Engine files: `state.ts`, `actions.ts` (rates, requirements, queue, NPC refiner), `tick.ts` (time loop), `qualityRules.ts`, `randomEvents.ts`, `offline.ts`, `rng.ts`. 48 tests.
  - Quality note: mastery is 40 levels above an item's requirement (50 for crafting), but never past level 99, so palladium and other top-tier items can still reach full quality. First check: day-one bronze fittings come out at quality ~4–11, which fits the "junk ship ≈ 5%" target.
  - Deferred: hull frame "silver lining" events (need modules, S7); the return-screen summary of an advance (S5); the stall as a queue action (S3).
- [x] **S3 — Economy engine.** Stall pricing curve, broker, donate (with quality-scaled value), kit trader, oil chain, repeatable contracts. Twice-a-day balance sim in CI.
  - Done 2026-11-23. Files: `value.ts`, `stall.ts`, `market.ts`, `contracts.ts`; sim in `src/sim/` (`npm run sim`), with guard-rail tests in CI. 76 tests.
  - First sim results (twice-a-day bot): oil chain done ~day 4.5; home rank 5 ~day 10.5; rank 10 ~day 18.5 (target 10–14 for the prestige reward, but the bot isn't optimal).
  - **Findings for S6:**
    1. **Credits pile up:** ~1.2M by day 21, and kits only cost ~245k in total. Module install fees and repairs must absorb roughly 1M+ by launch.
    2. **Crafting stalls at ~28** for a value-chasing player: between Crafting 15 and 30, crafted parts add less value per hour than donating bars. The ship requirements must be what pulls players into Crafting (S6/S7 bot goals).
    3. **Trading XP is too generous:** one sales push (oil step 4) took Trading from 1 to 29, because XP = 5 + 50% of credits per sale. Tune it.
- [x] **S4 — UI port.** All screens rebuilt on the engine with the mood board styling; queue editor; quality shown on items; phone layout.
  - Done 2026-11-24. `src/ui/`: `app.ts` (shell, input, real-time loop on wall-clock time), `store.ts` (state, simple save, ops log), `views/common.ts` + `views/screens.ts`, `style.css` (the mood board's 12-colour palette; Silkscreen, VT323 and Chakra Petch; cut corners). Screens: belt map, mining, refinery, workshop, stall (sliders, list order), market (donate, broker, kit trader), task board (oil chain + contracts), inventory (quality stacks), hangar placeholder, shift queue, colony standing, ops log. Phone layout uses a bottom tab bar.
  - Dev tools appear only in dev builds or with `?dev=1`; they never touch offline time.
  - Deferred: the full return screen (S5; for now a one-line "while you were away" bar), pixel scene art for each skill header (the banners use a flat panel), and a "queue" control on the market's donate rows.
- [x] **S4b — Mood board pass.** Rebuild the screens to match the mood board: the asteroid map (one asteroid with 3 colony areas + the abandoned colony, a side panel, Back to work), City Center (Mission desk, Task board, Present ore), the Trade ring stall (market scene, display slots, inventory grid), and pixel scenes in each skill banner.
  - Done 2026-11-24. New `src/ui/pixel.ts` draws every scene as pixel SVG in the 12-colour palette: mining shaft, smelter, workbench, trade ring, City Center hall, hangar bay with the starter ship, and the asteroid. The map, City Center (Mission desk / Task board / Present ore), Trade ring (Your stall / Broker / Kit trader) and hangar are rebuilt from the mood board drawings; skill banners sit over their scenes.
  - New rule: the stall has **6 display slots** (mood board), `MAX_WARES` in `stall.ts`.
  - Market and Task board are gone as separate screens: donating is now "Present ore" in City Center; the broker and kit trader live in the Trade ring.
  - Hangar part slots (hull, nose, cockpit, wings, engines, mining rig, paint, lights) are shown but not interactive until S6/S7.
- [x] **S5 — Return screen + first run + saves.** Return screen sequence, first-run guidance, versioned save, export/import, dev panel behind a flag.
  - Done 2026-11-24. Return screen (`views/returnScreen.ts`) follows the mood board shift report and the GDD order: welcome back and time away; credits, ore mined / colony fee / you keep (counting up); other items made or used; skill bars filling with an amber "LEVEL N!" burst and a sound; event cards flipping in (good bright, bad grey with "Already taken", repeats grouped); best of the shift last; next goal and timers; Collect all / goal / Change action. About 4 s; tapping anywhere skips. It also appears when a tab wakes after more than a minute.
  - Engine: `advance()` now reports ore mined before and after the fee, and stall sales.
  - Saves (`ui/save.ts`, tested): tagged format v2, old S4 saves migrate automatically, every field validated so a damaged save can't crash the game; a backup slot refreshed every 30 min and before any import or reset; falls back to the backup if the main save is damaged; export/import as a `DEEPCORE:` text code or file. Settings screen (☰ in the header).
  - First-run guidance: a "Next goal" coach card on every screen, following the oil depot chain and then home rank, with a Go button; can be hidden in Settings.
- [x] **S6 — Ship rules + tuning.** Spec in `docs/SHIP.md`. Ship data and engine rules (parts, tiers, assembling, effects, fuel by trip, launch roll, encounters, crash damage and repairs, Phase 2 flag, prestige award) with tests. The sim bot builds and launches a ship; tune quality/XP to hit the section 7 targets.
  - Done 2026-12-06. `data/ship.ts`, `engine/ship.ts`, the `assemble` action, crude oil and fuel, launch/crash/repair/prestige rules, saves, 104 tests. The sim bot builds the Scheduler, a Basic ship, fuel, launches, and upgrades tiers; `src/sim/sweep.ts` compares tuning settings.
  - Tuning adopted (docs/SHIP.md section 7): kinder quality, tier gates lowered to Crafting 25 / rank 4 (Improved) and Crafting 45 / rank 7 (Advanced), tier design bonuses +12 / +25.
  - **Gap vs D5:** the first junk launch lands around day 13 (target ~5) and a self-built ship reaches ~35 rating by day 21 (target 50). The awarded ship gives 50% around day 15 for a reputation-focused player. Needs a decision (P5).
- [x] **S7 — Ship screens.** Hangar (slots, tiers, recipes, assemble, rating and odds, launch), travel-roll launch scene, crash damage report, turn-back/encounter cards, Phase 2 screen, oil fields on the map.
  - Done 2026-12-06. `views/hangar.ts`: the bay scene with the ship, 9 part slots (quality bars) and 2 systems, a slot panel with all three tiers (recipe with have/need, gates, fee, design bonus, Start / + Queue), and the flight deck (rating, arrival odds, fuel per trip, repairs, Launch). `views/launch.ts`: the travel-roll scene (~1.8 s), then the "Ooopsie, we crashed. Damage report" (parts before → after, fuel, repair bill, Pay / Later), turn-back and encounter cards, and the Phase 2 screen. Map: oil fields open and the abandoned colony shows Visited. The next-goal guide covers Scheduler → parts → repairs → fuel → launch. A toast celebrates the government vessel.
- [ ] **S8 — Playtest + balance + release.** Full playthrough with the sim and by hand, tune, update the GDD, tag v0.1, publish.
  - In progress 2026-12-06. Done so far: 5-seed sim run (oil depot day 5, Scheduler 4.5, Basic ship 9.5, first launch day 10 at ~30%, arrival day ~10–11); UI sweep of all 10 screens in fresh/mid/late states at 390, 820 and 1280 px (no errors, no sideways scroll); Trading XP cut to 5 + 10% of credits (Trading ~20 by day 21 instead of ~30); GDD rewritten for v0.1; README; version 0.1.0 shown in Settings; CI actions bumped off Node 20.
  - D28 done 2026-12-06: bases instead of colonies, one reputation, no "You are here", every ore back at the main base, export runs (engine `src/engine/exports.ts` + tests, Hangar panel, action-bar line, return-screen card, bot). The bot only flies exports after arriving (it keeps fuel for the launch), so exports don't change the sim's pacing.
  - Intro dialogue added 2026-12-13 (owner asked for some lore up front): Superintendent Hale's welcome plays once on a new game (`views/intro.ts`, pixel portrait in `pixel.ts`), with tap-to-reply lines, Skip, and a replay button in Settings. Saved as `settings.introSeen`. Administrator Silas Varn's Mission desk briefing added the same day (bases, the Combine, why you build your own ship, the oil depot mission); saved as `settings.briefingSeen`, so existing saves see it once too.
  - Owner's playtest 2026-12-19 (notes in `12-19-2026 - Pre V1.md`): **blocker fixed**: the goal card's Turn in only navigated, so players got stuck on mission step 1; it now hands the step in. D29 done the same day: gradual menu unlocks, the rank ladder, the task-board cooldown, Present ore starting at 1, and the stall picture. Sim milestones unchanged (bot ends day 21 with ~4% fewer credits: one contract per visit).
  - D30 done 2026-12-19: rank perks, upgrades, starter task, milestones, records and achievements, fresh shift, notifications, one-tap goals and liveries (Prestige Gold at full prestige).
  - Left: the owner's next playthrough, then tag v0.1.

---

## 6. Decisions log

| # | Decision | Status |
| --- | --- | --- |
| D1 | v0.1 goal: level the skills, build the ship, launch off the asteroid; arriving triggers Phase 2 | **Decided** |
| D2 | Free colony switching in Phase 1 | Superseded by D28 |
| D3 | No market buying in v0.1; kit trader stays | **Decided** |
| D4 | Tech: Vite + TypeScript on GitHub Pages | **Decided** |
| D5 | Target time to a ship with decent odds: 2–3 weeks, checking in twice a day | **Decided** |
| D6 | Ships and modules can't be bought with credits; crafting (and the prestige reward) are the only ways | **Decided** |
| D7 | Prestige reward: home rank 10 + oil depot chain done → an awarded ship + a robot (+25% speed on all actions) | **Decided** |
| D8 | Junk ships can launch; arrival odds come from ship quality (5% minimum) | **Decided** |
| D9 | Items have quality 1–100 from materials + skill; 100 = perfect craft | **Decided** (formulas in section 3 are proposed) |
| D10 | Ship interior and a buyable travel robot are parked for later phases | **Decided** |
| D12 | Action queue slots are earned through ship computer modules (section 3a), not given at the start | **Decided** (module names and costs proposed) |
| D13 | Actions are start/stop; queued steps use optional time limits, not amounts. A mining step needs a time limit when other steps follow it | **Decided** |
| D15 | Map (mood board): one asteroid with 3 colony areas (Deepcore Colony, Miners' Union, Corporate Claim) and an abandoned colony locked until you have a ship (the first Phase 2 destination). The home colony's oil fields show as a locked site until the oil depot opens | **Decided** |
| D16 | Hangar exterior parts (hull, nose, cockpit, wings, engines, mining rig, paint, lights) are crafted and **affect performance** (launch odds or Phase 1 bonuses), not just looks. Effects are designed in S6 | **Decided** |
| D17 | The ship has **9 exterior parts**: hull, engines, cockpit, **landing gear**, nose, wings, mining rig, paint, lights; plus 2 systems (Shift Scheduler, Nav Computer). Spec: `docs/SHIP.md` | **Decided** |
| D18 | **Fuel cost depends on the trip**: belt hops between colonies (export contracts, Phase 2) are light but never free; leaving the asteroid costs much more. Better engines burn less | **Decided** |
| D19 | Arriving at the abandoned colony shows a **Phase 2 screen**; the save is kept | **Decided** |
| D20 | A crash gets its own **"Ooopsie, we crashed. Damage report"** screen: part damage, fuel lost and a repair bill | **Decided** |
| D21 | Pacing (P5, option 3): Basic parts are cheap scrap-metal builds straight from bars (first launch ~day 10); a self-built 50% ship stays a ~4-week chase, and the awarded ship is the ~2-week path to 50% | **Decided** |
| D22 | Screen structure: **header** (brand, location, fee/rank, map, settings, credits) with an **action bar** under it (what's running with live progress, what's next, Queue and Log drop-downs, Stop); **menu** is navigation only (Skills, Colony); each **screen** holds all the actions for its skill at the colony you're in, full width. Colony standing lives in City Center and on the map | **Decided** |
| D23 | **Shift planner** (Queue screen, from the action bar's Queue button): each slot with its own time limit, reorder and remove, a forecast per step (start → end, output and quality, inputs used), warnings for steps that won't run or run out early, the plan's finish time, and locked slots with what unlocks them. Engine: `engine/projection.ts` | **Decided** |
| D24 | *(Location rule retired by D28; the rest stands.)* **Location rule:** you're always at one colony ("You are here"); you act only where you are, and you move only on the map. Goals and Back to work point you to the map instead of moving you. **Tapping a skill in the menu opens that skill's page** (no pop-ups) with every action at your location as cards, shown first; the next-goal card sits below them on skill pages. Ship assembly needs you at Deepcore Colony | **Decided** |
| D25 | Arrival pacing (P6): **keep** the ~10–11 day Phase 1 playthrough for v0.1 | **Decided** |
| D26 | **Clarity pass** (owner found Crafting, Hangar, Trade and Queue complicated): Trade is one goods list with a 6-slot stall strip and Sell now; + Queue asks how long on the card, and the Queue screen is a 24 h timeline with one line per step; the Workshop splits into Items (craftable first, locks folded) and Ship parts (one recommended tier per part); the Hangar is a launch checklist with a fix for each missing item. The home colony is called Deepcore Colony everywhere | **Decided** |
| D27 | **v0.1 is Deepcore-only.** The Miners' Union and Corporate Claim are locked on the map as Phase 2, along with their ores (silicate, ferrocite, titanium, gravium, cryolite, palladium, nullstone) and everything made from them (Ferro-Titanium, Gravsteel, life support, engine coil, nav circuit, gravsteel circlet): content for Phase 2 asteroids. Advanced ship parts wait for Phase 2; Improved cockpit and landing gear use Deepcore materials. Export contracts stay Phase 2 | Superseded by D28 |
| D28 | **One colony, three bases.** The whole asteroid is Deepcore Colony with **one reputation** and one fee. Its locations are **bases**: Deepcore Base (main: every ore, bar, craft and the hangar, all actions happen here), and the Miners' Union and Corporate bases (export destinations). No "You are here": you're always at the main base. **Export runs are in Phase 1**: the secondary action, no queue slot, fly with hull + engines + cockpit, belt-hop fuel, 1.5 h / 3 h, always safe for now; pay 150% × demand in credits + 80% as reputation. D27's lock-out is undone (all ores, crafts and Advanced parts are back). **Phase 2 is other asteroids**, to reward a better ship | **Decided** |
| D29 | **Easier to jump in** (owner's playtest 2026-12-19: "a bit deep for someone who wants to jump in and idle"). **Gradual unlocks:** a new player's menu shows Mining, City Center and Inventory; Refining opens at mission step 2 (or Mining 5), Crafting and the Trade ring at step 3, the Hangar with the hangar bay; each arrives with a toast and a NEW badge (`ui/unlocks.ts`, menu only, no rule change). **Ranks:** City Center lists every rank's standing, fee and unlocks, and the standing panel names the next unlock. **Task board:** after a delivery the board rests 1 h (no deliveries), then the delivered slot refills. **Present ore** amounts start at 1. **Your stall** is a picture: awning, counter and six spots; tap a spot to fill it or set its price | **Decided** |
| D30 | **The suggestions pass + liveries** (owner, 2026-12-19). A perk at every rank (speed, offline time, liveries); **colony works upgrades** as a credit sink (4 lines × 5 levels, level n needs skill 10n); Hale's **starter task** (25 copper, ~3 min) for a first win; **skill milestones** (+2% speed every 10 levels); **Records** (best quality, amounts, 17 achievements with credit rewards); a **fresh shift** (×1.25 speed for 30 min after 4 h+ away) and opt-in queue notifications; **one-tap goals** (an idle player's goal button starts the action). **Liveries:** cosmetic ship colours in a Hangar paint shop: rank, bought, achievement, and **Prestige Gold** at full prestige. Sim: early milestones unchanged (oil day 5, first launch day 10 at 25%); the bot spends ~140k on upgrades and reaches rank 9 by day 17 instead of stalling at 4 | **Decided** |
| P2 | Quality formulas, tiers and arrival chance = ship quality % (section 3) | Proposed |
| D11 | The awarded ship has quality ~50 (about 50% arrival odds); a well-crafted ship beats it | **Decided** |
| D14 | Stall: list several wares, sold one unit at a time **in list order**. Each ware's price slider starts at market price (100%), range 25–300%. Speed = e^((n − p)/n), max 3×, where n is the normal-speed price: 100% at Trading 1, rising 0.25% per level to ~124.5% at 99. Running the stall is an **action** (queueable) | **Decided** |
