# Devlog

One short entry per session, newest at the bottom.

## 2026-12-12 — M0 Foundations
**Shipped**
- Engine (.NET 10): 10 projects + 4 test projects. `Chronicler.Core` has PCG32 (verified against the reference
  C implementation), named sub-streams (`WorldRng.Derive`), retry streams for quality gates, and stable hashing.
  Banned-API analyzer makes non-deterministic calls a compile error.
- `Chronicler.Geometry`: trig-free Bridson Poisson-disc sampler (~11k points on the default 1600×1000 map).
- `Chronicler.Export`: JSON contract v1 (source-generated System.Text.Json) and a C# → TypeScript generator.
- CLI: `chronicler gen --seed 42 --out world.json`, `chronicler types --out …`. API: `/api/health`, `/api/worlds/{seed}`.
- Web (SvelteKit 3 / Svelte 5 / PixiJS 8): landing page with "Forge a World", `/w/[seed]` map with pan, wheel/pinch
  zoom and momentum. Fonts self-hosted via Fontsource (Cinzel, EB Garamond, Inter).
- CI: build, test, contract-drift check, sample worlds artifact; web lint, type-check, unit tests, build.
- 31 engine tests (unit, property, golden) and 6 web tests.

**Goldens created**: `pcg32-seed42.txt`, `world-hashes.txt` (engine 0.1.0).

**Screenshots**: `docs/devlog/2026-12-12-m0-landing.jpg`, `docs/devlog/2026-12-12-m0-world42-points.jpg`.

**Decisions**: D-001 … D-010.

**Next**: GEO-001 boundary points + Lloyd relaxation, GEO-002 dual mesh, WG-001 elevation field + first primitives.

## 2026-12-12 (session 2) — The mesh: GEO-001, GEO-002, GEO-003, RENDER-001
Blake chose **muted sage sea** and the **simple double-rule frame** (STYLE_GUIDE updated).

**Shipped**
- `DualMesh` + `DualMeshBuilder` on Delaunator 1.0.11 with a ghost region closing the hull (D-011).
- `BoundaryPoints` ring outside the map; `LloydRelaxation` (1 pass by default) via exact Voronoi centroids.
- Pipeline: Poisson → relax → dual mesh. Contract **v2**: `mesh` with sites, vertices and CSR cell polygons
  (replaces `points`). Seed 42: 10,988 cells, 874 KiB JSON.
- Web: cells drawn as filled polygons (one batched Graphics), unique Voronoi edges as 1px debug lines with a
  "Cells" toggle, terrain clipped to the map and the double rule drawn on top.
- Tests: 40 engine (9 new mesh/Lloyd invariants incl. Euler characteristic, neighbor symmetry, site-inside-cell,
  relaxation evens out cell areas) and 8 web.

**Goldens**: `world-hashes.txt` deliberately updated; engine **0.1.0 → 0.2.0** (new pipeline + contract v2).
PCG32 fixture unchanged.

**Screenshots**: `docs/devlog/2026-12-12-geo-cells-world42.jpg`, `docs/devlog/2026-12-12-geo-cells-corner.jpg`.

**Notes**: headless software-GL fps numbers are meaningless; measure on real hardware in RENDER-004.

**Next**: CORE-002 deterministic math policy → CORE-003 noise → WG-001 elevation + Hill.
