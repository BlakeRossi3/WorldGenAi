# Handoff — continue from here (2026-12-27)

For a new session, so it can carry on as if nothing changed. Read [CLAUDE.md](../CLAUDE.md) first (working agreement, determinism rules), then this, then the last entries
of [DEVLOG](DEVLOG.md).

## Standing instructions from Blake
- **Push everything straight to `main`** (2026-12-13). No `claude/*` branches, no PRs unless asked. Commit with
  Conventional Commits, as in CLAUDE.md.
- Blake tests **on his phone, side by side**, while we build. Keep the local servers running and tell him when a
  change is live.
- Keep it lean (CLAUDE.md). Ask Blake about product and design choices; decide technical details and record them.
- Visual work is done only when you have screenshotted it and looked at it (see "Screenshots" below).
- Blake prefers short answers: what to do, the commands, the result. He is often on his phone.

## Where things stand
Engine **0.74.0**. What is being worked on, in order: [PLAN-depth](PLAN-depth.md). The map is one 3D scene from the whole continent down to single trees (`#mapX,mapY,mpp,pitch,bearing`).
- **Land**: plates and uplift → coarse mesh; `TerrainDetail` adds the relief water leaves, at ~2 km, ~700 m and ~140 m (WG-035,
  D-051), then small noise close up. `.Drainage.cs` wears the land, `.Ground.cs` gives height and slope at a point, `.Tiles.cs`
  makes tiles.
- **Look**: `web/src/lib/render/`: `ground.ts` and `rock.ts` colour the land, `sea.ts` and `water.ts` the water, `trees.ts` and
  `vegetation.ts` the woods, `space.ts` light, haze and sky, `finish.ts` what is done to the finished scene (shade, glow, film; D-093), `sun.ts` shadows, `clouds.ts` clouds, `grass.ts` grass and corn, `lava.ts` lava, `deltas.ts` the sea where a delta hasn't come yet, `volcanoes.ts` its smoke and sparks, `works.ts` forts, temples, mounds, stone rings, lights for ships and libraries, `lakes.ts` lakes behind landslides, `trade.ts` sea lanes, roads and who travels them on the wide map, `army.ts` armies on the march (D-079), `battle.ts` battles and sieges (D-081), `glow.ts` the glow (D-055), `mist.ts` mist, `TileLayer.ts` and `prepare.ts` load tiles (in a worker).
- **People** (D-058): `engine/src/Chronicler.Peoples`: `Settlements.cs` finds towns and villages, `Roads.cs` roads, `Ores.cs` ores and mines (D-070), `Plans.cs` streets, blocks and houses (D-065), `Mills.cs` mills and quarries (D-078, drawn by `quarryLibrary` in `rock.ts`), `Trades.cs` what they work at around their houses, and their feasts (D-084), `Materials.cs` what they build with (D-064), `LandUse.cs` what a tile shows of them; `buildings.ts` draws houses,
  `fields` and `town` in `ground.ts` the ground around them.
