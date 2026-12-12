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
