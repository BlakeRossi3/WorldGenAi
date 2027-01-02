# Backlog

Ordered: take the top unblocked item unless Blake names another. Each item should fit in one session.
Format: `- [ ] ID Title — AC: acceptance criteria.` Prefixes: CORE, GEO, WG, PPL, SIM, AI, NAR, QA, WEB, RENDER, DOC, OPS.
Gallery seeds referenced below are the fixed set in `tools/gallery/gallery.cjs` (QA-004).

## M1 — Terrain that looks authored

> **2026-12-13: zoom speed and look come first.** Blake answered the plan's decisions (yes to all five); its items
> come before everything below. Full ACs in [PLAN-seamless-zoom.md](PLAN-seamless-zoom.md) §6. RENDER-003 is parked
> (plan §10).

### Seamless zoom (PLAN-seamless-zoom)
- [x] ZOOM-010 Ask for the right tiles — rounded level, request once the zoom settles, 6 in flight.
- [x] ZOOM-011 Keep tiles — LRU cache, parent/child stand-ins, fade-in.
- [x] ZOOM-012 Shaders ready before they are needed.
- [~] ZOOM-013 Tile work off the main thread — deferred: after 012/014/016 and no hit-testing, a zoom-in has no long
  task over 50 ms and 1.7 s of script (AC 1.5 s) without workers. Revisit if the phone test shows jank on tile arrival.
- [x] ZOOM-014 Rivers built once.
- [x] ZOOM-015 Faster, smaller tiles from the server — D-025; no server cache (browsers keep tiles immutably).
- [x] ZOOM-016 Colour terrain on the GPU.
- [x] ZOOM-017 A coarse world that is always there.
- [x] RENDER-010 The far view is the same picture (relief capped at 12x for now; RENDER-011 brings it to 1–6x).
- [x] ZOOM-018 Prefetch — next zoom for the middle of a still view; ~45% of arrival tiles ready (AC 50%; a ring and wider area cost more than they saved).
- [x] ZOOM-019 Detail that grows in — D-026; no per-view instance cap yet (≈100k at z11, not needed so far).
- [x] RENDER-011 Relief you can read at every scale — exaggeration 1–6×, contrast grows with height; multi-scale blur not needed once the relief was real.
- [x] RENDER-012 Altitude belts and the treeline.
- [x] WG-020 Mountains with ridges and valleys — D-027. Close up (≤ 25 m/px) mountains are still soft: see WG-021.
- [x] WG-021 Crags close up: gullies that run downhill below the 2 km relief grid.
- [x] HYD-010 Rivers without discs or corners — D-028. Gravel bars and the far-zoom meander drop not done (not needed so far).
- [x] WG-022 Branching erosion — gullies that join downhill between the 2 km relief grid and the crags, on every slope; crags creased, not smooth (D-032).
- [x] WG-023 Rolling country and ragged coasts — plains rise and dip, coasts break into bays and skerries; rivers reach the sea wherever the coast ends up.
- [x] WG-024 Natural lake shores.
- [x] RENDER-014 Detail at every scale — ground, woods and clearings vary from the largest pattern a pixel holds to the smallest, so no zoom is empty (D-034).
- [x] RENDER-015 Close-up materials — rock with strata and cracks, scree, turf, sand and snow, told apart by slope, height and wetness.
- [x] RENDER-016 3D view — tilt, turn and zoom; 3D trees and boulders; names that stand on the land (D-033, D-035).
- [x] RENDER-013 Natural ground texture — tile goldens for engine 0.25.0 still to regenerate (Smart App Control
  blocks the golden-test DLL here): `CHRONICLER_UPDATE_GOLDENS=1 dotnet test tests/Chronicler.Golden.Tests`.
- [ ] Phase D: phone test on the production build, QA-TRIM, docs.