- **Time** (D-066, D-067): `engine/src/Chronicler.Sim` plays out 10,000 years once (`HistoryMaker.Houses.cs`: rulers' children and heirs, D-085; `.Hearts.cs`: what they want and whom they hate, D-097; `.Trade.cs`: goods and markets, D-077; `.Silt.cs`: soil and deltas; `.Money.cs`: taxes, soldiers for hire, serfs, leagues, D-083; `.Memory.cs`: pilgrims, robbed ruins, D-086), `HistoryExporter.cs` sends them as one file, and on the web `data/history.ts` reads it, `Timeline.svelte`
  is the bar, `Card.svelte` what a tap shows, `Chronicle.svelte` the list of events, with the chart of the ages on top (`Lands.svelte`, `data/lands.ts`, D-090) (`data/chronicle.ts` words them, with `data/names.ts` for causes and outcomes), `data/stories.ts` finds the world's best stories, `Tales.svelte` offers them and `Film.svelte` plays them (D-098), `Family.svelte` the family tree (`data/house.ts`), `data/arms.ts` coats of arms, `data/legends.ts` what people tell (D-086), `data/customs.ts` what each people wears and makes (D-087), `render/realms.ts` paints realms over the wide map,
  and what the year makes of the land close up: `past.ts` turns that into fields, houses, trees and stumps (D-068), `raised()` in `buildings.ts` into the homes of each age (D-069), the years before it into ruins (D-072), and `life.ts` puts people, herds, wild animals and boats there (D-071). Tiles hold for every year.
- **Hour and season**: one button each. `hour()` in `space.ts` turns the finished colour to dusk or night (D-059); `seasons.ts` works out
  snow, leaves and ice from the climate (D-062) and the tiles are painted anew; `snowfall.ts` lets it snow close up.
- **Ice and falls**: `.Glaciers.cs` (D-060), falls in `.Rivers.cs` (D-061); brooks in `.Brooks.cs` (D-080), drawn by `brookGeometry` in `water.ts`; the web takes river levels from `/api/worlds/{seed}/rivers`.
- Never measured on a real phone or graphics card since the 3D map came (PERF-004): Blake's `?fps` readings decide what to speed up.

## Open decisions for Blake (ask, don't assume)
1. **Hosting for phone testing.** GitHub Pages is set to "deploy from branch `main`", which only serves the repo files
   (README) through Jekyll; the app also needs the .NET engine API, which Pages can't run. Options offered:
   (1) host the engine (Fly.io/Render/Azure container) + a Pages workflow for the web app — recommended;
   (2) one container for everything, skip Pages; (3) static demo of a few pre-generated worlds, no deep zoom;
   (4) engine in the browser via WASM (roadmap M8, big). Blake chose **local testing for now** (below) and didn't want
   a hosting account yet.
2. **One naming language per world** until M3 cultures exist; then each culture names its own places, which will
   rename features. Recorded in D-023 so Blake can veto.

## Running it for phone testing (Windows, Blake's computer "BlakeStrix")
Git, .NET 10 SDK and Node are installed. The repo should be cloned at `%USERPROFILE%\WorldGenAi`
(`git clone https://github.com/BlakeRossi3/WorldGenAi.git`, then `cd WorldGenAi\web && npm install`).

Two long-running processes:
```
:: 1 — engine API on :5080
cd %USERPROFILE%\WorldGenAi
git pull
cd engine
dotnet run -c Release --project src\Chronicler.Api

:: 2 — web on :5173, reachable from the phone (the dev server proxies /api to :5080)
cd %USERPROFILE%\WorldGenAi\web
npm run dev -- --host
```
The web window prints `Network: http://192.168.x.y:5173/`; Blake opens that in Safari on the same Wi-Fi. If the
phone can't connect, Windows Firewall needs to allow Node.js on private networks. After a pull that changes
dependencies, run `npm install` again. After engine changes, restart process 1 (the web reloads itself).

The cloud session could not reach this computer: Remote Control lists the folders but "does not offer them to cloud
sessions", even after updating the Claude app. Hence this handoff: work in a session on the computer itself.

## Screenshots (how visuals were reviewed)
`tools/gallery/gallery.cjs` makes a sheet of 48 worlds. For one view, open `/w/<seed>#mapX,mapY,mpp,pitch,bearing` (metres a
pixel, degrees) in Playwright and wait for `data-settled="true"` on the map element. Look at flat areas and steps in the ground
as bare relief, without colour: colour hides most faults of the terrain. Don't edit web files meanwhile: HMR resets the page.
Useful spots: seed 1 Sazh summit (365.76, 470) at 520 m/px; seed 1337 Zischlun range (1000, 330) at 700 m/px; seed 42
palm coast (711.594, 722.433) at 0.2 m/px; seed 42 rainforest (712, 595); seed 1337 temperate forest (409, 823).
Map units: 1 unit = 1.25 km.

## Gotchas learned the hard way
- GLSL ES 3 reserved words break shaders silently: `cast`, `sample`, `flat`, `half`, `long`, `common`, `output`,
  `filter`.
- Canvas text draws with whatever font is loaded: `MapRenderer.mount` awaits `document.fonts.load` for EB Garamond
  before building labels. Keep that if you add text.
- Engine: no transcendental math (D-012), randomness only from named streams; world output changes need an
  `EngineVersion` bump and `CHRONICLER_UPDATE_GOLDENS=1 dotnet test`; contract changes need `SchemaVersion` bump and
  `chronicler types --out ../web/src/lib/data/contract.ts`.
- `dotnet test` logs proxy failures to dc.services.visualstudio.com in the cloud; harmless.
- typescript-eslint rejects comparing numbers with `const enum` members; use plain constants.

## Known weak spots
- A few pools behind the shore are still drawn as sea: those behind bars thinner than the ~375 m grid the sea is traced on (D-052).
- The coast shifts a little between zoom 8 and 9, where the finer spurs of the hills set in.
- Up to a quarter of the falls (by world) show less than half of their drop, where another valley has cut the ground lower.
- Worlds without a 12-cell mountain area (e.g. seed 10) have no range names.
- How high ground stands above its river (`Hand`) jumps where the river's valley ends on flat land; anything drawn from it can show that edge (mist did).
- The limit of the spur test (1.15) is close to what the terrain scores (1.16); ground without spurs has 1.11.

## Next (proposed to Blake)
1. PERF-004: Blake's `?fps` readings on his phone.
2. PERF-007: a cheaper ground shader close up, where most of a frame goes.
3. Frozen seas in the far north (RENDER-034 stops at lakes and rivers).
Then the hosting decision above whenever Blake wants the phone to work without the computer.
