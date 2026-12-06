# Deepcore — Starship spec (v0.1)

Written 2026-12-06 from the S6 design discussion. This is the source of truth for the ship, fuel and launching until it's folded into `docs/GDD.md`. Numbers marked *(tune)* are first-pass values the balance sim adjusts.

The ship is the v0.1 goal (decision D1): build it in the hangar, launch off the asteroid, and arriving at the abandoned colony ends v0.1 with a "Phase 2 coming" screen.

---

## 1. Parts

The hangar has **9 exterior parts** (mood board, plus landing gear, decision D17) and **2 systems** inside the ship. Every part affects performance (D16).

| Part | Role | Weight in arrival odds | Other effect |
| --- | --- | --- | --- |
| **Hull** | Structure. **Needed to launch.** | 25% | — |
| **Engines** | Thrust. **Needed to launch.** | 25% | Better engines burn less fuel (see 3) |
| **Cockpit** | Life support and controls. **Needed to launch.** | 15% | — |
| **Landing gear** | Takeoff and landing. **Needed to launch.** | 15% | Halves crash damage at quality 100 |
| **Nose** | Heat shield | 10% | — |
| **Wings** | Stability | 10% | — |
| **Mining rig** | Drill pods for the asteroid | — | Up to **+15% mining speed** (scales with quality) |
| **Paint** | Protective coating | — | Up to **−50% repair bills** (scales with quality) |
| **Lights** | Running lights | — | Turns up to **60% of crashes into turn-backs** (scales with quality) |

A missing nose or wing counts as quality 0 in the odds. A missing hull, engines, cockpit or landing gear means you can't launch.

**Systems** (no quality, just installed or not):

| System | Effect | Recipe |
| --- | --- | --- |
| **Shift Scheduler** | Queue slot 2 (target ~day 2) | 20 bronze fittings + 5 steel plating |
| **Nav Computer** | Queue slot 3 (target ~week 1); shows which colony pays best | 10 cargo hold sections + 2 steel gem amulets |

## 2. Building a part

