# Plan — seamless zoom and land that looks like land (2026-12-13)

Blake's brief (2026-12-13, testing on his phone): zooming is far too laggy; zooming in feels like teleporting because
the far view and the close view look nothing alike; detail should appear much earlier; rivers have odd semicircles
around them; elevation can't be seen; mountains don't read as mountains; trees shouldn't grow past a certain height.
"Mountains, rivers and every natural structure need better detail and more obvious, realistic elevation changes."

This is the plan. Nothing here is built yet. Section 7 lists the choices that are Blake's to make before work starts.

## 1. Summary

**What is wrong, in one paragraph.** The page colours every terrain tile pixel by pixel in JavaScript on the main
thread, asks for two to four times more tiles than the screen needs, throws most of them away mid-zoom, and compiles
its shaders the first time they are needed. Together that blocks the page for more than half of a zoom-in on a fast
laptop, and nearly all of it on a phone. Separately, the far view (parchment, drawn icons, sage sea) and the close
view (dark green, navy sea) are two different pictures cross-faded at one zoom level, and the close-up terrain is a
smooth dome with fine noise on it, so mountains look like crumpled paper.

**What we do about it, in order.**
1. **Stop the freezes** (Phase A): fewer tiles, no wasted requests, tiles kept and reused, shaders ready before they
   are needed, heavy work off the main thread.
2. **One picture at every zoom** (Phase B): shade terrain on the GPU with one palette, draw it from the whole-map view
   down, keep a coarse copy of the whole world always loaded, prefetch the next level. No cross-fade, no teleport.
3. **Land that looks like land** (Phase C): relief shading that shows landforms at every scale, altitude belts with a
   real treeline, mountains with ridges and valleys from the engine, smooth rivers without discs, natural ground
   texture.
4. **Verify on the phone** (Phase D) against the numbers in section 8.

About ten sessions. Phase A alone (two sessions) should make the phone usable.

## 2. What was measured

Tools: [`tools/perf/zoom.js`](../tools/perf/zoom.js) and [`tools/perf/profile.js`](../tools/perf/profile.js) (added
with this plan). Setup: seed 1, phone-size window (390 × 780, DPR 2), engine in Release, web dev server, Blake's
laptop (RTX 5080). One run each; treat the numbers as sizes, not precise values.

**A single zoom from the whole map to the deepest level, over the Sazh Mountains (365.76, 470):**

| | Laptop as is | Laptop, CPU slowed 4× (roughly a phone) |
|---|---|---|
| Tiles fetched | 805 | 633 |
| Requests started then aborted | 346 | 584 |
| Data downloaded | 83 MB | 69 MB |
| Frame rate while tiles arrive | 19–41 fps | 5–16 fps |
| Worst single frame | 1,100 ms | 1,033 ms |
| Page blocked (long tasks) per zoom step | up to 1.4 s | 1.2–2.9 s on every step |
| Mean wait for a tile | 0.4–0.7 s | up to 4.1 s |

Panning the whole-map view holds 60 fps on the laptop as is (45 fps with the CPU slowed): the far view is not the
main problem.

**Where the main thread's time goes** (CPU profile of one zoom-in over the lowland at (624.465, 853.619), laptop as
is): 19.3 s of zooming, of which **10.4 s is script on the main thread**.

| Time | What | Where |
|---|---|---|
| ~6.2 s | Colouring tiles pixel by pixel (`shadeTile` and what it calls: `ch`, `mix`, `noise`, `grassland`, `readGround`, `cover`, `canopy`, `hash` …) | `terrainShade.ts`, `vegetation.ts` |
| 2.6 s | Waiting for shader programs to link (`getProgramParameter`) | Pixi, triggered by `water.ts` / `trees.ts` shaders on first use |
| ~0.4 s | Decoding tiles and copying them into textures (`decodeTile`, `waterData`, `texture`, `putImageData`) | `tiles.ts`, `terrainShade.ts`, `TileLayer.ts` |
| ~0.2 s | Rebuilding every river of the world at each zoom level (`riverStrips`, `riverGeometry`, `subdivide`) | `water.ts` |
| ~0.2 s | Garbage collection | |

