# Chronicler

*Press "Forge a World." Get a hand-drawn-looking fantasy continent and 500 years of simulated history: noble houses
with family trees and coats of arms, succession crises, feuds that last generations, and wars that redraw the map,
all written up as in-world chronicles. Every world is different. Every world is good.*

> **Status:** Milestone 0 (foundations) complete. The engine generates a deterministic point mesh per seed and the
> web app renders it with pan and zoom. Terrain arrives in M1. See the [roadmap](docs/ROADMAP.md).

![World 42 in M0: Poisson-disc mesh sites](docs/devlog/2026-12-12-m0-world42-points.jpg)

## How it works (so far)
```
Seed ──► Worldgen ──► Peoples ──► History Sim ──► Narrative ──► Export ──► Web
```
- **Deterministic by construction.** Every subsystem draws from its own named PCG32 stream derived from the world
  seed, so adding a history feature never moves a mountain on an existing seed. Non-deterministic .NET APIs
  (`System.Random`, clocks, hash codes) are compile errors in engine code, and golden tests hash the exported world.
- **Blue-noise mesh.** Bridson Poisson-disc sampling, written without trig so results are bit-identical on every platform.
- **One contract.** C# records define the JSON shape; TypeScript types are generated from them and CI fails on drift.

## Tech
.NET 10 · xUnit v3 + FsCheck · ASP.NET Core minimal API · SvelteKit 3 · Svelte 5 · TypeScript · PixiJS 8 ·
pixi-viewport · GitHub Actions.

## Run it
Prerequisites: .NET SDK 10, Node 22.
```bash
# terminal 1: engine API
cd engine && dotnet run --project src/Chronicler.Api

# terminal 2: web
cd web && npm install && npm run dev     # open http://localhost:5173
```
CLI: `cd engine && dotnet run --project src/Chronicler.Cli -- gen --seed 42 --out world.json`

## Repository
```
engine/   C# solution (Core, Geometry, Worldgen, Peoples, Sim, Narrative, Quality, Export, Cli, Api + tests)
web/      SvelteKit app (src/lib/render = PixiJS map, src/lib/data = generated contract + loaders)
docs/     Kickoff spec, roadmap, backlog, decisions (ADRs), devlog, quality, style guide, world bible
tools/    Gallery contact-sheet builder (M1)
```
