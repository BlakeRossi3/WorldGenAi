# Decisions

Lightweight ADRs: context, decision, consequences. Newest at the bottom. Numbers are permanent; superseded
decisions are marked, never deleted.

## D-001: Repository layout and solution format (2026-12-12)
Context: KICKOFF §4.1 proposes a nested `chronicler/` folder and `Chronicler.sln`.
Decision: the repo root *is* the project root (`engine/`, `web/`, `docs/`, `tools/`). The solution is
`engine/Chronicler.slnx`, the XML solution format that `dotnet new sln` creates by default on .NET 10.
All ten engine projects exist from day one; future ones (Peoples, Sim, …) are empty until their milestone.
Consequences: shorter paths; `.slnx` needs VS 17.13+/Rider 2024.3+ (both current).

## D-002: Verified tool versions at kickoff (2026-12-12)
Context: KICKOFF §0.2 asks to verify every version.
Decision / findings:
| Tool | Version | Note |
|---|---|---|
| .NET SDK | 10.0.1xx (LTS) | `global.json` pins `10.0.100`, rolls forward to latest feature band. |
| SvelteKit | 3.5 | Config now lives in `vite.config.ts` (`sveltekit({ adapter })`); `$lib` became `#lib` (D-009). |
| Svelte | 5.60 (runes) | Runes forced on for app code. |
| Vite | 8.4 | |
| TypeScript | 6.0 | TS 7 (native port) exists; see D-009. |
| PixiJS | 8.23 | |
| pixi-viewport | 7.1 | Peer dep `pixi.js >= 8`. Works for pan/zoom/pinch/momentum. |
| Delaunator (C#) | 1.0.11 (`nol1fe/delaunator-sharp`, MIT, netstandard2.0) | Not referenced until M1 (GEO-002). |
| Anthropic C# SDK | `Anthropic` 13.25 (official, Apache-2.0) | Out of beta; much newer than the "v10+" in KICKOFF. Used by the API server only (D-118). |
| xUnit | `xunit.v3` 4.0 | v3 test projects are executables (D-003). |
| FsCheck | 3.6 + `FsCheck.Xunit.v3` | |
| Playwright | 1.66 latest; container ships 1.63 | Visual tests arrive in M1 (QA-004). |
| System.CommandLine | 3.0 | Stable at last; used for the CLI. |
| GitHub Actions | checkout@v7, setup-dotnet@v6, setup-node@v7, upload-artifact@v7 | |
Consequences: record any future upgrade here with its reason.

## D-003: xUnit v3 on Microsoft.Testing.Platform (2026-12-12)
Context: the .NET 10 SDK refuses the old VSTest path for xUnit v3 projects.
Decision: `global.json` opts into `"test": { "runner": "Microsoft.Testing.Platform" }`; test projects reference only
`xunit.v3` (+ `FsCheck.Xunit.v3`), no `Microsoft.NET.Test.Sdk`.
Consequences: `dotnet test` from `engine/` runs everything; output format differs from classic VSTest.

## D-004: Own PRNG instead of System.Random (2026-12-12)
Context: seeds must reproduce worlds forever. `System.Random`'s seeded sequence isn't contractual across .NET versions.
Decision: PCG32 (XSH-RR 64/32), ~150 lines in `Chronicler.Core.Random.Pcg32`, with bias-free bounded ints (Lemire),
53-bit doubles, weighted choice and Fisher–Yates. A test pins it to the reference C implementation's output,
and a golden fixture pins the first 16 draws of seed 42's streams.
Consequences: we maintain the RNG; seeds are stable. Chosen over xoshiro256** for its built-in stream selector
(the increment), which maps naturally onto named sub-streams.

## D-005: Determinism enforced by the compiler, not by discipline (2026-12-12)
Context: one stray `new Random()` or `string.GetHashCode()` silently breaks reproducibility, and code review misses it.
Decision: `Microsoft.CodeAnalysis.BannedApiAnalyzers` runs on every engine library (`engine/BannedSymbols.txt`):
`System.Random`, `Guid.NewGuid`, `DateTime.Now/UtcNow`, `Environment.TickCount`, `HashCode`, `GetHashCode`, `Parallel`.
Warnings are errors, so a banned call fails the build. Hosts (the API) opt out with `AllowNondeterministicApis`.
Consequences: a strong interview talking point; unordered `Dictionary`/`HashSet` iteration still needs review (no analyzer).

## D-006: World seeds are unsigned 32-bit integers (2026-12-12)
Context: seeds appear in URLs and JSON; JavaScript numbers lose precision above 2^53.
Decision: `WorldSeed(uint)`; the JSON carries it as a number; stream derivation widens it to 64 bits and hashes per stream.
Consequences: 4.29 billion worlds, short permalinks (`/w/42`). Text seeds ("dragonfall") can later hash to a uint.

## D-007: Stream derivation and trig-free sampling (2026-12-12)
Context: KICKOFF §4.3 wants `Hash(worldSeed, "terrain")` streams and warns about platform-dependent transcendentals.
Decision: a stream key is `Combine(seed, FNV-1a-64(UTF-8 name))` with a SplitMix64 finalizer; state and PCG stream id
both derive from the key. Nested paths and retry attempts (`DeriveAttempt(seed, stage, n)`) use the same combiner.
Poisson-disc sampling draws annulus candidates by rejection from a square instead of using sin/cos.
Consequences: stream names are public API (renaming one changes worlds). We still need a policy for transcendentals
before noise/climate land (backlog CORE-002).

## D-008: Hand-rolled C# → TypeScript generator (2026-12-12)
Context: the contract must have one source of truth. Reinforced.Typings and TypeGen are MSBuild/attribute heavy.
Decision: ~200 lines of reflection in `Chronicler.Export.TypeScript` turn contract records into interfaces;
`[Description]` becomes TSDoc; 64-bit integers are rejected. `chronicler types` writes `web/src/lib/data/contract.ts`,
and CI fails if the committed file is stale. JSON uses System.Text.Json source generation (no runtime reflection,
friendly to trimming/WASM in M8).
Consequences: we own a small tool; unsupported shapes fail loudly rather than generating wrong types.

## D-009: Web toolchain details (2026-12-12)
Context: SvelteKit 3 changed conventions.
Decision: imports use the `#lib/...` package subpath alias **with explicit `.ts` extensions** (the generated tsconfig
enables `allowImportingTsExtensions`); `adapter-static` with fallback `404.html` (GitHub Pages style SPA fallback;
the landing page is prerendered, `/w/[seed]` is client-only). TypeScript 6.0 rather than 7.x, because 7 (the native
compiler) is new and the svelte toolchain supports both; revisit at M9.
Consequences: revisit hosting fallback when we choose a host.

## D-010: In M0–M7 the web app gets worlds from the API (2026-12-12)
Context: generation is C#; the browser can't run it until the M8 WASM spike.
Decision: `GET /api/worlds/{seed}` on the minimal API; Vite proxies `/api` to `localhost:5080` in dev and preview.
Responses are cacheable (`Cache-Control`, ETag of engine version + seed) because worlds are pure functions.
Consequences: running the site needs the API; the data source is isolated in `web/src/lib/data/world.ts`, so swapping
in WASM or static files later touches one module.

## D-011: Dual mesh with ghost region, circumcenter Voronoi, interior-only export (2026-12-12)
Context: M1 needs neighbors, cell polygons and Lloyd relaxation on top of Delaunator's flat triangle/half-edge arrays.
Decision: `DualMesh` follows Red Blob's layout: a ring of boundary sites just outside the map (slightly bulged so no
three are collinear) forms the hull, and a ghost region plus ghost triangles close it, so every side has an opposite
and circulation never special-cases the hull. Voronoi vertices are true circumcenters (convex cells; Lloyd uses exact
polygon centroids). Only interior cells are exported, as CSR polygons (`cellOffsets`/`cellVertices` into a shared
vertex array); the web clips edge cells to the map rectangle. Default: 1 Lloyd pass.
Consequences: invariants are easy to test (twin consistency, Euler characteristic V−E+F=2, symmetric neighbors).
Seed 42 is ~874 KiB of JSON; payload size is watched against the 1.5 MB budget.

## D-012: No transcendental functions in generation code (2026-12-12)
Context: `Math.Sin/Cos/Exp/Log/Pow` call the platform's math library, whose last-bit results differ between
glibc, the Windows CRT, macOS and WebAssembly. One differing bit can flip a comparison and change a whole world.
Decision: ban them in engine code (BannedSymbols.txt). Allowed: `+ - * /`, `Math.Sqrt`, `Floor`, `Ceiling`, `Round`,
`Abs`, `Min`, `Max`, `Clamp` (IEEE 754 requires these exactly rounded). Falloffs use repeated multiplication or
polynomials; noise uses gradient tables, not angles. If a real need appears, add our own polynomial approximation in
`Chronicler.Core` with golden tests, rather than unbanning.
Consequences: cross-platform determinism by construction; OPS-001 (multi-OS CI) verifies it. Rendering code in the web
app is unaffected.

## D-013: Lakes and rivers from a priority flood (2026-12-12)
Context: Blake asked for lakes and rivers now, ahead of M2's climate work.
Decision: ocean is flood-filled from the boundary ring; a priority flood (Barnes, Lehman & Mulla 2014) then climbs
from the ocean, giving every land cell a downstream neighbor and filling depressions to their spill level. Filled
depressions deeper than 0.015 become lakes, then lakes under 6 cells are dropped (they read as pockmarks). Flux
accumulates in reverse flood order (a topological order); rivers are land cells with flux ≥ 30. Rainfall is uniform
until HYD-002. Heap ties are broken by region index, so results don't depend on `PriorityQueue` internals.
Consequences: drainage always reaches the sea with no cycles (tested); rivers flow through lakes naturally.
*Amended same day (Blake):* routing on the filled surface let raw terrain climb out of filled hollows, so non-lake
land is now raised to its filled level. Every land cell is strictly higher than its downstream cell (tested on 4 seeds). The
contract carries raw `downstream`/`flux`, so the web decides how rivers look.

## D-014: Heightmap templates are JSON recipes; archetype has its own stream (2026-12-12)
Each archetype is one embedded `Templates/<id>.json`: ordered steps (`hill`, `pit`, `range`, `trough`, `noise`,
`mask`, `smooth`) whose parameters are all `[min, max]` ranges sampled per world. `TerrainTemplate.Parse` is the
validator (errors name file, step and parameter); the JSON schema is editor help only, so no validator dependency.
Unknown parameters are errors (typos fail loudly). Parameters are drawn in the order `Apply` reads them, so that order
is part of the determinism contract. The archetype comes from its own `"archetype"` stream, so `--archetype` with a
seed's own archetype gives the identical world (tested). A strait is a deep `trough` drawn coast to coast, not a
separate primitive. Adding a template changes which archetype some seeds get: that is an engine-version bump.

