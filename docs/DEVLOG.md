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

## 2026-12-12 (session 3) — Trim pass, CORE-002, CORE-003, WG-001
Blake's standing rule: **keep the code lean**. It's now in CLAUDE.md ("Keep it lean"), and QA-TRIM is added as a
milestone-end task.

**Trim pass** (output unchanged, goldens identical):
- Pcg32: removed unused `WeightedPick`, list `Shuffle` overload. WorldRng: one `Derive(seed, params path)` instead of two
  overloads. StableHash: dropped a stackalloc micro-optimisation. DualMesh: removed three unused members.
- TypeScript generator: 196 → ~110 lines (dropped enums, constructor-attribute fallback and extra list interfaces;
  nothing in the contract used them).
- Tests: one shared `GoldenFile` helper and a `tests/Directory.Build.props`, so each test csproj is 5 lines.
- MapRenderer: dropped three empty layer containers and the separate sheet; ~40 fewer lines.

**Shipped**
- CORE-002: transcendental math banned in engine code (D-012); verified the analyzer fires.
- CORE-003: `SimplexNoise` (Gustavson 2D, gradient table, no trig) with fBm; golden fixture `noise-seed42.txt`.
- WG-001: per-region `Elevation`, `Heightmap.Hill` (BFS blob with per-ring decay and jitter), a temporary
  placeholder composition (one continent + 4 small hills) on the `"terrain"` stream. Contract **v3** adds
  `mesh.elevation` and `map.seaLevel`; the web draws land over sea; mesh overlay now off by default.
- Tests: 47 engine (new Worldgen.Tests project), 8 web.

**Goldens**: engine **0.2.0 → 0.3.0** (elevation added to export). Seed 42 JSON: 936 KiB.

**Honest assessment**: the four seeds read as "the same blob, moved". That is the oatmeal problem; the template
archetypes (WG-005/006) and edge masking (WG-004) are what fix it. Screenshot: `docs/devlog/2026-12-12-wg001-gallery.jpg`.

**Next**: WG-002 Pit + Range, WG-003 Trough + Strait, WG-004 Mask/Smooth/noise texture.

## 2026-12-12 (session 4) — Lakes and rivers: WG-002, WG-007, HYD-001
Blake asked to make sure we have lakes and rivers, so hydrology moved up from M2.

**Shipped**
- WG-002: `Pit` and `Range` (wandering ridge). Hill, Pit and Range share one `Spread` routine (~70-line file).
- WG-007 + HYD-001: `Hydrology.Compute`: ocean flood fill, priority-flood drainage, lakes from filled depressions,
  small-lake cleanup, flux accumulation (D-013). Contract **v4**: `water`, `downstream`, `flux`, `map.riverFlux`.
- Placeholder terrain now has two ridges, three pits and low-amplitude fBm, which gives the basins lakes need.
- Web: lakes show as water inside the land; rivers drawn site-to-site, ending at the shore, width ∝ √flux.
- Tests: 52 engine (drainage reaches the ocean without cycles, flux grows downstream, an inland basin becomes a lake,
  a ridge is a connected path) and 10 web.

**Goldens**: engine **0.3.0 → 0.4.0**. Seed 42: 1.0 MB JSON, ~276 river cells, 3 lakes.

**Review of the gallery** (`docs/devlog/2026-12-12-hyd001-gallery.jpg`, zoom `…-rivers-zoom.jpg`): rivers read
correctly and lakes sit in real basins. The first pass had dozens of one-cell "pockmark" lakes from noise; fixed with
a 6-cell minimum. Still weak: rivers zigzag cell-to-cell (RENDER-005) and drainage is radial because the placeholder
terrain is a single dome (templates, WG-005/006).

**Trim**: removed unused `parchmentDeep` palette entry; worldgen tests merged into one file.

**Next**: RENDER-005 smooth rivers, WG-004 Mask/Smooth, WG-005 templates as data.

## 2026-12-12 (session 5) — Water flows downhill; RENDER-005 beautiful rivers
Blake: "rivers should always flow from higher elevation to lower elevation."

**Shipped**
- Hydrology now raises each land cell to its priority-flood level, so every land cell's `downstream` is strictly
  lower (D-013 amended, WORLD_BIBLE "Water"). New theory `Water_always_flows_downhill` failed on all four test seeds
  before the fix (e.g. seed 7, region 1954 drained uphill) and passes after it.

**Goldens**: engine **0.4.0 → 0.5.0** (land elevations change where depressions were filled).
- RENDER-005: rivers are traced as courses from each source down to the shore or the confluence, smoothed with
  Catmull-Rom and drawn as short strokes with interpolated width, so they taper toward their sources. Coastlines
  and lake shores are inked; one shared-edge pass (`cellEdges`) feeds both the shores and the debug mesh overlay,
  replacing `uniqueEdges` and `riverSegments`.
- Tests: 56 engine, 11 web.

**Review** (before `…-hyd001-gallery.jpg`, after `…-render005-gallery.jpg`, zoom `…-render005-rivers-zoom.jpg`):
rivers now read as continuous water courses instead of cell-to-cell zigzags. Shores show the Voronoi polygon edges
up close; noisy coastlines (RENDER-002) fix that. Drainage is still radial because the terrain is one dome.

**Next**: WG-004 Mask/Smooth, WG-005 templates as data, WG-006 three archetypes.

## 2026-12-12 (session 6) — Archetypes: WG-003, WG-004, WG-005, WG-006
**Shipped**
- WG-003/004: `Trough` (a strait is a deep trough cut coast to coast), `Mask` (edge fade), `Smooth`, and the noise
  texture as a `Noise` primitive. Tests: a coast-to-coast trough splits one landmass into two; mask fades the edges and
  keeps the center; smooth spreads a spike over exactly its neighbors.
- WG-005: `TerrainTemplate` loads embedded JSON recipes with `[min, max]` parameter ranges (D-014);
  `chronicler templates validate <files>`; errors name file, step and parameter (5 rejection tests).
- WG-006: *great-continent*, *twin-kingdoms*, *archipelago* replace the placeholder terrain. The archetype is chosen
  from the new `"archetype"` stream or `--archetype`; contract **v5** exports `map.archetype`, shown in the web header.
  Tests: land share per archetype stays in its band on 4 seeds; twin kingdoms always has two large realms; naming a
  seed's own archetype changes nothing.
- Tests: 70 engine, 11 web. Export tests now read `ContractInfo.SchemaVersion` instead of a literal.

**Goldens**: engine **0.5.0 → 0.6.0** (new terrain for every seed).

**Review**: tuned on 8 seeds per archetype with a scratch preview renderer, then checked in the app
(`docs/devlog/2026-12-12-wg006-gallery.jpg`: seeds 1, 7, 42 archipelago; 1337 twin kingdoms; 3, 5 great continent).
First pass was too small and too round (25–35% land), the twin-kingdom gap was a sea rather than a strait, and the
archipelago overshot to 5–13% land; all retuned. Drainage is no longer radial. Weak spots: great-continent outlines
are still compact, the mask makes some coasts boxy, and there are single-cell islets (WG-008).

**Trim**: worldgen tests share one fixture (mesh, `CellNear`, `Landmasses`) instead of three copies.

**Next**: WG-008 coastline cleanup, WG-009 landmass ids and coast distance, RENDER-002 noisy coastlines.

## 2026-12-12 (session 7) — Coasts, landmasses, noisy shores, landforms and volcanoes
Blake asked to continue with WG-008/009/RENDER-002, to make sure mountains, plateaus, weather, volcanoes and coral
reefs are all included, and that terrain will heavily drive AI behaviour (forests rich but raided; maybe a lava mage
who makes his volcano erupt for his allies).

**Shipped**
- Docs: backlog items for landforms, temperature, biomes with resources, seasonal weather, terrain-driven AI,
  eruptions and landmark magic (proposal with open questions); D-015 terrain fields are the sim's input.
- WG-008: `Geography.CleanCoast` sinks one-cell spikes and islands under 5 cells and fills one-cell notches (≤ 3% land
  change, tested on 12 worlds). WG-009: landmass ids (largest first) and coast distance per region.
- RENDER-002: Red Blob noisy coastlines; the land fill and the inked shore share the same per-edge lines.
- WG-010: `plateau` op and landform classes (D-016). WG-011: `volcano` op; volcanoes are summits, 60% active.
  Contract **v6**: `mesh.landform`, `volcanoes`. Web: landform tint, placeholder volcano marks.
- Tests: 79 engine, 13 web.

**Goldens**: engine **0.6.0 → 0.7.0** (coast cleanup) **→ 0.8.0** (landforms, volcanoes, template retune).

**Review** (`docs/devlog/2026-12-12-render002-gallery.jpg`, `…-render002-coast-zoom.jpg`, `…-wg010-gallery.jpg`):
coastlines no longer show cells; ranges read as mountain chains in twin kingdoms and archipelagos. Weak: the great
continent's central highland still classes as one mountain mass; landform tints show the cell grid; volcano marks are
tiny. Tuning was stopped on purpose: Blake asked for far more detail ("zoom in until I can see a home"), which changes
the resolution everything is tuned at (see next entry).

**Deep zoom (Blake's answers)**: keep the continent ~2,000 km across but zoom to ~1 m per pixel; build the zoom
framework now (M1.5) with towns and homes as soon as M3 places settlements; realistic look close up. Plan in D-017
and the ZOOM backlog. **Next**: ZOOM-001 (km-based templates, ~40k-cell world mesh), then ZOOM-002 tiles.

## 2026-12-12 (session 7, cont.) — Deep zoom: terrain tiles and the realistic close-up
Blake: "Go" on the deep-zoom plan (zoom framework now, realistic close up).

**Shipped**
- ZOOM-001: world scale fixed and exported (1 unit = 1.25 km, elevation × 5,000 m); WORLD_BIBLE "Scale".
- ZOOM-002: `TerrainDetail` samples a continuous elevation field (barycentric over the mesh's Delaunay triangles +
  fractal simplex detail below the mesh spacing, ridged in mountains) into 256² tiles with a shared 1-px border, zoom
  0–13. Water cover follows the triangle corners (lake surface from the new `Hydrology.Level`). Binary format:
  258² uint16 elevations, then 256² cover bytes. API `/api/worlds/{seed}/tiles/{z}/{x}/{y}`, world cached per seed,
  ETag + compression. Contract **v7** (scale and tile constants in `map`).
- ZOOM-003: web `TileLayer` streams the visible tiles centre-first, cancels requests that scroll away, keeps coarser
  tiles as placeholders. `shadeTile`: elevation colours, rock on steep slopes, sand at the shore, sea by depth,
  NW hillshade with relief exaggerated when zoomed out. The atlas cross-fades out between 400 and 200 m/px; rivers are
  redrawn at true width (15–300 m, at least a pixel). Max zoom ~0.8 m/px.
- Tests: 82 engine (tile seams, tile vs world agreement, golden tile hashes), 19 web.

**Goldens**: engine **0.8.0 → 0.9.0** (`Hydrology.Level`, contract v7) plus new tile hashes.

**Review** (`docs/devlog/2026-12-12-zoom003-levels.jpg`: seed 42 fit, 110 m/px lake, 100 m/px volcano massif,
1 m/px): the first pass made mountains smooth fog and whole highlands snow; fixed with ridged, height-scaled detail
and a 3,300–3,600 m snow line. Weak: tiles take 60–130 ms, so a fast zoom shows coarse placeholders for a second or
two; at 1 m/px a straight crease can show along a mesh triangle edge; rivers are drawn on top and do not sit in
valleys; ground is bare until ground cover (ZOOM-004).

**Next**: ZOOM-006 close-up polish (speed, creases, river valleys), CLIM-001 temperature, WG-012 reefs.

## 2026-12-12 (session 7, cont.) — Close-up polish (ZOOM-006)
**Shipped**
- Speed: tiles are 23–32 ms in a Release build (the 60–130 ms earlier came from a Debug API). The coarse field is
  sampled once per world onto a grid (half the cell spacing), so tiles no longer search the mesh per pixel.
- No creases: the grid is read with Catmull-Rom (C1), and ridged noise uses a soft |n| so broad crests are rounded.
- Rivers (D-018): `Rivers.Trace` replaces the web's tracer; contract **v8** exports the courses. Tiles fade detail into
  valley floors around each course and cut the bed to its surface. Web: rivers drawn from the export; foam on shores.
- Tests: 84 engine (river surfaces never rise; beds at or below the surface in tiles), 17 web.

**Goldens**: engine **0.9.0 → 0.10.0**.

**Review**: zoomed a river, the inlet coast and the volcano on seed 42. First valley attempt cut narrow trenches
where the detail noise was high and left the river above the ground where it was low; fading the detail across the
valley fixed both. Straight lines at 1 m/px turned out to be ridged-noise crests, fixed with the soft |n|.

**Next**: ZOOM-007 animated water (Blake asked for it during this session), ZOOM-008 meanders, CLIM-001.


## 2026-12-12 (session 7, cont.) — Animated water (ZOOM-007)
**Shipped**
- Engine **0.11.0**: tiles carry water depth (D-019 format: three float32 ranges, then uint16 elevations and depths
  quantized per tile). Valleys rebuilt: a river's surface stays under the detailed ground across its valley and above
  the sea; every river's carve is a min over the ground, so confluences are smooth and no river raises a levee.
- Web (D-019, `water.ts`): one shader library for all water. Sea: 22 dispersive waves in travelling groups, drifting
  slicks, whitecaps, caustics, lapping swash and rolling surf. Lakes: calmer wind ripples and gusts. Rivers: current
  stretched eddies and foam lines carried at a speed set by width (fast middle, slow banks, flow-map advection), pools
  and riffles with white water, gravel shallows, wet banks. A shared clock keeps motion visible at every zoom.
- Tiles draw land sprite, rivers, then water, so rivers end under the real shoreline.
- Tests: 86 engine (new: rivers are the lowest line of their valleys, seeds 1 and 42), 22 web.

**Goldens**: engine **0.10.0 → 0.11.0** (depth channel, tile format, river surfaces and carving).

**Review** (`docs/devlog/2026-12-12-zoom007-water.jpg`: seed 1 reef sea, seed 42 river at 0.5 m/px, seed 1's 74 m
river). Fixed along the way: sub-pixel caustics speckled the shallows; rivers ran along a valley side, then on a levee
where the detail noise was low; star creases at confluences; rivers continued out over the sea. Weak: river courses are
still straight between cells (ZOOM-008); riffle white water is a texture, not physics.

**Next**: ZOOM-008 meanders, CLIM-001 temperature, WG-012 reefs.

## 2026-12-13 (session 7, cont.) — Meanders (ZOOM-008)
**Shipped**
- Engine **0.12.0** (D-018 amendment): `Rivers.Trace` walks each Catmull-Rom course and swings it into meanders from a
  new `"meanders"` stream: bends ~12 river widths apart (≥ 875 m), irregular in size and spacing with near-straight
  reaches, rounded and leaning downstream (third harmonic), on a belt that wanders over several bends. Ends taper, and
  a tributary ends exactly on the meandering river it joins.
- Valleys are carved along the course with its bends averaged out, flat across the meander belt: a floodplain the
  river winds over, with smooth walls (carving along the bends themselves scalloped the walls).
- Export: 1,375 → 17,800 river points on seed 1; strength rounded to 0.01, so the world JSON is 1.40 MB (< 1.5 MB).
  The atlas strokes one point per bend. Tile times unchanged on the same tiles (z13 median 51 ms).
- Tests: 88 engine (new: courses wind, never cross themselves, tributaries end on their river; the valley test checks
  against the bed two bends downstream), 22 web.

**Goldens**: engine **0.11.0 → 0.12.0** (meandering courses and valleys).

**Review** (`docs/devlog/2026-12-13-zoom008-meanders.jpg`: seed 1 confluence at three zooms). First pass was an even
sine wiggle in scalloped valleys; now irregular runs of bends on flat floodplains. Weak: floodplains are perfectly flat
(no texture), and land tiles near rivers take 50–100 ms, slower than the 23–32 ms noted in ZOOM-006 (that figure was
for cheaper tiles); worth a profiling pass.

**Next**: CLIM-001 temperature, WG-012 reefs, a tile performance pass.

## 2026-12-13 (session 7, cont.) — Weak spots: tile speed, floodplain texture
**Shipped**
- Engine **0.13.0**. Tile time near rivers 42–61 ms → ~29 ms median (best-of-5 on tiles along seed 1's first 12 rivers,
  z8/z10/z13). Profiled first: carving was 20–35 ms, noise 10–20 ms. Fixes: one valley segment per bend instead of per
  point (the averaged course is smooth at that scale); channel segments looked up in a fine grid; octaves longer than
  64 pixels summed on a lattice every 8 pixels (aligned to the zoom's global pixel index, so tiles still join) and read
  back bicubically.
- Floodplains keep 45% of the relief instead of being dead flat; a 25 m-banked channel cut to the surface keeps the
  river lowest (D-018 amendment).
- Tests: 88 engine, 22 web; the valley test still holds on seeds 1 and 42.

**Goldens**: engine **0.12.0 → 0.13.0** (lattice detail sums round differently; textured floors; channel carve).

**Review** (`docs/devlog/2026-12-13-tiles-floodplains.jpg`: seed 1 confluence at z10 and z12). At 12% the floors still
read as flat at z10–12; 45% shows texture while the valley stays legible. Weak: course polylines look faceted at
z12+ (points every ~150 m); z8 tiles are still ~35 ms.

**Next**: CLIM-001 temperature, WG-012 reefs.

## 2026-12-13 (session 7, cont.) — Temperature and snow (CLIM-001)
**Shipped**
- Engine **0.14.0**, contract **v9** (D-020): `Climate` draws each world's latitude (stream `"climate"`, centre
  10°–55°N) and gives every cell a mean annual temperature: quadratic in latitude at sea level, minus 6.5 °C/km.
  Exported per cell (`temperature`, 0.1 °C) with the snowline at the map's north and south edges.
- Web: snow on tiles above the snowline, up to 500 m lower on north-facing slopes (snow streaks down shaded gullies),
  none on cliffs; the fixed snow at 3,600 m is gone. Gallery seeds: 1 is subarctic (snowline 2.1–3.3 km, an ice cap on
  its 4 km massif), 1337 has snow-capped peaks, 7 and 42 are warm with bare summits.
- Tests: 91 engine (higher is colder within a latitude band, north colder, snowline = −6 °C exactly, latitude varies
  between worlds), 22 web (snow only above the snowline).

**Goldens**: engine **0.13.0 → 0.14.0** (new stream and fields; terrain and tiles unchanged except the export).

**Review** (`docs/devlog/2026-12-13-clim001-snow.jpg`: seed 1337's range at z4, seed 1's snow edge at z9). The first
snow edge followed contours too evenly; adding aspect made it ragged and believable. Weak: temperature ignores the sea's
moderating effect and wind (HYD-002 / CLIM-003 territory); the parchment atlas does not show climate yet.

**Next**: WG-012 reefs (warm shallow sea, now possible), HYD-002 rainfall, CLIM-002 biomes.

## 2026-12-13 (session 7, cont.) — Coral reefs (WG-012)
**Shipped**
- Engine **0.15.0**, contract **v10**: ocean cells at most 60 m deep, within two steps of land, in water with a mean
  annual temperature of at least 22 °C hold reefs (`Geography.Reefs`, no randomness, so no new stream). Exported as
  `reefs` (cell ids). Seed 42 (tropical) has 132 reef cells, seed 7 has 56 on its warm southern coasts, 1 and 1337 none.
- Web: an engraver's stipple of shoal dots on one global hex lattice, jittered by a stable hash with a quarter of the
  dots left out, drawn under the land so the inked shore stays clean.
- Tests: 92 engine (reefs only in warm shallow sea near land; the same coasts chilled by 10 °C grow none; a cold world
  has none), 23 web (stipple is stable, seamless and stays in its cells).

**Goldens**: engine **0.14.0 → 0.15.0** (export only; tiles unchanged).

**Review** (`docs/devlog/2026-12-13-wg012-reefs.jpg`: seed 42 at regional zoom). A plain lattice showed the cells'
straight edges; jitter and dropped dots fixed it. Weak: reefs only exist on the atlas; the realistic close-up has no
reef colour yet, and river mouths (fresh water, silt) still grow coral.

**Next**: HYD-002 rainfall (wind, rain shadow), CLIM-002 biomes, then reefs in the close-up water.

## 2026-12-13 (session 7, cont.) — Rainfall and rain shadows (HYD-002)
**Shipped**
- Engine **0.16.0**, contract **v11** (D-020 amendment): a prevailing wind per world (trades or westerlies by latitude,
  turned by the new `"wind"` stream) carries moisture from the sea; windward slopes are wet, the land behind mountains
  dry. Rainfall exported per cell (mm a year); flux is now rain-weighted (`Hydrology.Rain`) and fractional.
- Gallery seeds: land median 740–1,085 mm, 5th to 95th percentile ~270 to ~2,000 mm. River counts stay close to before
  (seed 7 gains rivers on its wet slopes, seed 1 loses some in its rain shadow); seed 42's export is 1.37 MB.
- Tests: 95 engine (wind follows latitude; mountains are ≥ 1.5× wetter 50 km upwind than downwind on seeds 1 and
  1337; every drop of rain on land reaches the sea through the drainage), 23 web.

**Goldens**: engine **0.15.0 → 0.16.0** (rivers follow the rain, so courses, valleys and tiles change).

**Review** (`docs/devlog/2026-12-13-hyd002-rainfall.jpg`: rainfall, yellow dry to green wet, with rivers and mountain
dots, on the four gallery seeds). The first calibration dried every interior to semi-arid within ~400 km; letting the
land return 65% of its rain to the air keeps interiors temperate except behind ranges. Seed 42 now has no confluences
(short island rivers), so the meander test checks seed 1337 instead. Weak: the atlas doesn't show rainfall yet (that
comes with biomes); no subtropical desert belt beyond rain shadows.

**Next**: CLIM-002 biomes (temperature × rainfall), then ZOOM-004 ground cover so the close-up shows them.

