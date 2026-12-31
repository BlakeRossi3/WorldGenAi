# Chronicler

*Press "Forge a World." Get a hand-drawn-looking fantasy continent and 500 years of simulated history: noble houses
with family trees and coats of arms, succession crises, feuds that last generations, and wars that redraw the map,
all written up as in-world chronicles. Every world is different. Every world is good.*

> **Status:** land and history are there. Each seed raises a continent from drifting plates, wears it down with rivers, and
> plays out 10,000 years on it, from the first campfires to realms that rise, feud and fall. It is shown as a 3D map you can
> tilt, turn and zoom down to a single house, in any year. See the [roadmap](docs/ROADMAP.md).

![Six seeds across three archetypes](docs/devlog/2026-12-12-render002-gallery.jpg)

## How it works (so far)
```
Seed ──► Worldgen ──► Peoples ──► History Sim ──► Narrative ──► Export ──► Web
```
- **Deterministic by construction.** Every subsystem draws from its own named PCG32 stream derived from the world
  seed, so adding a history feature never moves a mountain on an existing seed. Non-deterministic .NET APIs
  (`System.Random`, clocks, hash codes) are compile errors in engine code, and golden tests hash the exported world.
- **Blue-noise dual mesh.** Bridson Poisson-disc sampling (written without trig so results are bit-identical on every
  platform), Lloyd relaxation, and a Delaunay/Voronoi dual mesh closed by a ghost region so every algorithm on top is
  free of hull special cases.
- **Real drainage.** A priority flood fills depressions, routes every cell downhill to the sea, and turns deep basins
  into lakes; rivers appear where enough water accumulates.
- **Mountains with a cause.** Plates drift and collide to raise ranges and island arcs; stream-power erosion then carves
  branching valleys down to the sea.
- **Platform-proof math.** Transcendental functions (`sin`, `exp`, `pow`…) are banned in engine code because their
  last bits differ across operating systems; noise uses gradient tables instead.
- **One contract.** C# records define the JSON shape; TypeScript types are generated from them and CI fails on drift.

## Tech
.NET 10 · xUnit v3 + FsCheck · ASP.NET Core minimal API · SvelteKit 3 · Svelte 5 · TypeScript · three.js ·
GitHub Actions.

## Run it
Prerequisites: .NET SDK 10, Node 22.
```bash
# terminal 1: engine API on :5080 (Release: Debug builds make close-up tiles 2–4× slower)
cd engine && dotnet run -c Release --project src/Chronicler.Api

# terminal 2: web on :5173 (proxies /api to the engine)
cd web && npm install && npm run dev     # open http://localhost:5173
```
Scroll to zoom from the continent down to close-up terrain, drag to pan; `/w/<seed>` opens a world directly.
CLI: `cd engine && dotnet run --project src/Chronicler.Cli -- gen --seed 42 --out world.json`

### With Claude, if you like
Nothing needs a key. With one of your own, [Claude](https://platform.claude.com) retells each world's great stories in better
words, and code checks that they keep to the facts. Each story costs about a cent, once, by our estimate:
```bash
cd engine && dotnet user-secrets set CHRONICLER_ANTHROPIC_KEY <key> --project src/Chronicler.Api
dotnet run -c Release --project src/Chronicler.Api      # says "Stories are retold by ..." when it found the key
```
Set a monthly limit for that key in the Claude Console. The public site doesn't use one yet ([why](docs/PLAN-claude.md)).

## Repository
```
engine/   C# solution (Core, Geometry, Worldgen, Peoples, Sim, Narrative, Quality, Export, Cli, Api + tests)
web/      SvelteKit app (src/lib/render = three.js map, src/lib/data = generated contract + loaders)
docs/     Kickoff spec, roadmap, backlog, decisions (ADRs), devlog, quality, style guide, world bible
tools/    Gallery contact-sheet builder (M1)
```