## D-015: Terrain is the simulation's input (2026-12-12)
Blake wants terrain to heavily drive AI behaviour. So each terrain and climate stage exports per-cell fields that the
sim reads directly: resources, defense, movement cost, concealment, hazard (from landforms, biomes and weather).
Biome effects live in a data table, not in AI code. Utility AI considerations are computed from these fields, never
from hard-coded place types, and each one appears in a decision's `causes[]`. Resources and exposure stay separate
numbers so "rich but raided" places fall out naturally.

## D-016: Landforms by height; volcanoes are a template op (2026-12-12)
Land is classed by elevation: mountains ≥ 0.6, hills ≥ 0.4, plateau where raised land is flat (all neighbors within
0.02) over ≥ 12 cells, else plains. A slope-based "rugged" rule was tried and rejected: at ~9 km cells the hill
jitter makes almost all high ground look rugged. Volcanoes are a `volcano` template step (not a separate
`"features"` stream as WG-011 first said), so each archetype controls how many it gets; after all steps each volcano
climbs to the summit of its cone, so it is always a peak. 60% are active. `plateau` raises land up to a flat top and
leaves higher ground alone.

## D-017: Deep zoom by on-demand tiles; realistic close up (Blake, 2026-12-12)
Blake wants to zoom from the whole continent down to a single home, at the current continent size (~2,000 km), i.e.
far less distance per pixel, not a bigger world. One map at home resolution would be ~4 trillion pixels, so detail
is generated on demand: the world mesh (where the sim runs) stays coarse, and zooming in requests tiles
`(seed, z, x, y)` that the engine generates deterministically from the seed (own `"tile"` streams), constrained by the
coarse world (coasts, rivers, landforms stay where the world map puts them) with detail whose amplitude shrinks with
scale. Tiles are never stored; the same tile is always identical. Close up the look shifts from the parchment atlas
to realistic (hillshaded terrain, ground cover, then buildings), cross-fading by zoom. Template distances become
kilometres instead of per-ring decay, so terrain no longer depends on mesh resolution.
*Amended when built:* elevation is a continuous field (the world mesh sampled onto a grid at half its spacing, read back bicubically: smooth, no creases) plus
fractal simplex detail below the mesh spacing (one `"detail"` stream, ridged in mountains, relief growing with
height). Water follows the triangle corners, so shores are contours. Since tiles refine any mesh, km-based templates
and a finer base mesh were not needed and the world stays at ~11k cells.

## D-018: Rivers are traced once, in the engine (2026-12-12)
River courses (source → shore or confluence, Catmull-Rom smoothed, rounded to 0.01) are computed by the engine and
exported (contract v8), instead of being traced by the web from `downstream`. Tiles carve their valleys along exactly
these courses, so the drawn river always lies in its valley. Each course point also carries its water surface,
interpolated linearly between cells so it never rises downstream; the detail noise fades into a smooth valley floor
that meets that surface at the banks.
*Amended 2026-12-13 (ZOOM-008):* courses meander in the engine (stream `"meanders"`): the Catmull-Rom curve is swung
along its normal by a polynomial wave (no Sin, D-012), about 12 widths per bend and never under 875 m, six points a
bend, positions rounded to 0.001. Bend size and spacing wander, with straight reaches. Valleys follow the course with
its bends averaged out and are flat across the meander belt, so the walls stay smooth while the river winds over the
floor. Tributaries end exactly on the meandering river they join.
*Amended 2026-12-13 (performance pass):* valley floors keep 45% of the local relief (gently textured floodplains, not
flat) and only a channel along the course itself, with 25 m banks, is cut down to the water surface, which keeps the
river the lowest line of its valley. Valleys are carved per bend (every 6 points), channels per point from a fine grid.

## D-019: Water is shaded on the GPU, periodic, and drawn over what runs into it (2026-12-12)
Sea, lakes and rivers share one GLSL library (wave sum, Beer–Lambert colour through the depth, Fresnel sky, Beckmann
glint, foam), so they differ in character but not in style. Every pattern repeats on 131,072 m and each tile reduces its
origin modulo that in double precision, so float32 is exact anywhere on the map and tiles join. Detail below ~3 pixels
fades and its slope variance widens the glint (LOD without aliasing). Tiles carry per-pixel water depth, and elevation
and depth are quantized over each tile's own range (no terracing close up). Tiles draw land, then rivers, then water,
so the sea covers a river's mouth wherever the detailed coast actually is. Rivers move by two-phase flow-map advection.

## D-020: Each world has a latitude; temperature is latitude minus lapse (2026-12-13)
The map lies in the northern hemisphere, north up; its centre latitude is drawn per world from the `"climate"`
stream in [10°, 55°] (the map spans ~11°), so some worlds are tropical and some have ice caps. Sea-level mean annual
temperature is 27 − 0.0072·φ² °C (a quadratic fit of Earth's zonal mean, no trig, D-012), blended linearly between the
map's edges, minus 6.5 °C/km of surface height. The permanent snowline is where that reaches −6 °C, so it is linear
too and exported as two numbers; the web draws snow above it, lower on shaded north faces, never on cliffs.
*Amended 2026-12-13 (HYD-002):* rain comes from the sea on one prevailing wind per world: trades from the east-north-east
below 30°, westerlies from the west-south-west above, turned up to ~25° by the `"wind"` stream. Regions are visited
upwind to downwind; each takes the mean moisture of its upwind neighbours, the ocean fills it to a capacity that grows
with temperature, and land rains 5% of it plus 30% of whatever exceeds the capacity at that height (rain shadows), with
65% of rain on land evaporating back. River flux sums rainfall in regions' worth of 1,000 mm a year, so the river
threshold keeps its meaning and dry land grows fewer, smaller rivers.

## D-021: Biomes from climate; the atlas shows them as a soft wash and sparse symbols (Blake, 2026-12-13)
Twelve land biomes (`Biomes.Classify`): Whittaker-style from mean temperature and rainfall, with the dry thresholds
rising with warmth (desert below 250 + 12·T mm, grass or savanna below 500 + 25·T), plus ice above the snowline,
alpine on mountains under 3 °C, tundra under −2 °C and marsh on flat river or lakeside land under 80 m. Traits
(yields 0–5, movement, defense, concealment) are one data table the sim reads (D-015). Blake chose "soft tints and
symbols, if not too chaotic": the atlas land is a wash blended between cell sites and corners on the GPU (biome tint
darkened by landform, so no polygon steps show), with inked trees on a sparse jittered lattice in forests, lone trees
on savanna and tufts in marsh; nothing on grass, desert, tundra or ice.