## 2026-12-13 (session 7, cont.) — Biomes (CLIM-002)
**Shipped**
- Engine **0.17.0**, contract **v12** (D-021): twelve land biomes from temperature, rainfall and terrain, exported per
  cell, with a traits table (food, timber, game, stone, ore, fish, movement, defense, concealment) for the sim.
  Gallery mixes: seed 1 temperate forest and grassland with an ice cap, seed 42 tropical forest and savanna, seed 1337
  forested windward coasts and dry grass and desert behind its ranges.
- Web (Blake: "soft tints and symbols, if not too chaotic"): the atlas land is now a smooth GPU wash of biome tints
  darkened by landform, clipped to the noisy shore, so polygon steps are gone from the elevation shading too. Inked
  trees (round crowns, conifers in boreal and temperate rain forest) on a sparse jittered lattice, lone savanna trees,
  marsh tufts; none hang over the shore.
- Tests: 97 engine (tropical biomes only where warm, ice only above the snowline, alpine only on mountains, deserts
  drier than grassland drier than forest, one traits row per biome), 25 web (wash blending).

**Goldens**: engine **0.16.0 → 0.17.0** (new export field; terrain and tiles unchanged).

**Review** (`docs/devlog/2026-12-13-clim002-biomes.jpg`: seeds 1337 and 42 at fit). The first pass drew trees twice as
dense and read as a dark scribble at fit; half the density with bigger, fainter trees reads as texture far out and as
trees close up. Weak: the close-up terrain still ignores biomes (ZOOM-004); mountains have no icons yet; forest edges
follow cell boundaries.

**Next**: ZOOM-004 ground cover (forests, grass, rock, snow, beaches, reef shallows close up), mountain icons.


## 2026-12-13 (session 7, cont.) — Forests of individual trees (ZOOM-004)
**Shipped**
- Blake: "dense forests… no two trees should be the same… palm trees by the water down south, taller pine trees up
  north." Close up, every forest is now individual procedural trees (D-022): 24 species with niches over temperature,
  rainfall and wetness (spruce, fir, larch, Scots pine and birch in the north; krummholz at the treeline; oak, beech
  and maple; willow, alder and poplar along water; cypress, holm oak, olive and stone pine where it is warm and dry;
  tropical broadleaves that sometimes flower, rare giant emergents and understorey palms in rainforest; mangroves on
  wet tropical flats; acacias on savanna; coconut palms on warm beaches; date palms at desert water; scrub).
- Each tree is a hash of its lattice point and the world: species (niche × a grove pattern per species), size, height,
  lean, colour, form. Ten crown forms are drawn procedurally on the GPU (spire with whorls of branch tips, open pine
  tufts with branches between, leafy lobes with leaf clumps, lacy crowns with sky through them, streaked willows,
  flame-textured columns, flat umbrellas, feathered palm fronds that arch and droop), lit like the hillshade, and each
  casts its silhouette (trunk, crown, palm star) to the south-east with a penumbra that widens with height.
- Ground cover by climate on every tile: desert sand and stony ground, straw to lush grass with rain, fen, tundra,
  scree, green floodplains, beach sand from grey gravel to white tropical sand, mangrove mud, coral heads in warm
  shallow seas; from afar, forests are canopy of the same cover and colour, so the forest doesn't change when trees
  appear. The view zooms on to 15 cm a pixel.
- Engine **0.18.0**: tiles carry rainfall, height above the nearest river or lake (HAND) and distance from a river's
  water per pixel. Floodplains rise at most ~8 m above their river (they were up to 45% of the local relief, so rivers
  on plains ran in 20 m trenches with rock-wall banks).
- Tests: engine (river pixels are their own drainage, bank 0; tile rain follows the climate within 10% median; banks
  end at 25 m), web 32 (cover limits: none in water, rivers, above the treeline, under snow or on cliffs; galleries in
  dry country; hundreds of distinct trees a hectare; conifers in the cold, only palms on warm beaches, date palms at
  desert water; deterministic per world; each lattice point on exactly one of two neighbouring tiles).

**Goldens**: engine **0.17.0 → 0.18.0** (tile format gains three planes; floodplains lower; world export unchanged but
for the version).

**Review**: screenshots at 4 m to 0.15 m a pixel of boreal forest (seed 1), temperate broadleaf (1337), tropical
coast with palms and coral lagoon (42), savanna, a steppe river with its gallery woods (1). First pass: stunted
krummholz filled the whole boreal belt and shadows (45°, full height) streaked everything; krummholz now only within a
degree of the treeline, shadows 0.7 of the height and lighter, spruce less spiky, a 3.2 m lattice and denser packing of
big crowns so temperate and tropical canopies close. Tree planting takes ~6–13 ms a tile. Second pass (rainforest,
Mediterranean, treeline, river mouth, the z12→z13 step): the far canopy palette was ~10% lighter and greener than the
trees it hands over to, so it popped at 1.9 m/px; it is now matched (46,66,31 vs 45,63,30 measured). Palm leaflets
fade out once they are under 2–4 px apart instead of shimmering.

![Palms on a beach, 0.2 m/px](devlog/2026-12-13-zoom004-palms.jpg)
![Palm coast against rainforest, 1 m/px](devlog/2026-12-13-zoom004-palm-coast.jpg)
![Rainforest with flowering emergents, 0.3 m/px](devlog/2026-12-13-zoom004-rainforest.jpg)
![Temperate forest and clearings, 1.8 m/px](devlog/2026-12-13-zoom004-temperate.jpg)

**Next**: mountain icons and labels on the atlas; ZOOM-006 close-up polish (ground detail past z13).

## 2026-12-13 (session 7, cont.) — Mountain icons and range names (RENDER-006)
**Shipped**
- The atlas draws relief the way an engraver would: side-view peaks over every mountain cell, lit from the north-west
  with the south-east faces shaded and hatched, taller where the land is higher, snow-capped above the snowline;
  low mounds over hills; one great peak at each range's summit and a drawn volcano (crater, lava and smoke when
  active), each with clear ground before it. Forest symbols leave the mountains to the peaks.
- Engine **0.19.0**, contract **v13**: `ranges` (name, cells, summit cell and name) and a `name` for each volcano.
  Ranges are connected areas of ≥ 12 mountain cells. Names come from a naming language invented per world (D-023):
  e.g. seed 42 "Likpulnum", "Saktim Peaks", "Leskutlom Range"; seed 7 "Plit Mountains", "Mount Liplam"; seed 5
  "Sniwhûk Mountains". A first draft gave "Punpun", "Lô''a'", "Xorxorfzir"; the rules in D-023 fixed those.
- Names on the map: range names in spaced capitals on a gentle arc along the range, constant size on screen, shrinking
  to fit at the continent view and shown only where they fit and miss each other; summits and volcanoes in italics
  with their height in metres below the peak, or beside it. Names fade out with the atlas.
- Tests: engine 105 (ranges are whole mountain areas, largest first, peaking at their highest cell; names are new,
  4–10 letters, fully spelled, different per world, deterministic); web 39 (relief marks only on hills and mountains,
  north to south, summit tallest with a clearing, snow only above the snowline; arcs follow axes, clamp at 40°, bend
  with the range but ease to 30°; letters centred and spaced).

**Goldens**: engine **0.18.0 → 0.19.0** (world export gains ranges and names; tiles unchanged but for the header).

**Review**: seeds 1, 7, 42 and 1337 at the continent view and zoomed to ~1 km and ~430 m a pixel. First pass:
peaks every 6.5 units read as texture and hill marks as birds, so peaks are now 10 units apart and up to twice the
size, hills sparser; range names at 50° and 60° of bend were hard to read, now 40° and 30°; a thick halo made a
ribbon, now thinner and translucent; summit names lost every collision to the range name's whole bounding box, now
each letter claims its own box and summit names try below, east, then west.

![Seed 7 at the continent view](devlog/2026-12-13-relief-atlas.jpg)
![Seed 1, the summit of the Sazh Mountains and the volcano Zuducsab, ~430 m/px](devlog/2026-12-13-relief-summit.jpg)

**Next**: RENDER-003 atlas styling (paper texture, coast ripples), region and sea names (needs the M3 cultures for
realms; seas and lakes could be named now), CLIM-003 seasonal weather.

## 2026-12-13 (session 4) — Plan: seamless zoom and natural terrain
Blake, testing on his phone: zooming is too laggy, the far and close views look so different it feels like
teleporting, rivers have semicircles around them, elevation and mountains don't show, trees grow too high. He asked
for a researched plan instead of more features.

**Shipped**: [PLAN-seamless-zoom.md](PLAN-seamless-zoom.md) (measurements, causes, how map apps stay seamless, a
four-phase plan, decisions for Blake, targets) and two benchmark scripts in `tools/perf/` (`zoom.js`, `profile.js`).

**Measured** (seed 1, phone-size window): one zoom-in fetches 633–805 tiles, aborts 346–584, downloads 69–83 MB;
10.4 s of a 19 s zoom is main-thread script, 6.2 s of it colouring tiles pixel by pixel; 2.6 s waiting for shaders
to link; 5–16 fps with the CPU slowed 4×.

**Parked**: RENDER-003 atlas styling (coast ripples, shelf tint, paper grain, browned edges) as a git stash on
Blake's computer, pending decisions 1 and 5 of the plan. Not committed.

**Next**: Blake's decisions (plan §7), then Phase A: ZOOM-010 tile choice, ZOOM-012 shaders, ZOOM-011 tile cache.

## 2026-12-13 (session 5) — Seamless zoom, Phase A and the GPU terrain
Blake said yes to all five plan decisions and "go ahead and execute".

**Shipped**
- ZOOM-010/011: tile level by rounding, requests once the zoom has held still 150 ms (6 in flight, centre first), an
  LRU cache of ready tiles (96 on touch devices, 256 elsewhere), parent and child tiles standing in until a tile is
  ready, which then fades in over 180 ms.
- ZOOM-016 (D-024): terrain coloured on the GPU from per-tile data textures; the per-pixel JavaScript is gone. The
  climate rules, hash and value noise are ported exactly; side-by-side screenshots at 8 views match the old render.
- ZOOM-012: the close-up's shaders are linked in the background at start (`KHR_parallel_shader_compile`) from the
  exact sources Pixi will link, so the browser's program cache already holds them on the first zoom-in (link time
  300–750 ms each → 1–8 ms). All shaders are GLSL ES 3.00: ANGLE blocks twice per link on WebGL 1 shaders.
- ZOOM-014: rivers built once; the minimum on-screen width moved into the vertex shader.
- No hit-testing under the viewport (Pixi tested every shape on each pointer move): pan 40 → 60 fps.
- ZOOM-015 (D-025): tile format v2, 12-bit predicted elevation, half the bytes; immutable versioned tile URLs.
  **Engine 0.19.0 → 0.20.0**: tile bytes changed (world and tile goldens updated deliberately; worlds themselves
  are unchanged apart from the version string). ZOOM-013 (workers) deferred: not needed for now.

**Measured** (seed 1, phone-size window, CPU slowed 4×; before → after): 633 → 264 tiles fetched, 584 → 28 aborted,
69 → 15 MB; zoom steps 5–16 → 27–58 fps, long tasks 1.2–2.9 s → ≤ 0.12 s per step; zoom out 11 → 39 fps. Main-thread
script for a zoom-in 10.4 → ~2 s.

**Next**: Phase B: ZOOM-017 the always-loaded coarse levels, then RENDER-010 (the far view becomes the same terrain).

## 2026-12-13 (session 5, cont.) — Phase B: one picture at every zoom (ZOOM-017, RENDER-010)
**Shipped**
- RENDER-010 (decision 1): the atlas layer is gone (biome wash, relief and forest symbols, inked shores, river
  strokes, the close-up fade and its modules `biomes.ts`, `relief.ts`, and most of `cells.ts`). The shaded terrain
  is the map from the whole-continent view down to trees; names, the cell overlay and the frame sit on top. Far
  zooms are seen through a light haze (aerial perspective, up to 18%), and relief is exaggerated by at most 12×
  (was 30×, which crumpled the far view); RENDER-011 replaces this with multi-scale relief. STYLE_GUIDE updated.
- ZOOM-017: zooms 0–3 (57 tiles) load when the world opens and are never evicted.
- Engine fix, **0.20.0 → 0.21.0**: past the map's edge the coarse fields extrapolated (Catmull-Rom beyond the grid),
  so bottom-row tiles at zooms 1–3 had elevation ranges up to 63,000 units and the 12-bit levels crushed their
  on-map part into flat bands. The grid now holds its edge value. Only pixels outside the map change; tile goldens
  and the version string in world goldens updated deliberately.

**Measured** (same bench): 379 tiles, 25 MB (the base and the now-visible far zooms add ~110 tiles); 27–59 fps;
long tasks up to ~0.2 s at z12–13 (CPU tree planting, ZOOM-019).

- ZOOM-018: once the view has held still 200 ms, the next zoom down is fetched for the middle half of the view.
  On arriving at each new level in the bench, 40–53% of its tiles are ready (was ~0; target 50%); zooming back
  out finds every level ready. Cost: 470 tiles, 28 MB (from 379, 25 MB). A one-tile ring around the view as well
  reached ~40% for 643 tiles and 40 MB and slowed frames: dropped.

- ZOOM-019 (D-026): trees on zooms 11–13, coarser tiles planting a hash-thinned subset of the same trees, each
  fading in as its crown passes ~2 screen pixels; planting moved to a Web Worker. Canopy colours darkened ~22% and
  canopy coverage filled out (×1.5) to match the drawn forest's measured colour, so a z12 stand-in and its z13 tile
  agree within a few levels. Bench at tree zooms: 29–37 fps (17–30 with planting on the main thread).

**Next**: Phase C: RENDER-011 multi-scale relief, RENDER-012 treeline and altitude belts.

## 2026-12-13 (session 5, cont.) — Phase C: mountains (WG-020, RENDER-011, RENDER-012)
**Why**: mountains were smooth domes (~550 m of local relief) over the mesh's 12 km triangles.
- WG-020 (D-027), **engine 0.21.0 → 0.22.0**: the drainage relief grid (2 km, stream power, rivers as outlets) gives
  branching valleys and sharp ridgelines; river valleys widen with the height of their walls; detail noise is
  erosion-damped (each octave weakened by the slope of the ones before, `SimplexNoise.SampleWithGradient`) and ridged
  only below 3 km. Tried and dropped: valleys along every drainage link (straight canals between cells) and stronger
  ridged noise (a maze of worms). New test: median local relief in mountain cells ≥ 800 m within 2.5 km on seeds 1,
  7, 42, 1337 (was 509–601 m). Tile and world goldens updated deliberately. Mountain tiles 17–40 ms end to end.
- RENDER-011: hillshade exaggeration 1× to 30 m/px, at most 6× (was 12×), contrast growing with height.
- RENDER-012: treeline at +2.5 °C, ~1,300 m below the snowline (was ~540 m); cold species' bands moved up with it and
  trees stunt over the last few degrees; alpine meadow then scree above; rock sooner on steep high faces; snow patchy
  at its line and blue-grey in shadow. Tests: nothing grows above the treeline; trees just below it are < 0.6 as tall.

Seen at 700, 100 and 25 m/px on seeds 1, 7, 42, 1337: ranges read as real at 700 and 100; at 25 m/px slopes are
still soft (WG-021).

