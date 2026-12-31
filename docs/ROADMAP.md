# Roadmap

Each milestone ends with something demoable. Full descriptions: [KICKOFF.md §10](KICKOFF.md#10-roadmap).

| Milestone | Status | Demo |
|---|---|---|
| **M0 — Foundations** | ✅ Done (2026-12-12) | `chronicler gen --seed 42`; `/w/42` shows ~11k Poisson points with pan/zoom. |
| **M1 — Terrain that looks authored** | 🚧 Built; Blake's sign-off on the gallery left | 24 seeds, every one a map worth hanging on a wall. |
| **M1.5 — Deep zoom** | In progress: tiles + renderer done; polish (ZOOM-006), ground cover and homes later | Zoom from the whole continent to 15 cm per pixel, from above or tilted in 3D (D-033); realistic terrain close up. Homes once M3 places settlements. |
| M2 — Climate, rivers, biomes, icons | Planned (lakes & basic rivers pulled into M1) | |
| M3 — Peoples | Planned | A populated, named, heraldic world at year 0. |
| M4 — History core | Planned | |
| M5 — Politics and war | Planned | |
| M6 — Explorer | Planned | |
| M7 — Chronicles | Planned | |
| M8 — Generate in the browser (spike) | Planned | |
| M9 — Launch polish | Planned | |
| M10+ — Beyond | Ideas | |

## Time (from 2026-12-29)
Blake wants to scroll through the world's past, from cavemen to the medieval map of today. [PLAN-time](PLAN-time.md) orders the work in
seven phases that cut across M3 to M7: the slider and history of peoples and realms (1), places that come and go (2), homes by age (3), war and ruin
(4), a land that changes (5), the look (6), named people and houses in the last ~500 years (7). Phase 1 is done. [SIMULATION](SIMULATION.md) lists
everything to simulate, by phase.

## M0 — Foundations ✅
- [x] Repo, solution, all engine projects, `.editorconfig`, nullable, warnings-as-errors.
- [x] PCG32 + named sub-streams + golden tests; banned non-deterministic APIs at compile time.
- [x] CLI `chronicler gen` / `chronicler types`.
- [x] SvelteKit shell, `/w/[seed]` with PixiJS + pixi-viewport.
- [x] JSON contract v1 + generated TypeScript types.
- [x] GitHub Actions for engine + web.
- [x] CLAUDE.md and all docs.

## M1 — Terrain that looks authored
Tracked in [BACKLOG.md](BACKLOG.md). Exit criteria:
- ✅ Dual mesh, plates and erosion (WG-026, WG-027), 9 kinds of world (WG-044), coasts by climate, landforms.
- ✅ Realistic renderer in 3D (replaces the parchment look: D-033, D-034).
- ✅ Terrain gates, `chronicler batch` metrics, and a 48-seed gallery contact sheet in CI.
- Blake reviews the gallery and signs off.