**What it looks like** (screenshots from the same runs):

| | |
|---|---|
| ![Icons over terrain](devlog/2026-12-13-plan-crossfade-icons.jpg) | ![Mountains as white paper](devlog/2026-12-13-plan-mountains-white.jpg) |
| Mid cross-fade: drawn peaks over the first terrain tiles. | One step later, the same mountains: flat white with a crumpled-paper texture. No peaks, ridges, valleys or rock. It looks the same at every closer zoom. |

![Discs along rivers](devlog/2026-12-13-plan-river-discs.jpg)
Rivers at about 120 m per pixel: dark discs strung along the course (the "semicircles"), terraced colour bands, a
zigzag hairline for the river, and no visible relief.

![Atlas symbols over terrain](devlog/2026-12-13-plan-atlas-over-terrain.jpg)
The cross-fade at about 300 m per pixel: tree circles and hill arcs floating over dark terrain; pale parchment has
become dark olive and the sage sea has become navy.

![Blocky grass](devlog/2026-12-13-plan-grass-blobs.jpg)
Grassland at about 12 m per pixel: blocky noise with pale L-shaped blobs; the river is a zigzag of straight pieces.

## 3. Causes, matched to the complaints

**"It's way too laggy."**

1. **Tiles are coloured in JavaScript on the main thread.** `shadeTile` runs climate, vegetation and lighting code
   for all 65,536 pixels of every tile (6.2 s of the 10.4 s). Nothing else can happen while it runs.
2. **Too many tiles are requested.** `tileZoom` rounds the zoom *up*, so each tile is drawn at 128–256 screen pixels
   and a phone screen needs 53–91 tiles per zoom level. Rounding to the nearest level halves that.
3. **Most requests are wasted.** Every intermediate zoom level passed during a pinch is requested and then aborted
   (346–584 aborts per zoom-in). The engine still generates many of those tiles (23–32 ms each), so wanted tiles
   queue behind unwanted ones.
4. **Nothing is kept.** A tile is destroyed the moment it leaves the screen or the zoom level changes
   (`TileLayer.update`), so zooming back out, or panning back, fetches and colours everything again. The API also
   regenerates a tile on every request (no tile cache on the server).
5. **Shaders compile when first needed.** The water and tree shaders link at the moment the close-up first appears
   (2.6 s on this laptop). That is the long freeze at the start of the cross-fade.
6. **Every tile gets an animated water layer**, even tiles with no water, and coarser tiles stay drawn underneath
   finer ones. On a phone GPU that is several full-screen shader passes per frame.
7. **Tiles are large.** 528 KB before compression (elevation, depth and four data planes at full resolution), 130–240
   KB after. 70–80 MB per zoom-in.
8. **All rivers are rebuilt at every zoom level**, on the main thread.
9. The phone has been tested on the **development server**, which serves unbundled, unminified modules. A production
   build is faster, though not enough to change the picture above.

**"It feels like you're teleporting" / "change the far palette to match the close one" / "detail much earlier."**

10. **Two renderers, one switch.** Above 400 m per pixel the map is parchment with drawn symbols; below 200 m it is a
    realistic render; between them one fades over the other (`closeUpFade`). Land goes from `#efe3c8` to dark olive,
    sea from `#c9d3c4` to navy, drawn peaks to white paper, all within one zoom step.
11. **Detail arrives in steps.** Lighting strength, grass texture and forest grain are baked per tile zoom, so the
    picture changes each time the tile level changes. Trees exist only at the deepest level (under 1.5 m per pixel).

**"Elevation is not visible" / "I can hardly tell there are mountains."**