## D-022: Close up, forests are individual procedural trees grown from the climate (Blake, 2026-12-13)
Blake: "dense forests… no two trees should be the same… palm trees by the water down south, taller pine trees up
north." The engine adds per-pixel physics to every tile (rainfall, height above the nearest river or lake, distance from
a river's water; temperature follows from elevation and the snowline, D-020), and the web decides what grows: mean tree
cover from the biome thresholds (D-021), galleries along rivers, mangroves on wet tropical flats, palms on warm beaches,
nothing above the treeline (−2.5 °C), on cliffs or under snow, all broken into stands, groves and clearings by value
noise. On the finest tiles (z13, ~1 m) each point of a global 3.2 m hex lattice may hold a tree: 24 species, each a
niche over temperature, rain and wetness ([Körner & Paulsen 2014](https://pmc.ncbi.nlm.nih.gov/articles/PMC3535059)
treeline; [Crowther 2015](https://www.nature.com/articles/nature14967) densities; HAND for riparian ground, [NOAA](https://www.weather.gov/media/owp/operations/HAND_factsheet.pdf);
coconut and Mediterranean ranges from [USDA](https://research.fs.usda.gov/download/treesearch/45147.pdf) and
[FAO](https://www.fao.org/4/X5593E/x5593e02.htm)), with groves per species and size, lean and colour from a hash.
They draw as instanced quads with ten procedural crown forms in GLSL (spire, pine tufts, leafy lobes, lacy, willow,
column, umbrella, coconut and date palm, shrub), lit like the hillshade, and a shadow pass casting each silhouette
south-east. Coarser tiles paint the same cover as canopy colour, so the forest doesn't change when trees appear. The
view now zooms to 15 cm a pixel. Floodplains rise at most ~8 m above their river, so banks are not walls.

## D-023: Place names come from a naming language per world; the atlas names ranges after Imhof (Blake, 2026-12-13)
Mountain ranges are connected areas of at least 12 mountain cells (Worldgen); naming them is the first Peoples code.
Each world invents one naming language on its own stream `names` after [O'Leary](https://www.mewo2.com/notes/naming-language/):
a sound inventory, one syllable shape, a spelling, a pool of morphemes that names reuse, and keyed morphemes ("mountain",
"fire") so related places share a root. Added rules keep names readable (no doubled morpheme, a sibilant only before a
voiceless stop, nasal or liquid, no three consonants in a row, 4–10 letters) and a short list blocks names of
well-known fictional places. English generic terms frame the names ("Saktim Peaks", "Mount Tromnum"); some stand bare
("Likpulnum"). In M3 each culture gets its own language and features are named in the tongue of who lives there. On
the atlas, ranges are side-view peaks lit from the north-west, and range names follow Imhof
([via Red Blob](https://www.redblobgames.com/blog/2024-08-20-labels-on-maps/)): spaced capitals along the range's
principal axis, at most 40° steep, on an arc turning through at most 30° (Imhof: under 60°), at a constant size on
screen, shown only where they fit and miss higher-ranked names, so detail grows with zoom.

## D-024: Terrain is coloured on the GPU from per-tile data textures; WebGL 2 is required (2026-12-13)
Each tile uploads its fields as textures: elevation as half floats normalised over the tile's own range (precision
~0.05% of the range, finer than any tile needs), water/depth/rain as RGBA8 and nearness to water as RG8, all linearly
filtered. One land shader and one sea shader colour every tile; detail and relief exaggeration depend on metres per
screen pixel, not on the tile level, so zooming changes the picture continuously. The palette stays one TS object
compiled into the shader (no palette texture: nothing needs it to be data yet). The shaders are GLSL ES 3.00 for
integer hashing, ported bit-exactly from `cells.ts`/`vegetation.ts` so the forest floor matches the planted trees;
WebGL 2 is in every browser Blake targets. Per-pixel colouring on the CPU (`terrainShade.ts`) is gone.

## D-025: Tile format v2: 12-bit predicted elevation; engine version in tile URLs (2026-12-13)
Elevation was 16 bits a sample, nearly all of a tile and nearly incompressible (the finest noise octave). The GPU
keeps only ~11 bits (half floats, D-024), so tiles now carry 12-bit levels over the tile's range, each as its
difference from the prediction left + up − up-left, split into low- and high-byte planes: tiles go from ~135 KB to
56–75 KB on the wire (Brotli). Depth is sent as the byte the shader uses (√(depth / 1,250 m) × 255). Tile URLs carry
`?v=<engineVersion>` and are then served `immutable` for a year: a new engine can never meet an old cached tile.
No server-side tile cache: tiles take ~30 ms to make and browsers now keep them.

## D-026: Trees on the three finest zooms, planted in a worker (2026-12-13)
Tiles of zooms 11 and 12 plant one lattice point in 16 and in 4 (chosen by the point's hash), so a tree seen from
afar is the same tree close up and every tile costs about the same to plant; their trees cast no shadows (alone on
the canopy, shadows streak it). Each tree fades in as its crown passes ~2 screen pixels. Planting runs in one Web
Worker (`plant.worker.ts`), the first piece of ZOOM-013; decoding and texture data stay on the main thread for now.

## D-027: Mountain relief from steady-state stream power on a 2 km grid (2026-12-13)
Noise alone drew mazes (ridged noise) or domes over the mesh's 12 km facets, and valleys cut along drainage links
ran straight between cells. Instead, once per world, a grid of Spacing/6 floods from the range's edges and the rivers
(priority flood: no pits) and rebuilds heights as slope ∝ 1/√(area drained), four times; the relief is that surface
minus its blur, so a range keeps its mean height. ~0.2 s per world; tiles just read the grid. Ridged noise is kept
for wavelengths ≤ 3 km only.

## D-028: Height above drainage is measured to the lowest river that reaches a point (2026-12-13)
Where valleys meet, a point is reached by several rivers' valleys. Measuring from the highest surface (as before) put
the ground of a tributary's last valley piece at 'river level' in a disc around the confluence, and the shader drew
those discs as fen and riverside forest. Water runs to the lowest river, so that is the drainage; in a river's own
water, that river is.

## D-029: Playwright for web smoke tests, with the engine stubbed (2026-12-13)
`@playwright/test` (Apache-2.0, dev only, not shipped) runs `web/e2e` against the static build. Each test stubs
`/api` with `page.route`, so CI's web job needs no engine: it covers the loading, error and 404 states and the phone
header, not the map itself (QA-005 adds screenshot tests with a real engine). Pinned to the version whose Chromium
the perf scripts already use.

## D-030: Word seeds are hashed in the engine only (2026-12-13)
A seed is a number or a word (1–64 letters, digits, spaces, hyphens, apostrophes; starts with a letter). Words fold
A–Z to lower case and become `WorldSeed` by 64-bit FNV-1a folded to 32 bits; the value for "dragonfall" is pinned in
a test because shared URLs depend on it. The web app only validates and passes the word to the API, so there is one
hash; the document's `seed` is the number, which tiles use. M8 (generation in the browser) will need a TS twin.

## D-031: Terrain gates run inside the generator; metrics live in Worldgen (2026-12-13)
A seed must name one world for every caller (API, CLI, tests), so the gate is part of `WorldGenerator`: the terrain
stage rerolls from `DeriveAttempt(seed, "terrain", n)` (attempt 0 is the old stream, so passing worlds are unchanged)
until `TerrainMetrics.Passes(archetype)`, at most 8 times, and the last roll stands. Worldgen cannot depend on
`Chronicler.Quality`, so `TerrainMetrics` moved into Worldgen and the empty Quality project was deleted; reports stay
in the CLI (`chronicler batch`). The document carries `map.terrainAttempts` (schema 14).

## D-032: Ground between 4 km and 200 m is shaped by gullies that follow the slope (2026-12-25)
Fractal noise has no downhill, so it looked like clay at 20–200 m a pixel, where the relief grid (D-027) has ended.
Each octave from ~4 km down to ~230 m now adds stripes running down the slope of everything coarser, so finer gullies
join larger ones, as in Rune Skovbo Johansen's erosion filter, but from parabolas instead of sines (D-012). Finer
octaves are crags: noise folded at zero, on steep ground only. It is a pure function of position, so tiles need no
neighbours. Tile levels went from 12 to 14 bits: 12 showed as terraces once the light grazed them. A river's course now
runs into the middle of the sea or lake cell it ends in, and the water comes up its channel, because the detailed coast
can lie well out from the mesh's.

## D-033: The map is a 3D scene, drawn with three.js instead of PixiJS (2026-12-25)
Blake asked for camera rotation and height. PixiJS is a 2D renderer: no depth buffer, no perspective. three.js (MIT)
gives both and little else that we use: the shaders are our own. Straight down with north up stays the default and looks
as before; tilt goes to 72°, where the horizon just shows. Positions are metres from the point looked at, so 32-bit
floats hold anywhere on the map. Heights are true up to 30 m a pixel and grow to 6× at the whole map. The view is kept
in the address (`#x,y,metres per pixel,pitch,bearing`), so a link or reload returns to it. Rejected: Babylon.js (larger),
CesiumJS and MapLibre (built around the real Earth).

## D-034: The ground is painted once per tile; tiles are chosen by what the eye sees (2026-12-25)
Colouring every pixel of the ground every frame left no budget for detail. Now each tile's ground is painted once, at
twice its height samples' resolution, into a texture with mipmaps, and a frame only lights and samples it (RENDER-004).
Only water, trees and the last metres of ground detail are computed live. Tiles are picked by splitting squares until
their samples are under 1.8 device pixels apart as seen from the eye, so a tilted view is fine up close and coarse far
off; skirts hide the cracks between zooms. Patterns are summed from the largest wavelength down to what a pixel holds, so
every zoom has something to show and nothing pops in.

## D-035: Trees are low shells with crowns drawn by the shader (2026-12-25)
A crown is a dome of 5 to 8 sides whose outline, leaves and light come from the shader that drew the flat crowns before,
so from above nothing changed, and one draw call a tile grows whole forests. Far trees are simple tents; more rings come
in as they near. Alpha drives coverage (MSAA), so crowns need no sorting. Boulders are the same shells in stone.

## D-036: No game engine: three.js, WebGL 2 and our own shaders stay (2026-12-25)
Blake asked whether a game engine would look or run better. Unity and Godot ship several megabytes of engine before the
first tile, start slowly on phones, and Godot's C# cannot be exported to the web; neither brings what we lack, since our
time goes into our own shaders, which would be the same there. WebGPU in three.js is still reported slower than WebGL for
many-mesh scenes. We take game techniques instead: resolution that follows the frame rate, level of detail for ground and trees,
work done once and cached, workers. Look again when WebGPU is the faster path on phones.

## D-037: Land comes from plates, then erosion, then a set share of land (2026-12-25)
Templates placed hills and ranges by hand-tuned rectangles, so ranges had no reason to be where they were. Now `plates`
raises belts where drifting plates close and opens rifts where they part, `flood` sets the sea level that gives the
wanted share of land exactly (so no roll fails for too little), and `erode` runs implicit stream-power erosion (after
Cordonnier et al. 2016) with creep on the mesh: about a dozen passes, no time step to tune. Twin Kingdoms' strait is still cut by hand: the archetype
promises it. Archipelagos mix island sizes, as real groups do (Korčák's law), instead of islands of one size.

## D-038: Water is painted with the ground; only its surface moves (2026-12-25)
Lakes were one flat colour because light fades within metres while our lakes are hundreds of metres deep. Depth now darkens
by the doubling, and shallows widen with the size of a pixel, as relief is exaggerated, so shelves show at every zoom.
Climate picks the lake's colour and slow warped noise draws its currents. All of it is still, so it is painted once per
tile like the ground (D-034), and a frame adds only waves, glints, foam and cloud shadows.

## D-039: Sharpness gives way before smoothness, and only while moving (2026-12-25)
A moving view drops to as little as half resolution to hold 60 frames a second; a still one is always drawn in full, at 30
frames a second, which is enough for water and keeps a phone from heating up and slowing down. Steps down are quick, steps up
rare and rarer after each failure, so it doesn't swing. Where less resolution doesn't help (a browser held to 30 frames, a
slow processor) it stays at full. Which tiles are drawn and where trees stand don't depend on it, so nothing pops.

## D-040: The engine works out the shadows of hills (2026-12-25)
A range shades land tens of kilometres off, so a tile cannot find its shadows from its own heights, and marching through
its neighbours in the browser would depend on what has loaded. The engine looks from each pixel towards the sun over 16
steps of a pixel, then 16 of eight pixels, then of 64, on nodes and distances fixed to the map, so tiles agree exactly, and
sends the result as a sixth byte plane. The sun of the shadows is lower (27°) than the light's 45°, and lower still far out,
where relief is drawn steeper: true at 45°, almost no hill would cast one.

## D-041: Deltas are shapes laid over the detail, not cells of the mesh (2026-12-25)
Cells are 12 km across, too coarse for a delta's arms. `Deltas.Build` picks the mouths (strength 2.2 or more, sea under 200 m,
9 °C or warmer, since ice dug the colder coasts out), adds the arms to the world's rivers, and keeps their straight lines;
`TerrainDetail` raises low land along those lines, with lagoons. The cells there still say ocean, as with every bay and
skerry of the detailed coast. Revisit if settlements (M3) want to stand on one.

## D-042: Cliffs are steps in height along dipping beds of rock (2026-12-26; replaced by D-043)
`TerrainDetail.Bedded` remaps the finished height: inside a hard bed it climbs steeply, above it eases into a bench. A remap
keeps every ridge and valley where it was, needs no neighbours (so no seams), and costs three noise samples. Beds dip,
come in two thicknesses and are mostly soft, or the land would look like rice terraces. How jagged crests are is a separate
regional value, raised by height and cold. In the browser a cliff needs a mesh four times finer, so only the 24 steep
patches nearest the middle of a tilted view get one, eight where frames are slow.

## D-043: Mountainsides are worn by water on a 500 m grid, not drawn by noise (2026-12-26)
Erosion noise carved gullies equally deep at every size, and the rock beds of D-042 were contour lines: up close that is
streaks and worms. `TerrainDetail.Wear` now routes water over a 2 km grid and then a 500 m one, and rebuilds the land upwards
from the rivers by fast marching: an even slope until ~1.4 km² of water has gathered, then ever gentler. Faces come out flat,
ridges sharp, valleys branched, with no grid directions showing. Cliffs are patches of hard rock with twice the slope. Noise keeps only
two faint octaves of gullies. The price is about 2.5 s more the first time a world's tiles are asked for, and ~35 MB a
world, so the API keeps four worlds instead of eight. The finer cliff mesh of D-042 went: broad walls don't need it.

## D-044: Sky visibility is an engine plane, and the ground is lit in linear light (2026-12-26)
Ambient occlusion worked out in the browser sees only its own tile, so valleys changed brightness at tile edges. `TerrainDetail.Daylight`
already walked towards the sun over the tile's own heights and ever coarser grids; the same grids now give the share of the
sky seen in eight directions, stored as a seventh byte per pixel. Tiles also carry 8 border pixels instead of 1, so everything the
shader reads around a pixel is there. The shader adds a warm sun, a blue sky × that share and a constant, in linear light;
`lightLibrary` (space.ts) is shared by ground, trees and water. Screen-space AO was the alternative: it costs every frame, this none.

## D-045: Water wears the whole land, not only the mountains (2026-12-26)
`Wear` (D-043) now covers low country too, with slopes up to about a quarter of a mountain's: rolling here, nearly flat there. Relief is a
departure from the local mean, so hollows are held at 40% of the land's height above the sea, or plains would flood; where ice dug
fjords they may drown, rivers included. The same sweep tells each point its height above the brook it drains to (the usual
"height above nearest drainage"), which goes into the tiles' `Hand` plane: woods and wet ground follow brooks too narrow to
draw. Three times the ground is worn, yet preparing a world went from 3.3 s to 4 s: nodes packed into one 16-byte struct,
queued once while hollows fill, coarse grids read row by row, cliff noise only where there are mountains.

## D-046: Rock is one tiling texture drawn onto the face it lies on (2026-12-26)
Tiles are painted from above, so in a tilted view a wall shows a few pixels of paint pulled out into long streaks. The ground shader now
takes only the broad colour from the paint there and draws rock on the wall itself, over height and east or south ("triplanar" mapping).
The rock is tilted blocks within blocks, too dear to work out per pixel, so it is drawn once at start into a 1024 px texture that repeats, and
read at whichever scale puts the blocks a few to a few dozen pixels across: it is as sharp at 4 m a pixel as at 40.

## D-047: Desert landforms are added per pixel, and sand travels in the depth plane (2026-12-26)
Dunes and mesas are too small for the relief grid (500 m), so `TerrainDetail.Desert` adds them to the ground when a tile is made: dunes at three sizes as
a wave along the world's wind, warped by noise, and mesas where layered noise passes a threshold, with a wall and a talus slope as functions of
how far past it is. Only gentle, arid country pays for it. The browser must know where the sand is, to draw it smooth and bare: the depth plane says
nothing on land, so there it carries the share of sand, and a tile grows by nothing. Riverbeds need no new data: they are where the ground lies
close to the brooks the engine already routes, which in a desert run dry.

## D-048: The sea's waves are two small textures, summed anew each frame (2026-12-26)
Every sea pixel used to add up ten waves; that few make a visible weave, and more would cost every pixel more. Now 64 waves, of deep water's speeds, are
added up once a frame into two 256 px textures that repeat (swell 1 km across, chop 100 m), each read twice, turned, so the repeat doesn't show. This is what
games do with an FFT; at this size a plain sum is as quick and far shorter. The textures also keep the slopes' squares, so their averaged copies tell how rough
the waves too small to see leave the water: that widens the sun's glitter with distance.

## D-049: Slow-changing traits of the ground are worked out every eighth pixel (2026-12-26)
How rugged, fluted, rolling or rainy a place is changes over tens of kilometres, yet each pixel of a tile looked it up in noise anew. `TerrainDetail.Tile`
now works these out, with the coarsest noise, on a lattice eight pixels apart and blends between: the same picture for about a third less work.
Anything that varies over less than a few lattice squares must stay per pixel. The class, 1,300 lines in one file, is now five partial ones by job:
set-up, `Drainage`, `Ground`, `Rivers` and `Tiles`. They share its grids, so separate classes would only pass those around.

## D-050: Trees are a dark core with boughs that face the eye (2026-12-26, replaces D-035's shells)
A crown used to be a picture seen from above, draped over a shell; from the side it was a lollipop. Now each tree has a dark core and around it 7, 14 or 36
boughs by distance: flat cards turned to the eye, with ragged leaves at the edge, lit as if they were their part of a round crown. That is how games draw foliage.
All leaves come from one 1024 px texture drawn at start-up (leaves in twigs in boughs, as slope, height and a number per bough), instead of
noise worked out for every pixel. The painted canopy further out reads the same texture with its boughs as large as trees, so the two match where they meet.

## D-051: One erosion solver shapes the land at three sizes, on scattered nodes (2026-12-26, extends D-043)
Between the 500 m relief grid and the pixels, gullies were drawn by noise; and the grid passed water to four neighbours, so ridges ran along its lines. Now
`Wear` moves each node off its place by a hash, passes water to eight neighbours at their true distance, and runs at 2 km, 700 m and 140 m: each run starts from
the one before it. The finest is far too much for a whole world, so it is made in blocks of ~36 km when a tile first needs one; neighbours fade into
each other, as two blocks can settle on different, equally good valleys. A first try added all three sizes up and looked like crumpled cloth: a finer run must
begin smooth and be given little noise of its own, or it wears that down instead of the mountain. All the noise gullies are gone.

## D-052: Water that cannot reach the open sea is a lake, found block by block (2026-12-26)
Any ground below the sea near a coast was sea, so hollows behind the shore had surf and tropical beaches. How low the land lies can't tell them from bays, so the sea is
traced on a grid of ~375 m and what it does not reach is a lake. Tracing the whole coast would add a second or more to every world, so blocks of ~24 km are traced
when a tile first needs them, each with 30 km around it (15 km until engine 0.84.0): a pool wider than that may count as sea. A delta's lagoons drain and are calm already, so they stay as they are.

## D-053: The sea is parted where it narrows (2026-12-26)
Seas have no edges of their own, so they are found by width: cells are filled from the widest places (farthest from any shore) outwards, and where two parts meet they
stay apart if both are clearly wider than the place between them. A part that one land folds around is a bay or gulf, one between two lands and nowhere wide is a strait, the rest are
seas; small parts go unnamed. The name lies over the widest part.

## D-054: The ground stays painted; only what differs from the paint is lit each frame (2026-12-26, extends D-034)
Full physically based shading would light every pixel anew from normals, roughness and maps of the surroundings. The ground is painted once per tile with its light in it, which is
why frames are cheap, so close up the shader works out how the light on the tilted grain differs from the light on the slope it was painted with, multiplies by that, and adds what
snow, rock and wet sand mirror. The "image" of image-based light is our sky's formula, so nothing is stored or read. High range needs no 16-bit buffers: a curve
(`shown`) folds light above 0.8 into the top fifth of eight bits and `beyond` unfolds it. Left out: shadow maps (hills' shadows are painted), planar reflections, clear coat.

## D-055: Glow works on a copy of the finished picture; smoke has no memory (2026-12-26)
The usual way to bloom draws the whole scene into a 16-bit buffer first, which costs a phone its cheap smooth edges. Here the canvas is drawn as before, copied, and what `beyond`
(D-054) reads as brighter than white is blurred at a quarter of the size and added on top. It fades out while `Pace` draws coarser than full, so a phone that falls behind loses the glow first.
Each puff of smoke is a card whose place, size and age follow from its number and the clock, worked out on the graphics card: nothing to store or update, 48 cards a volcano.
The lava needs the crater nearest to the view only, so the ground's shader knows of one.

## D-056: The engine traces lava's courses, the browser draws a map of them (2026-12-26)
Lava must follow the ground, which only the engine knows whole, so `/api/worlds/{seed}/lava` gives each volcano's courses (steepest descent with some momentum). It is worked out when asked
and is no part of the world document or its tiles, so neither version changed. The browser turns the lines into a small picture around each crater (how far off, how far down), which the ground's shader
and the trees both read: no ribbons of mesh to keep on the ground at every zoom. It is blended by hand, as some phones can't filter float textures.

## D-057: Slow, wide patterns are read from one weather map (2026-12-27)
Clouds, mist, slicks and gusts were each summed from two to four layers of noise at every pixel of every frame. They are now drawn once into a repeating 1024-pixel picture (128 m a pixel) and
read once each. Noise finer than ~500 m is still worked out in place: it would need a larger picture, or show its repeats. Rock is read with the graphics card's own choice of sharpness: of two copies at different sizes, each
jumps to its next size only where the other alone shows, so no seam appears. Tried and dropped: drawing tiles nearest first (no gain; hills hide little of each other).

## D-058: Settlements are worked out from the land, on demand, and sent with the tiles (2026-12-27)
Towns are found once a world; villages, lanes, plans and houses only where a tile asks for them, each from its own key, so any tile gives the same answer whatever was asked before. A tile carries two more planes (use of the land, distance to
a road) and, from zoom 11, 13 bytes a building. The world document is unchanged: `/api/worlds/{seed}/towns` lists the towns. When history comes (M2, M3) it can take these places as given and decide who holds, founds or burns them.
Suitability is one score for now; separate scores for wealth, defence and exposure wait for the simulation that reads them. Roads follow Galin et al. (2011): a cheapest path over a grid, cheaper where a road already runs.

## D-059: Dusk and night are the day's picture, seen by other light (2026-12-27)
The sun's light is baked into each tile when it is painted; a sun that moves would have to repaint every tile in view all the time. So we do as films did ("day for night"): the moon stands where the sun stood, and one function, `hour()`, called
where every material adds its haze, grades the finished colour: bright parts red and dark parts blue at dusk, nearly grey and blue at night, for the eye tells no colours by so little light (the Purkinje shift). What gives off light
of its own (`lamps`: windows, lava) is added after that. Lights of far towns are drawn with the names, on their canvas.

## D-060: Ice by a balance along the drainage, filled to a level (2026-12-27)
Papers simulate ice as a thin fluid (Argudo et al. 2020); on 5 million nodes that would take far too long. We sum gain and loss
down the drainage instead, once, and take the depth from the flow and the slope. The surface is stored as a level, not as a
depth, so the margin follows every detail of the ground at every zoom; where there is no ice the level lies 1 km down, below
any side valley (300 m left false ice that showed only close up). Tiles carry the depth in 2 m steps (below 50: how far the
ground stands above the ice, for the rubble beside it); rubble shares the byte that holds sand elsewhere.

## D-061: Falls are cut into the ground the valleys leave (2026-12-27)
Keeping the river up on a ledge would need ground there that its valley has cut away. So the channel is cut down and back
from below, as falls retreat. The drop always lies in the first tenth of a step between two points of the course, where the
web's strips have vertices too (`STEPS` in water.ts): change both together.

## D-062: Seasons are worked out on the web, from the snowline and the rain (2026-12-27)
A tile's yearly mean temperature already comes from the snowline. How far winter falls below it follows from the latitude, which
the snowline gives too, and from the distance to the sea by Gorczynski's index of continentality, for which rain stands in: the
engine and the contract need nothing new. A season repaints the tiles' textures, four a frame, so once painted it costs nothing.
Summer is the land as it was, and every formula leaves it alone.

## D-063: Towns keep off low ground that is cut into spurs (2026-12-27)
Towns are chosen on the smooth ground, and the finer relief can put that under the sea. Looking at every spot close up took 9 to 14
seconds a world; instead no one settles below 90 m where the relief is worn at all. It costs no towns worth mentioning (110
became 109 in world 5, none in four others).

## D-064: What people build with is worked out from what lies within a day's haul or so (2026-12-27)
Each kind of wall gets a score from the woods within 30 km (the timber of D-015's table), the stone, the cold and the rain; the scores cubed are the shares of the houses, so a place leans towards one kind and neighbours
build alike, without borders between styles. Stone is quarried in hills, but towns lie in plains, where the yields table and the slopes say the same nearly everywhere; so belts of good stone run under the plains (new stream "stone"),
as England's limestone does. A building carries its walls and roof in one more byte (14 now). Materials draw from a random stream of their own per settlement, so the plans of towns stay as they were, but for the height of some houses.

## D-065: A town is a set of points along its streets, and a block is what lies nearest to one (2026-12-27)
Subdividing a street graph into blocks and plots needs robust polygon code. Instead points are set in mirrored pairs along each main street, then in
rings outwards from the market, and each block is its point's Voronoi cell less half a street: two mirrored points always meet along the street's middle, so
main streets come out straight and lined on both sides, and every block closes. Houses stand along the edges, and wings, beds and fences fill the
middle. The outline is an oval bent by the place's key (`Settlement.Reach`, shared by houses, fields and roads), drawn in where the ground is too wet, low or steep.

## D-066: The past is played out once and sent whole; the slider only looks at it (2026-12-29)
Remaking a world for another year takes over 10 seconds, so nothing is remade. The engine plays history once from the seed (1 to 2 s in the prototype) and sends it as
one file (140 to 410 KB). Tiles hold for every year: a spot carries a rank, how settled its place must be for it to exist, and the browser compares it with the history.
Turned down: tiles per year (3 to 4 MB a step), founding years (cannot shrink or burn), playing history in the browser (a second copy of the rules, D-010).
Changes to the land itself are dated local edits, and only the tiles they touch load again. Measurements in [PLAN-time](PLAN-time.md).

## D-067: No outcome of history is set (2026-12-29)
Blake: "it shouldn't be pre set". So histories have no quotas, no gates and no fresh rolls, unlike terrain. Every war, split, overthrow and collapse comes from what people lack or hold
against each other, and stores that reason. Chance is left where life has it: weather, ore, plague, battles, who inherits. The price: some worlds never build a castle (8 of 24 looked at),
though the map close up still shows the medieval towns of D-058 there until phase 2.
The file stores each cell's years in a row, not each year's cells: 40% smaller. Land and faith change hands by decades, all else has its own year.

## D-068: A place grows from its middle, by a rank it carries for good (2026-12-29)
Every pixel of a tile says which place's land it is by a rank: 0 a town, 1 its main streets, 2 to 254 villages in the order they are founded, 255 no one's. The history gives each cell how much of its land is
settled; a village stands once that passes its rank, and grows as it rises on. `Use` falls from the middle of a place outwards, so one number says where fields end and houses begin in any year, growing or shrinking.
The browser keeps this year and that of 40 years before as two small pictures of the whole map. A tree that stood then and not now is a stump; one that stands now and not then is a sapling. Trees are planted
as if no one had ever lived there. Turned down: a founding year for each house, which cannot shrink (D-066). The price: a place always grows back the way it was.

## D-069: The homes of earlier ages stand where today's do (2026-12-29)
The engine lays out a place once, at its best. The shader then puts what the age knew on the same plots: tents where wanderers camp, round huts, a longhouse here and there, halls, and from about the high age
the houses of ZOOM-020. Houses are rebuilt each in its own time, so ages mix. Walls begin as palisades. Nothing is loaded again when the year changes. The price: a hut of 6 m stands on the plot of a town house, so early
towns are roomier than they were, and their streets already run as they will.

## D-070: A mine stands on every ore, and shows once people there know its metal (2026-12-29)
Ores moved from the history to `Chronicler.Peoples`, so that tiles and the history read the same ones, drawn from the same stream in the same order. A mine is a settlement with a rank of its own (252 to 254, by metal), and
the shader asks how far the craft around it has come. Turned down: sending each mine's years to the shader, which would need a third picture of the map. The price: close up a mine that history has worked
out still has its sheds, and one no one got round to opening may stand there too. The card tells the true years.

## D-071: People and animals walk between two spots, and the shader does the walking (2026-12-29)
When a tile of the finest zoom loads, the worker picks spots on its roads, beside its houses, in its fields, pastures and wilds, and on its water, each with a second spot to go to and fro between. A creature is one
instance of twelve numbers and six boxes; the shader places it, bends its legs and asks the past whether its village stands. So nothing is worked out per frame in JavaScript. Turned down: paths
over the road network and people with errands, which would need the processor for every one of them. The price: they turn round after at most 45 m, and no one arrives anywhere.

## D-072: What war and flight leave is worked out from three moments (2026-12-29)
The browser keeps a third small picture of the map, the year 120 years ago, beside those of now and 40 years ago (D-068). A house that stood then and does not now is a ruin; stone keeps more of its walls than wood. The picture's
spare number says how many houses war has burnt: most of a stormed city (the engine sends those), and 15% where land changed hands in a war of the last 40 years. That 15% and the 40 years are *ours*. Turned down: years of
ruin per house, which the tiles would have to carry for every history. The price: a place that rose and fell within 120 years may leave no ruin.
Realms used to take their colours in turn, so neighbours could share one. Now each takes the one least used near its seat in its time.

## D-073: An eruption lights the lava that lies there, and time puts it out (2026-12-29)
Every volcano already had its flows worked out; only the "active" ones showed them. Now each shows them after an eruption in its history: melt that cools over 45 years, then black rock that plants cover between 200 and 700
years on. Three numbers tell the shader, so no tile loads again. Volcanoes marked active never go out. The times are *ours*: in life they run from decades in the wet tropics to thousands of years in the dry.
Turned down: new flows for each eruption, which would need the engine to send them all. The price: every eruption of a volcano takes the same way down.

## D-074: Raids are small and many, so only their marks are kept (2026-12-29)
A history has thousands of raids. Each moves people and trust and adds to how dangerous a place is; only those that killed over 150 are listed. Danger fades by a tenth a decade, and forts follow it. So no rule says where forts
belong. Of each war only the deadliest battle is kept: one more record a war, and enough to name a field after. Turned down: a map of danger in the file, which would make it larger for something no one sees.

## D-075: Great works get their spot when someone comes near (2026-12-29)
The history says which cell a work stands in, not where in it. The engine tries 24 spots there (forts: the highest that isn't steep; the rest: level ground) and checks them close up, some 0.15 s a work. World 42 has 637 such works,
over a minute for all, so the map asks for one at a time, nearest first, once the view is closer than 120 m a pixel. They are drawn as buildings but not put in the tiles: a tile is the same in every year. Turned down: spots in
the history file, which would need the close-up ground before the first map shows.

## D-076: Landslides dam side valleys, not the great rivers (2026-12-29)
Our rivers run through flat valley floors 2 to 4 km wide, which no landslide could close, so lakes form in the hollows between spurs. The history decides when and in which cell; the engine finds the valley when someone looks (0.2 to 0.9 s),
from one 30 m tile. The lake is a level sheet the ground cuts off at the shore, told as rows of squares, so no tile changes. Turned down: wider dams of lava, until lava flows reach the valleys; and edited tiles, which would
have to load again at every step of the slider.

## D-077: Trade is each good's cheapest way, and the rest follows from the loads (2026-12-29)
Every 50 years each of ten goods spreads out from all its sources at once, over land, rivers and sea at what carrying it costs, as far as its price bears. The loads are then added up on the way back. Where they pile up lie the
routes, markets and ports; no rule says where. Costs follow Roman prices between sea, river and wagon. A market's income is smoothed over some 150 years, or towns would open and close with every war. It takes 2.4 s
of the 6.7 s a history needs (worlds 3 and 42). Turned down: merchants or caravans of their own, too many to follow for 10,000 years; and a price for each good in each place, which would need many rounds to settle.
The price: a good is always bought from the source that is cheapest to reach, so a second source just behind it sells nothing.

## D-078: A quarry is dug by the ground's own shader (2026-12-29)
Most land around towns is flat, so a quarry has to be a hole, and tiles can't change with the year. The engine only says where it is and how large. The shader then follows the look down through four steps of rock, so walls, floors and
shadows come out right though the ground it is drawn on stays flat, and the pit grows with its town for free. Turned down: heights carved into the tile (3.8 m between corners, too coarse for steps, and there in every year), and a
mesh with a hole cut around it. The price: only the nearest quarry is drawn, and someone whose path crosses it walks on air.
Mills are buildings like others, with a stream of random numbers of their own, so no house moved. Sails and wheels are drawn flat and turned by the shader.

## D-079: One army at a time, moved by the browser (2026-12-29)
People walk to and fro inside a tile (D-071). An army crosses many, so its men are one mesh, placed anew each frame along a road the engine gives on request (`/roads/{x}/{y}`). Only the army nearest to the middle of the view
exists; the others are a banner on the map. It walks 3 to 4 km of road and then begins again. Turned down: armies in the history file, which knows years, not days; and a march over open country, where they would wade rivers.
The price: a war with no road within 30 km shows no army, and no one ever arrives or fights.

## D-080: A brook finds its own way down the fine ground (2026-12-29)
The relief (~700 m) knows which way water drains, but not the hills close up: following it, three in ten small streams needed a gorge or a bank 40 m high. So it only says which valley. Within 1.5 km of it each brook takes the way
that climbs least (a metre up is worth 60 m round), then the lowest spots across that way, and the ground is cut down to its water. Courses are worked out when someone looks, in pieces of some 8 km, so a tile stays quick to
make. Turned down: rivers of the map made finer (all of them at once, 180,000 km); and water painted where a tile's own ground is lowest, which would break at every tile's edge. The price: a tenth of their length can't be
seen, as it would need a cut of over 30 m; a first look at new country takes about half as long again; and brooks are the same in every year.

## D-081: A battle is played, not simulated (2026-12-29)
The history knows where, when, how many died and, by who holds the land afterwards, who won. So each man gets his place in the line and the second he falls when the lines are drawn up, and where he is at any moment follows from
that. It begins when you come near and ends with the winners among the dead; it doesn't start over. Fields and camps are great works to the map (D-075), so they get their spots, their clearing in the woods and their buildings the
same way. Turned down: men who each decide what to do, as the end must be the one that history tells; and besiegers for cities stormed in a war's first year. The price: every battle runs the same way, on level ground, and
nobody stands on the walls of a besieged city.

## D-082: A tile knows how far a delta had to grow for each spot (2026-12-29)
The ground of a tile is that of the last year. One more byte a pixel (almost always 0, so it packs to nothing) says what share of its reach a delta had when it filled the sea there, first along its arms, with a ragged edge. For
an earlier year the web app puts the sea back beyond the delta's reach before it plants trees and houses, so shores, surf and shallows come out right by themselves. The history gives the reach, by the silt that came down.
Only tiles with a delta are made anew, in 64 steps over all of history, from the browser's cache and off the main thread. Turned down: a sheet of water over the delta, as for dammed lakes (D-076), which has no shore or shallows; and
asking the engine for the ground of each year. Schema 21 adds `deltas` and `silted`; the engine is 0.60.0.

## D-083: Money is counted in livings, and buys soldiers (2026-12-29)
A realm has a tax, a purse and hired soldiers, all in one unit: what a person lives on for a year. That is enough for a chain of causes no one sets: wars raise taxes, taxes and tolls fill purses, purses hire soldiers, soldiers no one pays
plunder, and rich towns that feel the taxes most can pay to break free and stand together. Who is free is kept per cell and sent as a fourth field a frame, since it differs within a realm; taxes are kept per ruler. The chronicle's
rough dates and its one-sided telling are made in the web app: the history itself only knows what happened. Schema 22, engine 0.61.0.

## D-084: Work is part of a place's plan, and the wood it burns part of the history (2026-12-29)
Kilns, racks, vines, pits and feasts are buildings of new kinds in a village's, town's or mine's plan, drawn from a random stream of their own, so no house moved. The web app knows from the kind when each comes and what a feast looks like
in which season; fruit trees are drawn as trees. What a mine really burns is worked out in the history, per tonne of metal, and slows the mine where wood is short. Coastal parishes now look for a spot near the shore first, which did move their
villages. Coppice is only a look: the history's trees are not split into tall and cut ones. Engine 0.62.0, schema unchanged.

## D-085: Rulers have children, and arms are worked out from the history (2026-12-29)
Every ruler of a house gets all their children at once, from a table of real lives, with the year each will die. Who follows is then no roll of the dice but whoever is alive, and the family tree is simply the record. Marriages name the child who
married. Children who never ruled have no names: there are some 70,000 in a world. The history file grew by a third, and packing it harder won back part of that (world 42: 1.02 to 1.24 MB). Coats of arms are not in the history: the web app derives them from what a realm is known for, its
faith, whom it left and why, and whom it inherited, so the same rule draws the card, the map and the banners. Schema 23, engine 0.63.0.

## D-086: Memory is worked out, not stored (2026-12-29)
The history keeps four new facts: how many pilgrims a year each faith's birthplace draws, by century; the year a work's stones were carried off; how many lost their homes under a lake; and the temples that crowds of pilgrims lead to. Everything
people *tell* is made in the web app from events the history already has: which happened long ago, near by, and where people have lived without a break since. So a tale can never be told of something that didn't happen, and the truth can stand under it.
Turned down: legends that change in the telling from place to place and sway wars, as no one could see why; and a sign for every shrine, as there are too many names on the map already. A fair is a new kind of building in a town's plan. Schema 24, engine 0.64.0.

## D-087: Coal is a mine like the others, and customs are worked out (2026-12-30)
Coal and gems join the ores (`Metal`), from a stream of their own, so the old ores stay where they were. A pit opens for what people there and their neighbours lack in wood, so whether it is open can't be read off the woods around it; the close view asks the
history instead, for the seam nearest the point looked at (`uCoal`). Two seams side by side therefore open and shut together close up. Coal is known only to who works iron, and is no wealth to fight for.
What a people wears and makes (`customs.ts`) comes from where it began and whom it grew apart from, both already in the history, so nothing is stored. It changes nothing in the simulation. Close up everyone in view wears the dyes of the people at the middle
of the view. Turned down: dyes and pots as goods of their own, as there are thirteen goods already. Schema 25 (a market's `bought`), engine 0.65.0.

## D-088: What the history knows of a place reaches the ground through four numbers (2026-12-30)
Whether coal is dug, the realm has paved its roads, canals were dug near by, and how many pilgrims pass, hang on the history and not on the picture of the year (`uPast`), which has no room left. They are worked out each frame for the place looked at (`uHere`,
in place of `uCoal`), and tiles are painted anew when the first three change. So a paved road ends at the edge of the view, not of the realm; only a second picture of the year could do better.
Canals are dug where a river in dry country has level, dry land beside it, not at the realm's seat: before, none was dug in 24 worlds. Brine springs are found by the peoples' project (`Ore.Springs`, same stream), so that boiling houses can stand by them.
Fully zoomed in, trees close to the eye give way, grain by grain. Turned down: caves, which look like stone huts when made of the boxes houses are made of. Engine 0.66.0.

## D-089: A realm's seat is a list of moves, and small things by the road are made in the browser (2026-12-30)
A realm keeps the town it began in (`Seat`) and every move with its year and reason (`Moves`), also when the old seat fell, so the web app can ask where the seat was in any year (`seatOf`). Rulers move it only for something they gain: safety, nearness or trade.
Lava dams use the landslides' code with a stream of their own (`lava dams`; moves have `seats`), so landslides fall where they did as far as history allows. Shrines, watchmen and woodcutters are placed in the browser from the tile and a hash, as they change nothing
in the world and would only make tiles larger; a woodcutter stands by exactly the tree that is a stump in the next decade. Schema 26 (`moves`, `lava`), engine 0.67.0.

## D-090: A world's history as bands of land, in the map's colours (2026-12-30)
The world's chronicle opens with a chart: each realm a band as thick as its share of the land, a realm that breaks away beside the one it left, and the number of people above it on the same years. It is worked out in the browser from the changes of
ruler (some 40 ms for 800 realms), so the file holds nothing new. The colours are those of the map, so a realm looks the same in both. Some of them are hard to tell apart for the colour-blind, so bands are parted by a light line, wide ones bear their name,
and the three largest realms of the year are named below. Years run evenly here, not by age as on the time bar, as nothing is ruled before the first strongholds. `histories` prints figures over many worlds; it goes one by one, as parallel code is banned.

## D-091: One layout of the fields, in the shader and in the code that plants trees (2026-12-30)
Trees stand in the hedges the ground shader paints, so both must find the same furlong at a spot. The shader's own noise and cell functions round differently on each graphics card, so the fields now use only the whole-number hash that shader and planter share
(`fields()` in ground.ts, `furlong()` in vegetation.ts; change them together). A tree in a hedge comes with its field, as an orchard's does. The pattern in which woods are felled is shared the same way (`COUPES`). From the age of kingdoms on, a tenth of a
cell's woods is kept, not a twentieth: medieval farmland had its coppices, and worlds came out with whole provinces without a tree. Engine 0.68.0.

## D-092: Towns stand where the history had its seats and markets (2026-12-30)
Towns were chosen by what the land offers, before the history was known. In world 7's last year only 7 of 56 seats had a town, in world 42 4 of 98; the greatest city, of 50,000 people, was empty grass. Now `History.Centres` lists each cell that was a seat or
a market while its people lived in villages or better, with the most people it ever had, and `Settlements` builds towns there first and fills in with those the land favours. The peoples' project still knows nothing of the simulation: it is handed cells and numbers.
So towns, roads and close tiles wait for the history (some five seconds here, started with the world); tiles below zoom 5 don't, as they show nobody and lie under the map of realms. A town's plan is made once for its greatest size and the year shows part
of it, so that streets stay put as time runs. A port's town is looked for on the shore, in ground
that hollows close up may put under water only from 12 m up: there the middle of a site was dry in all of 196 samples, while a close look at each would cost 0.15 s a port. Houses come with tiles of zoom 10, not 11, so no line runs through a town. Turned down: a plan for each age, which would need new tiles at each move of the slider. Engine 0.69.0.

## D-093: The scene is drawn aside, then finished, as games do it (2026-12-30)
Until now the picture went straight to the canvas, so each thing drew a flat shadow of its own and nothing shaded its neighbour. Now the scene is drawn with its depth into a texture (four samples a pixel, so edges stay smooth), and `finish.ts` puts the
rest on top at full sharpness: real shadows of trees and houses from two maps seen from the sun (`sun.ts`), shade in corners, glow, clouds, a curve like film's. That costs the same however much is in view. The materials say in the picture's alpha which
share of their light stays without the sun, so no second pass over the scene is needed; trees need alpha for their edges, and take one fixed share.
A shadow map is kept while the view stays on what it covers and drawn anew only when it leaves that, or when tiles arrive: drawing both every frame made a city's frame two thirds longer. So what moves (people, sails) casts none in it, and people keep their flat shadows.
Clouds are marched through at half the sharpness (a third until RENDER-042), over the very shadows the ground already had; none stand over a map seen from straight above or before what you look at. Grass and corn are cards where the ground's own picture says they grow, in its colour (a third painted texture on the finest tiles).
Turned down: a game engine or three.js's effect library (each wants its own materials, and ours are all our own); shadows drawn every frame. Only the web changed; the engine and its goldens did not.

## D-094 Rocks of their own, caves found by the engine (2026-12-30)
Caves are not in the terrain tiles: height fields hold no overhangs. The engine walks down the steepest slopes of a cell and gives the sharpest foot (`CaveFor`, stream "caves"); the web sets a crag there, a rough ball with a
hollow in its east side (`rocks.ts`). The stones of rings and graves are the same shape, stretched. Boxes, as houses are made of, looked like bunkers. Real names of places are refused as invented ones were (`NamingLanguage.Real`).

## D-095 The rock's relief says where snow lies; water mirrors the finished picture (2026-12-30)
The paint of a tile is made from straight above and smears down walls. In a tilted view a wall takes from it only the lightest and the darkest colour round about, and the relief of the rock texture chooses between them, sharp-edged: games call it a
height blend. It goes by the camera's tilt, not each pixel's, else a flat view changes towards its edges. Reflections are traced through the picture and its depth (`finish.ts`), for water pixels alone, which are told by an alpha above 0.9; land stays
at 0.88 or less. Only from 6 m a pixel inwards: from higher a mirrored look climbs over all but the highest peaks. Never `textureGrad` in the ground's shader: drawn in software it made a frame some 40% slower than plain reads of the same texture (1,433 against 1,000 to 1,033 ms).

## D-096 Cliffs are a curve of height, not a new shape of coast (2026-12-30)
A cliff is made where the ground crosses the sea's level: within a metre or few above it, the height climbs to the cliff's and fades out over the hills behind (`Cliff` in `TerrainDetail.Tiles.cs`). So the chart, the cells and the history keep their coast, valleys
cut through to the sea, and it costs some noise only near the sea. Rocks off the shore are broad cones: pillars thinner than a few of the mesh's squares drew as posts with water up their sides. Where a wall is steeper than the mesh can follow, its lowest triangles
reach out over the water; the shaders draw those as rock (`walled` in `space.ts`).

## D-097 Rulers remember (2026-12-30)
Wars had causes, but no one behind them. Now each pair of neighbouring houses has one number, from hatred to friendship, and the worst wrong it remembers; each ruler has one aim (`HistoryMaker.Hearts.cs`, stream "hearts"). Both weigh on what the simulation
decided already (whom to attack, whom to help, whom to murder), so nothing is scripted. Turned down: characters with many traits and relations between single people, which no one could follow over 100,000 rulers.

## D-098 Stories are found, not written (2026-12-30)
A history of 10,000 years drowns its own best parts. So the web looks through it for seven kinds of story (a fall, a feud, an oath, a throne of knives, a betrayal, a town many wanted, a plague), scores each against what is usual for its kind, and tells the best three (`stories.ts`). The words are templates
filled with facts; only the last line, which begins with "They say", is made up. Each chapter has a place and a year, and `Film.svelte` flies there. The calendar counts from the first realm (`dated`), and the wild years before it have 15% of the slider. The engine still counts from the first campfire. Turned down: text by a language model as a need, since a world must be whole without a key.

## D-099 People open as much land as England's did (2026-12-30)
A head cleared 1.4 to 3 hectares, which was field and pasture alone. With fallow, rough grazing and heath England's figures for 1086 come to 4 to 6, so woods hardly shrank in 4,000 years. Now 5, 4.2 for kingdoms and 2.2 in the high age, never more than 90% of a cell; only the ploughed 40% loses soil. The tiles hold fields on
at most 30% of the land; the rest of what is cleared shows as woods gone (`past.ts`). Villages stand 2.6 units apart, was 3.2, and near a great city a parish has a hamlet too. Turned down: a larger map. It is four to seven Englands already; it was too empty, not too small.

## D-100 Great works grow with the labour people have for them (2026-12-30)
A realm's people work on one holy place and one castle at a time. When enough years of work have gone in, it gets its next form, of three; nothing says which world gets a great one, or how many. So the biggest stand where a realm was large, pious or embattled for centuries. The web builds them from parts (`layouts.ts`), course by course,
from the years the engine gives. Turned down: forms by the size of the realm, which would jump up and down with every war.

## D-101 One Vercel project holds the web and the engine (2026-12-30)
Blake began a Vercel project; it built `web/` alone and looked for its output in the wrong folder. The web needs the engine, which since June 2026 can run there as [a container](https://vercel.com/changelog/bring-your-dockerfile-to-vercel-functions). `vercel.json` at the root names both services and sends `/api` to the engine (`engine/Dockerfile`,
which any host that sets `PORT` can run). The project's Root Directory must be the repository's root. Tried with 2 GB and one core, the free plan's size: four worlds one after the other stay under 1.4 GB; a new world's history takes 12 to 26 s, once, as Vercel's cache keeps the answer until the next deployment. Turned down: a second host
for the engine (one more account), the engine in the browser (a history would take a phone minutes).

## D-102 Photographs of materials, as shares of their mean colour (2026-12-30)
Walls, roofs and wood were drawn by formula and looked it. Now sixteen photo scans from [Poly Haven](https://polyhaven.com/license) (CC0), shrunk to 256 pixels, are laid in one texture with sixteen layers (`tools/scans/pack.py`, 615 KB in two WebP files). A scan is kept as its colour
divided by its mean, so our own palette still says what colour a wall is and the photo says how it varies; a second texture holds its relief. One texture for all of them means a building is still one draw. Castles are built of round and square towers, walls with merlons and crooked wards (`masonry.ts`, `layouts.ts`). Turned down: Poly Haven's
finished models, which are few, modern and far too heavy to draw by the hundred.

## D-103 The page wakes the server (2026-12-30)
Vercel's cache answers for all that was ever asked, so a server that has just started heard of a world only when someone zoomed in where no one had been. It then had to play out the history before it could draw one tile: 38 s on one core, against 0.2 s for the next tile. Now the page asks for `/ready` as it opens and every two minutes while it is looked at, which is never cached and answers
when the world is ready to be drawn close up. The request stays open, because a host may stop a server that has nothing to answer. The wait itself went from 38 to 17 s: .NET compiles all code at its best at once (`TieredCompilation` off), as staged compiling needs a second core to pay off, and trade and roads look things up in arrays. Vercel hands requests that come together to more than one server, and each new one is cold: on a server just started, 24 tiles two at a time took 3.9 s, but three at a time 19.5 s, as one of them waited for a second server to work the world out again.
So servers tell each other: `/found` holds a world's towns and roads, and the cells of its works, battles, disasters and lakes, as the first server found them, Vercel's cache keeps it, and a server that starts later reads it there instead of playing the history. That takes it from 17 to 8 s on one core here (`CHRONICLER_SITE` says where to ask when not on Vercel). Roads are rounded to 1 cm so that both have the same to the byte. A server without an answer works it out itself.
The page wakes four servers rather than one, once the first is ready, asks for four tiles at once and lets what it asked for come: a server goes on with a tile that nobody waits for, and the next request lands on another. A tile whose answer hasn't begun after 2 s is asked for once more: the first request then sits at a server that is starting. Where castles, caves and battlefields stand (0.1 to 0.5 s each to find) is asked only when all the ground in view is there, two at a time. On a flight to a place the page asks first for the tiles of the view it will arrive at, not for those it passes. Eight at once were no quicker than four.

## D-104 The ground is photos taken from the air (2026-12-31)
Grass, stones, sand, snow and trodden earth close up were formulas and small drawn blobs. They are now eight more scans in the same two sheets as the walls (`tools/scans/pack.py`), 16 to 64 m across, which is what one sees at 0.15 to 8 m a pixel. A scan changes the ground's colour as a share of it, so climate, season and wear still decide what colour a meadow is. Its repeating is hidden by letting slow noise choose which piece of the scan lies where, fading between two.
They are laid from above, so they fade where the ground is seen nearly edge-on; rock walls keep their own relief, which is drawn on the face. Both sheets together are 0.53 MB. At 1400×1000 in a software renderer a frame took as long as before (castle 467 → 400 ms, a summit 433 → 417 ms, differences within the noise).

## D-105 Towns cover what is quickest to reach; tiles carry what can be seen (2026-12-31)
**Towns.** Every town was an oval with dented sides, whatever the land did. Now a town covers the ground quickest to reach from its market, over a grid of squares and as much of it as before: a road counts for a third, slopes for more, a river for ten times as much. So towns stretch along their roads and lie on one bank. One in three of those whose ground is level throughout was laid out at one stroke instead: a rectangle about a straight main street, with blocks in rows.
The outline (24 distances) needs the roads and the roads end at it, so both are found together and `/found` shares both. It costs the first server of a world 0.2 to 0.8 s. Roads are also looked for again where a step between two places crosses a bay: road in sea or lake went from 29 to 3 km of 23,600 in world 42.
**Tiles.** A weak signal was as much to blame for slow zooms as the servers: one flight loads some 30 tiles, 3 to 4 MB. A tile now stores heights in steps of a 256th of a pixel (at most 10 cm) instead of a 16,383rd of its range, light in steps of 4 of 255 and fields and roads in steps of 2, and all planes as differences from their neighbours: 61% of the bytes over twelve tiles about two towns. A tile is asked for twice only after three times as long as tiles have been taking (2 to 6 s), as the second copy made a slow connection slower still.

## D-106 Churches in bays, with windows that have depth (2026-12-31)
A church was a box with painted windows. Now it is laid out as builders did it, bay by bay: buttresses, a cornice, an end wall with a portal or a rose, an apse, a tower with pinnacles, flying buttresses where the nave is much higher than wide (`churches.ts`). The openings are not modelled: the shader follows the eye's ray to a plane behind the wall (`behind` in `masonry.ts`),
so jambs, tracery and glass shift as one moves, at no triangles. Castles' and houses' windows use the same. Lands of mud and flat roofs get domes and round arches; wood gets neither buttress nor tracery. Turned down: finished models of churches, which look alike and could not take the country's own stone.

## D-107 Trees are pictures of scanned boughs (2026-12-31)
Crowns were made of twigs drawn by formula. `tools/scans/boughs.cjs` now photographs boughs of five of Poly Haven's scanned trees (CC0), leaves gathered in clumps with shade between, into one sheet of 206 KB: how each leaf is tilted, how light it is, where there is any. Our own palette still colours them, so season, climate and kind work as before. A bough faces the eye and grows outwards; a fir's reach out from the trunk.
In autumn the boughs change one by one to a sixth picture of bare branches. The boughs per tree stay at 36, 14 and 7 by distance. Turned down: the scanned trees themselves, up to 1.7 million vertices each.

## D-108 People and animals are lofted bodies (2026-12-31)
They were ten boxes. Now each part is a tube through six rings with a person's or a beast's proportions (`parts` in `life.ts`), up to eight-sided near by and four-sided beyond 0.12 m a pixel and for shadows. One body holds a person, a beast and four plain things; the shader keeps what a walker, a rider or a cart needs, so all are still one draw a tile. Kinds of beast differ in size, girth, neck and horns only.
One can now come as close as 0.08 m a pixel, was 0.15, as they are worth looking at. Turned down: downloaded models with skeletons: the free ones could not be fetched from here, and bones cost a texture read for every corner.

## D-109 Worlds and histories travel in columns (2026-12-31)
Opening a world on a phone took some 4.5 MB, most of it before anything could be seen. The world and its history were JSON, which repeats every name and hides from the compressor that a column of years only ever rises. `Packed` turns any contract document into columns: an outline as JSON, then all numbers of one kind side by side as differences from the one one to three places before (or from the largest so far,
for lists that number things as they first use them), least bytes first; `packed.ts` turns them back into the very same objects in some 40 ms, so nothing else in the web app changed. Voronoi corners are numbered in the order the cells use them. World 7: 502 → 299 KB, its history 973 → 707 KB, both with the same fast brotli level as before: level 9 now gains 1% for six times the time.
Nothing is fetched before it is needed either: 5 tiles at the start instead of 17 (a phone's opening view shows no more), photo surfaces (733 KB) only once the view is nearer than 40 m a pixel or on its way there. The drawing code comes beside the world rather than after it. Addresses carry the engine version, so a page never reads what an older one kept. Turned down: a ready-made binary format (a dependency, and a second schema to keep).

## D-110 One sheet, and a way back (2026-12-31)
Every panel had its own place, size and close button, and on a phone each covered the map. Now there is one sheet (`Sheet.svelte`) for all that is asked for, with the pages that led there behind it (`Shown.pages`): a peek, half or all of a phone's screen, a panel at the left of a wide one. The search field and the lists stay at the top, the time at the foot. The map knows how much of it is hidden (`MapRenderer.hide`)
and puts what one travels to in the middle of the rest. A journey ends in a peek that says what this is, and can be taken back, year and all. What a browser remembers (saved places, worlds been to, saving battery) lies in `localStorage`; there are no accounts. Turned down: the phone's own back gesture for closing the sheet (each step would have to be a page in the browser's history, and leaving the world would take as many steps back),
and a library for sheets (ours is one file).

## D-111 What a city is known by (2026-12-31)
Seen from above, every city was one even cobweb of small dark roofs. What tells real ones apart is what they grew from, so each now draws from its key: a wall within the wall and a quarter of straight streets where it outgrew it, one long street in a town of four, gardens or orchards to one side, a quarter of the rich, towers of rival families, one of four kinds of cathedral, a guildhall; most cities have a castle, some none.
Roofs and limewash have one of four colours each by the clay and stone near by (`Building.Tint`, two bits each in bytes a tile had room in, so tiles did not grow), and tiles too coarse for houses know their towns' materials (`BuildingKind.Town`), so a town keeps its colour from afar.
Cities move up to a kilometre to where their houses come down to water but stand on land. That needs fine looks at the ground, which are dear (a block of spurs takes a tenth of a second), so only where an inlet may run in; lesser towns keep away from such shores instead. Roofs take light that reaches around to their far side, more of it from afar: with the sun in the north-west one mostly looks at shaded slopes, and those were nearly black.
Turned down: a fine look at every town (finding them took 42 s, not 9).

## D-112 Cities that grew in five ways (2026-12-31)
Every grown city was still one blob about one market with its church at the end, and nobody lived within a kilometre of its walls. Real plans are made of parts of different ages, so a city now grows in one of five ways (`Growth`): evenly, to one side, long along a road, star-like along all its roads, or as two towns that met, each with a market and a great church. Growth follows the roads that reach it.
Cities have two to six more squares, by the gates and in the quarters; a parish church in about one block of sixteen; friars near the walls. Outside: suburbs of two rows with an inn and a church along each road, gardens and orchards, one to three abbeys within their own walls, a house for the sick, farms up to two kilometres out, and up to six hamlets to a parish next to a city, where the empty belt was. What stands outside marks its yard in the tile's land use, so it comes and goes with the years as all else does: farms early, suburbs late.
How many churches is set by eye from medieval Norwich ([some 60 for its people about 1300](https://the-past.com/?p=111904)), at a fraction of that, as our cities have fewer people behind their walls. Where friars and hospitals stood is from general knowledge, not a source.

## D-113 A war leads to its soldiers (2026-12-31)
A war in the lists, its swords on the map and the banner of an army all lead to the field of its deadliest battle, in the year it was fought, to an eye close above one end of the line (`MapRenderer.watch`); all battles are drawn now, not only those with over 100 dead. A battle that is over begins again when its war is chosen again.
Men fight in pairs: who strikes is drawn from the pair's place in the line and the time (`duel`), so both sides know it without a word between them, and a fall waits for the next blow. The blow and the cover travel in the two numbers that hold light for people at peace, so nothing more is sent to the graphics card. Everything else, arms, lunges, weapons and painted shields, is in the shader. Turned down: skeletons and recorded movements (see D-108), and letting luck decide the battle on the field (the history has already said who won).

## D-114 Work one can watch, from the clock alone (2026-12-31)
Nobody who works is simulated. What a man does hangs on the time and on a number of his own, so both sides of a thing agree without a word between them: a tree and its woodcutter read the same ten-minute round (`felling` in past.ts), under the axe, down, trimmed, carted off, and a young one after it. Trees fall in the shader, turned as a whole about the foot while their boughs still face the eye.
A town wall that rises brings its own scaffold, a copy of the piece a little wider (`SCAFFOLD` in buildings.ts), poles and boards cut out in the shader; masons stand on it and at its foot. They come only where no wall stood 120 years before, or a town that shrank and grew again would build its old wall anew.
Heaps of spoil and salt have a shape of their own (`heaps.ts`); as roofs without a house they looked shingled.
Whether ground is cobbled travels in the two numbers that hold which way rows run, at a value no row can have, so no texture was added.

## D-115 Rivers that move, on ground that stays (2026-12-31)
Moving whole rivers would mean other ground for every year, which is far too much to send. Instead the ground of the last year holds a channel along every loop the rivers ever left (`Oxbows`, own stream "oxbows"): one bend grown large, clear of other water, with the year the river broke through its neck. The strips of water know their years (`aYears`) and widen or shrink in the vertex shader, so time costs nothing there. Beside them the worker puts banks, fields, roads and houses right (`oxbows.ts`) in three steps: running, lake, land. Only then is a tile made anew, and only one that holds that loop, as with deltas (D-082).
A lake lasts 500 years and ten more for each metre of the river's width, up to 1,300: four in northern Japan were found to last [some 600 to 1,300 years](https://agris.fao.org/search/en/providers/122535/records/65de51c34c5aef494fdba28c). Real ones vary from months to centuries. Its ends fill first, which leaves the crescent. The hollow after it is shallower the older it is.
Real rivers cut far more often: the Sacramento [about 0.0029 times a year and kilometre](https://humanecology.ucdavis.edu/sites/g/files/dgvnsk161/files/inline-files/15%20Micheli%20and%20Larsen%20Sac%20R%20Cutoffs%202010.pdf). Ours show one lost loop at most per bend.

## D-116 A sun that sinks where it stands (2026-12-31)
Replaces "the sun does not move" of D-059. The way to the sun is one uniform now (`uSun`, `sunAt`), 35 degrees up by day and 13 at dusk and dawn, and all that was lit by a constant follows it: houses, trees, people, water, the shadows of what stands (drawn anew once it has moved a quarter of a degree) and those of clouds, which fall farther off. It stays in the north-west: ground is painted once, with hill shadows as they fall by day, and light from any other side would contradict them. Slopes are lit anew over that paint (`NOON` in space.ts), so a low sun picks out those that face it.
The hour is a round of dawn, day, dusk and night, which always runs forward; by itself it takes three minutes.
Turned down: light thrown back from what stands near, gathered on the screen. Even with twice the looks at the picture and four times as far, old and new could not be told apart: walls already get a share of warm light from the ground (`masonry.ts`).

## D-117 Nine kinds of world, and a dry belt (2026-12-31)
Sixteen worlds side by side showed two faults. There were three shapes, always the same way up (twin kingdoms always parted from north to south), and one climate pattern: a green windward side and a dry lee.
Six recipes join the three (WORLD_BIBLE), each with its own shape gate (QUALITY), and every recipe is mirrored or turned by three coin flips at the start of its "terrain" stream. Rain now falls less around 26 degrees north, down to about half, as [air that rose at the equator sinks there](https://pubs.usgs.gov/gip/deserts/atmosphere) and most great deserts lie beneath it. A map spans some 11 degrees, so one world can run from steppe to jungle. Each world's seas also give 0.75 to 1.4 times the rain, as cold or warm currents would. Both sets of numbers are ours, set by eye.
Because the kind is drawn from the list of recipes, most seeds became another world (as D-014 allows). Turned down: a gate on climate. A land of deserts is a kind of world too, and its peoples had a history in all 32 worlds played out.

## D-118 Claude retells stories for whoever has a key (2026-12-31)
The design and its reasons are in PLAN-claude; steps 1 and 2 are built. The web app sends the story it has found to `POST /api/retell`; the server asks Claude Sonnet, checks the answer against the story, and says "no content" when there is no key, no answer or a doubt. Then the film is what it always was.
- **The key** is the server's own, `CHRONICLER_ANTHROPIC_KEY`, in user secrets or the environment. The SDK would also find other sign-ins on the machine, so a client is made only when our key is set, and is given that key.
- **Off on the public site** (wherever `VERCEL_ENV` is set), key or not. The request holds the story's text, so anyone could have any text rewritten at our cost. It can go on once the server finds the stories itself (step 6 of the plan).
- **Years aren't sent.** The app counts from the world's beginning, the texts by its own calendar; the first real story read that way seemed to contradict itself.
- **No streaming**, unlike KICKOFF 9.2: the check has to see all of an answer before anyone reads a word of it.
- What the check can't see is who did what to whom. A person has to read some 30 stories before this is called good (step 3), which needs a real key.

## D-119 Close up, pictures are read plainly (2027-01-02)
The photos of the ground were read with anisotropic filtering, which looks along the line of sight up to four times a read, and with gradients of their own on both sides of each seam between pieces. Now one level of sharpness is worked out per pixel for each photo, from the shorter side of what a pixel covers but at most 2.2 times sharper than the longer one: pictures can't be told apart at a glance, and the land costs a quarter of what it did. Shares of a photo below 6% are dropped, the rest stretched to keep the blend smooth.
Noise comes from two pictures: one of single waves (`noise.ts`) for shaders that need an exact wavelength, one of five octaves (`mosaicFragment` in ground.ts) for patchiness. Both repeat, every 16 waves, which shows nowhere since several are always mixed.
The land's shader is at sixteen pictures, the most many phones allow. So the colours of realms share a slot with the sward: one shows only from afar, the other only close up. A seventeenth must first find such a partner.

## D-120 Five stories a world, each of another kind (2027-01-02)
Stories are still found in the history, never made up. Of those found, the best of each kind stands for it, and five are shown, from other realms where possible, so that no world is all sieges. Which wording is used is drawn from the facts themselves, so a story reads the same on every visit.

## D-121 People after MakeHuman's (2027-01-02)
Tubes can't have hands or faces, and drawing them well is a sculptor's work. MakeHuman's base body, its shapes for man and woman and its photos of skin are CC0, so they ship: `tools/people` takes them from the package `ara3d-data`, poses, dresses and simplifies them (meshoptimizer, a tool only, doesn't ship) into 85 KB, fetched once when one first comes near enough.
One mesh stands for man and woman, with two places for each corner, so a crowd is still one draw a tile. It has 3,600 triangles up to 3 cm a pixel, 1,100 up to 12, and beyond that the tubes of before. Faces are shares of the skin's colour, so eight of them fit all skins.
Clothes are the body again, smoothed and a little larger; skirts, cloaks, hats, tools and beasts are still tubes. All ages have the young body, scaled.

## D-122 Grass from photographs, most of it where the eye is (2027-01-02)
Six pictures of 256×256 in one sheet of 241 KB: meadow, meadow with herbs, turf, grass in seed, wheat, barley. `tools/scans/boughs.cjs CACHE grass` makes them from scans by Poly Haven (CC0), and corn from a model of its own. They hold shares of the mean colour, so tufts take the colour of the ground they stand on, as all photos here do.
Of 48,000 tufts a patch, two in five are spread over all of it. The others repeat in squares of a half, a quarter and an eighth of its width, and each is drawn in the one square nearest the eye. The shader works that out, so nothing is sent as the view moves. Near by 17 stand on a square metre where there was less than one.
Grass overlaps a lot, so its pixels must cost little: one read of a picture each; light, haze and night are worked out once a tuft.

## D-123 Tree crowns and a meadow measured from scans (2027-01-02)
`tools/scans/crowns.py` groups the leaves of six scanned trees (Poly Haven, CC0) into 7, 14 and 36 boughs and their wood into 14 limbs, and keeps only places and sizes: 13 KB in `crowns.json`, a small texture the trees' shader reads. Each tree takes one, turned its own way. Spires, columns, palms and shrubs keep their drawn shapes. Shipping the models themselves was ruled out: most have one to two million triangles.
The ground's photo of a meadow is our own: `tools/scans/meadow.html` sets 90,000 scanned plants on 16 m and looks down on them. Seen four times as large it also tells a pasture's patches.

## D-124 Wars over trade are about a town, and a town's place is found without its brooks (2027-01-02)
The motive is the share of what a realm buys that pays toll in a neighbour's town, not how rich the neighbour is: that drew the poor against those many times as strong, over goods that were often not theirs. The army marches on the town, the war ends when it falls, and it may be handed over at the peace. `WarInfo.over` (schema 30) carries the town and the good, as the web cannot work them out. That 200 must live off trade there, and the weights 2 and 3, are our own numbers, set so that such wars are neither missing nor common.
Choosing a town's place asks for height, sea and rivers at a few thousand spots. Brooks were over a third of that work and are a few metres wide: a town is built around one, not kept off it.
