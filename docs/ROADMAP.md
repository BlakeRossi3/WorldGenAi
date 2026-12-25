# Roadmap

Each milestone ends with something demoable. Full descriptions: [KICKOFF.md §10](KICKOFF.md#10-roadmap).

| Milestone | Status | Demo |
|---|---|---|
| **M0 — Foundations** | ✅ Done (2026-12-12) | `chronicler gen --seed 42`; `/w/42` shows ~11k Poisson points with pan/zoom. |
| **M1 — Terrain that looks authored** | 🚧 In progress (mesh, elevation, lakes & rivers, 3 archetypes done) | 24 seeds, every one a map worth hanging on a wall. |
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
- ✅ Dual mesh, heightmap primitives, 3 archetype templates. ⬜ Coastline cleanup, landforms (mountains, plateaus, volcanoes, reefs).
- Parchment "Atlas" renderer with land/water, coast ripples, noisy edges.
- Terrain gates, `chronicler batch` metrics, and a 24-seed gallery contact sheet in CI.
- Blake reviews the gallery and signs off.