12. **The terrain has no landforms between 30 km and 100 m.** `TerrainDetail` takes the world mesh (cells about 15 km
    across) as a smooth surface and adds fractal noise whose largest wave is about 200–400 m high. A 4,000 m range
    is therefore a smooth dome with wrinkles: no ridgelines, no valleys cutting in, no separate peaks.
13. **The shading only shows the wrinkles.** One light, one scale, with relief exaggerated up to 30× on coarse tiles
    to compensate, which amplifies the noise into the diagonal crumpled-paper pattern. Broad slopes stay invisible.
14. **Everything above the snowline is plain white.** No bare rock on steep faces, no patchiness. On seed 1 that is
    most of the range.
15. **Lowlands have no relief cues at all**: no valley shading, no altitude tint.

**"Trees shouldn't grow past a certain height."**

16. **The treeline is too close to the snow.** Trees stop where the mean temperature falls below about −2.5 °C
    (`canopy` in `vegetation.ts`), about 540 m below the snowline, and snow starts 150 m below the line (650 m on
    north faces). So forest runs straight into snow with no alpine belt between. (Read here as altitude. If Blake
    meant the trees themselves are too tall, see decision 2.)

**"Rivers have weird semicircles around them."**

17. **Valley floors are built from round-ended pieces of different widths** (the likely cause, read from the code;
    HYD-010 confirms it first). The engine carves one valley piece per
    river bend (`TerrainDetail` constructor, `ValleyStep`), each a capsule whose radius is that bend's meander width.
    Radii jump from bend to bend, so the floor is a string of discs. The close-up paints valley floors as riverside
    forest and fen (`riparian`, `marsh`), which makes the discs dark and obvious at 50–300 m per pixel.
18. **River lines are polylines.** Six points per meander: a hairline zigzag at middle zooms, straight pieces with
    corners close up.

Also seen: colour terraces (rainfall is stored in 16 mm steps, one byte) and blocky grass patches (value noise).

## 4. How map apps stay seamless, and what we take from them

Google Maps, Apple Maps and the open engines (Mapbox GL, MapLibre) share one design. The parts that matter here:

