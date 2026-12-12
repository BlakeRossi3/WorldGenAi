# Backlog

Ordered: take the top unblocked item unless Blake names another. Each item should fit in one session.
Format: `- [ ] ID Title — AC: acceptance criteria.` Prefixes: CORE, GEO, WG, PPL, SIM, AI, NAR, QA, WEB, RENDER, DOC, OPS.
Gallery seeds referenced below are the fixed set defined in QA-004 (until then: 1, 7, 42, 1337).

## M1 — Terrain that looks authored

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
- [ ] WG-003 `Trough` and `Strait` primitives — AC: Trough lowers along a path; Strait carves a water channel across land between two edges; test asserts the channel splits a landmass on a fixture.
- [ ] WG-004 `Mask` and `Smooth` ops — AC: Mask fades elevation toward map edges; Smooth averages neighbors N times; each op unit-tested. (Noise texture already added in the placeholder terrain; `Add`/`Multiply` only if a template needs them.)
- [ ] WG-005 Heightmap templates as data — AC: JSON template format (`archetype`, ordered steps with parameter *ranges*), JSON schema, loader with validation errors that name the step; templates embedded as resources; `chronicler templates validate`.
- [ ] WG-006 Three archetypes — AC: *Great Continent*, *Twin Kingdoms*, *Archipelago* templates; archetype chosen per seed from the `"terrain"` stream (or `--archetype`); exported in the document; each looks intentional on 8 seeds.
- [x] WG-007 Water classification — ocean flood-filled from the edge, lakes from filled depressions (≥ 6 cells). *Done 2026-12-12 with HYD-001.*
- [ ] WG-009 Landmass ids, sizes and distance-to-coast field — AC: per-cell landmass id and coast distance; tests on fixtures; needed by QA-001 metrics.
- [ ] WG-008 Coastline cleanup — AC: remove islands/lakes below a size threshold, smooth single-cell spikes; land ratio change ≤ 3%; before/after screenshots.

### Water (pulled forward from M2 at Blake's request)
- [x] HYD-001 Drainage and rivers — priority flood (depression filling, flow direction), flux accumulation, rivers above a flux threshold, contract v4 (`water`, `downstream`, `flux`), rivers drawn with width ∝ √flux. *Done 2026-12-12.*
- [x] RENDER-005 Beautiful rivers — AC: rivers assembled into polylines and drawn as smooth tapered curves (Catmull-Rom or quadratic), joining cleanly at confluences, meeting coasts and lakes at the shore; lake shores inked; before/after screenshots.
- [ ] HYD-002 Rainfall instead of uniform flux (moved from M2 when ready) — AC: wind direction per world, moisture carried from the sea and dropped on windward slopes (rain shadow); flux weighted by rainfall; visibly drier leeward rivers.

### Look
- [ ] DOC-001 STYLE_GUIDE v1 review — AC: Blake reviews palette, typography and the Atlas references in STYLE_GUIDE.md; open questions resolved and recorded.
- [ ] RENDER-002 Noisy coastlines — AC: Red Blob noisy edges (recursive subdivision, seeded per edge so they're stable) on land/water borders; polygon structure no longer visible at default zoom.
- [ ] RENDER-003 Atlas styling — AC: parchment texture + vignette, ink coastline, 2–3 fading coast ripple lines, sea tint; follows STYLE_GUIDE; screenshot pair before/after.
- [ ] RENDER-004 Bake static terrain — AC: terrain layer rendered once to a RenderTexture (with LOD re-bake on deep zoom); frame time measured before/after in DEVLOG.
- [ ] WEB-001 World page states — AC: loading state (ink-drawn spinner), friendly error for unreachable API/bad seed, mobile-friendly header; Playwright smoke test.

### Quality
- [ ] QA-001 Terrain metrics — AC: `Chronicler.Quality` computes land ratio, landmass count/size distribution, sliver count (cells with ≤1 land neighbor), edge contact (% border cells that are land), coastline complexity; unit tests; QUALITY.md table filled in.
- [ ] QA-002 Terrain gates with deterministic retry — AC: per-archetype bands; failed gate re-rolls with `WorldRng.DeriveAttempt(seed, "terrain", n)` up to 8 attempts; `attempts` exported in metadata; test proves retry is deterministic.
- [ ] QA-003 `chronicler batch` — AC: `chronicler batch --count 500 --out reports/` writes metrics CSV + a self-contained HTML report (histograms, failure rate per gate, mean attempts); runs in < 60 s.
- [ ] QA-004 Gallery contact sheet — AC: `tools/gallery` renders 24 fixed + 24 random seeds via Playwright into a contact sheet PNG/HTML; CI uploads it as an artifact; instructions in CLAUDE.md.
- [ ] QA-005 Visual regression — AC: Playwright screenshot tests for seeds 1, 42, 1337 (pinned Chromium, tolerance documented); runs in CI.
- [ ] QA-TRIM Milestone trim pass — AC: whole-repo review for unused members, one-use helpers, speculative options and verbose code; net line count goes down; tests and goldens unchanged.
- [ ] OPS-001 Run tests on Windows and macOS runners — AC: CI matrix for the engine job; golden hashes identical on all three OSes (determinism proof for the README).

## Later (unsorted ideas)
- [ ] OPS-002 Choose hosting (static web + API) and deploy a preview.
- [ ] WEB-002 Share button + Open Graph image per world.
- [ ] CORE-004 Text seeds ("dragonfall") hashed to `WorldSeed`.