### A living land (Blake, 2026-12-25: "more realistic, run better, game design techniques, better frame rate")
World:
- [x] WG-025 Islands of mixed sizes — AC: an archipelago is a main island, a few middling ones and many small, after Korčák's law (islands larger than A ∝ A^−0.65); gated; batch report shows the spread.
- [x] WG-026 Mountains where plates meet — AC: each world has plates that drift; colliding edges raise ranges near coasts and across continents, edges at sea raise island arcs, parting edges open rifts; archetypes still hold; 48-seed gallery reviewed.
- [x] WG-027 Rivers carve the land — AC: stream-power erosion over geological time on the mesh, so ranges branch, valleys grade to the sea, and lakes are fewer and sit where they should; generation p95 still under 200 ms (met on first rolls; 200–300 ms with rerolls).
- [x] WG-028 Coasts by climate — AC: fjords and skerries where it is cold and steep, smooth sandy coasts where it is flat and warm (deltas: WG-029).
- [x] WG-029 River deltas — AC: big rivers split over low fans they build out into shallow, ice-free seas; the drawn arms follow; marsh and lagoons between them (D-041).
- [x] WG-030 Mountains with cliffs and character (Blake, 2026-12-26: "some cliffs, sharper edges, more variety", without losing the clean look) — AC: cliffs where hard rock crops out; sharp crests in some ranges, worn round ones in others; tested; reviewed near and far in several worlds (D-042).
- [x] WG-031 Clean mountains (Blake, 2026-12-26: "a little wormy and streaky … change the way the generation is done so it looks cleaner") — AC: no parallel ledges or fine streaks at any distance; clean faces, sharp ridges, some cliffs; tilted views no slower than before WG-030 (D-043).
Speed:
- [x] PERF-001 Resolution that adapts — AC: pixel ratio follows the measured frame time with hysteresis; full sharpness when still; `?fps` shows a meter Blake can read on his phone.
- [x] PERF-002 Tiles prepared off the main thread — AC: decoding, height ranges and packing in a worker; no long task from an arriving tile.
- [x] PERF-003 Cheaper frames — AC: cost per layer measured; the dearest cut; before/after in DEVLOG.
Look:
- [x] RENDER-017 No line where trees begin — AC: painted canopy gives way to trees by distance, not at tile edges.
- [x] RENDER-018 Air and weather — AC: haze that thickens low and far, drifting cloud shadows, a sky at the horizon.
- [x] RENDER-019 Shadows and hollows — AC: steep rock no longer smeared when tilted (hills' own shadows: RENDER-021).
- [x] RENDER-020 Lakes with detail (Blake, 2026-12-25: "lake coloring needs more detail") — AC: shallows, depth and shore visible at every zoom; colour differs by climate and height (glacial turquoise, clear blue, peat brown, silty green); reviewed on several lakes far and near.
- [x] RENDER-021 Hills cast shadows — AC: ranges shade the valleys beyond them; no seams between tiles (an engine plane: D-040).
- [ ] PERF-004 Measured on a phone — AC: Blake reads the `?fps` meter at the whole map, a lake, a tilted range and a forest; the slowest view gets fixed.

### Closer to real (Blake, 2026-12-26: "think about how we can make it more realistic … like ambient occlusion"; "work nonstop for 8 hours")
- [x] RENDER-022 Real light — AC: sun, sky and bounced light in linear space; ground that sees less sky is darker, without seams between tiles (D-044).
- [x] WG-032 Lowlands shaped by water — AC: plains have low valleys, hills and wooded brooks (D-045); no lowland flooded by it; drowned fjords without a dike of islets.
- [x] WG-033 Mountains, round two — AC: rock on walls not stretched when tilted; scree aprons under them; trough valleys where ice was.
- [x] RENDER-023 Woods that follow the land — AC: no round clearings; edges follow streams, slope, wetness and aspect.
- [x] WG-034 Deserts with shape — AC: dunes, mesas, dry riverbeds, salt pans, each where they belong.
- [x] RENDER-024 Sea and shore — AC: waves without a weave; beaches where the coast is low; no hard cyan outline.
- [x] PERF-005 Leaner and faster — AC: setup, tiles, paint and frames profiled; the dearest cut; whole-repo trim.
- [x] RENDER-025 Trees that look like trees — AC: crowns are volumes with leaves at their outline from any side; painted woods look like the drawn ones; no dearer than before (D-050).
- [x] RENDER-026 Ground close up — AC: grass, gravel and crags read as such at 0.1–1 m a pixel; no blurry blotches, no black dots on walls.
- [x] RENDER-027 Rivers — AC: banks and bars; width that varies; brooks seen close up.
- [x] WG-035 Mountains made by one erosion at every size — AC: ranges, ridges, spurs and side valleys that join as real ones do; nothing follows a grid's lines; no slower (D-051). Summits' names stand on the summits.
- [x] RENDER-028 Wide views — AC: calmer sea; no even pale rim along coasts; no straight edges in deltas. *Done 2026-12-26: surf breaks up and fades with distance; relief has no step at its edge.*
- [x] WG-036 Pools cut off from the sea — AC: a pool with no way to the open sea is a lake or marsh, without surf or a tropical beach. *Done 2026-12-26 (engine 0.42.0): the sea is traced on a ~375 m grid, a block at a time (D-052). About 94% of such water; what is left lies behind bars thinner than the grid.*
- [x] WG-037 Names for seas, lakes and rivers — AC: every sizeable sea, bay, strait, lake and river has a name in the world's language; lettering of its own, rivers' names along their course, no name over another; older names unchanged. *Done 2026-12-26 (contract v15, D-053).*

- [x] WG-039 Names that read aloud — AC: no name like "Uych" or "Schugpazh"; each world still has its own sound; sea names stay on the map and slope no more than ranges do. *Done 2026-12-27 (engine 0.44.0).*
- [x] FIX Beaded gullies on volcanoes. *Done 2026-12-27.*
- [x] PERF-005 Win back the time that light, mist and lava cost — AC: every benchmark view as fast as before RENDER-029, or faster, and looks the same. *Done 2026-12-27 (D-057).*

### Light, fire and mist (Blake, 2026-12-26: "Yes, do all three, starting with surfaces and light")
- [x] RENDER-029 Surfaces and light — AC: rock and ground close up are lit by how they lie, not by painted light and dark; snow, wet sand, rock and water each shine their own way, mirroring our sky; bright things roll off to white, never clip (D-054). *Done 2026-12-26.*
- [x] WG-038 Volcanoes with craters — AC: every volcano is a steep cone with a crater, gullied flanks and no spoked wheel; its foot joins the worn land around it. *Done 2026-12-26 (engine 0.43.0).*
- [x] RENDER-030 Living volcanoes — AC: active volcanoes have a glowing crater and smoke that drifts; a touch of glow around very bright things; sleeping ones have neither; steps down when frames are slow. *Done 2026-12-26 (D-055).*
- [x] RENDER-032 Lava worth looking at (Blake: "Lava could be way better") — AC: the lake is no even net of cracks; walls lit by it; streams run down the flanks along the ground, cooling as they go, with no trees in them; readable without the glow; little extra cost. *Done 2026-12-26 (D-056).*
- [x] RENDER-033 Dusk and night — AC: one button; lit windows, lava, stars and moon; the whole map readable at night; the day unchanged. *Done 2026-12-27 (D-059).*
- [x] WG-040 Glaciers — AC: ice only where snow outlasts the summer above it; tongues in the valleys, peaks out of the ice; moraines, streaks and crevasses that follow its flow; no trees, towns or rivers on it. *Done 2026-12-27 (engine 0.46.0, D-060).*
- [x] HYD-011 Rapids and waterfalls — AC: steep rivers run white; big drops are falls in a gorge, the same at every zoom. *Done 2026-12-27 (D-061).*
- [x] HYD-012 Falls to their full height — AC: under a tenth of falls show less than half of their drop (it was 32 to 63%); no gap at the foot; foam fades down the river; no shadows hanging over gorges. *Mostly done 2026-12-27 (engine 0.46.1): the first now 3 to 24% by world, so met in two of the five measured; the rest met.*
- [x] RENDER-034 Seasons — AC: one button; snow where the winter is cold enough, woods that turn and stand bare, a dry season in the tropics, lakes that freeze; summer looks as before; no cost per frame. *Done 2026-12-27.*
- [x] RENDER-035 Falling snow — AC: close up in winter, only where snow lies, flakes stand in the world as the camera moves. *Done 2026-12-27.*
- [x] RENDER-036 Houses worth a close look (Blake, 2026-12-27) — AC: chimneys, doors, shopfronts, shade under eaves; fences, gardens, haystacks and stalls; paved streets in towns; nothing drawn that is too small to see. *Done 2026-12-27.*
- [x] PERF-006 Trees and houses before the ground — AC: same picture, less ground shaded behind it. *Done 2026-12-27: 10 to 13% off a frame close up.*
- [x] RENDER-037 Farmland that looks farmed — AC: at every height from 0.1 to 12 m a pixel the fields read as fields; trees in hedges and along rivers; cleared woods without smudges or camouflage; each great field wheat or rice, not both; roofs of a slate town differ. *Done 2026-12-30 (engine 0.68.0, D-091).*
- [x] RENDER-038 The look of a modern game (Blake, 2026-12-30) — AC: trees and houses cast real shadows on whatever is there; corners and the foot of walls are darker; leaves have grain; steps down when frames are slow. *Done 2026-12-30 (D-093).*
- [x] RENDER-039 Standing grass and corn — AC: close up, grass, corn in its rows and hedges stand up from the ground in its own colour, thin out with distance, and sway. *Done 2026-12-30.*
- [x] RENDER-040 Clouds you can fly through — AC: in a tilted view heaps of cloud stand over their shadows, never before what you look at; none over the flat map. *Done 2026-12-30.*
- [x] RENDER-041 Rock, snow and land with a grain at every distance; water that mirrors its banks — AC: a tilted view of mountains shows no smears; nothing goes smooth between 1 and 12 m a pixel; trees by a river stand in it upside down; no tree blocks the eye. *Done 2026-12-30 (D-095).*
- [x] RENDER-042 Farmland and sky at middle heights — AC: from 2 to 20 m a pixel fields read as a patchwork with lines between them; clouds are white, crisp and never before what you look at; their shadows and the mist have no rings or hard edges. *Done 2026-12-30.*
- [x] RENDER-043 Sunlight in the air, and calmer fields and crowns — AC: near the ground, a look towards the sun passes bright air, cut into beams by trees and houses; fields without broad bands; crowns whose shaded side is green, not black. *Done 2026-12-30.*
- [x] RENDER-044 No walls while a close view loads — AC: a page opened straight on a close view never shows the step between fine tiles and much coarser ones beside them, unless tiles take over ten seconds. *Done 2026-12-30.*
- [x] RENDER-045 Clear lakes — AC: great lakes are blue out in the middle, not under mist; shallows run from pale sand to turquoise, with weed that has no hard edge. *Done 2026-12-30.*
- [x] SIM-HEARTS Rulers who are people (Blake, 2026-12-30) — AC: every ruler who lasts wants something that follows from who they are and where they live; what was done to a house is remembered and passed on; wars name the wrong they avenge; murders may have a murderer. *Done 2026-12-30 (D-097, engine 0.74.0).*
- [x] WEB-STORY Each world's three best stories, told as a film (Blake, 2026-12-30) — AC: every sentence can be checked against the history but the tale at the end, which says "They say"; who, where, why and how it ended is told; the camera flies to each place and the year turns. *Done 2026-12-30 (D-098).*
- [x] RENDER-046 No fields under houses (Blake, 2026-12-30) — AC: no plough or hedge between houses in any year; a left suburb is waste ground with a few ruins. *Done 2026-12-30.*
- [x] PPL-SHORE Fields keep back from the water (Blake, 2026-12-30) — AC: a belt of meadow and wood lies between fields and the sea or a lake, wider here and narrower there; no plough on land a river floods or on its banks, but in dry country fields reach the river; under 3% of the ground within 60 m of water near towns is ploughed. *Done 2026-12-30, engine 0.72.0.*
- [x] WG-043 Sea cliffs, as at Acapulco or Capri (Blake, 2026-12-30) — AC: 4 to 35% of sampled shores rise over 40 m within 60 m of the sea and at least half stay under 20 m, with beaches in between; no trees or grass where waves break; most ports stand low; no water drawn up a wall. *Done 2026-12-30, engine 0.73.0.*
- [x] WG-044 More kinds of world (Blake: "Add more templates"; D14) — AC: at least four more recipes with their own gates; mirrored or turned per world; climates that differ by more than warmth; 24 worlds side by side look different; every history still plays out. *Done 2026-12-31 (engine 0.84.0, D-117).*
- [x] TIME-064 Castles and holy places that grow over generations (Blake, 2026-12-30) — AC: from palisade to rings of walls, from shrine to minster or stepped mountain, by the labour a realm had; seen half built; none by quota; a few great ones in most worlds. *Done 2026-12-30, engine 0.76.0 (D-100).*
- [x] TIME-061 Towns where the history has them — AC: nine in ten places that were a seat or market of people in villages or better have a town in their cell; its size follows the most people it had; names follow the year. *Done 2026-12-30 (D-092, engine 0.69.0).*
- [x] TIME-063 Plagues true to life — AC: those that kill a quarter of everyone are centuries apart and followed by weaker returns; most others stay near and kill a few in a hundred. *Done 2026-12-30, engine 0.71.0.*
- [x] TIME-062 What the list still left out — AC: caves with people of the first age in them, that the chronicle and the card lead to; grains that differ by climate; town walls only where war or a ruler gave cause; no place named like a well-known real one. *Done 2026-12-30, engine 0.70.0 (D-094).*
- [ ] PERF-007 Cheaper ground close up — AC: seed 1 at `738,492,0.6,62,20` takes a quarter less time a frame; three quarters of it is the ground's shader.
- [x] WG-041 Towns out of the water, and no false shade — AC: no town's middle under water close up; no level ground in shade without a hill to cast it. *Done 2026-12-27 (engine 0.47.0).*
- [x] WG-042 No slabs of ice on high plains — AC: worlds 8, 99 and 123456 show mountains and valley glaciers, no straight edges. *Done 2026-12-27 (engine 0.48.0).*
- [x] HYD-013 Rivers begin as brooks, or at the lake they drain — AC: no blunt end at a source; the river leaves its lake level with it. *Done 2026-12-27 (engine 0.47.0).*
- [x] HYD-014 Brooks you can see — AC: close up, water runs in the valleys the relief drains by, never uphill, in a bed cut to it; they join each other and the rivers; mills, fords and footbridges stand on them; a tile in new country in under half a second. *Done 2026-12-29 (D-080, engine 0.59.0).*
- [x] RENDER-031 Mist in the valleys — AC: thin mist lies low in valleys, clearest in the tilted view; peaks stand clear of it; no visible cost. *Done 2026-12-26.*

### Mesh
- [x] GEO-001 Boundary points + Lloyd relaxation — AC: optional ring of evenly spaced points just outside the map so edge cells are bounded; `relaxIterations` setting (default 1) moves interior points to Voronoi centroids; property test: min spacing ≥ 0.5r after relaxation; goldens deliberately updated (engine 0.2.0). *Done 2026-12-12 (built after GEO-002, which it depends on).*
- [x] GEO-002 Dual mesh on Delaunator — AC: add `Delaunator` NuGet; `DualMesh` exposes regions (cells), triangles, half-edges, `Neighbors(cell)`, `IsBoundary(cell)`, triangle circumcenters/centroids, all as arrays; invariant tests (each half-edge's opposite points back; neighbor relation is symmetric; Euler characteristic); THIRD_PARTY_NOTICES updated.
- [x] GEO-003 Export mesh polygons — AC: contract v2 adds per-cell polygon vertex indices (flat arrays + offsets) and vertex coordinates; TS regenerated; payload for seed 42 < 1.5 MB uncompressed, size noted in DEVLOG.
- [x] RENDER-001 Draw Voronoi cells — AC: `/w/[seed]` fills cells instead of dots (one batched Graphics or mesh); debug toggle shows cell edges; 60 fps pan on a laptop; screenshot in DEVLOG.

### Elevation
- [x] CORE-002 Deterministic math policy — AC: decide (DECISIONS) how we use sin/cos/exp/pow: own polynomial approximations in `Chronicler.Core.Math.DMath` *or* a documented allowlist; implement whichever is chosen with tests against known values; add banned symbols for the rest.
- [x] CORE-003 Deterministic fractal noise — AC: seeded 2D value or simplex noise using only `DMath`; octave/fBm helper; golden fixture of a 16×16 sample; no `System.Random`.
- [x] WG-001 Elevation field + sea level — AC: `float[] Elevation` per cell (struct-of-arrays); `Hill` primitive (BFS blob growth from a start cell with per-ring decay and jitter); land = elevation > 0.2; exported per cell; land/water colors rendered.
- [x] WG-002 `Pit` and `Range` primitives — AC: Pit mirrors Hill downward; Range walks a noisy path between two points raising a ridge; unit tests on a small hand-built mesh; visible on gallery seed 7.
- [x] WG-003 `Trough` and `Strait` primitives — AC: Trough lowers along a path; Strait carves a water channel across land between two edges; test asserts the channel splits a landmass on a fixture.
- [x] WG-004 `Mask` and `Smooth` ops — AC: Mask fades elevation toward map edges; Smooth averages neighbors N times; each op unit-tested. (Noise texture already added in the placeholder terrain; `Add`/`Multiply` only if a template needs them.)
- [x] WG-005 Heightmap templates as data — AC: JSON template format (`archetype`, ordered steps with parameter *ranges*), JSON schema, loader with validation errors that name the step; templates embedded as resources; `chronicler templates validate`.
- [x] WG-006 Three archetypes — AC: *Great Continent*, *Twin Kingdoms*, *Archipelago* templates; archetype chosen per seed from the `"terrain"` stream (or `--archetype`); exported in the document; each looks intentional on 8 seeds.
- [x] WG-007 Water classification — ocean flood-filled from the edge, lakes from filled depressions (≥ 6 cells). *Done 2026-12-12 with HYD-001.*
- [x] WG-008 Coastline cleanup — AC: remove islands/lakes below a size threshold, smooth single-cell spikes; land ratio change ≤ 3%; before/after screenshots.
- [x] WG-009 Landmass ids, sizes and distance-to-coast field — AC: per-cell landmass id and coast distance; tests on fixtures; needed by QA-001 metrics and by the sim (coastal vs. inland holdings).

### Deep zoom (M1.5, Blake 2026-12-12: "zoom in a lot and see as small as a home"; D-017)
- [x] ZOOM-001 World scale — 1 map unit = 1.25 km, 1 elevation unit = 5,000 m, in WORLD_BIBLE and the contract. Resolution-independent templates and a finer base mesh were dropped: tiles refine the coarse field instead (D-017).
- [x] ZOOM-002 Tile pyramid — `/api/worlds/{seed}/tiles/{z}/{x}/{y}`: 256² heightfield + water cover, z 0–13 (~1 m/px), seamless, golden-hashed, ≥ 99% agreement with the world map away from coasts. Generation is 60–130 ms per tile, not yet < 50 ms (ZOOM-006).
- [x] ZOOM-003 Zoomable renderer — tiles streamed centre-first with cancellation and coarser placeholders; hillshade + elevation colours, rock on slopes, sea by depth; atlas cross-fades to realistic between 400 and 200 m/px; true-width rivers.
- [x] ZOOM-006 Close-up polish — tiles 23–32 ms (Release); no creases (bicubic coarse grid, rounded ridge crests); rivers traced in the engine (contract v8) and carved as valleys the drawn rivers follow; shore foam.
- [x] ZOOM-007 Animated water (Blake, 2026-12-12: "high quality, different but same style for ocean, lake and river") — AC: GPU-shaded moving water in the close-up: ocean swell, surf and glints; calmer lakes with wind ripples; rivers flowing downstream at a speed set by their size; shared lighting; seamless across tiles; 60 fps.
- [x] ZOOM-008 Meanders — AC: rivers wind at sub-cell scale (engine-side, so courses and carved valleys stay one source).
- [x] ZOOM-004 Ground cover — AC (after CLIM-002): forests as individual trees, grassland, rock, snow, beaches, reef shallows, drawn from biomes at close zoom.
- [x] ZOOM-005 Settlements and homes — AC: roads, fields, town and village layouts, castles and individual building footprints with realistic roofs at the closest zoom. *Done 2026-12-27 (engine 0.45.0, D-058).*
- [x] ZOOM-020 Buildings made of what the land offers (Blake, 2026-12-27) — AC: walls and roofs follow the timber, stone, clay, cold and rain around a place; neighbours build alike; churches and town walls of the best there is. *Done 2026-12-27 (engine 0.49.0, D-064).*
- [x] ZOOM-021 Towns and villages that look grown (Blake, 2026-12-27: "better detail and layout") — AC: no round towns or streets over empty land; main streets lined on both sides, blocks closed by houses with yards behind; a market with stalls; villages of several forms with fenced crofts; no lane through a croft. *Done 2026-12-27 (engine 0.50.0, D-065).*

### Landforms (Blake, 2026-12-12: mountains, plateaus, volcanoes and reefs must all exist)
- [x] WG-010 Plateaus and landform classes — AC: `plateau` template op (flat top, steep escarpment); every land cell classed plains / hills / mountains / plateau from elevation and local slope; exported per cell; each archetype yields mountains on every gallery seed and plateaus on some; tests on fixtures.
- [x] WG-011 Volcanoes — AC: 0–3 per world from a `"features"` stream (more in archipelagos: volcanic islands); steep cone with a crater; exported as features (`kind`, `cell`, `active`); drawn with a simple marker until M2 icons; tests: cones are local peaks, count bands per archetype.
- [x] WG-012 Coral reefs — AC (after CLIM-001): shallow sea cells (just below sea level, near land) in warm latitudes become reef; exported; drawn as a dotted shoal pattern; none in cold seas (tested).

### Water (pulled forward from M2 at Blake's request)
- [x] HYD-001 Drainage and rivers — priority flood (depression filling, flow direction), flux accumulation, rivers above a flux threshold, contract v4 (`water`, `downstream`, `flux`), rivers drawn with width ∝ √flux. *Done 2026-12-12.*
- [x] RENDER-005 Beautiful rivers — AC: rivers assembled into polylines and drawn as smooth tapered curves (Catmull-Rom or quadratic), joining cleanly at confluences, meeting coasts and lakes at the shore; lake shores inked; before/after screenshots.
- [x] HYD-002 Rainfall instead of uniform flux (moved from M2 when ready) — AC: wind direction per world, moisture carried from the sea and dropped on windward slopes (rain shadow); flux weighted by rainfall; visibly drier leeward rivers.

### Climate and weather (M2, pulled forward as needed)
- [x] CLIM-001 Temperature — AC: latitude-based temperature cooled by elevation (polynomial lapse curve, no trig); per-cell `temperature` exported; snowline visible on high mountains; test: higher is colder.
- [x] HYD-002 is the rainfall half of climate (wind, moisture, rain shadow, deserts).
- [x] CLIM-002 Biomes with resources — AC: Whittaker lookup (temperature × moisture) plus marsh/alpine special cases; per biome a small data table of yields (food, timber, game, stone, ore, fish) and terrain traits (movement cost, defense, concealment) that the sim will read (D-015).
- [ ] CLIM-003 Seasonal weather model — AC: per-region climate profile (season temperatures, storm/drought/flood odds, harsh-winter odds) from the fields above; deterministic `"weather"` stream yields one weather state per region per season for the sim; no rendering yet.

### Look
- [ ] DOC-001 STYLE_GUIDE v1 review — AC: Blake reviews palette, typography and the Atlas references in STYLE_GUIDE.md; open questions resolved and recorded.
- [x] RENDER-002 Noisy coastlines — AC: Red Blob noisy edges (recursive subdivision, seeded per edge so they're stable) on land/water borders; polygon structure no longer visible at default zoom.
- [x] RENDER-006 Relief icons and range names (Blake, 2026-12-13) — AC: hand-drawn peaks over mountains (sized by height, snow-capped above the snowline), mounds over hills, a drawn volcano; mountain ranges found and named in a per-world naming language; names curved along their range, constant size on screen, collision-free, more appearing as you zoom; summits and volcanoes named with their height.
- [x] RENDER-003 Atlas styling — dropped (Blake, 2026-12-25): no paper grain or vignette; the map aims for realism.
- [x] RENDER-004 Bake static terrain — each tile's ground is painted once to a texture (D-034).
- [x] WEB-001 World page states — AC: loading state (ink-drawn spinner), friendly error for unreachable API/bad seed, mobile-friendly header; Playwright smoke test.

### Quality
- [x] QA-001 Terrain metrics — AC: `Chronicler.Quality` computes land ratio, landmass count/size distribution, sliver count (cells with ≤1 land neighbor), edge contact (% border cells that are land), coastline complexity; unit tests; QUALITY.md table filled in.
- [x] QA-002 Terrain gates with deterministic retry — AC: per-archetype bands; failed gate re-rolls with `WorldRng.DeriveAttempt(seed, "terrain", n)` up to 8 attempts; `attempts` exported in metadata; test proves retry is deterministic.
- [x] QA-003 `chronicler batch` — AC: `chronicler batch --count 500 --out reports/` writes metrics CSV + a self-contained HTML report (histograms, failure rate per gate, mean attempts); runs in < 60 s.
- [x] QA-004 Gallery contact sheet — AC: `tools/gallery` renders 24 fixed + 24 random seeds via Playwright into a contact sheet PNG/HTML; CI uploads it as an artifact; instructions in CLAUDE.md.
- [ ] QA-005 Visual regression — AC: Playwright screenshot tests for seeds 1, 42, 1337 (pinned Chromium, tolerance documented); runs in CI.
- [ ] QA-TRIM Milestone trim pass — AC: whole-repo review for unused members, one-use helpers, speculative options and verbose code; net line count goes down; tests and goldens unchanged.
- [x] OPS-001 Run tests on Windows and macOS runners — AC: CI matrix for the engine job; golden hashes identical on all three OSes (determinism proof for the README).

## Time: scroll through the past (PLAN-time; SIMULATION has the long list)
Phase 1, the slider:
- [ ] TIME-001 Time it on the phone — AC: Blake's phone says how smooth playing is (`?fps`), and how long one tile's repaint takes; the plan's section 4 confirmed or changed.
- [x] TIME-002 Deep history — `Chronicler.Sim` plays 10,000 years by decades: people, craft, trees, mines, realms, rulers, wars, faiths, each with its reason.
- [x] TIME-004 The history file — `/api/worlds/{seed}/history`, 0.2 to 1.2 MB in engine 0.63.
- [x] TIME-005 The slider — ages, year, play, year in the address; realms, borders, camp fires and towns on the whole map; a card for the place you tap.
- [x] TIME-007 `histories` plays out many worlds and prints ages, realms and reasons as a table, for tuning; no gates (D-067). Pictures by year: the chart of the ages in the chronicle shows a world at a glance (D-090).

Later phases, one item each until their turn comes:
- [x] TIME-008 A past closer to ours — tired and salted soil, herders, cold centuries, granaries, heirs, marriages, tribute, allies, peoples with tongues, discoveries, great works; and a chronicle that takes you
  there. [SIMULATION](SIMULATION.md): all 140 items in, some with a part still to do.
- [x] TIME-010 Places live — houses, fields, roads and trees close up come and go with the year; felled trees leave stumps (D-068).
- [x] TIME-020 Homes through the ages. AC: phase 3. Done: tents, huts, longhouses, halls, palisades (D-069), mines (D-070), forts, temples, burial mounds, stone rings (D-075), windmills, water mills, quarries (D-078). Clay pits, kilns, furnaces, charcoal burners, coppice, orchards, vines (D-084).
- [x] TIME-030 War and ruin. AC: phase 4. Done: burnt towns and villages, ruins, arrows of war, neighbours in different colours (D-072), raiders, forts, named battlefields (D-074), forts close up (D-075), armies on the march (D-079), battles and sieges you can watch (D-081).
- [x] TIME-040 The land changes. AC: phase 5. Done: eruptions with lava that cools and greens over (D-073), volcanic soil, cold years after great ones (D-074). Lakes behind landslides, and floods when they burst (D-076). Deltas that grow, soil that washes away, harbours that silt up (D-082).
- [x] TIME-050 The look of time. Done: people, pack horses, herds, wild animals, boats, smoke, camp fires (D-071), carts, ships and pack trains on the wide map (D-077). Feasts by season, drying racks, villages by the sea (D-084).
- [x] TIME-055 Trade — goods that go the cheapest way to those who lack them; markets, ports, sea lanes and roads that come of it, and what they change (D-077).
- [ ] TIME-060 Named people in the last ~500 years. Phases 6 and 7. Done: ruling houses with children, marriages and family trees, coats of arms (D-085); pilgrims, legends, robbed ruins, drowned villages, fairs (D-086); clothes and pots of each people, coal, gems and amber (D-087); salt works, canals, paved roads, lights for ships, libraries, rice, pilgrims on the roads (D-088); seats that move, shrines, woodcutters, watchmen, old stones in new houses (D-089); the chart of the ages (D-090).

## Terrain-driven history (design intent for M3–M5; Blake, 2026-12-12)
Terrain must *heavily* shape what houses and characters do. These items are placeholders so the design isn't lost;
see WORLD_BIBLE "Terrain shapes history" and D-015.
- [ ] PPL-TERRAIN Settlement suitability from terrain — resources (forest, farmland, mines, fisheries, reefs), defensibility (hills, plateaus, river bends, mountain passes) and exposure (open plains, forest edges, coasts) each score separately, so "rich but raided" places exist. *Begun 2026-12-27 (D-058): towns stand by one score of food, water, level ground and climate; separate scores wait for M2.*
- [ ] AI-TERRAIN Terrain considerations in the utility AI — e.g. covet rich neighbours (forests, river valleys), fear exposed borders, prefer defensible seats in wartime, avoid winter campaigns through mountains; every one logged in `causes[]`.
- [ ] SIM-WEATHER Weather in the tick loop — harvests, famine, campaign seasons, storms at sea and impassable winter passes come from CLIM-003.
- [ ] SIM-VOLCANO Eruptions — active volcanoes erupt (rarely), destroying nearby holdings and enriching soil afterwards; logged as notable events.
- [x] DESIGN-MAGIC — *Settled by Blake 2026-12-30: no magic, only tales of it (WORLD_BIBLE).*

## Later (unsorted ideas)
- [x] OPS-002 Choose hosting (static web + API) and deploy. *Done 2026-12-30: Vercel, both in one project (D-101).*
- [x] WEB-003 Atlas (Blake, 2026-12-30: "fast travel to any of the nations … all of the histories together in one place … a list of all the cities") — AC: from any view, two taps to any nation, city, event or sight; search; sorted lists that follow the year. *Done 2026-12-30.*
- [~] PERF-008 Quick on the hosted site, cool on a phone (Blake, 2026-12-30: "30 seconds to render a city", "my phone is really hot") — AC: a city shows within 3 s of arriving on a page open for 10 s, on one server core; a still view costs a phone at most half of what it did. *Done: the server wakes when the page opens; fewer pixels and frames on phones. A cold server is ready in 17 s, was 38, or in 8 s for a world that another has worked out. A flight to a city is sharp about a second after it lands, on the live servers. Open: a new world's first server (15 to 20 s); proof on Blake's phone.*
- [x] RENDER-048 Black lines across the screen in 3D on Blake's phone (2026-12-30) — AC: cause found and gone. *Found here on 2026-12-31 at a screen of 800 × 500: the shade in corners, worked out at half sharpness, looked at the depth right between its pixels, and rounding picked. Gone here; not yet looked at on his phone.*
- [x] RENDER-049 Churches with real shapes (Blake, 2026-12-31) — AC: bays, buttresses, pointed windows set into the wall and towers, in the country's stone or wood; ruins look broken, nothing floats. *Done 2026-12-31 (D-106).*
- [x] RENDER-050 Trees with real leaves (Blake, 2026-12-31) — AC: boughs from photo-scanned models by kind, in every season, at no slower frame. *Done 2026-12-31 (D-107).*
- [x] RENDER-051 People and animals with bodies (Blake, 2026-12-31) — AC: no boxes; clothes by people and rank; each species known by its shape. *Done 2026-12-31 (D-108).*
- [x] PERF-009 A lighter first load (Blake, 2026-12-31: "Does cellular connection affect how fast things are loading?") — AC: a phone's opening view needs under 2.5 MB, no photo or tile that isn't seen. *Done 2026-12-31 (D-109).*
- [x] WEB-005 Interface rework (Blake, 2026-12-31: "ui rework with more quality of life improvements") — AC: [PLAN-ui](PLAN-ui.md) U1–U12, looked at on a phone's screen and a wide one. *Done 2026-12-31.*
- [x] WEB-006 Hide and show everything over the map — AC: one button that is always there, or the H key, hides all else and brings it back; it is remembered; time goes on meanwhile; a phone opens on the map, not on a panel.
- [x] AI-001 Stories retold by Claude, with a key of one's own — AC: without a key nothing changes and nothing is sent; an answer with a name, number or magic that the story lacks is refused; each story is paid for once, 200 a day at most; the film says that AI retold it.
- [ ] AI-002 Read before believing (PLAN-claude, step 3) — AC: 30 real stories read, none with a false "who did what to whom", fewer than 1 in 10 refused; what they cost and how long they take is written down. Needs a key, about 40 cents.
- [ ] AI-003 The server finds the stories itself (PLAN-claude, step 6) — AC: the same stories as the web app finds for ten seeds; no text of a visitor's goes to Claude; ten a minute for each visitor. Then the public site may have a key.
- [x] ZOOM-022 Cities that don't look alike (Blake, 2026-12-31: "all the cities look the same to me") — AC: of ten cities of two worlds, seen at 5 m a pixel side by side, each can be told from the others by shape, colour and at least one landmark; harbour towns touch the water.
- [x] RENDER-052 Town walls and tower tops with real shapes, the rest of T2 (Blake, 2026-12-31) — AC: merlons one can see the sky between, on towers too; walls with walks, towers and gates.
- [x] ZOOM-023 Cities with real variety (Blake, 2026-12-31: "Circular with a church in the middle and one square … it's weird when there is a massive city and nothing for miles") — AC: at least half of a world's greatest cities are not round (nearest side under 60% of the furthest); each has several churches, on average three squares, and houses, a church and farms outside its walls.
- [x] TIME-067 A click on a war goes to its soldiers, and they fight (Blake, 2026-12-31) — AC: every war with a battle leads to its field in the year it was fought; the camera stands close; men strike, parry and fall before one's eyes.
- [x] TIME-066 People at work in any year (D13) — AC: a wall that rises shows its masons, its scaffold and its courses; at a mine men dig and carry; a tree that is felled comes down before one's eyes; sellers stand at their stalls.
- [x] RENDER-053 The ground holds up close by — AC: no square blocks on any surface laid from photos; streets and squares that are cobbled show cobbles.
- [x] HYD-015 Rivers that move (Blake: "Maybe rivers should change shape over time. Nothing should drastically change in a year though") — AC: big rivers in level country ran through other loops once; each breaks through over decades, leaves a lake that silts up in 600 to 1,300 years, and a hollow that fades; no road, field, tree or house stands in the water of any year.
- [x] RENDER-054 No line across a river — AC: looking aslant along a river, its foam and riffles go on without a straight edge.
- [x] RENDER-055 A sun that moves — AC: shadows, slopes and clouds follow the sun as it sinks to dusk; a dawn with mist and haze; the day can go by by itself; the day itself looks and costs the same.
- [x] RENDER-056 Close-ups — AC: people have faces and shoulders, gardens hold plants, grass stands in tufts and never as dashes, roads have verges, wooded hills show no repeating pattern, a tree that gives way to the eye thins out instead of turning to dots; at most a few percent more for a frame.
- [x] TIME-068 Lakes and borders that ease — AC: a dammed lake fills and runs out over some thirty years, silt closes it from its shores, rubble sinks away; borders melt into the new ones; no share changes by more than a fifth in a year.
- [x] RENDER-057 Towns of many colours, woods among the fields (PLAN-night4, N1, N2, N4) — AC: no town is one mass of red; between 2 and 15 m a pixel the country has trees. *Done 2027-01-02.*
- [~] PERF-010 Half the work a frame, close up — AC: the walled town `99` at `1308.4,825.1,0.3,68,60,10000` opens in half the time, and a still frame costs half. *2027-01-02: 62 s to 36 and 703 ms to 466, in software; houses, sea and grass are the largest parts now.*
- [x] RENDER-058 Fields that end where a field ends — AC: farmland stops at hedges and furrows, never along a smooth curve through the crop; trees and ground agree on where. *Done 2027-01-02.*
- [x] RENDER-059 Real people — AC: close up they have faces, hands and feet, and walk with bending knees; a crowd is still one draw a tile. *Done 2027-01-02.*
- [x] WEB-007 The phone's screen — AC: the back gesture closes what is open; the map fills an upright phone; every list, speed and event button is on the screen at 360 px, upright and on its side. *Done 2027-01-02; not yet seen on a real phone.*
- [x] WG-045 Roads keep dry — AC: no road runs into a lake, a pool or the sea (world 21, west of Kapran at `971.55,846.35`).
- [x] TIME-069 Weddings and wars that make sense — AC: no one weds into a realm after its end (16 such in worlds 1 and 2); a war that has gone quiet ends, so none lasts a lifetime (the longest seen: 147 years); no name is an everyday English word ("Divorce II", world 256). *Done 2027-01-02: longest war 62 years, one everyday word left in 409,198 names.*
- [x] RENDER-060 Grass and corn you can stand in — AC: at eye height a meadow and a cornfield cover the ground, from photographs, at no more than 20% of a frame more. *Done 2027-01-02.*
- [x] RENDER-061 Countryside that looks grown — AC: crowns have the shape of real trees, fields have hedges one can see, meadows look like grass at 2 to 10 cm a pixel, and no view costs more than before. *Done 2027-01-02.*
- [x] PERF-011 Nothing drawn that can't be seen — AC: trees and houses out of view cost nothing; forest and farmland close up take a fifth less time a frame. *Done 2027-01-02: 517 ms to 383 and 300 to 233, in software.*
- [x] TIME-070 Trade worth a war — AC: rich tolls start a few wars in a hundred, as SIMULATION.md says they can (0.3% now). *Done 2027-01-02: 2.8%, for the towns that take toll of what a realm buys.*
- [x] RENDER-062 Plains and towns with trees in them — AC: open grassland from 1 to 10 m a pixel shows its wet and dry ground and lone trees, not a blur; towns have grown trees in their yards. *Done 2027-01-02.*
- [x] RENDER-063 Dry grass and tall trees up close — tussocks in place of flat dashes, whole crowns on slim trees, straw and earth in place of blocks. *Done 2027-01-02.*
- [x] ZOOM-024 Roads that go all the way — no road ends in a field or shows in pieces where a village isn't there yet; ground is trodden only near what stands on it. *Done 2027-01-02.*
- [~] PERF-012 A new world sooner — AC: the first visitor to a world waits half as long for its towns (12 s on the hosted server, which has one core).
- [x] PERF-013 More worlds at hand — going back to a world looked at a moment ago doesn't make it again. *Done 2027-01-02: four kept in 2 GB, was two.*
- [ ] WEB-002 Share button + Open Graph image per world.
- [x] CORE-004 Text seeds ("dragonfall") hashed to `WorldSeed` — D-030.