- Every part comes in **3 tiers**. Materials, not rules, set the quality ceiling: copper-and-tin bars can't make a good ship.

  | Tier | Crafting level | Install fee | Home rank needed | Design quality bonus |
  | --- | --- | --- | --- | --- |
  | Basic | 10 | 2,500 cr | — | +0 |
  | Improved | 25 | 50,000 cr | 4 | +12 |
  | Advanced | 45 | 250,000 cr | 7 | +25 | (**Phase 2**: needs other asteroids' materials, D27)

  The design bonus is added on top of the rolled quality: a better design is worth something even with the same materials. (S6 tuning lowered the gates from Crafting 35 / rank 5 and Crafting 60 / rank 8.)

- **Assembling is a Crafting action in the hangar** (queueable). It takes 10 / 30 / 60 minutes (faster with Crafting level), uses the inputs and the fee when it finishes, gives Crafting XP, and rolls quality like any craft (botched → masterwork) from the average quality of the inputs.
- The new part replaces whatever was in the slot.
- Recipes *(tune)*:

  | Part | Basic | Improved | Advanced |
  | --- | --- | --- | --- |
  | Hull | 10 steel + 10 bronze | 20 hull frame sections + 10 steel plating | 30 hull frame sections + 10 gravsteel |
  | Engines | 15 bronze + 8 steel | 15 power core cells + 10 cobalt steel | 20 engine coils + 10 power core cells |
  | Cockpit | 6 steel + 2 polished gems | 5 power core cells + 10 steel plating + 4 polished gems | 15 life support modules + 5 nav circuits |
  | Landing gear | 12 steel + 4 bronze | 12 cobalt steel + 8 steel plating | 10 gravsteel + 10 ferro-titanium |
  | Nose | 12 bronze | 15 cobalt steel + 5 steel plating | 15 ferro-titanium + 30 cryolite |
  | Wings | 8 bronze + 4 steel | 10 hull frame sections | 20 ferro-titanium + 5 gravsteel |
  | Mining rig | 10 bronze + 4 steel | 10 power core cells + 10 cobalt steel | 10 engine coils + 10 gravsteel |
  | Paint | 2 polished gems + 8 bronze | 10 polished gems + 5 cobalt steel | 2 gravsteel gem circlets + 10 polished gems |
  | Lights | 2 polished gems + 4 bronze | 3 steel gem amulets + 3 power core cells | 3 nav circuits + 10 polished gems |

## 3. Fuel (decision D18)

- The oil depot (oil chain step 5) opens the **oil fields**: **Crude oil** is mined there (Mining 10, needs the oil depot).
- **Ship fuel** is refined at Deepcore Colony: 2 crude oil → 1 fuel (Refining 10).
- **Every launch burns fuel, and the amount depends on the trip.**

  | Trip | Base fuel | Danger | In v0.1 |
  | --- | --- | --- | --- |
  | Belt hop between colonies (export contracts) | 20 | 0.5 | Defined, used in Phase 2 |
  | Abandoned colony (leave the asteroid) | 200 | 1.0 | **The v0.1 launch** |

- Fuel used = base × (1.3 − 0.6 × engine quality / 100): junk engines burn ~25% more, perfect engines ~30% less.

## 4. Launching

- Launch from the hangar at Deepcore Colony. You need the four required parts, enough fuel, and no unpaid repair bill.
- **Ship rating** = weighted quality of hull, engines, cockpit, landing gear, nose and wings (section 1), 0–100.
- **Arrival chance** = rating ÷ danger, as a percentage, never below **5%** and never above **95%**.
- One roll at launch; the fuel is always spent.
- **Failure split** (GDD): turn back 75%, encounter 15%, crash 10% of the failure chance. Lights move part of the crash share into turn-backs.
  - **Turn back:** home safe, fuel lost.
  - **Encounter:** a small event. Good: derelict salvage (credits) or a stray ore cache. Bad: debris (one part loses a little quality) or pirates (lose some credits).
  - **Crash:** a crash landing at home (decision D20). Every installed launch part loses 3–10 quality (landing gear softens it), and you get a **repair bill** of 10% of each damaged part's install fee (paint lowers it). You can't launch again until the bill is paid.
- **Arrival:** the **Phase 2 screen** (decision D19). The save is kept and the colony game carries on.

## 5. Screens (S7)

- **Hangar:** the 9 part slots plus systems; tap a slot to see tiers, recipes, what you're missing and the fee; Assemble / + Queue; ship rating, arrival chance and fuel for the trip; Launch.
- **Launch:** the mood board's travel-roll scene (ship streaking across the stars), then the result.
- **Crash: "Ooopsie, we crashed. Damage report."** Same style as the return screen: each part's quality before → after, fuel lost, the repair bill, and **Pay repairs** / **Later**.
- **Turn back / encounter:** a short result card.
- **Arrival: the Phase 2 screen.** "You made it off the rock", what Phase 2 brings, and Back to the colony.

## 6. Prestige reward (decision D7, D11)

Home rank 10 **and** the oil depot chain done awards:
- **A government vessel:** hull, engines, cockpit, landing gear, nose and wings installed at **Improved tier, quality 50** (a slot keeps your own part if it's better).
- **A robot:** **+25% speed on every action.**

## 7. Pacing targets (decision D5: 2–3 weeks, twice-a-day check-ins)

| Milestone | Target |
| --- | --- |
| Shift Scheduler installed | ~day 2 |
| First junk launch (5–15%) | ~day 5 |
| Awarded ship (quality ~50) | ~1.5–2 weeks |
| Own crafted ship at ~50% arrival | 2–3 weeks |

### S6 tuning results (twice-a-day bot, `npm run sim`, `npx vite-node src/sim/sweep.ts`)

Quality was made kinder (copper's cap 20 → 35, ore at its level requirement 50% → 65% of the cap, bars keep 70% → 80%, a standard craft ×0.85 → ×0.9), tier gates were lowered, and tiers got a design quality bonus.

| Milestone | Target | Sim result |
| --- | --- | --- |
| Shift Scheduler | ~day 2 | day 4.5 (the bot finishes oil step 3 first) |
| First launch | early (P5 option 3) | day 10 at ~29% |
| Own ship rating, day 7 / 14 / 21 | — | 16 / 30 / 30 (average of 3 runs) |
| Awarded ship (rank 10) | ~1.5–2 weeks | ~day 15.5 for a reputation-focused player |

**P5 decided: option 3.** Basic parts are scrap-metal builds straight from bars (fewer production stages) with a 2,500 cr fee. The first launch moved from day 13.5 to day 10. A self-built 50% ship stays a longer chase (~4 weeks); the awarded ship is the ~2-week path to 50%.