| What they do | Why it feels seamless | What we take |
|---|---|---|
| **Draw on the GPU from data, not pictures.** Google's vector map is drawn in the browser with WebGL. | Zoom is a camera change; nothing is redrawn on the CPU. | Send tile *data* to the GPU and colour it in a shader (B1). |
| **Fractional zoom with one style.** Styles are functions of zoom, so features and colours change gradually. A Google patent describes drawing a tile with the style of a neighbouring zoom to avoid abrupt changes. | No moment where the map switches look. | One palette and one renderer at all zooms; every effect driven by metres per pixel (B3, B5). |
| **Never show a hole.** While a tile loads, the parent tile is drawn stretched in its place (MapLibre's tile manager keeps parents and children for exactly this), then the new tile fades in. | You always see something plausible; detail sharpens instead of popping. | Keep parents until children are ready; fade in; a coarse world layer that is never unloaded (A2, B2). |
| **Pick the tile level by rounding**, so a tile is never stretched or squeezed by more than about 1.4×. | A quarter of the tiles of our current rule at worst. | Round, don't round up (A1). |
| **Cache hard, prefetch ahead.** Memory cache of recent tiles, HTTP cache, tiles fetched ahead of the view. | Going back is instant; going forward is often already loaded. | Tile cache in the page and on the server, prefetch one level deeper when idle (A2, A6, B4). |
| **Work off the main thread.** Tiles are parsed in workers; the main thread only draws. | Gestures never wait for data. | Fetch and decode in workers; cap texture uploads per frame (A4). |
| **Labels placed with collision checks, faded in and out.** | Text never jumps. | Already done in `labels.ts`; keep. |

For terrain specifically: MapLibre and Mapbox ship elevation tiles and compute hillshade in a shader, with
multi-directional lighting as an option. Cartographers add scale-aware tricks: blending shading computed at several
smoothing levels so both massifs and small ridges read (Patterson's "resolution bumping"), texture shading that
brings out the ridge and canyon network independent of light direction (Leland Brown), altitude tints, and Imhof's
aerial perspective (strong contrast on peaks, soft in valleys). Those are C1.

## 5. Target design

```
engine (unchanged API shape)
  /api/worlds/{seed}                 world document
  /api/worlds/{seed}/tiles/z/x/y     slimmer tile, cached on the server, immutable URL

web
  worker pool        fetch + decode tiles, hand typed arrays to the main thread
  TileLayer          picks tiles (rounded zoom), keeps an LRU cache, keeps z0–z3 always, parents until children
                     are ready, fades tiles in, prefetches when idle
  terrain shader     one GLSL program for every tile and every zoom: colour from climate (palette texture),
                     altitude belts, multi-scale relief, snow and rock; lighting driven by metres per pixel
  water shader       only on tiles that have water
  trees              from ~6 m per pixel, thinned and faded in by size
  overlay            labels, frame, optional ink coast; the only "atlas" layer left
```

One renderer, one palette, data always present at some resolution. Zooming only sharpens.

## 6. Work plan

Each item is one backlog entry with acceptance criteria (AC). "Bench" means `tools/perf/zoom.js 1 365.76 470 4`
(the phone-like run) unless stated.

### Phase A — stop the freezes (no change to how it looks)

- **QA-PERF-001 Benchmark and honest phone testing.** *Done with this plan:* the two scripts and the baseline in
  section 2. Remaining: note in CLAUDE.md how to run them; test the phone on a production build
  (`npm run build && npm run preview -- --host`, decision 3). AC: baseline reproducible within ±20%.
- **ZOOM-010 Ask for the right tiles.** Choose the tile level by rounding (`Math.round`) instead of `Math.ceil`.
  Request tiles only for the level the gesture comes to rest on: while the zoom is moving, keep drawing what is
  loaded (the GPU scales it for free) and start loading once the zoom has changed by less than ~0.1 level in
  100 ms. Cap requests in flight (6). Files: `TileLayer.ts`. AC: bench fetches ≤ 250 tiles and aborts < 20% of
  what it starts; unit test for the level rule.
- **ZOOM-011 Keep tiles.** An LRU cache of ready tiles sized by device (about 96 on phones, 256 on desktop). A tile
  is dropped from the screen only when what replaces it is ready: children ready → parent hidden; zooming out →
  children stay until the parent is ready. Hide parents that are fully covered. New tiles fade in over ~150 ms.
  Files: `TileLayer.ts`. AC: zoom in, then out, with no blank or flash; a second pass over the same area fetches
  nothing; texture memory stays under the cap (test the cache logic).
- **ZOOM-012 Shaders ready before they are needed.** Every shader program created once at module level and shared
  by all tiles; a warm-up draw during the loading state; use `KHR_parallel_shader_compile` when the browser has
  it; if the water shader's unrolled wave loop is what makes linking slow, shorten it. No water mesh for a tile
  with no water. Files: `water.ts`, `trees.ts`, `TileLayer.ts`, `MapRenderer.ts`. AC: profile shows
  `getProgramParameter` under 100 ms in total and none after the map first appears; land-only tiles create no
  water mesh.
- **ZOOM-013 Tile work off the main thread.** A pool of 2–3 Web Workers fetches and decodes tiles and transfers the
  arrays back. The main thread uploads at most a few textures per frame (time budget ~4 ms). If B1 has not landed
  yet, the workers also run `shadeTile`; once B1 lands that code is deleted. Files: new `tileWorker.ts`,
  `tiles.ts`, `TileLayer.ts`. AC: main-thread script during the profile run under 1.5 s (from 10.4 s); no long
  task over 50 ms in the bench.
- **ZOOM-014 Rivers built once.** Build river strips per level-of-detail band once and cache them (or per tile in
  the worker), instead of rebuilding the world's rivers at every tile level. Files: `water.ts`, `MapRenderer.ts`.
  AC: no long task when the tile level changes.
- **ZOOM-015 Faster, smaller tiles from the server.** In-memory LRU of encoded tiles in the API; the engine version
  in the tile URL with `Cache-Control: immutable`; a slimmer format: no depth plane on dry tiles, rainfall at 1/8
  resolution (it is smooth) in 16 bits, `hand` and `bank` only from the zoom where they matter. Check the
  compression level used for tiles. Contract/format change: document in `TileExporter`, bump as the rules
  require. Files: `Chronicler.Api/Program.cs`, `TileExporter.cs`, `tiles.ts`. AC: a land tile ≤ 150 KB raw and
  ≤ 60 KB on the wire; a repeated request served in under 2 ms; tile tests updated.

Recommended order: 010, 012, 011 (biggest relief for least code), then B1 before 013 so the worker never has to
carry the CPU shader.

### Phase B — one picture at every zoom

- **ZOOM-016 Colour terrain on the GPU.** Upload each tile's fields as textures (elevation as 16 bits packed in two
  channels; cover, rain, hand, bank as one RGBA texture) and port `shadeTile` to one fragment shader shared by all
  tiles. Ground colour comes from a small palette texture indexed by temperature and rainfall, generated from the
  existing hand-tuned colours, so the palette stays data. Lighting and every "fine detail" fade take metres per
  pixel as a uniform, so they change continuously with zoom instead of per tile level. `vegetation.ts` keeps the
  climate rules for planting trees; the shader mirrors the ones it needs (shared constants, tested against each
  other at sample points). Files: `terrainShade.ts` (becomes the shader and palette builder), `TileLayer.ts`.
  AC: no per-pixel JavaScript in the profile; side-by-side screenshots at 3 spots × 3 zooms match the old render
  closely; frame time unchanged.
- **ZOOM-017 A coarse world that is always there.** Load tile levels 0–3 (57 tiles, coarsest first) when the world
  opens and never evict them. The terrain shader draws them from the whole-map view. This is the "preload":
  whatever happens, there is real terrain under the view. AC: after load, no zoom or pan ever shows an empty
  area; world open time grows by under 1 s on Wi-Fi.
- **RENDER-010 The far view is the same picture** (needs decision 1). Remove `closeUpFade` and the parchment wash;
  draw the shaded terrain from the whole-map view. Far zooms get a slightly lighter, softer version of the same
  colours (aerial perspective, driven by metres per pixel) so the continent is not dark. One sea colour ramp at
  all zooms. The overlay keeps names, frame and, if wanted, an ink coastline. Update STYLE_GUIDE. AC: a zoom from
  whole map to trees with no visible switch (screen recording reviewed by Blake); palette values recorded in
  `palette.ts` and STYLE_GUIDE.
- **ZOOM-018 Prefetch.** When the view has been still for ~200 ms: fetch the next level down for the middle of the
  view and a one-tile ring around the view at the current level; cancel on movement; lowest priority. AC: in the
  bench, at least half of the tiles needed on arriving at a new level are already loaded.
- **ZOOM-019 Detail that grows in.** Trees from about 6 m per pixel: the biggest crowns first (thinned lattice),
  more as you close in, each fading in as it passes ~2 screen pixels; forest canopy texture between 6 and 60 m per
  pixel that already shows crown-sized grain; grass and rock texture fading by metres per pixel. Cap tree
  instances per view (~150,000). Files: `vegetation.ts`, `trees.ts`, shader. AC: no zoom level where a whole class
  of detail appears at once; 60 fps on the laptop, ≥ 30 fps in the phone-like bench at tree zooms.

### Phase C — land that looks like land

- **RENDER-011 Relief you can read at every scale** (shader only). Compute the surface slope at three smoothing
  scales (the tile itself, and blurred versions from its mip levels or parent tile) and blend them, weighted by
  zoom, so massifs, ridges and small gullies all show. Bounded exaggeration (about 1–6×, smooth in zoom) instead
  of up to 30×. Darken valleys and lighten ridges using elevation minus its blurred value (cheap ambient
  occlusion; the same idea as texture shading). Altitude tint: lowland greens, upland olive and tan, grey rock,
  snow. Stronger contrast high up, softer low down. Light from the north-west as now. AC: on seeds 1, 7, 42 and
  1337 a range reads as a range at 700, 100 and 10 m per pixel, and plains show their gentle relief; Blake signs
  off the screenshots.
- **RENDER-012 Altitude belts and the treeline.** Forest → stunted trees → alpine meadow → scree and rock → snow.
  Treeline where the mean temperature falls below about +3 °C (about 1,400 m below the snowline with the current
  lapse rate, instead of 540 m); snow only on slopes gentler than about 40°, patchy near the line; bare rock on steep faces at any
  height; blue-grey snow shadows. The same rule for forest symbols if any remain. Cap each species' height (see
  decision 2). Files: `vegetation.ts` (`canopy`, `plantTrees`), shader. AC: tests: no tree above the treeline,
  an alpine belt at least 400 m tall on a fixture mountain, rock on a 45° face above the snowline.