**Smart App Control** is enforcing on this PC: freshly built engine DLLs in the repo's `bin` folders are blocked for
anything I start, so tests and my API copy ran from builds in a scratch folder (same code; Blake's own runs work).

**Next**: WG-021 crags close up, HYD-010, RENDER-013.

## 2026-12-13 (session 5, cont.) — WG-021: gullies (engine 0.22.0 → 0.23.0)
- Close up, mountain slopes were soft blobs. Gullies now run down them: noise stretched 2× along the downhill
  direction of the drainage relief, as V-shaped grooves (|n|), at ~1.5 km to ~190 m. The direction is blended from
  three fixed orientations (0°, 60°, 120°) weighted by how well each matches the local slope, so gullies bend with the
  terrain without seams; they fade out on gentle ground. Not damped by the slope-erosion term (that flattened them).
- Tried: 3× stretch and twice the depth: hair-like streaks that swallowed the big forms. The ~90 m octave cost
  z9–z10 tiles ~20 ms for detail of a few pixels: dropped.
- Test: the median across-slope / down-slope curvature at 7.6 m pixels is ≥ 1.33 in mountain cells (1.50–1.54 now,
  0.96–1.05 without gullies). Warm mountain tiles 26–42 ms end to end. Goldens updated deliberately.

## 2026-12-13 (session 5, cont.) — HYD-010: rivers without discs or corners (engine 0.23.0 → 0.24.0)
- Discs (D-028): the plan blamed valley pieces of jumping width. Tapering them and smoothing the widths changed
  nothing on screen, so that was reverted. The real cause: height above drainage was measured from the *highest*
  river surface reaching a point, so a tributary's valley end made a disc of 'river level' ground at every confluence,
  drawn as fen and riverside forest. Now the lowest river counts (in a river's own water, that river).
  Test: within 40 pixels of the eight longest rivers, land at river level yet over 150 m from water is 0.5–0.6% of
  land (was 52–58%; bar 2%).
- Corners: channels follow a Catmull-Rom curve through the course points, four pieces a step.
- Not done: gravel bars and the far-zoom meander drop (part 3 of the plan's item); no visible need yet.

## 2026-12-13 (session 5, cont.) — RENDER-013, part one
- Blocky grass patches: the shader's `vnoise` and the planter's `noise` (kept identical) are now gradient noise with
  a quintic fade instead of value noise. Seen at 3–300 m/px on four seeds: patches are organic blotches.
- Colour bands at 30–300 m/px came from rain stored in 16 mm steps. The tile encoder now dithers rain over 2×2
  blocks and the shader reads it at block corners, where linear filtering averages the block back to 4 mm: bands
  gone (seen on seed 1 at 40 m/px). The shader half is committed (harmless on undithered tiles); the encoder half
  and engine 0.25.0 are **uncommitted**: Smart App Control now blocks the freshly built golden-test DLL, so the tile
  goldens can't be regenerated here. Blake: `CHRONICLER_UPDATE_GOLDENS=1 dotnet test tests/Chronicler.Golden.Tests`
  from `engine/`, then commit.
- Production preview served at :4173 for the phone test (Phase D).

**Next**: land the RENDER-013 engine half; rock strata, scree and beach marks; Phase D phone test and QA-TRIM.

## 2026-12-13 (session 5, cont.) — RENDER-013, part two; Phase D review
- Rain dithering committed unverified at Blake's request (engine 0.25.0); **the tile golden is stale** until
  regenerated on a machine where the golden-test DLL may run.
- Shader: rock in strata (bands by height, wavering, from ~8 m/px), speckled scree on steep cold slopes below the
  crags, wet sand below a wavering waterline and a faint wrack line on beaches. Seen on seeds 42, 7, 1337 (old tiles).
- Gradient noise turned forest clearings into evenly spaced polka dots at 6 m/px: clearings now mix two octaves and
  are rarer (planter and shader alike); they read as scattered glades.
- QA-TRIM pass on the web: every export is used; `shadeTile`, `closeUpFade` and the atlas layers were already gone.
- RENDER-003 stash reviewed: it edits `biomes.ts` (deleted) and the old `MapRenderer`; its sea tint and ripples are
  superseded by the water shader. Paper grain and vignette could return as an overlay — Blake's call; stash kept.

**Next**: regenerate the tile golden; Blake's phone test on the production build; decide the RENDER-003 stash.

## 2026-12-13 (session 5, cont.) — WEB-001 world page states
- The world page renders at once and loads the world itself: an ink ring drawn and redrawn while the engine works,
  then the map, or a message in plain words (engine not answering, no such world, a different schema version) with a
  Try again button. Loading moved out of `+page.ts`: SvelteKit 3 awaits promises a load returns, so the page could
  never show a spinner. The header's own `{#await}` needs a `{:catch}`, or Svelte rethrows into the 500 page.
- Phones (≤ 640 px): the header keeps name, seed and the two controls on one line, with 2 rem tap targets.
- Smoke tests (D-029): `npm run test:e2e`, 4 tests in ~4 s, engine stubbed; added to CI after the build.

## 2026-12-13 (session 5, cont.) — CORE-004 word seeds
- `/w/dragonfall`, the seed box and `chronicler gen --seed dragonfall` all take words (D-030). Numbers are unchanged,
  so no world changed and no version bump. Checked: CLI (Dragonfall = dragonfall = 2060782359, `bad!` refused with
  the rule), API (`The Grey Marches` served, `bad!` 400), smoke test forging "The Grey Marches" (URL encoded once).
- The seed box no longer asks phones for a number keypad.

## 2026-12-13 (session 5, cont.) — QA-004 gallery; two seeds crashed the tile server
- `node tools/gallery/gallery.cjs [webUrl]`: 24 fixed seeds (the M0 four, numbers spread over the range, four word
  seeds) and 24 random ones, four pages at a time, into a self-contained `artifacts/gallery/gallery.html` and
  `gallery.png`. Failed worlds are captioned in red and make it exit 1. ~4 minutes on fresh seeds. A CI job (after
  the engine and web jobs) runs it against a real API with software WebGL and uploads the sheet; **not yet seen
  running in CI** (no `gh` here).
- Its first run found seeds 9999999 and 271828182 returning 500 for the world and every tile: a river point lay past
  the relief grid (`TerrainDetail.Relief`, outlet marking). Clamped; regression test. Worlds that built before are
  unchanged.
- Tile goldens for 0.25.0 regenerated after all: a fresh Debug build of the golden tests was allowed to run. World
  hashes change with every version (the document carries it); the tile change is the rain dither. All 67 Worldgen
  tests pass.
- 46 of 48 worlds drew (the other two were the crash above); every one looks like a map, no empty or broken sheets.

## 2026-12-13 (session 5, cont.) — QA-001 terrain metrics; coast cleanup converges (engine 0.26.0)
- `TerrainMetrics.Measure(world)` in `Chronicler.Quality`: land ratio, landmasses, largest share, slivers, edge
  contact, coast complexity. Tests: exact values for all-ocean and all-land variants of a world; generated worlds
  have no slivers and coasts more complex than a disc. `chronicler batch` writes them as CSV for seeds 1..N (the
  CSV half of QA-003): 300 worlds in 24 s. Table and proposed bands in QUALITY.md.
- The metric found slivers (4 on seed 1): `CleanCoast` made one pass over a snapshot, and a sunk spike or filled
  notch can leave a new one beside it. It now repeats until a pass changes nothing (≤ 8). 0 slivers in 300 worlds.
  World output changes where that happened → 0.26.0, goldens updated (seed 42's tiles unchanged).
- Edge contact correlates with the tile crash fixed earlier: 126 and 166, the two worlds most cut by the map edge,
  are the ones whose rivers ran past the relief grid. Those maps look like fragments: QA-002 should reroll them.
- Tests: Core, Geometry, Worldgen (67), Golden pass; Smart App Control blocked the Peoples, Export and Quality test
  DLLs on the final build (Quality passed on the build before, which differs only in the version string).

**Next**: QA-002 gates with deterministic retry (edge contact ≤ 0.05 first); Blake: should an archipelago be several
similar islands?

## 2026-12-13 (session 5, cont.) — QA-002 terrain gates (engine 0.27.0, schema 14)
- Terrain rerolls until it passes: land ≥ 0.15, edge contact ≤ 0.05, no slivers, twin kingdoms two similar lands,
  a great continent one (D-031). 16 of seeds 1–300 reroll, the most four times; worlds that passed keep their roll.
  The land floor started at 0.2 and moved to 0.15 after looking at seed 108 (a fine sparse archipelago).
- Tests: every gallery seed and 126 (cut by the edge on its first roll) pass the gate and reroll identically twice
  over. Worldgen 72, Core, Geometry, Peoples pass.
- **Not checked here**: Smart App Control blocked the new `Chronicler.Export.dll`, so the Export and Golden tests did
  not run and **the goldens are stale** (0.27.0, schema 14): `CHRONICLER_UPDATE_GOLDENS=1 dotnet test
  tests/Chronicler.Golden.Tests`. `contract.ts` was regenerated by a CLI built a moment before the version bump; its
  `ENGINE_VERSION` was then set by hand (it had read 0.19.0, so CI's drift check had been failing). The rerolled
  worlds were not looked at (the API rebuild was blocked too).

## 2026-12-13 (session 5, cont.) — QA-003 batch report
- `chronicler batch [--count 500] --out <dir>` writes `terrain.csv` and a self-contained `terrain.html`: per
  archetype, mean and max attempts, the share of first rolls failing each gate, generation p50/p95, and histograms
  of every metric on a shared scale. 500 worlds in 37 s (AC < 60 s), single-threaded (`Parallel` is banned).
- To report first-roll failures, `GeneratedWorld.TerrainRolls` keeps every roll's metrics (the last is the world);
  `TerrainMetrics.Failures` names the gates a roll fails. World output unchanged.
- Seeds 1–500 (0.27.0): edge contact is the only gate that fires on a first roll: 4.6% of worlds (great continents
  6.5%, twin kingdoms 6.7%, archipelagos 0%); mean attempts 1.06, max 4.
- The golden-test and Export DLLs were allowed to run this time: goldens regenerated for 0.27.0 (seed 42's tiles
  unchanged), all engine tests pass, and `contract.ts` matches the generator.

## 2026-12-25 — The map in 3D, detail at every zoom (engine 0.28.0)
Blake: zooming goes "from no detail to sooo much"; grass, rock and mountains don't work close up; should the world be 3D
with camera rotation and height? Yes: straight down stays the default, and the same land can now be tilted and turned.

**Why the middle was empty**: three gaps on top of each other. The engine had no shape between the 2 km relief grid and
~30 m but plain noise; the ground shader's patterns all lived below ~5 m a pixel; and colouring everything every frame
left no budget to add more.

**Engine**
- Branching gullies, rolling plains, ragged coasts, natural lake shores, creased crags (WG-022/023/024, D-032).
- Rivers used to stop at the mesh's coast, which the detailed coast can leave kilometres away: some ended in a forest, and
  their valley floors filled the sea bed into white terraces. Courses now run on into the water, which comes up the
  channel to meet them. New test: every river ends in water or on another river.
- Tiles carry 14-bit heights (12 showed as terraces). 45–66 ms a tile.
- World output changes throughout: goldens regenerated.

**Web**
- three.js replaces PixiJS (D-033). One finger or the mouse drags, pinch or wheel zooms, twist or right-drag turns, two
  fingers up or down tilt; keys: arrows, +/−, Q/E, R/F. A compass, a 3D/2D button and Fit lead back. The view is in the
  address bar.
- Each tile's ground is painted once (RENDER-004, D-034), with patterns from the largest a pixel holds down to blades of
  grass (RENDER-014) and rock, scree, turf, sand and snow as materials (RENDER-015).
- Trees and boulders are solid (D-035); names project onto the land.
- Bug found by the new camera tests: three.js's `lookAt` read the camera's position from the frame before, so the ground
  slid under the pointer while turning.

**CI**: the engine job runs on Linux, Windows and macOS, comparing the same golden hashes (OPS-001).

**Screenshots**: `docs/devlog/2026-12-25-3d-map.jpg`.

**Checked**: all engine tests (124), web unit tests (44), lint, types, build and the 4 browser smoke tests; drag, wheel,
right-drag, keys, buttons, pinch and two-finger tilt in a real browser; the 48-world gallery. **Not checked**: frame
rate on a real GPU or phone (this session only had software WebGL).

**Next**: Blake's phone test of speed and feel; QA-TRIM; RENDER-003 (grain and vignette: keep or drop?); archipelagos as
several similar islands?

## 2026-12-25 (cont.) — A living land: plates, erosion, water, air, speed (engine 0.29.1)
Blake: "phenomenal"; archipelagos should mix island sizes, grain and vignette are dropped; make the world more realistic, run
better, use game techniques, consider a game engine; and "lake coloring needs more detail".

**Game engine?** No (D-036): Unity and Godot start slower on phones and would run the same shaders. We take the techniques.

**World**
- Plates drift; closing edges raise ranges and island arcs, parting ones open rifts (WG-026). Stream-power erosion then
  carves the land, so ranges branch and valleys grade to the sea (WG-027). D-037.
- Archipelagos: a main island, a few middling, many small, in clusters (WG-025). Cold coasts break into fjords and
  skerries; low country is gentle (WG-028). Deltas are left as WG-029.
- River valleys were trenches of one width that looked like roads at 100–300 m a pixel; low sides now spread over
  kilometres and differ from bank to bank.

**Look**
- Lakes (RENDER-020, D-038): shelves, depths, weed, drifting currents, and a colour from their country. The sea gets the
  same shelves.
- Haze over low country, warm towards the sun; cloud shadows; a sky, and tilt up to 78° to see it (RENDER-018).
- Trees shrink into painted woods by distance; there was a straight line at the tile's edge (RENDER-017).
- Rock is measured along the slope, so cliffs aren't smeared (RENDER-019). Wave crests bend; they wove like cloth.
- Bug: a dark ring round some crowns seen from above.

**Speed** (software renderer at 390×780, ms a frame, so only the ratios mean anything)

| View of seed 3 | Before | After | What did it |
|---|---|---|---|
| Whole map | 262 | 46 | rivers straight from point to point far out, no hidden ripples: 233 → 25 |
| Lake, 120 m a pixel | 140 | 142 | richer water at the same cost |
| Forest from above, 1 m a pixel | 101 | 99 | better rock at the same cost |
| The same, tilted 60° | 205 | 215 | more trees, haze by height; the grid below pays for it |

- After those numbers the ground's grid was halved except on the closest tiles: 460k → 153k triangles at phone density, and
  about 1.5× the frames on top.
- Resolution follows the frame rate while moving, full when still; 30 frames a second at rest (PERF-001, D-039). Add
  `?fps` to the address for a meter.
- Tiles are fetched, decoded, packed and planted in two workers (PERF-002).
- Bug: from the 17th world on, the engine made the whole world again for every tile (1.5–2 s instead of ~70 ms): the full
  cache's 5% trim rounded to no worlds, so nothing ever left it. It now keeps the 8 worlds last asked for, and requests that
  arrive together share one build. The gallery's growing load times gave it away.
- A new world opens in 0.4–1.2 s, was 1.2–2.2: the relief flood no longer queues the open sea. Tiles of 12 worlds are
  byte-identical, so the engine version stays.

**CI**: the engine matches its hashes on Linux, Windows and macOS. The gallery job timed out drawing four software maps at
once; now two, and a slow one no longer loses the sheet.

**Screenshots**: `docs/devlog/2026-12-25-living-land.jpg`.

**Checked**: all engine tests (127), web unit tests (50), lint, types, build, the 4 browser smoke tests; dragging and
zooming with the meter on; lakes in seven worlds, far and near; the 48-world gallery. **Not checked**: a real GPU or phone.

**Next**: PERF-004 Blake's meter readings; RENDER-021 hills' own shadows; WG-029 deltas; then names for seas, lakes and rivers.

## 2026-12-25 (cont.) — Hills cast shadows, rivers build deltas (engine 0.30.1)
Blake: do the second and third of the proposed items (he can't run it now, so PERF-004 waits for him).

**Shadows (RENDER-021, D-040)**: ranges shade the valleys to their south-east at every zoom, and trees and boulders standing in the
shade are darker. The engine works them out, looking from each pixel towards the sun at three scales, so nothing depends on the tile
and there are no seams (tested). Tiles gained a sixth byte plane and take about 15% longer to make (~70 ms).

**Deltas (WG-029, D-041)**: about 7 worlds in 10 have at least one, some six. One to five arms fork over marsh with lagoons, behind a
sandy rim, and reach 20–45 km. A river that cannot run on through its new land builds none.

**Seen on the way**
- Surf covered every shallow the size of a pixel or so, which turned lagoons white and fringed gentle coasts broadly; it now keeps
  to the shoreline, judged from how fast the bed falls. Lagoons and river mouths are silty and calm.
- River valleys within 4 m of sea level were painted as beaches far inland; now only ground no river or lake keeps wet is.
- At mouths without a delta the river's valley ran on under the sea and showed as a dark disc of silt: open sea has no drainage now.
- The planes a tile is painted from leave the graphics card once it is painted (256 KB a tile).

World output changes (new rivers, coasts and tile format): goldens regenerated.

**Screenshots**: `docs/devlog/2026-12-25-shadows-deltas.jpg`.

**Checked**: all engine tests (132), web unit tests (50), lint, types, build, the 4 browser smoke tests, the 48-world gallery.
**Not checked**: a real GPU or phone.

**Next**: PERF-004 Blake's meter readings; names for seas, lakes and rivers; CLIM-003 seasonal weather.

## 2026-12-26 — Mountains with cliffs and character (engine 0.31.0)
Blake: the mountains look clean, and should stay so, but need more realism: some cliffs, sharper edges, more variety.

**Land (WG-030, D-042)**
- Cliffs, up to ~280 m high, where hard beds of rock crop out, with benches above them. The beds dip and give out after a few
  kilometres. Ground steeper than 55° went from about 3% to about 12% of the mountains, 2–4% in the smooth places and 18–20% in the craggy ones.
- Ranges differ: some have knife-edge crests over scooped valleys, others stay worn and round, in regions of ~100 km, sharper
  up high and in the cold.

**Drawing**: rock shows on steep faces with thin snow on ledges, shaded faces are less black, close-up rock looks less like
tiles, and cliffs near the middle of a tilted view get a finer mesh. High peaks no longer show black where the sky should be.

**Seen on the way**: sharp crests grew rows of spikes. A crest's slope flips at its edge, and finer gullies were steered by it, so
the two sides did not meet; they follow the rounded slope now.

**Cost**: a tile takes 76–85 ms to make instead of 60–75. Tilted mountain views draw several times more triangles, which nearly
doubled their frame time in software rendering with 8 fine patches (the slow-device setting); a phone's is unknown (PERF-004).

**Test changed**: `Mountain_slopes_are_gullied_downhill` now leaves cliffs out, and its limit went from 1.33 to 1.15. The new land
measures 1.28 and 1.19 (the old 1.50 and 1.43), because benches and sharp crests bend slopes lengthwise too; without gullies it
is about 0.8. New test: every world has cliffs, and craggy places have far more than smooth ones.

World output changes: goldens regenerated.

**Screenshots**: `docs/devlog/2026-12-26-mountains.jpg`.

**Checked**: all engine tests (135), web unit tests (51), lint, types, build, the 4 browser smoke tests, the 48-world gallery.
**Not checked**: a real GPU or phone.

**Next**: PERF-004 Blake's meter readings, a tilted range first; names for seas, lakes and rivers; CLIM-003 seasonal weather.

## 2026-12-26 (cont.) — Clean mountains (engine 0.32.0)
Blake: the mountains still look a little wormy and streaky (he circled the parallel ledges); change how they are generated.

**Why they did**: the ledges were steps in height repeated every 280 m and 75 m, and the streaks were gullies drawn by noise, as deep
for their width at 4 km as at 200 m.

**Land (WG-031, D-043)**: water now wears the mountains on a 500 m grid, and slopes are rebuilt evenly from the valleys up. Clean
faces, sharp ridges, bowls and spurs; rock walls where the stone is hard (about 6% of mountain ground is steeper than 50°). The
ledges, the fine gullies and the creased crags are deleted.

**Drawing**: snow ends at a ragged edge on steep rock instead of fading; bands in the rock only show when wide enough not to be
stripes. The finer cliff mesh is gone, so tilted mountain views are back to about 125 ms a frame in software rendering (from ~225).

**Seen on the way** (smooth land shows what rough land hid)
- Slopes at a tile's edge were read a quarter of a sample short, which drew a thin line around every tile.
- Exactly level spots kept their height while noise moved the land around them, which left 100 m pillars on summits and saddles.
- The sky could still be missing in the corners at 60° of tilt: it shows from 50° now.

**Cost**: a world's detail takes about 3.3 s to prepare instead of about 1 s, once per world; tiles are quicker (60–85 ms).

**Tests**: the gully test is back to its original form and limit (1.33; now 1.55 and 1.78), undoing the last entry's loosening. The cliff test
now counts ground over 50° and compares the craggiest tenth of places with the median, as walls are fewer and bigger.

World output changes: goldens regenerated.

**Screenshots**: `docs/devlog/2026-12-26-clean-mountains.jpg`.

**Checked**: all engine tests (135), web unit tests (50), lint, types, build, the 4 browser smoke tests, the 48-world gallery.
**Not checked**: a real GPU or phone.

**Next**: PERF-004 Blake's meter readings; names for seas, lakes and rivers; CLIM-003 seasonal weather.

## 2026-12-26 (session 5) — Closer to real
Blake: take pictures, compare with real life, and make it more realistic with what games use; work until 10 am, plan, then plan again.

**Plan**: light, lowlands, mountains again, woods, deserts, sea and shore, then speed and trimming, then a fresh look (BACKLOG, "Closer to real").

**Light (RENDER-022, D-044, engine 0.33.0)**: the old light was a grey factor on the colours. Now a warm sun 35° up, a blue sky and a
little bounced light add up in linear light, and each pixel knows how much sky it sees: gorges and the feet of walls are darker,
crests open. Trees and waves use the same sun. Haze is bluer and takes the blue out of the land behind it first.
- The faint line at tile edges on the whole map is gone: tiles now overlap by 8 pixels, so nothing is guessed at their edge.
- Tiles cost what they did (65–95 ms).

**Lowlands (WG-032, D-045, engine 0.34.0)**: the water that wears the mountains now wears the plains. They have low hills and branching
valleys, and woods follow the brooks and rivers as they do from the air, instead of lying about in blots.
- River woods no longer end at a straight line where the valley does: ground dries out away from the river.
- Fjords have no row of islets down the middle any more: the drowned river's bed was kept above water.
- New test: brooks run through low country, and wet ground is the low ground.

**Woods (RENDER-023)**: the round clearings are gone. Woods thin out high above the brooks and open where the groves' own pattern is
thinnest, so every edge is ragged at every size, for four noise lookups fewer per pixel and per tree. Stands differ more in colour, darker by the
water, yellower on the spurs. On wide views low hills are drawn gentler than mountains, or the new lowlands would drown the ranges.

**Mountains (WG-033, D-046, engine 0.35.0)**: where it is cold, valleys are troughs with broad floors and steep sides, and their heads are bowls, as ice
leaves them. Scree gathers in the hollows under crags instead of lying everywhere. Walls are no longer paint stretched downwards:
rock is drawn on the wall itself, angular blocks within blocks, at every distance.
- Cost: walls add about half to a frame in software drawing; elsewhere nothing. On a real GPU it is one to three texture reads.
- The gallery now fails when a shader doesn't compile: the map would just stay empty, and no other check would notice.

**Deserts (WG-034, D-047, engine 0.36.0)**: they were flat tan ground, 10 to 20% of the land in many worlds. Now wind heaps sand into long dunes with steep lee
sides, in some regions; in others red rock stands in mesas. Dry riverbeds run through both, lined with bushes, and basins below the sea's
level, which were painted as beaches, are salt pans.
- About a tenth of a desert is sand sea, the rest stony plain, as on Earth, where it is about a fifth.
- New test: dunes fall more steeply than they rise along the wind, and a small share of the ground stands in walls.

**Sea and shore (RENDER-024, D-048, engine 0.37.0)**: the sea was a weave of ten waves; it is now a wind sea of 64, with swell in groups, whitecaps on the crests that
heap up, and a glitter path under the sun. Low coasts have beaches with a ragged edge, not a strip that ended in a straight line: the brooks' map of
wet ground, which has hard edges, counted sand as mud. Mangroves are rarer, cold coasts lost their tropical turquoise rim.
- Open sea is four times quicker (603 to 144 ms a frame in software drawing): the sea bed was drawn in full under water nobody can see through.
- Crowns no longer look draped: leaves are laid over a crown's surface instead of straight down. Pale willows no longer grow in rainforest.
- `terrain.ts` did four jobs in 900 lines; it is now `ground.ts` (the paint), `rock.ts`, `sea.ts`, `easel.ts` (drawing into textures) and 230 lines of its own.

**Speed (PERF-005, D-049, engine 0.38.0)**: everything between a click and a picture was timed, and the dearest parts cut.
- A terrain tile takes about a third less time (~80 to ~55 ms on average). The world differs by less than the eye can see, but it does differ, hence the version.
- The page gets a world as soon as it is generated, in about a second, not after the 4 s its terrain takes to prepare; that goes on meanwhile, and the
  spinner stays until there is ground to show. Before, a blank sheet could stand there for a moment.
- Script per frame: 6 ms to under 2 ms over mountains. Each tile now keeps the height ranges of its quarters, sixteenths and so on instead of searching them.
- The land's own shading hardly counts in a frame any more; the rest is triangles and pixels, which only a real GPU can tell about.
- No unused exports or public members are left. `TerrainDetail.cs` (1,300 lines) is split by job.

**Trees (RENDER-025, D-050)**: the second plan of the day began with what looked worst, everything close up. Crowns are now masses of leafy boughs instead of smooth
domes on sticks, conifers taper, and the painted woods beyond them are made from the same leaves, so the line where drawing ends hardly shows.
- Stands are thinner (a tree used to stand every 3 m), conifers wider, greens less emerald.
- Frames in software drawing: forest 5 to 10% quicker than before, with about as many triangles; one view, very close to a jungle, 10% slower.

**Ground close up (RENDER-026)**: turf is drawn from the texture of foliage too (tussocks of two sizes, dry patches), for fewer sums than the noise it replaces.
Scree is broken rock instead of a smooth grey. Boulders are as pale as the scree they fell from and no longer cling to walls, where they were black dots.

**Rivers (RENDER-027, engine 0.39.0)**: a river's width grows with strength^1.5 instead of strength, so a great river is 150 m wide and bends more
broadly than a stream. Bends are drawn on along the course as well as swung to its sides, which makes loops of what were zigzags. The channel has a bed:
deep outside a bend and shallow inside, where it rises into gravel bars. Trees along brooks and rivers end raggedly, not on a contour.
Low plains were beach however far from the sea (sand in tiger stripes all over two deltas): the engine now knows how much sea lies within
400 m, and low country without it is wet ground, with woods and fen. Brooks drawn as water were dropped: they run under trees.

**Mountains again (WG-035, D-051, engine 0.40.0)**: seen as bare relief without colour, the mountains were short random ridges, many of them running exactly north or
east, with fine scribbles on top. They are now worn by the same water at every size, so a range has a crest, the crest throws out spurs, and the valleys between them
join and widen. The code that drew gullies by noise is deleted.
- Truer in numbers too: half the ground in high mountains is steeper than 30°, a tenth steeper than 47°; the highest corner of world 21 falls from 7,400 m to 5,100 m.
- Steep faces have ribs and ledges (they were smooth between gullies). Deserts have low hills, not worn valleys: sand and dust fill them.
- A world takes 4 to 5 s to prepare (it took 4 to 6.5 s). Close-up tiles take a third less time, since the hills too now come off the lattice there (D-049).
- Names of summits stood where the coarse map has its highest cell, which could be a valley. The engine now finds the top nearby (`/api/worlds/{seed}/summits`),
  and the heights written there are the ground's.

**Crests, plains and the sea's bed (RENDER-028, engine 0.41.0)**: looked at the new mountains again, wide and close.
- Crests of high ranges are jagged, with ribs and pinnacles that break the snow; ranges of rolling country stay round.
- Low country had hills everywhere. Now there are true plains between them.
- The sea is calmer (its swirls looked like hair), and hills are shaded more softly at middle zooms.
- Bug: where the eroded land ends, a step ran along the coarse grid's squares. It showed as a staircase in shallow seas and cut fjords and islands off
  straight. Relief now eases in from flat ground, and glacier valleys end over ~4 km of seabed. Some islets that stood on that step off fjord coasts are gone.
- The spur test took one world at a time, about 45 cells each, and one world's median strays by 0.05, so it failed for no fault of the terrain. It now
  takes three worlds together (252 cells): 1.16 against a limit of 1.15, where ground without spurs has 1.11. The margin is thin.

**Surf and clouds from afar (RENDER-028)**: surf was drawn up to 8 times too wide when zoomed out, an even white line around every coast. Past ~50 m/px only
some stretches show it, and past ~400 m/px none does. The shadows of large clouds could have a dead straight side: gradient noise follows its own
squares. The small clouds now lie askew to the large ones and bend them, with as many noise lookups as before.

![Worn mountains, a range with snow, a desert coast, a delta](devlog/2026-12-26-worn-mountains.jpg)

Trim: no unused functions, uniforms or C# members found; an empty `lib/index.ts` deleted; HANDOFF brought up from engine 0.19 to 0.41.

Speed, engine 0.41.0: a world takes 4.3 to 5.9 s to prepare, a run-to-run spread of up to 0.9 s; the seabed pass makes no measurable difference. Tiles take as long
as at 0.40.0, and so do frames in the software renderer.

Left for later (WG-036): pools that a delta cuts off from the sea are still drawn as sea, with surf and beaches.

**Checked**: all engine tests, web checks and browser tests; the QA-004 gallery at engine 0.41.0 (48 of 48 worlds load, none looks broken; made just before the
surf and cloud change); screenshots of six worlds from about 8 to 300 m/px.
**Not checked**: a real phone or graphics card. Everything here was seen on a software renderer, so frame rates are unknown (PERF-004).
**Next**: PERF-004 (Blake's `?fps` readings); names for seas, lakes and rivers; CLIM-003 seasonal weather.

## 2026-12-26 (session 6) — Pools and names of waters

**Pools (WG-036, D-052, engine 0.42.0)**: hollows behind the shore that lie below the sea were drawn as sea, with surf and white beaches in the middle of plains. Water
that cannot reach the open sea is now a lake. In 39 windows of 62 km on the coasts of seven worlds, such false sea fell from about 350 to 20 km²; what is left lies behind bars
thinner than the ~375 m grid. Tiles take as long to make as before.

**Names of waters (WG-037, contract v15)**: `Waters` finds the lakes and parts the sea into seas, gulfs, bays and straits; `Placenames` names them and the larger rivers in
the world's language, after the names it gave before, so ranges, summits and volcanoes keep theirs. A river's course now follows the branch with the most water, so the name belongs
to the greater river where two meet; the bends of the rivers moved a little for it. On the map waters are pale and slanting over a dark halo, seas in spaced capitals. A river's
name lies beside it where it runs straightest in view. The names take about 4 ms of a frame while the view moves (software renderer, phone-sized page), most of it
writing letters. Stamping letters from a cache saved only a fifth of that and was left out.

**Fewer names (Blake: "too many names")**: a name now shows only where its feature is wide enough at full size, and keeps 100 px (rivers 60, summits 20) clear of the names
before it; a river needs 260 px of its course in view. The biggest come first, so a whole map shows four to six names and the rest come in as you zoom.

**Checked**: all engine tests, web checks and browser tests; screenshots of eight worlds; the QA-004 gallery (48 of 48 worlds load). It showed names of seas running out over the map's
frame, so a name's line is now shortened until it lies on the map; the gallery was not made again after that, four whole maps were looked at instead.
**Not checked**: a real phone or graphics card.
**Next**: PERF-004 (Blake's `?fps` readings); CLIM-003 seasonal weather; names that read better.

## 2026-12-26 (session 7) — Surfaces and light

**Surfaces (RENDER-029, D-054)**: close up, rock was a picture of light and dark that looked the same from every side. It is now a normal map: each block leans its own way and is lit
by the real sun and sky, in the shade by the sky alone. The grain of grass, gravel and snow is lit the same way. Snow, rock and sand wetted by the waves shine, and they and the sea mirror our
own sky by direction where they had one constant colour. Light from the sky is blue from above and olive from the side, where land throws it back. Bright snow and glints
roll off to white instead of clipping. Leaves were tried with a shine and lost it again: it looked like grey dust.

**Bug, older than this**: crowns hanging over the shore glowed pale green. The land left those pixels see-through for the sea to fill, but the crown kept the sea out, so the page behind
the map showed through.

![Rock and sea, before (left) and after](devlog/2026-12-26-surfaces.jpg)

Speed in the software renderer: the whole-range and wide views take a few per cent to a fifth longer a frame, bare rock close up about a fifth (~297 to ~357 ms on four processor cores). A graphics
card does this kind of sum far more easily, but that is a guess until PERF-004; if a phone falls behind, `Pace` draws the moving view coarser, as before.

## 2026-12-26 (session 7) — Living volcanoes

**Volcanoes with craters (WG-038, engine 0.43.0)**: volcanoes were worn peaks like any other. Each now stands as a steep cone with a crater ~800 m wide and ~240 m deep on the worn mountain. The first try
had straight gullies out to 9 km and looked like a spoked wheel; the cone now ends 6.5 km out, its gullies fewer and bent, and the real valleys start below it.
Only ground near volcanoes changed. `/summits` gives a volcano's crater instead of the highest point near it.

**Fire and smoke (RENDER-030, D-055)**: active volcanoes hold a lake of lava under a drifting crust, light their crater's walls red, and have melted the snow around it to ash. Smoke drifts ~5 km downwind. A touch
of glow spills from lava and from the sun on water. A volcano that is its range's highest peak showed two names; it now goes by its own.

![Mount Islos and others](devlog/2026-12-26-volcanoes.jpg)

Speed in the software renderer: no measurable difference in ordinary views; the glow, forced on, adds up to 12 ms to a 175 ms frame.

## 2026-12-26 (session 7) — Mist

**Mist (RENDER-031)**: it lies up to 200 m deep over brooks and on level ground, in banks that drift with the wind, where more than ~400 mm of rain falls a year. The amount in the way grows as the view tilts. Rivers and
lakes lie under it too. Close by there is none, so drawn trees never stand out of it. First tries: height above the brook alone gave thin veins in the mountains and, on plains, a hard edge
where a river's valley ends; the rain limit began at 80 mm, which put mist over dry country. Each tile now keeps its drainage picture on the graphics card (256 KB a tile).

![A forest valley, plains, a lake country and rainforest](devlog/2026-12-26-mist.jpg)

Speed in the software renderer: about 5% more a frame in tilted views.

**Not checked**: a real phone or graphics card; everything in this session was seen on a software renderer. The glow is the first thing to go if a device falls behind, then sharpness.
**Next**: PERF-004 (Blake's `?fps` readings, now with more to draw); CLIM-003 seasonal weather; names that read better.

## 2026-12-26 (session 7) — Lava

**Lava (RENDER-032)**, after Blake's "Lava could be way better". The lake was an even net of bright lines in pink walls. Now rafts of crust drift from where the melt wells up to the far shore; some break into slabs, gas
tears holes, the edges stay open. Melt is coloured by its heat, the walls are sooty and lit where they face the lake, and sparks fly over the spring. Two streams run down the gullies and crust over on their
way; up to four older flows lie black. Trees keep off all of them.

![A volcano with streams, the lake from above, a snowy cone, a crater](devlog/2026-12-26-lava.jpg)

Speed in the software renderer: a volcano in view costs about 10% more a frame, straight over the lake about 13%; elsewhere nothing to speak of. **Not checked** on a phone or graphics card.
**Next**: PERF-004 (Blake's `?fps` readings); names that read better and stay on the map; CLIM-003 seasonal weather.

## 2026-12-27 (session 8) — Small faults (engine 0.44.0)

**Beaded gullies**: volcano flanks had rows of dark notches. The fine relief is damped where the ground is steep and read back from a grid every eight pixels; a volcano's gullies are narrower than that grid, so their steepness
came back as beads. The slope handed to the fine relief now leaves the gullies out. Lava still follows them: its courses measure the ground themselves.

**Names that read aloud (WG-039)**: "Uych Mountains" and "Schugpazh Peaks" are gone. Sounds are now weighted towards nasals, liquids and open vowels, two consonants meet only where a mouth runs them together, and a name holds
one marked vowel at most. A short list keeps out syllables that spell something rude. **Every name in every world changed**, so the goldens did too.

**Sea names on the map**: a steep sea's name was fitted to the map before it was turned to be readable, and turning pushed its end over the frame. Now it is turned first.

![Clean gullies; a world's names](devlog/2026-12-27-gullies-names.jpg)

## 2026-12-27 (session 8) — Frame time (PERF-005, D-057)

Measured what each part of the ground's shader costs by switching parts off in the running page: rock took a quarter to a third of a frame, clouds a tenth, mist a twelfth. Clouds, mist and gusts now come from one picture
drawn at the start (`weather.ts`), and the rock texture is read once or twice a pixel instead of up to six times.

| View (software renderer) | Before the surfaces work | Yesterday | Now |
|---|---|---|---|
| A range, tilted (seed 3) | 154-175 ms | 195-208 ms | 125 ms |
| Bare rock close up (seed 3) | 291-303 ms | 372 ms | 203 ms |
| A country from above (seed 21) | 42-45 ms | 65 ms | 51 ms |
| Woods and sea, tilted (seed 1000) | 243-247 ms | 269 ms | 205 ms |

A graphics card weighs things differently, so these say "faster", not how much on a phone (PERF-004). The view from high above is still a little slower than before the surfaces work.

## 2026-12-27 (session 8) — Towns, villages, roads and houses (PPL-TERRAIN, ZOOM-005, D-058; engine 0.45.0)

People live in the world now, from a dot on the continent down to a cottage. A town stands where its land favours it: farmland around, a river or a harbour, level ground that does not flood, a mild climate. A world has 100 to 200
towns, one of them the capital and one in seven a walled city; each has a name. Villages fill the country towns feed on, thickly in some valleys and hardly in others, and thin out into the wild.

- **Roads** join towns to their neighbours by the easiest way over the ground, share their ways, bridge rivers and keep out of the sea. Lanes join villages.
- **Fields**: great fields in one crop each, cut into furlongs of strips with hedges and balks between. None on steep, wet or dry ground. Woods give way to them raggedly.
- **Plans**: a village is a street or two of thatched cottages, sometimes with a church. A town has a market, a church, streets from its gates, blocks of houses, a wall with towers, and a castle on its highest ground if it is a city.
- **Houses** are drawn from one shape, one instance each; timber, tiles, windows and stone are worked out by the shader.

**A fault in the land, found through the towns**: a fifth of world 42's towns came out empty, because close up their ground was sea. The finest valleys (WG-035) were cut below sea level in low country near a coast, so land turned
to water as one zoomed in. A hollow now gets shallower the nearer its land is to the sea. Two of 457 towns in three worlds still stand on ground that floods close up.

![A capital, a bridge and fields, streets, a village](devlog/2026-12-27-towns.jpg)

Cost: finding the towns takes under a second, roads 2 to 3 s once, a tile about 10 to 40 ms more. In the software renderer a view over a whole city takes 235 ms a frame, about what woods and sea took yesterday; views without
houses cost what they did. **Not checked** on a phone.

## 2026-12-27 (session 8) — Dusk and night (RENDER-033, D-059)

A button over the compass turns day to dusk, dusk to night and night to day; the light changes over five seconds. At dusk it is low and red and the shade blue. At night the moon shines, stars come out, windows are lit, lava is the
brightest thing for miles, and a whole world seen from above is dark but for its towns.

![A range and a city at dusk; the city and a world by night](devlog/2026-12-27-dusk-night.jpg)

Names on land turn pale over dark at night. By day nothing changed; frames in the four benchmark views take 117, 202, 52 and 205 ms (before: 125, 203, 51, 205; software renderer).
**Not done**: the sun does not move, so shadows keep their places at dusk (D-059).

## 2026-12-27 (session 8) — Glaciers, rapids and waterfalls (WG-040, HYD-011, D-060, D-061)

**Glaciers.** Snow above the snowline becomes ice, which runs down the valleys and melts below it, as it does in life: each
node of the relief grid passes on what it gains (up to a metre a year) or loses, so a big catchment sends a tongue far down,
up to 1.5 km below the snowline, and a small one none. The ice fills its valley to a level, as a lake does, so peaks stand
out of it. World 3 has some 3,600 km² of it, world 1 2,400; worlds 7, 21 and 42 have next to none.

What makes ice look like a glacier and not like water is the trace of its flow: where two meet, the rubble on their edges
runs on between them as a dark stripe (a medial moraine), placed by how much ice comes from each side; the ice is streaked
along its way, cracked across it where it is steep, banded below, and dirtier towards its end.

![A trunk glacier with its moraines, an icefield from above, a waterfall in its gorge, a snowy volcano](devlog/2026-12-27-ice-falls.jpg)

**Waterfalls.** Rivers already came down in steps, but were drawn as ramps: where a river falls steeply, its own wide valley
further down had cut away the slope it falls over. The channel now follows the ground its valleys leave, and a drop of 6 m or
more over a step of its course is one fall, from whose foot it runs on level in a gorge. The five worlds measured have 30 to
310 of them, up to 55 m high (world 42, east of the middle). White water shows wherever a river runs steeply, churning on
below a fall. Rivers no longer run over glaciers.

**Bugs found on the way.** Glaciers showed that some mountain valleys were dammed: the finer relief is worn in blocks that
know nothing of the water coming in, so it built a crest up to 500 m high across a great valley near a block's edge. No spur
now rises above a great valley's floor by more than the valley's own sides. And lava runs over ice instead of under it.

**Cost**: a world takes 0.3 to 0.5 s longer to prepare (about 10%), wide tiles 7 to 10 ms longer each, close ones and frames
as long as before.

**Not done**: about half of the falls (32 to 63% by world) show less than half of their drop, mostly where another river's
valley has cut the ground lower. Where the course turns right at the foot of a fall a small dark gap can show. No icebergs,
nor lakes dammed by moraines.

## 2026-12-27 (session 8) — Falls to their full height (HYD-012)

The pool below a fall also dug away its lip, for each stretch of channel was cut with a round end upstream. It no longer is:
falls that show less than half of their drop went from 32 to 63% down to 3 to 24% by world.

The gap at the foot of some falls was no matter of bends, as the entry above has it: it lay where two tiles meet. A tile knows
heights only 2 pixels past its edge, so a fall across the edge was drawn at two slopes. The engine now serves the level of
every river along its course (`/api/worlds/{seed}/rivers`, ~40 kB), which the web takes beyond a tile's edge. Foam comes from
the same levels: it gathers at a fall and dies away downstream, where it used to end in a line. The falling water comes in
strands, frayed at the sides.

Shadows of trees at the edge of a gorge hung over it in mid-air; they now lie from the trunk down to where the tip falls.

![Falls in worlds 42 and 3](devlog/2026-12-27-falls.jpg)

**Next**: seasons.

## 2026-12-27 (session 8) — Seasons, and two old bugs (engine 0.47.0)

A second button turns the year: autumn, winter, spring, summer (RENDER-034, D-062).
- **Winter** depends on the place. Snow lies where the month is below freezing: all of a northern world but only the peaks of a
  southern one, more of it on slopes that face north and in hollows. Broadleaves stand bare, conifers carry snow, roofs too. Small
  lakes freeze over, with cracks and swept dark patches; large deep ones and mild coasts stay open; rivers freeze from the banks.
- **Autumn** turns broadleaves and larches gold, orange and russet, each tree its own colour, sooner in the cold. Wheat gives way
  to ploughland and stubble.
- **Spring** brings fresh green from the south and the lowlands up. Dry warm coasts are green in winter, and tropical savannas
  parched, for that is their dry season.

**Bugs found on the way.**
- Looking for a winter town, one lay in the sea, and so did 2 to 8% of the towns by world: they were chosen on the smooth ground,
  and the finer relief had cut it lower (D-063). None does now, in the eight worlds measured.
- Close up, 5 to 6% of the land in worlds 1 and 3 lay in full shade with the sun shining on it, and in some hill country whole
  tiles. The hills that cast shadows were the smooth ones, up to 200 m higher than the ground cut out of them. They are now the
  real ones; a tile takes about 4 ms longer.
- Rivers began up to 25 m wide with a blunt end. They now grow from a brook over their first 5 km; one that drains a lake leaves it
  at full width and level with it. Those had begun some way off, with nothing between them and their lake.

**Falling snow (RENDER-035)**: close up, snow falls where it lies: 8,000 flakes in a box of air 80 m across that goes with the eye. They
stand in the world, and one that leaves the box on one side comes in on the other, so none is ever made or removed.

**Speed**: a summer frame costs what it did. With the software renderer, dense forest close up took 427 ms (431 before), a town 193
(201) and hills at mid zoom 93 (94). Trees and shadows are only about 110 ms
of the forest's; most of the rest is ground, shaded and then covered. Trees and houses are now drawn first, so the depth test skips
the ground behind them (PERF-006): 386 ms in the forest, 167 in the town. Skipping trees out of view gained nothing, and is not in.

**Review**: the gallery of 48 worlds shows no broken one, but a closer look at the coldest (8, 99, 123456) found slabs and ridges of ice
with straight edges on their high plains. Ice filled every hollow on its way to a 2% slope, however wide, up to 2,100 m
thick in world 123456. It now fills hollows of up to 150 m and ends in deeper ones, at most 600 m
thick there (WG-042, **engine 0.48.0**), and the mountains under the slabs show.

**Not done**: the sea does not freeze, and the change of season is a cut from tile to tile, not a fade.

![Seasons](devlog/2026-12-27-seasons.jpg)

## 2026-12-27 (session 9) — Houses of what the land offers (engine 0.49.0)

Every town looked the same: limewash, timber and tile. Now a settlement builds with what lies around it (ZOOM-020, D-064).
- **Seven kinds of wall**: timber frames, logs, the country's stone, brick, mud, sods, and boards on stilts; **six of roof**: thatch, tiles, slate,
  shingles, sods, and flat ones of mud. Tiles lie flatter in the south, thatch is steepest in the wet south.
- **Why there**: logs where woods are near and it is cold, sods where it is cold and bare, stilts in warm wet woods, mud where little rain falls, stone by
  hills and along belts of good stone under the plains, brick in towns that have neither wood nor stone. Of the first 40 towns of world 42, 30 are mostly on stilts;
  world 123456 has seven different kinds in its first 40.
- **Churches, castles and town walls** take the best there is: stone, else brick; in log country a wooden church and a palisade.
- Stone houses have the colour of the rock around them (`countryStone` in rock.ts, shared with the ground), and towns painted from afar have the colour of their likely roofs.

**Also fixed**: towns in wooded country had a wood growing in their streets.

**Speed**: a log town took 86 to 92 ms a frame before and 86 to 88 now, a village on stilts 93 to 98 before and 81 now, a brick capital 109 before and 114 to 117 now
(software renderer, phone-sized window). Working out what a place builds with takes about 0.05 ms.

**Not done**: which kinds of building there are does not depend on resources yet (no mills, mines or fishing huts), nor does trade carry stone along rivers. From afar the
colour of a town follows the climate, not its actual houses.

![Mud and stone, logs, stilts, and a stone capital](devlog/2026-12-27-materials.jpg)

## 2026-12-27 (session 9) — Towns and villages that look grown (engine 0.50.0)

Blake asked for better detail and layout. Towns were round, with a bare round market and short rows of houses at every angle; villages were a cross of two streets with
loose boxes along them (ZOOM-021, RENDER-036, D-065).
- **Towns**: main streets run from the gates to a long market with a church at one end, a hall at the other and stalls between; houses line both sides. Cities have a ring street
  where an older wall would have stood. Blocks are closed by houses, with wings, garden beds and fences behind them; tall and narrow by the market, low and wide by the wall. Some blocks are churchyards.
  Houses follow the roads out of the gates, thinning out.
- **Outline**: an oval, bent differently for each town, that stops where the ground is too wet, low or steep. Doncerin (world 3) had a net of empty streets over low wet ground; its wall now runs along the edge of it.
- **Villages**: one street, two crossing, three meeting, or a green with the church on it. Each house has a fenced croft, often with a barn, a haystack and beds. Lanes come in at the end of a street, no longer through the crofts.
- **Houses**: chimneys, doors, shops with open fronts (lit at night), bars in the windows, shade under the eaves and under floors that stand out. Streets in towns are cobbled.

**Speed**: a frame takes 101 to 104 ms in the middle of Vatre (world 99; 90 before), 114 to 117 for the whole of Doncerin (104), 103 for a tilted view of Tankidir (world 42; 77), 98 for a
village (93): software renderer, phone-sized window, which feels every triangle. Chimneys, fences and gardens are left out where they are too small to see.

**Not done**: no quays or mills yet where a town meets water; the gates are towers with a gap, not gatehouses; market squares are flat paving, without a well or a cross.

![Vatre's market (world 99), Paban in the cold north (world 123456), a village around its green (world 3), and Vatre at night](devlog/2026-12-27-layouts.jpg)

## 2026-12-29 — Planning time: from cavemen to castles

Blake wants homes to follow evolution and to scroll through the world's past like a god who controls time. This session planned it and built nothing: [PLAN-time](PLAN-time.md), D-066.
- **Measured**: remaking the world for another year takes over 10 s, so the slider must never do that. A tile's ground is 43 to 189 KB, its people's part 2 to 40 KB.
- **Tried**: a throwaway history of 10,000 years on the cells of worlds 3, 42 and 99. Peoples spread, start farming on good soil, form realms, fight and break up, in 0.9 to 1.8 s and 141 to 413 KB a world.
- **Tried**: damming rivers. Every world has hundreds of places where it makes a lake.
- **Not known yet**: how long a phone takes to repaint a tile. Here it takes nearly as long as loading, in software. TIME-001 measures it first.

**Next**: Blake's three choices (plan, section 8), then TIME-001 to TIME-005: a working slider on the whole map.

![Prototype history of world 3](devlog/2026-12-29-history-prototype.jpg)

## 2026-12-29 (session 2) — The slider: 10,000 years to scroll through (engine 0.51.0, contract 16)

Blake answered the plan's choices, then asked for a much deeper simulation, and for nothing in it to be set in advance (D-067). Phase 1 of [PLAN-time](PLAN-time.md) is built: TIME-002, 004 and 005.
- **History** (`Chronicler.Sim`): people, trees counted one by one, harvests, mines, six ages, realms with every ruler by name, wars, faiths, plagues and eruptions, by decades.
  Every war, split, overthrow and collapse has its reason. The strong take over the weak; regions leave when what they hold against their ruler outgrows what the ruler can send.
- **What comes of it**, 24 worlds: about 530 realms a world, of which 4 reach the high age and last. In 8 of the 24 worlds none does.
- **The map**: a bar with the ages, a play button and one line of news. Camp fires spread, realms are washed over the land with their borders, towns wait until someone lives there.
  Tap a place for its ruler, wars and their causes, who does what, animals, homes, trees left, mines and faith. The year is in the address.
- **The list**: [SIMULATION](SIMULATION.md) has the maths (woods start to run out at about 44 people a km²) and 110 things to simulate, 46 of them in.
- **Found on the way**: with splits by chance, realms broke up at random. With mines but free trade, metal never caused a war; now buying it from a neighbour is a reason to want the mine.

**Limits**: close up, the map still shows its last year, with medieval towns even where history has none; nothing is felled, dug or walked there yet (phases 2, 3 and 6).
The 24 worlds were run by a scratch tool, not by `batch` (TIME-007). A history takes 1.6 to 2.1 s here. Not tried on a phone.

**Goldens**: worlds and tiles unchanged but for the version; `history-hashes.txt` is new.

**Next**: TIME-001 on Blake's phone, then TIME-010: trees that fall and leave stumps, and fields and houses that come and go.

![World 3 in the years 900, 4,440, 6,850, 8,100, 9,210 and 10,000](devlog/2026-12-29-timeline.jpg)
![On a phone: a camp, a hill fort no one rules, and a realm in its last year (world 42)](devlog/2026-12-29-timeline-card.jpg)

## 2026-12-29 (session 3) — A past closer to ours (engine 0.52.0, contract 17)

Blake: "More real life accuracy. Keep filling in that list." TIME-008.
- **Land**: worked soil tires and rests, watered fields in dry lands salt up, centuries run cold or warm, stores carry a wisely ruled realm over bad years, herders live off grass that no one ploughs.
- **Power**: every ruler has an age, an heir and a way to die. Thrones are disputed, houses marry and inherit, the beaten pay tribute, neighbours band together against the strong, seats are stormed.
- **People**: peoples grow apart and name things in their own tongue. 22 discoveries spread, great works are built, those who lose a battle flee.
- **Checked against records**: reigns last 15.3 years (Europe 14.5), 16% of rulers are murdered (about 15%), the largest capital has 45,000 people in the middle world of 24, 96,000 at most.
- **On the map**: the card tells all this, "Its chronicle" lists what befell one realm, the line of news opens that of the age, and a tap on an entry flies to the year and the place.
- **Found on the way**: checking the docs against the code showed capitals fed on less than half of what was meant, and the file could not hold a cell of over 41,616 people. Both mended, all numbers measured anew.

**Limits**: the history file grew to 453 to 873 KB in worlds 3, 42 and 99. Temple states hardly ever come up. Much is still *ours*, not measured: how grievances weigh, how far a realm can rule, how fast crafts are learnt.
Close up the map still shows its last year.

**Goldens**: histories changed, worlds and tiles only in their version.

**Next**: TIME-010, the close-up that follows the year.

![A realm's card, its chronicle, that of the age, and where one entry leads (world 3)](devlog/2026-12-29-chronicle.jpg)

## 2026-12-29 (session 4) — Places live: the close-up follows the year (engine 0.53.0)

TIME-010, and most of TIME-020. Move the slider while zoomed in, and the land changes under you.
- **Villages and towns** grow from their middle and shrink back. Fields spread with the people of the country around, and the roads between towns come with carts.
- **Trees** stand wherever no one has needed the land. Felled within the last 40 years, they leave a stump; where people left, saplings come up first.
- **Homes by age**: tents of hides where a band camps for some years, then huts, a longhouse here and there, halls, and today's houses. Walls start as palisades; churches and stalls come late.
- **How**: tiles hold for every year. Each spot carries a rank, and shaders compare it with two small pictures of the map, this year's and that of 40 years before (D-068, D-069).
  The rank adds under 1% to a tile, zipped (five tiles of world 42).
- **Found on the way**: a town first appeared whole, as its built-up land was marked all alike. It now falls off from the middle. The first camp was a single tent hidden under trees.

**Limits**: towns stand where the land favours them, not where the history's capitals happen to be, and a place always grows back the way it was. No mines, people or animals yet. Repainting while time runs has not been tried on a phone.

**Goldens**: tiles changed (the rank, and `Use` in towns); worlds only in their version, histories not at all.

**Next**: mines you can see, then people, herds, smoke and boats.

![A camp in 2520; a village in 8000 and 10,000; Tankidir in 7200, 8370 and 10,000 (world 42)](devlog/2026-12-29-places-live.jpg)

## 2026-12-29 (session 5) — Life: mines, people, herds, boats and smoke (engine 0.54.0)

More of the list in [SIMULATION](SIMULATION.md): 84 of 120 are in. More of TIME-020, most of TIME-050.
- **Mines** stand where the history has its ores: shafts under small roofs, heaps of broken rock, sheds and a track, on ground trodden bare. They show once people there know the metal (D-070).
- **People** walk the roads and streets, some with a pack horse, and work beside their houses and in the fields. At night most are gone. Wanderers stay near their tents, in hides; later clothes are of wool, some of it dyed.
- **Animals**: sheep, goats, cattle, horses, camels or reindeer by climate on the pastures; deer, antelopes or wild reindeer where no one farms.
- **Boats** off settled coasts, with a sail from the third age on.
- **Smoke** from hearths, more of it in winter, from mines, and from the fires between the tents.
- **How**: each creature goes to and fro between two spots, and the shader does it all (D-071). Picking them took 0 to 7 ms a tile.
- **Found on the way**: the sea is drawn a little nearer than it is, to clear its bed, and hid every hull.

**Limits**: no one arrives anywhere. A mine's sheds outlast its ore. Over a town at phone size, frames took no longer with life than without, but this machine draws in software at about one frame a second, so only a phone can tell (TIME-001).

**Goldens**: worlds and histories only in their version; tiles with villages or mines changed (their ranks).

**Next**: war and ruin (TIME-030).

![A camp in 2480; streets of Tankidir; an iron mine; sheep; a boat; a village (world 42)](devlog/2026-12-29-life.jpg)

## 2026-12-29 (session 6) — War and ruin

TIME-030, most of it. The web only; the engine and its histories are as they were.
- **War on the whole map**: an arrow from the attacker over the border, further in as the war goes on, for the eight deadliest wars of the year. A city just burnt glows for eight years.
- **War close up**: a stormed city and villages around it burn. For two years they smoke, then ash washes off, and within 40 years all is rebuilt. Where land was won, some villages burn and others are left alone.
- **Places people leave**: walls without roofs for some 120 years, soon under trees.
- **Colours**: Ucon and Kase, at war in world 42, had the same colour. Neighbours now differ where the 13 colours allow.
- **Cost**: working out a year for the close-up takes some 11 to 31 ms here, only when the year changes.
- **The sea close up** had faint crossing lines where it mirrors the low sky. Its waves are tripled in that mirror to show from high up; close by they now are not.

**Limits**: people still walk about in a burnt village. A stormed capital burns where the history has it, which need not be where the map shows its largest town (D-068). Not tried on a phone.

**Goldens**: unchanged.

**Next**: TIME-040, lava that flows and greens over, and rivers dammed into lakes; or TIME-020's quarries, mills and burial mounds.

![World 42 in 9,500 and 9,597; a village in 9,595, 9,597 and 9,625; one left to the woods](devlog/2026-12-29-war.jpg)

## 2026-12-29 (session 7) — Eruptions

TIME-040, first part. The web only.
- **An eruption shows** in the years the history has one: a tall dark plume for four years, lava down the flanks, a glow on the whole map, and villages around it burnt.
- **Then it cools**: red after a generation, black rock by the time a lifetime has passed, and green in patches from 200 years on (D-073).

**Limits**: every eruption of a volcano runs down the same way, and trees in the wider country around it do not burn. Not tried on a phone.

**Goldens**: unchanged.

**Next**: the history's side of it (volcanic soil), raiders and battlefields; then rivers dammed into lakes.

![Mount Nirdilun, world 42, in 9,630, 9,640, 9,665 and 9,850](devlog/2026-12-29-eruption.jpg)

## 2026-12-29 (session 7, continued) — Raiders, forts, battlefields and ash

TIME-030 and TIME-040, the history's side.
- **Raiders** come over the border and the sea when they go hungry (D-074).
- **Forts** go up where attacks keep coming. They gather at passes and borders by themselves, and show as small towers on the map for 300 years.
- **Battlefields**: crossed swords with a name and a year, for 250 years. The card of a place tells who fought there, and the chronicle lists the great battles.
- **Volcanoes**: small eruptions are common, large ones rare, and the rarest bring cold years to the whole world. Ash ruins fields, then makes the best soil.

**Checked** over 24 worlds against engine 0.54.0: as many realms and wars, the same reigns and lifespans, still two realms that reach the high age. One world was 94% one realm's for a time; the most before was 52%. Nothing forbids it, so it stands.

**Goldens**: engine **0.55.0** (every history), contract **v18** (`battle` in a war; forts; two more kinds of disaster).

**Limits**: close up there is no fort yet where the map shows one. A battle is named after the nearest town of today, which may not have stood then.

**Next**: forts you can see, then rivers dammed into lakes.

![World 42 in 9,200 and 9,600](devlog/2026-12-29-forts.jpg)

## 2026-12-29 (session 7, continued) — Great works you can walk up to

TIME-020. What the history says was built now stands in the country.
- **Forts**: a palisade, a tower on a hill of earth and two halls; where people cut stone, walls with towers and a keep. After 300 years no one guards them. Timber is gone a century later, stone stays as a ruin in the woods.
- **Temples** follow the faith: a hall with two towers for the sea or a river, a stepped hill for the mountain, the sun or the sky, an open fire between pillars, a ring of posts for the forest, a ring of stones for the dead.
- **Burial mounds** and **stone rings** from the older ages, still there at the end.
- **Going there**: tap a place and then its work, or a work in the chronicle, and the view flies up to it. The small towers on the map now stand where the forts do.

**Limits**: a palisade that has been left looks like any ruin until it is gone. No path leads to a work, and no one is at it. Walls, harbours, libraries and roads are still only words. Not tried on a phone.

**Goldens**: unchanged; one more endpoint (`/works/{number}`).

**Next**: rivers dammed into lakes; then goods that travel, with fairs and ports.

![Fort of timber, castle, its ruin, a temple of the sea, mound and stone ring in world 42](devlog/2026-12-29-works.jpg)

## 2026-12-29 (session 7, continued) — Valleys dammed into lakes

TIME-040, from Blake's first list ("rivers become lakes").
- **A hill comes down** across a valley and a lake fills behind it. Two in three burst within weeks, and the water drowns people down the river; a few stand for thousands of years (D-076).
- **Close up**: water that follows the valley, brown at the edge and deep in the middle, behind a bank of earth and boulders. The bank grows over with grass, then trees. When the dam bursts, it stays with a gap in it.
- **Going there**: from the chronicle, or from the card of the place.

**Checked** over 24 worlds against engine 0.55.0: realms, wars, reigns and lifespans are as before. The median world has 42 realms in the end instead of 24, within the same spread (5 to 92).

**Goldens**: engine **0.56.0** (floods kill, so every history differs), contract **v19** (`lakes`), one more endpoint (`/lakes/{number}`).

**Limits**: the lake appears full, and is gone at once. In winter it does not freeze. The river below is no lower while it fills. Not tried on a phone.

**Next**: goods that travel, with fairs and ports; quarries and mills.

![Lakes in world 42: from above, a fresh dam, one 4,000 years old, and one that has burst](devlog/2026-12-29-lakes.jpg)

## 2026-12-29 (session 7, continued) — Goods that travel

TIME-055, from the list in [SIMULATION](SIMULATION.md) (106 of 136 items are in).
- **Ten goods** go the cheapest way from where they are had to those who lack them: obsidian, grain, timber, salt, copper, iron, silver, furs, spices, wine. Ships are cheap, rivers dearer, wagons dearest (D-077).
- **Sea lanes, roads, markets and ports** are where many loads fall together. Lanes hug the coast until someone has a compass.
- **What it changes**: grain ships soften bad years, bare lands buy timber, harbours pass on crafts, faiths and plagues, merchants throw out lords, raiders and kings come for rich ports.
- **On the map**: dashed lanes with ships, roads with pack animals, a coin at each market. **Close up**: carts on the roads, and people at the stalls. The card of a place says what its market lives on, and the chronicle when it opened.

**Checked** over 24 worlds against engine 0.56.0: reigns and lifespans are as before. More realms (976 instead of 850) and wars (1,569 instead of 1,333), as rich ports are worth fighting for.
Fewer realms are left in the end (26 instead of 33), fewer faiths (12 instead of 21), since they cross the sea now, and fewer people (8.0 million instead of 9.6). The high age covers less land (3% instead of 17%): iron from abroad is dear.
The older table counted worlds that never reach an age as early ones; that is put right.

**Goldens**: engine **0.57.0** (trade feeds people, so every history differs), contract **v20** (`markets`, `routes`).

**Limits**: close up, roads still run from village to village, not where trade goes, and every town has its stalls, market or not. Ships on the wide map go to and fro and carry nothing in particular. Not tried on a phone.

**Next**: soldiers you can see marching; quarries and mills; deltas that grow.

![World 42 in the year 9,500](devlog/2026-12-29-trade.jpg)

## 2026-12-29 (session 7, continued) — Mills, quarries and armies on the march

TIME-020 and TIME-030, from the list in [SIMULATION](SIMULATION.md) (109 of 136 items are in).
- **Windmills** on the heights outside towns and villages, their sails turning in the west wind: on a post where people build of wood, else a tower. **Water mills** at the river, with a wheel. Both come once people know how.
- **Quarries** where a town builds with stone: a pit in steps with blocks, rubble and a shed around it. It is as deep as it looks, and grows with the town (D-078).
- **Armies** of the greatest wars march along the nearest road under their realm's banner: riders first, then four abreast with spears and shields, then the carts (D-079). A banner on the map shows where.
- **Everyone has a better body**: ten parts instead of six. People have tunics, and hoods or hair; horses and cattle necks, tails and legs of their own; carts rounder wheels.

**Goldens**: engine **0.58.0** (new buildings in the tiles; histories are as before), one more endpoint (`/roads/{x}/{y}`).

**Limits**: water mills are rare, as brooks are not drawn as water. Armies never arrive or fight. A path may cross a quarry. Not tried on a phone.

**Next**: brooks you can see, with mills on them; deltas that grow; battles and sieges.

![A quarry, a windmill, a water mill and an army in world 42](devlog/2026-12-29-work.jpg)

## 2026-12-29 (session 7, continued) — Brooks you can see, and mills on them

HYD-014 (engine 0.59.0, D-080), from the list in [SIMULATION](SIMULATION.md) (110 of 137 items are in).

- **Brooks**: close up, water now runs in the small valleys, from 1.2 m wide where about 8 km² drain. They grow, join and end in the rivers, white where they fall. They never run uphill, and the ground is cut to them.
- **Mills**: a wheel stands on any brook wide enough, so 73 of world 42's 155 towns have a watermill (it was 3), and about half its villages.
- **Roads** cross the larger brooks on footbridges, of stone where the road is wide, and the small ones by a ford.
- A bug found on the way: a course could leave the squares it was listed in, and there the water ran inside the hill. A new test checks that brooks lie in their beds.

**Cost**: a tile in country no one has looked at yet takes 0.32 s instead of 0.23 s (the middle one of 40, world 42); after that about 4 ms more than before.

**Limits**: a tenth of their length can't be seen, where they would need a cut of over 30 m. From afar a brook is only a line of trees. They are the same in every year. We haven't looked at one that is frozen, and tried nothing on a phone.

**Next**: battles and sieges you can see; deltas that grow; feasts and drying racks.

![A brook in a village and one in the mountains of world 42](devlog/2026-12-29-brooks.jpg)

## 2026-12-29 (session 7, continued) — Battles and sieges you can watch

TIME-030 is done, D-081, from the list in [SIMULATION](SIMULATION.md) (112 of 139 items are in). No world changes, so the engine stays 0.59.0.

- **Battles**: go to a war's deadliest battle in its year, and two lines march at each other, fight, and one breaks and runs. The dead stay where they fell. Riders stand on the wings where people have horses.
  Later a mound stands there, if over 1,000 died.
- **Sieges**: before a city is stormed an army camps outside it, with tents, fires, a fence of stakes and its ranks drawn up; later also stone throwers with their crews, and a tower.
- **Who won** is now told in the chronicle and on the card of a place, and the chronicle takes you to battles and sieges.

**Limits**: every battle runs the same way. Nobody defends the walls. Stones fly but break nothing; the city burns only in the year it falls. Where no town stands in the map cell of a realm's seat, the army besieges a village. Not tried on a phone.

**Next**: deltas that grow, harbours that silt up; feasts and drying racks; clay pits.

![A battle, its end, and a siege in world 42](devlog/2026-12-29-battle.jpg)

## 2026-12-29 (session 7, continued) — Deltas that grow, slopes that wash away, harbours that silt up

TIME-040 is done, engine 0.60.0, D-082, from the list in [SIMULATION](SIMULATION.md) (114 of 139 items are in).

- **Deltas grow** through all of history. Where a river now has 25 km of marsh and lagoons, the first campfire looked out on a bay. The coast moves as you drag the slider, close up too.
- **Bare slopes wash away.** Ploughed hills lose their soil for good, so they feed fewer people the longer they are farmed.
- **Harbours silt up** with what comes down the river, and trade moves on. The chronicle tells when, and so does the card of the place.

**Goldens**: histories change because worn slopes feed fewer people, and tiles hold one more plane. The land itself is the same.

**Checked** over 24 worlds against 0.59.0: 11% fewer people in the middle world (7.7 instead of 8.7 million), realms live as long as before (182 and 176 years), wars as many (1,570 and 1,583).

**Limits**: only deltas change on the map; the coast at a small river's silted harbour stays as it is. Ground given back to the sea is a guess at how deep it was. Not tried on a phone.

**Next**: feasts and drying racks; clay pits; then how people live together: taxes, coins, serfs, hired soldiers, leagues of towns.

![A delta of world 42 in the years 30, 2000, 5000 and 10000](devlog/2026-12-29-delta.jpg)

## 2026-12-29 (session 7, continued) — Taxes, coins, soldiers for hire, serfs, free towns and chronicles that flatter

Seven more items of the list in [SIMULATION](SIMULATION.md) are in (121 of 139). Engine 0.61.0, schema 22, D-083.

- **Money**: rulers tax, save, strike coins, and cheapen them when a war goes on too long. Realms at war hire soldiers, who plunder the land when the pay stops.
- **Free towns**: rich market towns may rise alone, mostly over distance and taxes. There are 132 city republics in 24 worlds now, 25 before, and some form leagues.
- **Who is free**: lords bind farmers where hands are scarce, and the conquered first; towns and money set them free.
- **Risings that fail** are told too. There are more of them than of those that succeed.
- **The chronicle**: before writing come songs with rough dates; after it, each realm's own scribes, who are never at fault.

**Goldens**: every history changes, the land does not. **Checked** over 24 worlds against 0.60.0: wars and lives of realms are as before; 153 instead of 166 million people in all, but single worlds go up or down by far more than that.

**Limits**: serfdom adds to unrest but is hardly ever its main cause. A realm shows its last form of rule, so the web app tells from who follows whom since when a town chose its rulers. None of it can be seen on the ground yet.

**Next**: feasts and drying racks; charcoal burners, smelters and coppices; clay pits; vines and olives; family trees.

![A kingdom's card and its own chronicle, a young realm at war with the one it left, and the songs of the age of villages, in world 3](devlog/2026-12-29-money.jpg)

## 2026-12-29 (session 7, continued) — Charcoal, furnaces, orchards, vines, fish racks and feasts

TIME-020 and TIME-050 are done, from the list in [SIMULATION](SIMULATION.md) (127 of 139 items are in). Engine 0.62.0, schema unchanged, D-084.

- **Work you can see**: charcoal burners in the woods, furnaces at mines, clay pits and brick kilns, orchards that suit the climate and blossom in spring, vines on sunny slopes, racks of fish on the shore.
- **Feasts**: a fire with dancers at midsummer and midwinter, a pole in spring, tables after the harvest.
- **Villages by the sea**: hardly any coastal village stood on the coast. In world 7 it is 131 of 466 now, 16 before.
- **Coppice**: woods round a village are cut every 15 years and grow back, with some oaks left tall.
- **In the history**: metal costs wood, 150 trees a tonne of copper or iron, and mines slow down where wood is short. Lords and faiths keep woods that no one fells.

**Goldens**: every golden with the engine version in it changes; histories and tiles for the reasons above. **Checked** over 24 worlds against 0.61.0: wars, reigns, lives of realms and trees left are nearly as before.

**Limits**: the woodcutters themselves are not drawn. Coppice is only a look, the history counts all trees alike. Vines and racks may stand on a ploughed field. Not tried on a phone.

**Next**: the twelve items left in the list: families and children, coats of arms, pilgrims, legends, a yearly fair, coal, gems, clothes, stone from ruins, drowned villages, trees taken beside a house.

![An orchard in blossom and charcoal burners in world 8, a fishing village in world 3, midsummer and harvest feasts in world 7, a mine's charcoal burners in world 42](devlog/2026-12-29-work.jpg)

## 2026-12-29 (session 7, continued) — Ruling houses with real families, family trees and coats of arms

Three more items of the list in [SIMULATION](SIMULATION.md) are in (130 of 139). Engine 0.63.0, schema 23, D-085.

- **Families**: every ruler has children, and half of them die young, as they did. Who follows is whoever is left: the eldest child, or in a young realm a grown brother or sister first. Those passed over may claim the throne.
- **Marriages** name the child who married, and may bring a whole realm along when no one else is left.
- **Family tree**: tap a realm, then "Its ruling house". It shows only what had happened by the year on the slider.
- **Coats of arms** on cards, on the wide map and on banners. A region that breaks away keeps the sign in other colours; a realm that inherits another bears both.
- **How long people live** is told on the card, and close up more children and a few old people with sticks walk the roads.

**Goldens**: every history changes, because other people rule; the land does not. Files with the engine version in them change too.

**Checked** over 24 worlds against 0.62.0: reigns of 14.7 years (15.1 before, 14.5 in Europe), 15% murdered (16%), wars as many (1,592 and 1,601), realms live a little longer (190 and 167 years), and fewer pass by marriage (79 and 140 a world, joined by treaty included).

**Limits**: children who never ruled have no names. A banner shows the colours and a lozenge, not the sign itself. No one marries before the child is 15, though princes' children were often promised earlier. Not tried on a phone.

**Next**: pilgrims, legends, stone from ruins, drowned villages and a yearly fair.

![The arms and family tree of two realms of world 3, and the map with its realms' arms](devlog/2026-12-29-houses.jpg)

## 2026-12-29 (session 7, continued) — Pilgrims, fairs, legends, robbed ruins and drowned villages

Five more items of the list in [SIMULATION](SIMULATION.md) are in (135 of 139). Engine 0.64.0, schema 24, D-086.

- **Pilgrims** walk to where their faith began. The place lives off them, rulers build a temple there, and wars are fought over it. It has a sign on the wide map and a line on the card.
- **Legends**: tap a place where something great happened long ago, and the card tells what people say of it, with the truth below.
- **A fair** by every town in autumn: rows of striped stalls and the crowd between them.
- **Robbed ruins**: people carry off the stones of forgotten temples and old forts. The footings stay in the grass.
- **Lakes behind landslides** have dead trees in them, a drowned church tower if there was one, and become meadows when they silt up instead of vanishing.

**Fixed**: a fallen temple had lost the tops of its steps and looked hollow.

**Goldens**: every history changes, because pilgrims feed towns and temples cost nothing; towns got a fair field. Files with the engine version in them change too.

**Checked** over 24 worlds against 0.63.0: reigns, murders, why regions leave and why wars begin are as before. No realm lasts in the high age in 10 of the worlds, 6 before; the middle world has 2 or 3 as before. Nothing in the change aims at that; a history
that differs early ends elsewhere, and 24 worlds are few.

**Limits**: pilgrims themselves are not drawn on the roads. New houses near a ruin don't show its stones. A village large enough for a tower seldom lies where a hill comes down. The fair stands all autumn, not for its week. Not tried on a phone.

**Next**: the last four items of the list: coal, gems and amber, the clothes and pots of each people, trees taken from the wood beside a house.

![A fair in world 3, drowned trees in world 7, the footings of a robbed temple in world 3, and a card with its legends in world 42](devlog/2026-12-29-memory.jpg)

## 2026-12-30 (session 7, continued) — Coal, gems, amber, and a look of its own for each people

The last four items of the list in [SIMULATION](SIMULATION.md) are in, so all 139 are, though some still have a part to do. Engine 0.65.0, schema 25, D-087.

- **Coal** is dug where wood runs out, or for neighbours whose wood has. Close up its pits have black heaps.
- **Gems** in the hills and **amber** on cold coasts are traded far. The card tells what a market buys with what it sells.
- **Clothes, pots and patterns**: every people has two colours, a pattern and a kind of pot, on the card and on the people and market stalls close up. A people that grew apart from another keeps some of its ways.
- **Houses going up**: here and there a bare frame stands in a village, and a few fresh stumps in the wood near by. After a village burns you can watch it come back.

**Goldens**: every history changes, because coal spares wood and there is more to trade; ores that were there before stay where they were, and so does the land. Files with the engine version in them change too.

**Checked** over 24 worlds against 0.64.0: reigns, murders, why regions leave and why wars begin are as before. No realm lasts in the high age in 4 of the worlds, 10 before; the middle world has 3. As last time, nothing in the change aims at that. There are more
markets (50 a world, 32 before).

**Limits**: everyone in view wears the dyes of the people at the middle of the view, even on a border. Coal pits side by side open and shut together close up. Amber has nothing to see on its beach. Not tried on a phone.

**Next**: what is still missing from items that are in: pilgrims on the roads, great walls and canals you can see, caves for the first people, salt works.

![A coal pit and a fair in world 3, one of its villages burnt in 9970 and rebuilt in 9980, and the card of its people](devlog/2026-12-30-goods.jpg)

## 2026-12-30 (session 7, continued) — Works you can see: salt, canals, roads, lights, books and rice

Items of the list in [SIMULATION](SIMULATION.md) that were in the history but not in the picture. Engine 0.66.0, D-088.

- **A fault found on the way**: no realm in 24 worlds had ever dug a canal, because the rule asked for a capital that itself lay on a desert river. Now rulers water the dry plains beside their rivers. 18 of 24 worlds have canals, the first in the year 6,127,
  and ditches run between the fields there.
- **Salt**: white, red and blue pans on warm shores, and boiling houses with their smoke and logs where brine springs.
- **Great works**: a harbour on the sea has a stepped tower with a fire on top, a library its halls around a court, and a realm that builds roads paves them.
- **Rice** in small plots in steps where it is hot and wet, and **pilgrims** in grey cloaks on the roads near holy places.
- **Under trees**: zoomed in all the way, a treetop could fill the view. Now the trees close to the eye give way. Stumps no longer stand in roads.

**Goldens**: histories change where rivers run through dry plains, and tiles where a village makes salt. The land stays as it was. Files with the engine version in them change too.

**Checked** over 24 worlds against 0.65.0: reigns, murders, wars and why regions leave are as before. 5 worlds have no realm in the high age that lasts, 4 before.

**Limits**: no caves; a try at them looked like stone huts. Wheat, rye and millet look alike. How far roads are paved goes by the place looked at. Harbours on lakes have no light. Not tried on a phone.

**Next**: shrines by the road, woodcutters at work, new houses that show the stones of old ruins, and a card for a whole world's history (TIME-007).

![A library, salt pans, boiling houses, a light for ships at dusk, rice, and a paved road through a wood, in worlds 3 and 7](devlog/2026-12-30-works.jpg)

## 2026-12-30 (session 7, continued) — Capitals that move, lava dams, shrines, woodcutters and watchmen

What six items of the list in [SIMULATION](SIMULATION.md) still lacked. Engine 0.67.0, schema 26, D-089.

- **Capitals move** when a new ruler finds a better town: safer from armies, nearer to most of the people, or richer in trade. The chronicle tells when and why.
- **Lava dams valleys**, some for centuries; the dam is black, a landslide's grey.
- **Shrines** by open roads, with a light in them at night.
- **Woodcutters** swing an axe at the tree that will be a stump ten years on.
- **Watchmen** walk the town walls, few in peace, a line of them when an army camps outside.
- **Old stones**: houses built since a town shrank have a foot of mixed old stones and bricks.

**Goldens**: every history changes, because seats move and lava dams drown fields; the land and the tiles stay as they were. Files with the engine version in them change too.

**Checked** over 24 worlds against 0.66.0: reigns, murders, wars and why regions leave are as before. 6 worlds have no realm in the high age that lasts, 5 before; the middle world has 3. One realm in ten moves its seat; lava dammed a valley 46 times, in 14 worlds.

**Limits**: the lava you see need not reach the dam it made. How many watch the walls goes by the place looked at. Still no caves. Not tried on a phone.

**Next**: a page that tells a whole world's history in figures (TIME-007), lights in lake harbours, armies that arrive where they were sent.

![A shrine at dusk, a woodcutter, old stones in new houses, and a valley dammed by lava in world 3; watchmen in a siege in world 7](devlog/2026-12-30-seats.jpg)

## 2026-12-30 (session 7, continued) — The ages at a glance

Engine and goldens unchanged. D-090.

- **A chart of the ages** stands on top of a world's chronicle (tap the line of news in the time bar): every realm a band as thick as the land it holds, those that broke away beside the one they left, and the number of people above. Drag along it to go to
  a year. Below it stand the greatest realms with what became of them; tap one for its chronicle.
- **`chronicler histories`** plays out many worlds and prints the table in [SIMULATION](SIMULATION.md) (TIME-007), which had come from a script outside the repo.
- **A figure was wrong**: that script looked at the realms every 500 years only. Looked at every ten, the largest realm ever holds 40% of the land in the middle world, not 29%, and up to 75%.
- **Armies head for the field** of their war's great battle while that is still to come, not only for the nearest border.

**Limits**: some bands are too thin to read on a phone. An army's column walks the road by the field without end until the battle comes.

**Next**: gorges, grains that look different, caves that don't look like huts.

![The chart of the ages in worlds 3 and 42](devlog/2026-12-30-ages.jpg)

## 2026-12-30 (session 7, continued) — A walk through the farmland

Looked at the same places in many years, from high up down to the hedges, and mended what looked wrong. Engine 0.68.0, D-091.

- **Woods are kept.** In the most crowded provinces all but a twentieth of the woods were gone, and what had been wood was a brown smudge. Kings' forests and fenced coppices now keep a tenth. Histories came out much as before (table in [SIMULATION](SIMULATION.md)).
- **Clearings look cleared.** Felled stretches were all of one size, which looked like camouflage in half-felled country. They are now large and small, with ragged edges.
- **Trees among the fields**: in the hedges, exactly where those are drawn, and along the rivers.
- **Wheat or rice.** At the edge of the rice climate each field was a blend of both. Now every great field is one or the other, and flooded plots are smooth and mirror the sky.
- **Slate roofs** differ: blue, brown, some yellow with lichen. Slate towns were one dark mass.

**Limits**: hedges and their trees are too small to see from above some 2 m a pixel. Not tried on a phone.

**Next**: the same walk along coasts, in deserts and in the mountains; gorges; grains that look different.

![Fields, hedges and a river near Drale in world 7; the same spot in year 6500; rice; and the country from higher up](devlog/2026-12-30-farmland.jpg)

## 2026-12-30 (session 7, continued) — Towns where history has them

Engine 0.69.0, D-092.

- **Capitals and markets are towns.** Towns used to stand where the land favours them, whatever the history said: in world 7's last year 7 of 56 capitals had one, and a city of 50,000 people was empty grass. Now 55 of 56 do.
  A town is as large as its country's greatest number of people asks for, and as built up as the year's.
- **Ports lie on the sea.** Most lay five kilometres inland.
- **Names follow the year**: the map names the greatest towns of the time, not the same ones for ever.
- **No line through a town** where the coarser map tiles begin: houses are drawn from twice as far.
- **Rice fields** looked like cobbles from above. They are long narrow plots now, planted week after week, a few under water.
- **A crash mended**: the plan of a town whose market was squeezed out by its wall failed. Every town of six worlds has been planned since.

**Goldens**: tiles change, as towns moved; histories and land are as before but for the engine version in the files. The tiles tested are now of zoom 5 and closer, as those further out show nobody.

**Cost**: close tiles, roads and names wait for the history, some five seconds here from opening a world; a wide view does not.

**Next**: Blake asks for graphics like a modern game's.

![The port of Kreli in world 7, from high and near; Mudreklan; Torkes; Murbath in world 42 at dusk and by day](devlog/2026-12-30-towns.jpg)

## 2026-12-30 (session 7, continued) — The look of a modern game

Blake: "I want it to look like a modern game … genuinely beautiful." Web only; the engine and its goldens are as they were. D-093.

- **Real shadows.** Trees and houses throw them on whatever is there: walls, streets, each other. Before, each had a flat dark shape on the ground.
- **Shade in corners**, at the foot of walls and under trees; soft glow; a curve like film's. Dusk is softer and less orange.
- **Clouds you fly through** when you tilt the view, standing over their own shadows. None over the flat map, nor before what you look at.
- **Standing corn and grass**, in rows on ploughed land, in the ground's own colour, swaying. Bare turf has blades now, not smears.
- **Trees** have leaves with grain, and boughs of all sizes.
- **Shallow seas** have reefs with clean sand between, not one camouflage pattern. A hard line across the sun's glitter is gone: waves faded out all at once from 104 m a pixel.
- **Less drawn for nothing**: everyone in view was drawn, also kilometres away where the shader then hid them. The city is down from 2.06 to 1.6 million triangles.

**Cost**, dragging the map with software graphics (no graphics card here, so only the ratios say something, and those roughly), against the last version: city +16%, fields with trees +8%, whole continent +28%, hills with clouds +32%, a wood close by +39%.
On a slow device the shade and the glow go first, then sharpness, as before.

**Limits**: not tried on a real graphics card or phone; `?fps` readings from Blake's would tell. People cast flat shadows still.

**Then**
- **Houses differ**: limewash, ochre and bare mud, plaster patched and streaked by rain, rugs, washing and grain spread on flat roofs, moss on the shady side of tiles. The greatest halls are of the best stone, not the darkest.
- **Meadows** at half a metre a pixel have a grain instead of a leopard's spots: the picture of turf is laid twice as large each time the ground is twice as far.
- **Rice** stands in tufts, not in furrows; the nets of light on a shallow sea floor are fainter.

**Next**: the open ends of the history; then the rest of the walk through the world.

![Before and after: Kirnen in world 7, the coast at Muskin, a dry wood](devlog/2026-12-30-graphics.jpg)
![A lagoon near Kreli, wheat at Muskin, mountains in world 42, rice fields at dusk](devlog/2026-12-30-graphics-2.jpg)
![Kirnen; Kreli at dusk; meadow and rice in world 42; the open sea in world 1](devlog/2026-12-30-graphics-3.jpg)

## 2026-12-30 (session 7, continued) — Cavemen, and what the list still left out

Every one of the 139 items of SIMULATION.md was marked "In", but four with a "but". Those are closed. Engine 0.70.0, D-094.

- **Caves.** "They should start as cavemen": now they do. At the foot of steep slopes a crag opens into a cave. In the first age bands live in them by turns, around a fire, with one tent beside it; later the caves stand empty. The chronicle's first
  fire and the card of a place lead to one, where there is one.
- **Real rock** in place of boxes, also for stone rings and graves.
- **Grains differ**: wheat, rye, barley, oats and millet, by warmth and rain, each with its colour and height.
- **Town walls have a reason**: war came to the realm, the town was stormed, or a ruler was known for them. Market towns that war never reached are open.
- **No more Rome** in world 7: names of well-known real places are refused, as those of invented ones were.

**Goldens**: worlds and histories change by names alone; the figures of the histories of worlds 1 to 3 are the same as before, and so are the tiles.

**Limits**: at most one cave to a map cell of 15 km, and flat country has none. Finding one takes the engine up to half a second. Walls, like paved roads and dyes, go by the place looked at: two towns in one view share them.

**Next**: graphics again: snow, cypresses, reflections; then a look at many worlds.

![A band before its cave in year 3000, by day and at dusk; the place of Kirnen in world 7 in year 7500 and in year 9900](devlog/2026-12-30-caves.jpg)

## 2026-12-30 (session 7, continued) — Land with a grain, water that mirrors

The third round of graphics (RENDER-041, D-095). Web only.

- **Rock on walls** is crisp in a tilted view: the relief of the rock decides where snow and turf lie, with a ragged edge. Before, the paint of the map ran down the slopes in smears.
- **A grain from further out**: turf from 12 m a pixel, wind-blown drifts on snow from 40.
- **Water mirrors** the trees, banks and houses beside it, nearer than 6 m a pixel.
- **Mist along rivers**: a first try, put right in the next entry.
- **Trees right before the eye step aside**, each as a whole. The sun glows through the edges of crowns, and cypresses are spires with a surface, not smooth cones.
- **The far sea** is no longer striped.

**Cost** a frame with software graphics, against the last version side by side (only the ratios mean anything): a wood +17%, the river below +13%, the city about +9%, snowy peaks +38%. Taken apart, more than half of what the peaks cost more was extra looks
at pictures for rock and snow. A graphics card should do those fast, but none was here to prove it. On a slow device the shade and the glow go first, then sharpness, as before.

**Limits**: a tree half-way through giving way is a dotted one. Only what is in the picture can be mirrored. Not tried on a real graphics card or phone.

**Next**: towns and fields at middle heights; then a look at many worlds.

![A river in world 42; peaks in world 3; mist over a coast of world 11; a coast from above; under the crowns by the same river; Kirnen](devlog/2026-12-30-graphics-4.jpg)

## 2026-12-30 (session 7, continued) — Farmland from the air, and a clear sky

The fourth round of graphics (RENDER-042). Web only.

- **Fields** are a patchwork from 2 to 20 m a pixel, with hedges as fine lines between them. The mustard yellow and the purple earth are gone, and so is the grain like burlap on standing corn. Beyond 10 m a pixel all this melted into mud before.
- **Clouds** stand behind what you look at, not before it; they are whiter, frayed, and drawn at half the picture's sharpness instead of a third.
- **Cloud shadows** come from heaps of several sizes. Before, bent noise folded over itself and drew rings on the land.
- **From high up** clouds are made of larger heaps, not specks; dry grass is straw, not mustard; and high meadows lie between the woods and the bare rock, where all was grey scree.
- **Mist** thins gently. It ended dead where the engine knows of no brook, which showed as black dashes in white valleys. My first cure, in the version before, was a wrong guess: it also drew grey ribbons up steep streams. Now each corner of the ground's mesh
  works out how much gathers there, which also spares every pixel the work.
- **Steep woods** keep their trees: the new treatment of walls blurred them.
- **Woods and turf** are lit from the side by their own relief up to 12 m a pixel. A town too far for its houses shows its quarters.
**Cost** a frame with software graphics, against the version before both of today's last two rounds, side by side: a wood +14%, farmland under clouds +13%, snowy peaks +37%. Two thirds of a frame of the peaks go into shading the ground, spread over many looks at pictures; no
single one stands out. The map of materials is no longer read where there is none.

**Limits**: not tried on a real graphics card or phone.

**Next**: a look at many worlds (QA-004); then sunlight through mist and leaves.

![Before and after: farmland around Kirnen in world 7 from 8 and 3 m a pixel](devlog/2026-12-30-graphics-5.jpg)

![Mountains of world 42 from 25 and 40 m a pixel; the Kekruslis Peaks of world 7](devlog/2026-12-30-graphics-6.jpg)

## 2026-12-30 (session 7, continued) — Sunlight in the air, plagues true to life, and a crash found

Engine 0.71.0. The gallery of 48 worlds (QA-004) all loaded, and small as it is showed three things to mend.

- **Plagues** (TIME-063): in the last centuries one killed a fifth to two fifths of everyone every fifty years or so. Now a sickness nobody has had comes once in many centuries and kills a third to a half where it reaches; it returns for two centuries, weaker each time; all other
  outbreaks stay near and kill a few in a hundred. World 1788083121 loses 4.0 million in 9190 and 0.4 to 0.8 million at each of six returns until 9382. Of 24 worlds the middle one now has 8.2 million people in the end, not 6.6. The table in SIMULATION is new.
- **A crash**: a port looks for its shore up to 14 km away, so two harbours could pick the same bay. Their roads then could not be laid, and no tile of that world closer than the whole map came. World 7 ran into it with the new histories; of worlds 1 to 24 two had such towns. Now one bay has one town.
- **The map on a phone**: ships and pack horses thin out as the map gets smaller; they covered it. A realm's name lies over its largest stretch of land; before, it was drawn out to its islands across the sea.
- **Sunlight in the air** (RENDER-043): near the ground, looks towards the sun pass bright air, and trees and houses cut it into beams. It rides on the pass that shades corners and costs a frame 2% (Kirnen from its square, software graphics).
- **Crowns** let more light through and are less gaudy; fields lost their broad bands; ripe corn is straw, not canary; shade under trees is a little lighter.

**Goldens**: histories change by design, and with them the tiles, whose towns follow the history.

**Limits**: deep in a wood the beams hardly show. A page opened straight on a close view shows steps between fine and coarse ground for some seconds (RENDER-044). Not tried on a real graphics card or phone.

**Next**: RENDER-044; what the peaks cost a frame; the rest of the walk through time.

![Kirnen at dusk; a wood by the sea in world 7; worlds 7 and 3 from afar](devlog/2026-12-30-graphics-7.jpg)

## 2026-12-30 (session 7, continued) — Clear lakes, and no walls while loading

A walk through deserts, peaks, glaciers, autumn, winter and dusk in worlds 3, 7 and 99.

- **Lakes** (RENDER-045): the great lake of world 3 looked out of focus. Mist gathered on all of a lake as on a valley's floor; now it stays on tarns and near the shore. The bed runs from pale sand through turquoise to the dark, and weed thins out at its edges where it had been cut out.
- **No walls while loading** (RENDER-044): a page opened close to the ground showed fine tiles standing like walls beside coarse ones. The cover now stays until all in view is within three zooms of its final detail, for ten seconds at most. Filmed frame by frame in world 7 with that limit lifted:
  none of the frames shown has a wall, where 16 had. The wait is about one round of tiles longer. A first try, holding fine tiles back until those beside them had caught up, made it worse (18 frames) and is gone.
- Ground repaints for a new season even where a frame takes over a second.

**Limits**: machines that need over ten seconds, such as software graphics, still show walls for a moment. Flying down fast can too. GitHub often had no macOS machine for CI today; where it had one, the job passed.

**Next**: what the peaks cost a frame; TIME-001 on Blake's phone; more of the walk (mines, volcanoes over time).

![The great lake of world 3, before and after; Kirnen by day; a glacier in world 99](devlog/2026-12-30-graphics-8.jpg)

## 2026-12-30 (session 7, continued) — Fields keep back from the water

Engine 0.72.0. Blake: "Water coming right up on farms doesn't make much sense." The rule for the plough did not know the sea at all, and by lakes and rivers it stopped one to three metres above the water, which on a shore is a few steps. Near the twelve largest towns of worlds 3, 7 and 42, 9 to 20% of the
ground within 60 m of the sea was ploughed, up to 12% by lakes and up to 16% by rivers.

- **Open water**: a belt of roughly a hundred to two hundred metres stays meadow and wood, for salt and storms. How wide it is wanders from place to place.
- **Floods**: no fields on ground a river or lake would flood, nor within some 20 m of a river. In dry country (under about 350 to 500 mm of rain a year) they still reach the river, as along the Nile: the water is why they are there.
- Height above the water alone was not enough: some shores climb out of its reach in a few steps, and the belt was too thin to see. So the ground asks how much open water lies around it, on a grid 80 m wide. Tiles take as long as before, about 0.1 s.

A test keeps the share ploughed within 60 m of water under 3% near the towns of world 42.

**Goldens**: tiles change by design (land in use); world and history hashes only by version.

**Limits**: from very far out (over 40 m a tile pixel) only the height rule holds. Lone farmsteads may still stand near a shore.

![A shore of world 3 before; now; now from close by](devlog/2026-12-30-shores.jpg)

## 2026-12-30 (session 7, continued) — Sea cliffs

Engine 0.73.0. Blake, from Acapulco: "some of the time, the land should have cliffs before the water ... Or capri italy ... You rarely have trees and grass at sea level on the shore line touching the water." Right on both counts: on open coasts waves and salt keep the lowest metres bare. Woods reach the water only where it is calm, as with
mangroves, in sheltered inlets and by lakes.

- **Cliffs** (WG-043, D-096) on bold stretches of coast, more often where high land meets the sea: of 1,500 shores tried in each of four worlds, 11 to 23% now rise over 40 m within 60 m of the water, the highest about 220 m. Small coves and buttresses break the line, bays keep their beaches, and rocks stand off some headlands.
- **The wave zone** is bare on shores too steep for sand: rock and boulders, black by the water. Trees and turf begin above it, higher up the steeper it is.
- **People**: ports look for a cove: 70 of the 93 in worlds 3, 7 and 42 stand under 25 m. The rest lie higher, some of them on lakes far up. Other towns may stand on the cliff tops.
- **Water up the walls**: where a wall is steeper than the mesh, the sea was drawn onto it in patches. It is rock now.
- **The gallery job on GitHub** failed: one page opened all 48 worlds in turn, and a slow one held up the rest. Each world gets a page of its own and two minutes to answer.

**Goldens**: tiles change by design; world and history hashes only by version.

**Limits**: no arches or overhangs, which a height map cannot hold. From far off a wall can look ragged at its foot. A lagoon cut off from the sea can have high cliffs round it too.

![World 42 twice, and a cliff-top town in world 7](devlog/2026-12-30-cliffs.jpg)

## 2026-12-30 (session 7, continued) — Rulers with grudges, and stories worth telling

Engine 0.74.0, contract 27. Blake wants depth: "Not new things but improving what's already there", and asked whether 10,000 years "drowns out the story". It did. What he said and how it gets done is in [PLAN-depth](PLAN-depth.md), one step at a time.

- **The calendar** counts from the first realm. The wild years before it are a short prologue on the slider.
- **Rulers** want something, remember who wronged their house, and pass both on (SIM-HEARTS, D-097). In six worlds one war in ten was begun against a friend.
- **Stories** (WEB-STORY, D-098): the three best of each world, on a card when it opens and in the chronicle. Each plays as a film: the camera flies from place to place while the year turns.
- **Text that makes sense**: Blake read the first stories and found that "some things just don't make sense or maybe they are lacking context". All of it was rewritten, stories, events and place cards: who, where, why, and how it ended. One real mistake came to light: wars that avenged a ruler who was still alive.
- **No fields under houses** (RENDER-046): the plough reached into the outer streets, and suburbs left by their people stood as ruins on fresh fields. Now nothing is ploughed between houses, and a left suburb is rough grass with a few ruins.
- **Risings** killed more people than all wars together. They kill three in two hundred now, not one in twenty.

**Goldens**: histories change by design; tiles and terrain only by version.

**Limits**: the stories are templates, so two worlds with the same kind of story share sentences.

## 2026-12-30 (session 2) — Growth you can see: D5, D6, D7, D9 of PLAN-depth
Blake suspected that towns and forests hardly change over time. Measured first: right from 30 m a pixel up, wrong close up (PLAN-depth, Findings).

**Shipped**
- People open 5 hectares a head, not 1.5 to 3 (D-099): woods now shrink where people live. Six worlds keep 58% of their trees in the middle, were 82%.
- More and wider villages, hamlets around great cities, twice the fields in busy country. Towns stand out from afar in the colour of their roofs, and rice country is a patchwork from the air.
- Fixed: a war for faith under a ruler who had none when they came to rule broke the page (already live as 137e974). The CI's gallery had failed on 7 of 48 worlds.

**Goldens** updated on purpose: engine 0.74.0 → 0.75.0. **Next**: D11 and D12, castles and great houses of faith that rise over generations; then D8, D10, D13.

## 2026-12-30 (session 3) — Castles and houses of faith built over generations: D11, D12 of PLAN-depth
Blake: "bigger grander castles, mega structures for religious communities that have the resources and exist long enough … All change should be gradual."

**Shipped**
- Temples and forts gain up to three greater forms as years of work add up (D-100): halls, abbeys and minsters, stepped mountains or fire towers by faith; castles with one, two and three rings.
- They rise course by course between scaffolds; the woods and fields around them make room as they grow. Town walls are built stretch after stretch.
- Capitals have a castle and a church in proportion to their size, and towns are no longer smooth ovals.
- Found while looking: near works were fetched one a frame, and one lost request hid a work until the page was loaded again. Now six at once, and asked again when the line drops.

**Goldens** updated on purpose: engine 0.75.0 → 0.76.0, contract 27 → 28 (`raised`).

**Limits**: no one is seen building yet (D13). Walls are flat drawings of stone: the next step ([PLAN-textures](PLAN-textures.md)).

![An abbey half built, a great castle, a stepped mountain and a capital](devlog/2026-12-30-great-works.jpg)

## 2026-12-30 (session 4) — Finding your way
**Why**: Blake opened the hosted site on his phone for the first time. He could not find things, a city took 30 seconds to show, the phone got hot, the land in 3D was milky, and black lines ran across it.

**Shipped**
- **Explore** (WEB-003): a menu with what happens now, all nations, all towns by people, the whole history with filters, and the sights. One search box finds any of them. Each line flies there, and to its year. The lists follow the time bar.
- A note says when the land in view is still being loaded, so a blurred city is no longer a riddle.
- **Why it was slow** (PERF-008, D-103): not the phone. A server that has just started took 38 s on one core to draw the first tile close up, then 0.2 s for each next one. Now 17 s, and the page wakes it as it opens. Worlds and their histories are the same to the byte. The live site also showed every tile being made twice as a world opens: before the history came the page took each river delta for unknown, and after it for changed. Now once. Requests that need no history no longer queue behind those that do.
- **Why the phone got hot**: that was the page. It drew 30 to 60 frames a second at twice the page's sharpness even when nothing moved, and all the while tiles were missing. A phone now draws 44% fewer pixels, 20 frames a second when still, 10 from high up, and 2 or 3 behind the menu.
- Sunlight in the air close up is less than a quarter as thick: it had turned all of the land white.
- **Castles of stone** (D-102): photo-scanned masonry, plaster, wood, tiles and bark; round towers, merlons, crooked wards.

**Limits**: a new world still waits some 20 s for its history. The black lines don't show here and need a picture from the phone (RENDER-048).

## 2026-12-30 — Zooming in on the live site (engine 0.77.0)
Blake: "the biggest issue is still rendering when zooming".

**Shipped**
- **Servers share what they find** (D-103): Vercel spreads a zoom's requests over several servers, and each new one played the whole history again before its first tile. Now the first one's towns and roads are kept in Vercel's cache for the others: 8 s to a first tile on one core instead of 17.
- **The page wakes four servers** as it opens, asks for four tiles at once, and no longer drops requests under way. A tile that no server begins to send within 2 s is asked for once more.
- **The ground comes first**: flying to a city asked for some 25 castles, caves and battlefields at once, and each made a fresh server play the whole history while the tiles waited behind it. Servers share those cells too now, and the page asks for places when all the ground in view is there, two at a time.
- **A flight loads where it lands**, not all it passes on the way.
- **Measured**: the page in a phone-sized browser with the live servers, drawing switched off as this machine has no graphics chip, tapping a city that nobody had visited in Explore. All the ground there after 5.1 to 5.4 s (three cities), about 4 s of it the flight. Before the last two changes 12 s, and before the first of them over 30 s.
- The terrain close up is ready some 10% sooner (5.4 s, was 6.0, on one core), with the same result to the bit. Roads are rounded to 1 cm, which is why the tiles' goldens changed; worlds and histories did not (their files name the engine version).
- Fixed: Explore did nothing while the stories were on show, as they are whenever a world opens afresh. It now takes their place. Found by using the live site like a visitor; earlier checks opened a world at a place, where no stories show.

## 2026-12-31 — Ground from photos
**Why** Blake: "realistic looking grass". Plan-textures T5.
**What** Meadow, pasture, crag turf, boulders, gravel, beach, snow and trodden earth come from Poly Haven's scans from the air (D-104). Castle yards are trodden earth and grass. The drawn turf and leaf patterns are gone.
**Looked at** a castle, a summit at 0.4 and 3 m, wooded hills at 8 m, dunes, a steep meadow. Still not right: on very steep meadows the painted ground itself is stretched into streaks, with or without the scans; wood edges at 8 m look cut out.
**Next** towns that aren't round (T4), churches (T2), trees (T6).

## 2026-12-31 — Towns with a shape, and lighter tiles (engine 0.78.0)
**Why** Blake: "why are all cities circular", and "Does cellular connection affect how fast things are loading?" It does: on the live site a flight to a city took about 10 s at 10 Mbit/s and had not ended after 30 s at 2 Mbit/s.
**What** D-105. Goldens: tiles changed (format, roads, towns); worlds and histories only in their version.
**Measured** after it went live, same test, other cities of world 7: 19 to 21 s at 2 Mbit/s with no tile asked for twice (69 times before), and still about 10 s at 10 Mbit/s, where the servers and the 4 s flight are what one waits for.
**Next** the page's first load (some 4 MB, half of it tiles for the whole map); churches (T2), trees (T6).

## 2026-12-31 (session 2) — Churches, trees, people and animals
**Why** Blake: "More realistic churches and trees" and "more realistic people and animals".

**What**
- Churches in bays with buttresses, portals, roses, apses and flying buttresses; windows set into the wall, on houses too (D-106).
- Crowns from pictures of scanned boughs, bare twigs in winter, arching palm fronds (D-107).
- People and beasts with bodies: gowns, hoods, cloaks, beards, helmets, eight kinds of animals told apart by shape. One can zoom in nearly twice as close, 0.08 m a pixel (D-108).
- Ruins break off stone by stone in one way, for houses, castles and churches; before, flat bits of a church's roof hung in the air above them.
- Nobody is sent to the graphics chip who is not out at that hour, season and decade (`abroad` in `life.ts`); most woodcutters never were.

**Measured** in a software renderer, a brick cathedral's quarter of world 7, the densest view there is: 800 ms a frame, was about 670. A palm wood: 1180 ms, was 1030, from trunks and limbs with real shapes; its people cost less than a tenth of the triangles they did. What this means on a phone's graphics chip is not measured. The page is 0.2 MB heavier (the boughs).

**Limits** shadows of two people on one spot still add up; turrets lack merlons and town walls are plain (rest of T2); the gallery was not made again.

**Next** a lighter first load; town walls; work seen live (D13).

![A brick cathedral with flying buttresses, and another among its houses](devlog/2026-12-31-churches.jpg)

## 2026-12-31 (session 3) — A lighter first load (engine 0.79.0)
**Asked for.** Blake: "Do all three, starting with the lighter first load."
**Measured first.** World 7 on the live site, phone-sized browser, first 40 s: 2.7 MB in 36 requests and six tiles still to come. The history came last (its server had to wake), photo surfaces came though nothing was near enough to show them, and the drawing code waited for the world.
**Done.** Worlds and histories in columns (`Packed`, `packed.ts`; D-109): 502 → 299 KB and 973 → 707 KB, the same to the last number. 5 tiles at the start, not 17; scans when the view comes near; the code beside the world. A real document of world 7 was compared before and after: only the numbering of Voronoi corners differs.
**Goldens**: the files' form changed, so world and history hashes did; tiles are the same. Schema 28 stays: the documents are.


## 2026-12-31 (session 4) — An interface that keeps out of the way
**Asked for.** Blake: "Also ui rework with more quality of life improvements."
**Done** (D-110, plan and sources in PLAN-ui): one sheet that rests at a peek, half or all of a phone's screen, with a way back through its pages; search and lists always at hand; a journey ends with what this is in a peek and the place in the middle of what is left of the map; back to where I was, year and all; the year can be typed, great events stepped through, three speeds, the number of people behind the slider; one page for light, season, names, borders and saving battery; saved places, sharing, a picture to keep, nothing but the map; another world from the menu; a front page with a real picture that lists the worlds one has been to; our own icon, and the app can be put on a phone's home screen.
**Looked at** in a phone-sized and a wide window. The engine is unchanged.
**Not done** a picture of its own for each shared world (WEB-002); the phone's back gesture leaves the world rather than closing the sheet.
**Blake, meanwhile:** "all the cities look the same to me". He is right: at 5 m a pixel every city is one even carpet of small dark roofs with a clean edge, and harbour towns stand back from the water. Next (ZOOM-022).


## 2026-12-31 (session 5) — Cities one can tell apart (engine 0.80.0)
**Asked for.** Blake: "all the cities look the same to me." Ten cities of worlds 7 and 42 side by side proved it: one cobweb of equal blocks, one church in one place, a castle on the rim, roofs almost black, harbour towns back from the water.
**Found on the way.** Roofs were black for three reasons: with the sun in the north-west one looks at their shaded side, scans took 30% of the sky's light from every wall and roof even from afar, and slate was drawn darker than slate is. And about one town in a hundred stood in an inlet of the sea that only shows close up (Ranirba in world 42, a city, had no houses at all).
**Done** (D-111): what a city grew from shapes it: inner walls, straight new quarters, long towns, orchards and gardens within the walls, rich quarters, towers of families, four kinds of cathedral, guildhalls, cities without a castle. Cities come down to their river, lake or sea, with jetties. Each country has its own clay, slate and limewash, seen from afar too. Light reaches around roofs. A town that has shrunk keeps its walls and clears its ruins.
**Measured.** Finding a new world's towns takes 9 to 10 s, was about 5: once for each world, when nobody has opened it before. Tiles are as large as they were.
**Goldens**: towns stand elsewhere and buildings differ, so worlds, histories and tiles do.
**Limits** a hamlet of a harbour may still stand in an inlet (one or two among some 1,000 towns); a few roads cross a bay, as before.
**Next** town walls and turret tops with real shapes (RENDER-052); work seen live (D13).

![Cities of worlds 7 and 42](devlog/2026-12-31-cities.jpg)


## 2026-12-31 (session 6) — Walls and gates with real shapes (engine 0.81.0, RENDER-052)
**Asked for.** The rest of T2: town walls and tower tops with real shapes.
**Looked first.** Town walls have had real merlons and walks since RENDER-047, so less was missing than the list said: a gate was a black arch painted on a wall, metres of wall were missing beside gate towers, the turrets of keeps were flat on top, and a wall that was only begun lay in the fields as planks and red discs (Metu, world 7).
**Done.** One sees through a gate to the street behind, past its grating drawn up. It costs no geometry: the shader follows the look through the passage, and leaves out what meets the street or comes out behind. The ring runs up to its gate towers. Turrets have merlons. A wall of stone being built stands as high as its masons have come, with a ragged top and without battlements; a palisade stands or does not. The way in through a palisade is open.
**Goldens**: walls beside gates change tiles, nothing else.
**Limits** of the 34 gate towers of the twelve greatest towns of world 42, two stand apart from the wall, where a brook runs.
**Next** people at work (D13): masons at these walls, miners, trees that fall.

![A gate of Saska, and its castle](devlog/2026-12-31-walls.jpg)



## 2026-12-31 (session 7) — Cities with real variety (engine 0.82.0, ZOOM-023)
**Asked for.** Blake: "I feel like there's no variation in cities still. Circular with a church in the middle and one square. … Multiple churches, more character, surrounding structures outside of the city walls- it's weird when there is a massive city and nothing for miles."
**Looked first** at the plans of 24 cities of worlds 7, 42 and 3 side by side. Blake is right on every count: a blob or a rectangle, one market, one church at its end, one thin line of houses on a road, and a rule of our own that kept every village 1,100 m from a wall.
**Done** (D-112): five ways to grow, along the roads; several squares and churches; abbeys, suburbs, inns, gardens, farms and hamlets outside.
**Goldens**: plans, tiles and roads near towns change.
**Limits** two of a world's cities can still grow alike; the ring street of a twin town is a perfect circle; roofs of one city share one colour, so its churches stand out by their towers alone.
**Next** a click on a war goes to its soldiers, and they fight (TIME-067); then people at work (D13).

![Four cities of worlds 7 and 42](devlog/2026-12-31-variety.jpg)

## 2026-12-31 (session 8) — A war leads to its soldiers, and they fight (TIME-067)
**Asked for.** Blake: "when you click a war, it should bring you to a view of the actual soldiers and they should literally fight."
**Looked first** at a film of a battle: a war in the lists led to the defender's seat, seen from far above. On the field itself two lines stood 42 m from the middle for ten seconds and walked for 35 more, and then poked at the air.
**Done** (D-113): a war, its swords on the map or an army's banner leads to the field of its battle, in its year, close above the line. The armies charge within seconds. Men strike and cover themselves in turns, with spears, axes and swords; shields bear the colours of their realm; arrows fly; one side breaks and runs, and the winners stand among the dead.
**Speed** the same view of 800 men, measured in turns against the build before: 1,307 ms a frame against 1,266 (two runs each, drawn in software), 3% more.
**Limits** a war without a battle (142 of 1,412 in world 7) still leads to the defender's seat; two armies fight as one line each, with no flanking; the pictures were taken with the clock run faster than this machine draws; nobody has seen it on a phone yet.
**Next** people at work (D13): masons, miners, trees that fall.

![Charge, melee, press and rout](devlog/2026-12-31-battle.jpg)

## 2026-12-31 (session 9) — People at work, and ground that holds up close by (TIME-066, RENDER-053)
**Asked for.** Blake: "if I go to a specific year, I should be able to watch a war or mining or building or trees being cut down in real time … nothing should ever be still."
**Looked first** at each kind of work from close by, and found bugs before anything was missing: miners were tied to the wrong kind of building, so no shaft had any; so were market sellers, who stood at towers of town walls; the woodcutter swung for ever at a tree that never fell.
**Done** (D-114): walls rise course by course behind scaffolds with masons on the boards; men dig at a shaft and carry to the heap; a tree is felled, falls, is trimmed and carted off, and another comes up; sellers stand at their stalls. Heaps of spoil look like tipped rock.
**Found on the way**
- Every surface laid from photos showed square blocks up close: array textures take the nearest pixel unless told otherwise. One line; shipped by itself (04fe271).
- Streets and squares were drawn as half gravel, half turf, and looked mossy. They show cobbles now.
- Stretches of a town wall had dressed corner stones at every joint, so a brick wall looked grey beside its towers.
**Speed** a walled town, measured in turns against the build before, first came out 7% slower: masons stood by every town wall and were hidden one by one. They come now only while the wall goes up. After that 972 ms a frame against 990 (two and three runs, drawn in software), and a wood 894 against 884: no cost.
**Goldens** unchanged: nothing in the engine changed.
**Limits** great woods hide their woodcutters from most sides; houses under construction show a builder or two and no scaffold; all of it was looked at in single pictures, drawn in software, and on no phone yet.
**Next** rivers that move (D10), then light (D15): shadows that follow the sun, light thrown back by walls.

![Masons on a rising wall, miners, a felled tree, a market](devlog/2026-12-31-work.jpg)

## 2026-12-31 (session 10) — Rivers that move (engine 0.83.0, HYD-015, RENDER-054)
**Asked for.** Blake: "Maybe rivers should change shape over time. Nothing should drastically change in a year though. All change should be gradual."
**Done** (D-115): big rivers in level country (36 m wide and up) once ran through larger loops. In its own time each breaks through the neck, over about sixty years; the old loop is a lake whose ends fill first, narrows for 600 to 1,300 years, then is a green hollow that fades with age. World 7 has 298 such loops and world 42 has 207. World 1, whose rivers are all small, has none.
**Found on the way** a straight line across every river seen aslant, where its foam jumped: the noise that keeps foam the same size at every zoom put its octaves in other places on either side of a power of two. The riffles also hung on the river's length divided by its width, which made them shift with the smallest change of width; they are counted in widths run now.
**Speed** by a river, measured in turns against the build before (three runs each, drawn in software): 669 ms a frame against 659, 1.6% more. A world is 11 KB more to load (310 against 299).
**Goldens** worlds and tiles change: loops are listed, and their channels lie in the ground. Histories do not. The test that cities have three squares on average had one city to judge by; it looks at eight now.
**Limits** between two cuts a river stays where it is: bends do not creep. Before a river breaks through, a shallow hollow already lies where it will run. Where a loop touches rough ground its old bank shows as a low wall of rock. Looked at in single pictures, on no phone yet.
**Next** light (D15): shadows that follow the sun, light thrown back by walls; then lakes that dams make (D8).

![The Hatu of world 7 in the years 9000, 9180, 9500 and 9990](devlog/2026-12-31-rivers.jpg)

## 2026-12-31 (session 11) — A sun that moves, dawn, and mist (RENDER-055)
**Asked for.** The second of the six improvements Blake picked: light. "Shadows that move with the sun, light thrown back by ground and walls, haze at dawn" (D15).
**Done** (D-116): the sun sinks till dusk, and shadows of houses, trees, people and clouds grow with it; slopes that face it catch the light, others fall into blue shade. Dawn is new, paler than dusk, with mist in the valleys and haze over low country; both its button and "Let the day go by" are under "How it looks", and a day takes three minutes.
**Tried and dropped** light thrown back by walls, worked out from the picture: nobody could have seen it (D-116).
**Speed** a walled town, measured in turns against the build before (two runs each, drawn in software): 1,570 and 1,695 ms a frame before, 1,545 and 1,525 after, so no cost by day. While the day goes by: 1,586, about 3% more; it was 2,580 before shadows waited for the sun to move a quarter of a degree. That run covers the first seconds after noon, when the sun moves slowly.
**Goldens** unchanged: nothing in the engine changed.
**Limits** the sun never leaves the north-west, so it rises where it set; shadows of hills keep their length; the moon stands where the sun stood. Looked at in single pictures, on no phone yet.
**Next** lakes that dams make and borders, the rest of D8; then worlds that feel different (D14).

![A town at dawn, dusk and night; a valley and a wood at dawn; Mudreklan at dusk](devlog/2026-12-31-light.jpg)

## 2026-12-31 (session 12) — Lakes and borders that ease (TIME-068)
**Asked for.** Blake: "Nothing should drastically change in a year though. All change should be gradual." The audit had left two things that jumped (D8).
**Done** a lake behind a landslide fills over thirty years and runs out over thirty once its dam breaks, while the gap in the dam opens; one that lasts silts up from its shores over its last 400 years; the rubble of a broken dam sinks away over a century. When the slider moves, lakes follow it rather than leap, and borders and cleared land melt into those of the new year in under a second.
**Speed** the wide map with time playing: 584 and 615 ms a frame against 534 and 554 (drawn in software), about 10% more for blending the picture of the realms; on a device with more than 20 frames a second it is done 20 times a second only. Nothing when time stands still.
**Goldens** unchanged: nothing in the engine changed.
**Limits** real dams of rubble fill within weeks and break within hours; ours take decades so that the eye can follow. Drained lakes turn from water to grass without a stretch of mud.
**Next** worlds that feel different (D14).

![A lake of world 7 in 6512, 6525 and 6700; another silting up in 3950, 4080 and 4300](devlog/2026-12-31-lakes.jpg)

## 2026-12-31 (session 13) — Nine kinds of world (WG-044)
**Asked for.** Blake: "Add more templates"; "It should feel realistic and new each generation" (D14).
**Looked first** at sixteen worlds side by side: three shapes, always the same way up, all green towards the wind and dry behind it. So he was right.
**Done** (D-117): inland seas, highland hearts, great isles, island arcs, narrow lands and shattered coasts beside the three old kinds; each world's recipe mirrored or turned on its side; a dry belt around 26 degrees north, as on Earth, and seas that give more rain or less. There are jungle highlands now, desert ones, wet northern isles and dry steppes. The tab's title names the kind.
**Found on the way**, by worlds that did not exist before: temples robbed of their stones before they were built (a temple must have stood fifty years now); windmills ten metres from a house (they look for open ground now); volcanoes listed on the bed of the sea; town walls that stopped 3 to 5 m short of a gate's tower where they ran in steeply (all 42 towers looked at are joined now); lagoons over 15 km long drawn as open sea (they are followed for 30 km now). The list of stories stood empty for some ten seconds while the towns got their names; it says so now. And the gallery showed little but menus since the new interface; it hides them and names each world's kind.
**Goldens** all worlds, tiles and histories change (engine 0.84.0): the kind is picked from a longer list, and rain and the lie of the land differ. A seed shared before today shows another world.
**Tests** a dozen named a seed for something it had (a glacier, a fall, a delta). Where they could, they now find it themselves; the others name a new seed or kind. Four ask for less than before: rivers may run above the land beside them at one point in a hundred (none before; 2 of 411 do in the larger world 42), volcanoes rise 400 m over their foot (600), the windward side gets 1.3 times the rain of the lee (1.5), and the highest falls show two fifths of their drop within 11 m (one fall used to be picked by hand).
**Speed** a world takes as long as before to make; one in five is rolled again (QUALITY).
**Limits** plates were left alone. A lagoon whose mouth is narrower than 375 m is still drawn as open sea, 24 km² of it beside a delta of world 5. Highland hearts reroll four times in ten. Some worlds in the dry belt are mostly desert, with half the people of others.
**Next** close-ups (D16).

![Twenty-four worlds, of all nine kinds](devlog/2026-12-31-kinds.jpg)

## 2026-12-31 (session 13) — The black lines (RENDER-048)
**Asked for.** Blake, 2026-12-30: "There's also these horizontal black lines that are appearing across the screen when I'm in 3D mode."
**Seen at last** on open sea in a view of 800 × 500: a dark patch with level lines across it, at the same place of the screen in two worlds at two heights. So no thing in the world cast it. With the shade in corners switched off it is gone; without the sun's shadows it stays.
**Cause** that shade is worked out at half the picture's sharpness, so each of its pixels lies right between four of the depth's, and rounding picked one. On ground seen aslant the depth changes from row to row, and a wrong pick looks like a step. Whether and where depends on the size of the screen and on the graphics chip: at 391 × 663 nothing shows here. The pass went in on the morning of the day he saw the lines.
**Done** each look goes to the middle of a depth pixel. No more work for a frame than some rounding.
**Limits** not looked at on his phone, so it is likely but not certain that these were his lines.

![Before and after](devlog/2026-12-31-lines.jpg)

## 2026-12-31 (session 13) — Close-ups (RENDER-056)
**Asked for.** Blake: "I just want like realistic looking people, realistic looking grass"; the third of the six improvements he picked (D16).
**Done**
- *People* right before the eye are made more finely, with shoulders that run into loose sleeves, folds that hang from the belt, a nose, eyes, brows and a mouth. The face comes in by degrees, or it would look like sunglasses from ten metres.
- *Gardens* were green slabs. Now one looks into rows of cabbages, leeks and flowers with soil between them, traced inside the bed's own box. In winter most are bare.
- *Grass* stood in strips like combs, and turned to rows of dashes a pixel high further off. Tufts now fan out and are highest in the middle; one that would be only a few pixels high is left out.
- *Roads* have verges of trodden earth, uneven in width, and mud lies over the cobbles in places.
- *Wooded hills* showed a woven pattern from 1 to 5 m a pixel: the photo of rough ground is 64 m wide, and what chose the piece of it changed too slowly to hide its repeating. It changes twice as fast now, and every other piece is mirrored.
- *Trees* near the eye that give way to it lose their leaves rather than turning to a wire mesh.
**Looked for in the wrong place first**: the pattern in the woods was taken for the crowns drawn from afar, then for the trees themselves. Switching things off one by one found it.
**Speed** (ms a frame in software, the build before and this one, in turns): a walled town 1,117 and 1,117; a garden from near by 717 to 733 for both; a meadow 917, 933 and 950, 950; a wooded hill 750, 767, 783 and 800, 817, about 5% more, for reading the photo in more scattered places. People from 5 m: 917 and 967, 1,017, about 8% more, in the nearest views only. A frame that costs this much here is no measure of a phone; the shares are.
**Goldens** unchanged: nothing in the engine changed.
**Limits** roads have no ruts: a tile knows how far a pixel is from the road, not where across it. Faces are all of one kind. Hands and feet are stumps.
**Next** Claude, if one has a key (D17).

![Before and after: people, a garden, a meadow with its road](devlog/2026-12-31-close.jpg)

## 2026-12-31 (session 13) — Only the map (WEB-006)
**Asked for.** Blake: "Need option to show and hide ui. It takes up too much".
There was one, three taps deep in the menu, and any tap on the map brought everything back. Worse, a phone opened each world with a panel over half its screen, so with the bars above and below less than a third was left for the map.
**Done** An eye among the round buttons (or the H key) hides everything but itself, and the map works as before. It is remembered from one visit to the next. History goes on playing meanwhile, with the year in a small line. A phone no longer opens the stories by itself; wider screens, which have room beside the map, still do. The menu's "Only the map" is gone, as the eye does the same.
**Seen** on a phone's and a desktop's screen: hide, show, play while hidden, reload.
**Next** Claude, if one has a key (D17).

![A phone before, now, and with everything hidden](devlog/2026-12-31-hide.jpg)

## 2026-12-31 (session 13) — Claude, if you have a key (AI-001)
**Asked for.** Blake: "someone might be able to plug a claude api key into the app to make stories and generation better without making it necessary" (D17).
**Done** The first two steps of PLAN-claude. When a story's film starts, the web app sends its title and texts to the server. With a key, the server has Claude tell it better, and checks what comes back: names and numbers the story doesn't have, magic outside the tale, missing or endless chapters. What passes is kept in a file, so a story is paid for once. If it arrives before the first chapter, the film uses it for the whole story and says "Retold by AI from this world's records". Otherwise, and always without a key, the film is what it was.
**Not done** No real answer from Claude has been seen: there is no key here. How well it writes, how long it takes, what it costs and how often the check refuses are still estimates (AI-002). On the public site it stays off, because anyone could send any text (AI-003).
**Tested** 15 real stories pass their own check; invented people, wrong numbers and curses don't. End to end with a stand-in for Claude on the same machine: a good answer, a false one, a refusal and an error; a second request that cost nothing; no request at all when only another tool's key is set, or on the public site. The longest text allowed fits a 375 by 667 screen.
**Found on the way** The app's years and the years in the texts are two calendars; only the texts are sent. A title said "Burnt Three times".
**Next** AI-002 with a key; AI-003 for the public site; pictures for shared links (WEB-002).

## 2027-01-02 (session 14) — Towns of many colours, woods among the fields, and half the work a frame (RENDER-057, PERF-010)
**Asked for.** Blake: "Work all night … on continuing to improve graphics and art, game speed, and clean up code" (PLAN-night4).
**Done, looks**
- *Towns* were one red mass. Bricks have many colours, more walls are limewashed or half-timbered, roofs weather, and trees stand in gardens and churchyards. From afar streets part the blocks.
- *The country* was a patchwork without a tree between 2 and 15 m a pixel. Copses lie among the fields, and trees in hedges show from twice as far off, painted with their shadows beyond that.
- *The sea* towards the sun was burnt out to white; now it shows its waves. Snow covers lava that has gone cold.
**Done, speed.** Each cause was found by drawing the same thing again with one part left out.
- *The ground close up*: more than 85% of its cost was reading the photos of grass, stone and earth, up to 36 times a pixel, each read four times as careful as needed. How sharp to read is now told beforehand, and what would hardly show isn't read.
- *Noise* in the sea, clouds and ground comes from two small pictures instead of sums.
- *Houses*: walls on the far side are no longer drawn.
- *Painting a tile* took 101 ms and takes 49 (medians).
**Measured** in software on four cores, a walled town (`99`, `1308.4,825.1,0.3,68,60,10000`), before and now in turns: it opens in 62 and 69 s, now 36 and 43; a frame once still takes 703 and 861 ms, now 466 and 628. The second pair ran while other work did. A real graphics chip has hardware for reading pictures, so it will gain less.
**Changed by it** groves stand elsewhere, as the noise that places them is another; there are as many as before. Nothing in the engine changed.

![Before and after](devlog/2027-01-02-towns.jpg)

## 2027-01-02 (session 14) — More stories, and half the web code's time (N7, N8)
**Done** by two sub agents, reviewed and merged.
- *Stories*: sixteen kinds, up to five a world, each of another kind and of other realms where there are any; more legends, each with what is behind it; a chronicle that says how long a realm had stood and where silver was found. Finding and telling them takes less than half as long (world 21: 593 ms before, 211 now).
- *Clean-up outside the renderer*: one place for each button, pill, coat of arms and line in a list; seven faults mended, among them the rulers of some realms closing the whole page, and history playing at another pace than it said.
**Limits** a marriage can be dated after the end of a realm, a single war can last 147 years, and a made-up name can be a real word ("Divorce II" in world 256): all in the engine, in the backlog.

## 2027-01-02 (session 14) — Fields with edges, markets with a well, roads that keep dry, a tidier engine (RENDER-058, WG-045, N7)
**Done**
- *Farmland* ended in round blobs. It now ends field by field, at a hedge: what a field is used for is asked once, at its middle.
- *Mangrove flats* were bare brown; between the trees now grows sedge, with mud here and there.
- *Roads* ran through small pools, since the planner looked for water only every 400 to 500 m. It now looks every 125 m, also along the bends and lanes drawn afterwards, and a test looks between those points too.
- *Markets and village greens* have a well, with people at it, and up to three trees. The first market of a great town has a stone cross on steps. Stalls have weathered awnings, plain, dyed or striped, and baskets of goods.
- *The engine*, cleaned up by a sub agent and reviewed: `Plans.cs`, `History.cs` and the world tests split by subject, work that was done twice done once. Same output to the byte before this entry's other changes. By its own measurements, on a machine busy with other work, making a world costs 12 to 18% less time and one history allocates 704 MB instead of 1,397.
**Goldens** changed on purpose, engine **0.84.0 → 0.85.0**: roads take other ways around water, and squares hold new things. Histories are the same.
**Limits** what the closer look for water costs was not measured. Roads still seldom cross a bay or strait by bridge or ferry.

![Country by Kapran before and now, and a market](devlog/2027-01-02-market.jpg)

## 2027-01-02 (session 14) — Real people (RENDER-059)
**Asked for.** Blake: "I just want like realistic looking people".
**Done**
- *Bodies*: people were tubes with stumps for hands and a drawn mask for a face. Near by they are now a man's and a woman's body after MakeHuman's (CC0), dressed and with hair, hands that close around a spear, and eight faces of several skins and ages (D-121).
- *They walk*: a leg goes back straight and comes forward with its knee bent. Gowns hide most of it. Riders and boatmen sit with bent knees.
- *Dyes*: a town by the water could stand where nobody is counted, so its people had no dyes and all wore beige. They now take those of the nearest people.
- *Clear streets*: haze grew with how far off something lay compared to the middle of the view, so close up it hid houses 40 m away. Below 1.2 km it now thins with the real distance.
- *Trodden earth* had violet stains from the photo of grass laid over it, and ploughland looked like corduroy.
**Limits** old people have young bodies, and everyone one of two builds. Helmets are a cap of iron. What the new bodies cost a frame was not measured: other work was running.

![Before and now](devlog/2027-01-02-people.jpg)

## 2027-01-02 (session 14) — The phone's screen (WEB-007)
**Asked for.** Blake: things are hard to find, and the UI "takes up too much". Done by a sub agent, reviewed and merged.
**Done** Every screen was photographed on an upright phone (390 and 360 px), on its side and on a desktop.
- *Back* closes the card, list or film that is open, and only from the plain map leaves the world.
- *The map* fills an upright phone from the start instead of lying as a strip across it.
- *All six lists* show at once; before, History and Sights were off the screen. Nations are one line each. The round buttons step aside for a sheet.
- *The time bar* is lower and its headline has two lines. Before the realms it ran off a phone's screen, with the button for the next event; typing a year while history played was overwritten.
- *On its side* a phone has one row above and one below.
- Main buttons take a finger (44 px); nothing should lie under the notch or home bar. Those who ask their device for less motion get it, flights over the map included.
- One lost request no longer leaves a world without stories and cities.
**Limits** not seen on a real phone.

![Three screens of a phone, before and now by turns](devlog/2027-01-02-phone.jpg)

## 2027-01-02 (session 14) — Meadows and cornfields you can stand in (RENDER-060)
**Asked for.** Blake: "realistic looking grass".
**Done**
- *Grass* was drawn by a formula: a fan of ten flat blades. Tufts are now photographs of Poly Haven's scanned grasses, dandelions among them (D-122). No scan of corn is free, so wheat and barley are modelled stalk by stalk in the same tool, with ears that nod.
- *Seventeen times as many near the eye*, with as many drawn as before. Three in five tufts stand only around the viewer, moving on with them, each always at the same spots of the land.
- *Cost*, world 21, a meadow at eye height, 640×400 in software: 233 ms a frame before, 370 with the new grass, 267 once light and haze were worked out per tuft instead of per pixel and the pictures were read plainly. By a cornfield 883 before; not measured again at the end.
- *The ground between them* has the same photos once more, five times finer, below 5 cm a pixel; before it was a blur. Cobbles no longer glitter from above.
- *Lakes* were mottled. Their colour now hides the bed below 20 m, and wind draws streaks on them.
- *Broad squares* of great towns get rows of stalls in clusters and churches beside them, instead of an empty middle.
- *Tiles* share the bodies of their people instead of each holding a copy.
**Limits** grass stops some 60 m off, where the ground's own picture takes over. Trees between the eye and what it looks at still give way but leave their shadow. From straight above no tuft is drawn.

![Before and now](devlog/2027-01-02-grass.jpg)

## 2027-01-02 (session 14) — Histories without contradictions, and wars of hunger (TIME-069)
**Done**, for the most part by a sub agent, reviewed and merged. Counted over worlds 1 to 32, before and after:
- *Married into a realm that no longer stood*: 382 times, now none. *Married an enemy in the middle of a war*: 852, now none. *Children born after their realm's end or parent's fall*: 97,877, now none. The cause was one: each event drew its own year within its decade. Now none can come before what it follows from.
- *The longest war* took 208 years, now 62. Wars end after ten years without a battle, or as people tire of them, or by a marriage.
- *Everyday words as names* ("Divorce II"): 5,985 of 439,102, now 1 of 409,198.
- *Wars of hunger*: a ruler whose harvest failed may march on a neighbour whose did not. They start one war in a hundred, and the chronicle says how many had starved.
**Goldens** changed on purpose, engine **0.85.0 → 0.86.0**: all histories differ, and the towns with them.
**Limits** 39 of 1,662 famines have no bad weather at the realm's seat to show for it. Trade starts only 3 wars in 1,000.

## 2027-01-02 (session 14) — Hedges, trees after real ones, a real meadow, and nothing drawn that can't be seen (RENDER-061, PERF-011)
**Done**
- *Trees* were balls of leaves spread evenly. Their boughs and limbs now stand where those of six scanned trees do (D-123), so crowns are lopsided and have gaps.
- *Hedges* between fields were a dark line on the ground. They are bushes now, with trees in them, and come and go with their fields.
- *Meadows* looked like lichen on rock between 2 and 10 cm a pixel, for the photo was half gravel. There is no free photo of a plain meadow from the air, so 16 m of scanned grasses, dandelions and weeds were planted and photographed from above. Stones are left to dry land.
- *Out of view, not drawn*: trees and houses are kept in 16 cells a tile, and each cell is skipped out of view and picks its detail by its own distance (PERF-011). Before, all of a tile went through the shader, and with it every tree ever felled there.
**Measured** in software, 400×250, ms a frame, before and after, with the new trees, hedges and meadow: farmland (world 1337) 300 → 233; forest (world 21) 517 → 383; the steep hills of PERF-007 (world 1) 283 → 250. Houses in cells took a town (world 99) from 300 to 283.
**Limits** the trees of cells in view that were felled long ago still cost their share. Hedges have gaps where the lattice trees grow on misses their line.

![Before and now](devlog/2027-01-02-hedges.jpg)

## 2027-01-02 (session 14) — Beaches without steps, rice where it rains
**Done**
- *Beaches* ended in stair steps where wet ground lies behind them: sand switched to mud at 4 m above the water, which is known in whole metres. It fades now.
- *Rice* was grown from 650 mm of rain a year, so glaring green fields lay in dry grassland. It takes 900 mm and more; the history tells of millet, sorghum and beans below 1,000.
- *Grass* of which only some stands around the eye isn't worked out when the eye is high above it: 46 → 27 ms a frame for it over the town of world 99, in software.
- *Going back* out of a world while the map was still flying did nothing on a slow device: the page wrote its address after the browser had left it, which called the way out off. `back.spec.ts` found it.

## 2027-01-02 (session 14) — Plains with trees, green towns, wars for a toll town (engine 0.87.0, schema 30; RENDER-062, TIME-070, PERF-012)
**Done**
- *Plains* were a blur: a grain a few pixels wide, meant for crowns, lay over grass too, and nothing told wet ground from dry. Grass is greener near its brooks and paler high above them, the grain is a third as strong, and single trees stand about, as real ones up close and as dots with shadows from afar. People fell those last.
- *Towns* had bushes behind the houses and no tree, for those left from the wood were felled with it. A tree grows up in one yard in a few, and comes as the town does.
- *Wars over trade* were two in a thousand, for the reason measured how rich the neighbour was. Each realm now knows which foreign town takes toll of what it buys: that town is what the war is for, where the army marches and what changes hands. 2.8% of the wars of worlds 1 to 32.
- *Looking for a town's place* worked out all brooks around each spot, just to see that it is dry. It leaves them out: 13.0 → 6.3 s for the towns and roads of world 42, 6.4 → 4.9 for world 1337, on one core.
**Tried and dropped** clouds marched in long strides and short ones: more broken, 14% slower.
**Goldens** changed on purpose, engine **0.86.0 → 0.87.0**: histories and towns differ.

## 2027-01-02 (session 14) — Dry grass and tall trees up close (RENDER-063)
**Done**
- *Dry and grazed land* close up, seen at a phone's size, was covered in flat dark dashes: tufts stretched to three or four times their height. Short grass now stands in domed tussocks, the fewer the drier.
- *Tall slim trees* fell apart into separate clumps along a bare trunk. Their boughs grow with the crown's depth.
- *Hay ricks, charcoal mounds and soot on ruins* were drawn in square blocks; they wear the scans of straw and earth, or a soft stain.
**Looked at and left alone** dusk and night: the light changes over some seconds, and the survey had taken its pictures too early.

## 2027-01-02 (session 14) — Roads that go all the way (engine 0.88.0; ZOOM-024)
**Done**
- *Roads* came in loose pieces: a pixel had one number for whose it is, and a road across a village's fields took the village's. It showed only once that village stood, and the strip of field beside an older road showed without the village. On a road the number is now the road's own; whose the land is, is read beside it. A town's main streets run on past its last house only once there are roads for them to meet.
- *Town ground* was all that lay within a town's reach, houses or not: wide bare earth behind a river or between two quarters. It is now what lies near a house, church, keep or square; the rest is farmed.
**Goldens** changed on purpose, engine **0.87.0 → 0.88.0**: whose land it is and how much it is used are part of every tile. Histories are as they were.

## 2027-01-02 (session 14) — Four worlds ready instead of two (PERF-013)
**Done**
- *Memory*: the server kept two worlds, as each was thought to take 700 MB. Measured, a world was 290 MB and the rest waste not yet cleared away. The largest piece (58 MB, a list for every square of the map of the streams there) is now one sorted array of 10 MB, and a world 240 MB. Four are kept, so going back to one of them doesn't make it anew (7 to 24 s on one core). With .NET held to 1.5 GB, as on a 2 GB host, and one core, five worlds one after the other peaked at 1.6 GB and were made about as fast as when two were kept.
- *Ground close up*: trodden and ploughed ground had the softest of the scans for its finest layer; now the one with pebbles and twigs. Fields gain clearly, worn patches in squares a little.
Worlds are as they were: no golden changed.
