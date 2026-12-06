# Deepcore

A browser idle game: start as a miner on a far-sector asteroid colony, level Mining, Refining, Crafting and Trading, build a starship part by part, and launch off the rock.

**Play:** https://davidair305-sudo.github.io/Deepcore-Idle/ (add `?dev=1` for test tools: fast-forward, extra queue slots, skip to the ship).

Version 0.1, "The Colony": the whole Phase 1 loop, from your first copper ore to arriving at the abandoned colony.

## Docs

- `docs/GDD.md`: game design, rules and data tables
- `docs/SHIP.md`: the starship spec (parts, tiers, fuel, launching)
- `docs/PLAN.md`: release plan, session log and the decisions log
- `CLAUDE.md`: notes for coding sessions

## Develop

```sh
npm install
npm run dev        # local server
npm test           # unit tests (Vitest)
npm run build      # typecheck + production build to dist/
npm run sim -- 21  # pacing report for a twice-a-day player
```

Pushing to `main` builds, tests and publishes to GitHub Pages (`.github/workflows/ci.yml`).