- **WG-020 Mountains with ridges and valleys** (engine; changes every world's close-up, decision 5).
  1. *Erosion-style detail noise.* Damp each octave by the slope accumulated from the octaves before it
     (the derivative-fBm technique). Slopes become smooth, ridges sharp, valleys branch. It is local (tiles stay
     seamless) and uses only + − × ÷ and `Sqrt` (D-012 holds); simplex noise gives its gradient analytically.
  2. *Valleys along the whole drainage tree.* The world already knows where every cell drains (`downstream`,
     `flux`). Carve a V-shaped valley along every drainage link, not only along named rivers, deeper with more
     flow and with more relief. Divides between basins become ridgelines, as in real ranges and as in
     hydrology-based terrain generators.
  3. *More relief at 2–30 km in mountains*, and summits picked out along each range's axis.
  Rivers stay the lowest line of their valleys (existing carve). Bump `EngineVersion`, update goldens, explain in
  DEVLOG, new D-entry. Files: `TerrainDetail.cs`, `SimplexNoise.cs`, tests. AC: median local relief (highest minus
  lowest within 5 km) in mountain cells at least 800 m; rivers still never run uphill (existing property tests);
  tile time ≤ 35 ms in Release; screenshots of four seeds reviewed.
- **HYD-010 Rivers without discs or corners.**
  1. *Discs:* give valley pieces a width that varies smoothly along the course (smooth the meander belt; interpolate
     radius along each piece so pieces join as a tapered tube, not capsules), and break the edge of riverside
     forest and fen with noise instead of following the valley floor exactly. Engine + `vegetation.ts`. First
     step: dump the `hand` plane of a z7 tile at (624, 850) on seed 1 to confirm the mechanism described in
     cause 17.
  2. *Corners:* draw courses as smooth curves (spline through the exported points, more points the closer you
     are), and drop meanders that are under a pixel so the far line is clean.
  3. *Banks:* gravel bars inside bends, a visible valley floor, darker wet ground only next to the water.
  AC: no disc or capsule shape along any river at 30–500 m per pixel on four seeds; no visible corner at 1 m per
  pixel; engine tests for a smoothly varying valley width.
- **RENDER-013 Natural ground texture.** Replace the blocky value noise with several octaves of gradient noise in
  the shader; remove rainfall terracing (16-bit rainfall from ZOOM-015, or dithering); rock strata and scree on
  slopes; sand and tide marks on beaches. AC: no blocks, blobs or bands visible at any zoom on four seeds.

### Phase D — verify and tidy

- Phone test by Blake on the production build; bench and profile against section 8; whole-repo trim (QA-TRIM)
  of everything the new pipeline replaced (`shadeTile` on the CPU, `closeUpFade`, unused atlas layers); docs:
  DEVLOG, DECISIONS (GPU shading, tile cache rules, terrain noise), STYLE_GUIDE, ROADMAP.
- The parked RENDER-003 work (coast ripples, paper grain, browned edges; see section 10) is reviewed against the
  new far view and either applied as an overlay or dropped.

## 7. Decisions for Blake

**Answered 2026-12-13: yes to all five.** 1 A (the far view is the same natural terrain; drawn symbols retire,
names stay); 2 altitude (a real treeline); 3 production build for speed checks; 4 the engine terrain may change;
5 keep coast ripples and paper grain, on the far view only.

1. **What should the far view be?**
   - **A (recommended): the same natural, shaded terrain as the close view**, lighter and softer when far out, with
     the names, frame and an optional ink coastline on top. The drawn mountain, hill and tree symbols go (they are
     the biggest part of the "teleport"). An "Antique atlas" style can come back later as a separate style.
   - **B: keep the parchment map with drawn symbols**, recoloured towards the close-up palette, and start the
     hand-over much earlier and over a longer zoom range. Less change, but there will always be a hand-over.
   - This reverses part of RENDER-006 (drawn peaks, shipped 2026-12-13) under A; the names stay either way.
2. **"Trees shouldn't grow past a certain height": altitude or size?** The plan reads it as altitude (a treeline well
   below the snow, RENDER-012). If the trees themselves are too tall or wide, say so and RENDER-012 also caps
   their size.
3. **Phone testing on a production build?** It is the honest measure of speed. The cost: a rebuild (about half a
   minute) after each change instead of instant reload. Suggest: production build for speed checks, dev server
   while iterating on looks.
4. **Engine terrain change (WG-020) is fine?** Continents, coasts, rivers and names stay as they are; the close-up
   shape of hills and mountains changes for every seed, and the golden tile hashes are updated.
5. **Keep coast ripples and paper grain?** They are built and parked (section 10). Under decision 1A they would
   apply only to the far view, fading out as you zoom in.

## 8. Targets

Measured with the bench (phone-like, CPU slowed 4×) and the profile run, same spots as section 2.

| | Now | After Phase A | After Phase B |
|---|---|---|---|
| Tiles fetched per zoom-in | 633–805 | ≤ 250 | ≤ 200 |
| Requests aborted | 346–584 | < 20% of started | < 10% |
| Data per zoom-in | 69–83 MB | ≤ 20 MB | ≤ 12 MB |
| Main-thread script in the profile run | 10.4 s | ≤ 1.5 s | ≤ 0.8 s |
| Longest block of the page | 1.0–1.4 s | ≤ 50 ms | ≤ 50 ms |
| Frame rate while zooming (phone-like) | 5–16 fps | ≥ 30 fps | ≥ 50 fps |
| Empty or flashing areas | on every zoom-out | none | none |
| Visible switch of style | one hard switch | unchanged | none |

And on Blake's phone: a pinch from the whole map to single trees and back that never stalls and never changes look.

## 9. Risks and notes

- **Phones differ from the bench.** CPU throttling does not model a phone GPU or its memory limit. Texture cache
  sizes and the tree cap need tuning on the phone itself; Safari may lack `KHR_parallel_shader_compile`, so the
  warm-up draw matters there.
- **Shader port drift.** Climate rules would live in both TypeScript (tree planting) and GLSL (colour). Shared
  constants and a test that compares both at sample points keep them together.
- **16-bit elevation on the GPU.** WebGL2 linear filtering of integer textures is not available; pack into two 8-bit
  channels and filter in the shader, or use a float texture where supported. Decide in ZOOM-016 and record it.
- **Determinism.** Rendering code is outside the engine's rules, but WG-020 and HYD-010 are engine changes: named
  streams only, no transcendental functions, version bump, goldens regenerated deliberately.
- **Tile time.** Erosion-style noise and drainage valleys add work per sample; the 35 ms budget is checked in
  WG-020, and the server tile cache (ZOOM-015) absorbs repeats.
- **Scope.** Phases A and B are mostly `TileLayer.ts`, one shader and a worker. Phase C is where the look is decided;
  each item ends with screenshots for Blake before the next starts.

## 10. Parked work

RENDER-003 (atlas styling) was half done when this brief arrived and is saved, uncommitted, as a git stash on
Blake's computer: `git stash list` → "RENDER-003 atlas styling WIP (ripples, sea shelf tint, paper grain +
vignette)". It adds `web/src/lib/render/sea.ts` (shorelines chained into paths, three coast ripple lines, a paler
sea over the shelf) and `paper.ts` (paper grain and browned edges), and wires them into `MapRenderer.terrain`.
It looked right in screenshots but its speed was never measured against a baseline (building the atlas layer took
0.6–1.1 s with it, unmeasured without). Before applying: remove the byte-order mark from `paper.ts`, `sea.ts` and
`palette.ts`, and the `PERF terrain` debug log in `MapRenderer.ts`. The stash also holds one unrelated fix worth
keeping: the atlas layer is hidden once the close-up fully covers it (`atlasTerrain.visible = fade < 1`). Apply with `git stash pop` only after decision 1 and 5.

## 11. Sources

Read this session:
- Google Maps JavaScript API, vector maps (WebGL on the client, fractional zoom):
  <https://developers.google.com/maps/documentation/javascript/vector-map>
- Google patent US8937627, seamless vector map tiles across zoom levels: <https://patents.google.com/patent/US8937627>
- MapLibre GL JS tile manager (retains parent and child tiles for fading and as stand-ins while loading):
  <https://cdn.jsdelivr.net/npm/maplibre-gl@5.24.0/src/tile/tile_manager.ts>
- MapLibre covering tiles (zoom rounding rule): <https://app.unpkg.com/maplibre-gl@6.12.0/files/src/geo/projection/covering_tiles.ts>
- Mapbox glossary, overzoom: <https://docs.mapbox.com/help/glossary/overzoom/>
- Mapbox, label placement and fading: <https://blog.mapbox.com/map-label-placement-in-mapbox-gl-c6f843a7caaa>
- MapLibre hillshade and multidirectional hillshade examples:
  <https://maplibre.org/maplibre-gl-js/docs/examples/add-a-hillshade-layer/>,
  <https://maplibre.org/maplibre-gl-js/docs/examples/add-a-multidirectional-hillshade-layer/>
- Loading images for WebGL without jank (decode in workers, upload cost):
  <https://webglfundamentals.org/webgl/lessons/webgl-qna-how-to-load-images-in-the-background-with-no-jank.html>
- OffscreenCanvas and workers: <https://web.dev/articles/offscreen-canvas>
- Leland Brown, texture shading: <https://sipg.isr.tecnico.ulisboa.pt/texture-shading/>
- Jenny and Hurni, Swiss-style colour relief shading: <https://mail.colororacle.org/berniejenny/pdf/2006_JennyHurni_SwissStyleShading.pdf>
- Patterson and Jenny, cross-blended hypsometric tints:
  <https://cartographicperspectives.org/index.php/journal/article/download/cp69-patterson-jenny/html?inline=1>
- Terrain cartography overview (Imhof, aerial perspective, illuminated shading): <https://en.wikipedia.org/wiki/Terrain_cartography>

Known from before, not re-read this session (check before relying on details):
- Inigo Quilez, noise derivatives and erosion-like fBm: <https://iquilezles.org/articles/morenoise/>
- Génevaux et al. 2013, "Terrain generation using procedural models based on hydrology" (SIGGRAPH).
- Red Blob Games, mapgen4 (elevation from distance fields and river networks): <https://www.redblobgames.com/maps/mapgen4/>
- Tom Patterson, resolution bumping for shaded relief: <http://www.shadedrelief.com/bumping/bumping.html>
- Khronos, `KHR_parallel_shader_compile`: <https://registry.khronos.org/webgl/extensions/KHR_parallel_shader_compile/>
