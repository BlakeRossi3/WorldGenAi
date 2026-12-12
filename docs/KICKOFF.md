# Project Kickoff: "Chronicler" — An Emergent-History World Engine

> **How to use this file:** Paste this whole document into Claude Code as your first message in an empty folder (or save it as `docs/KICKOFF.md` and tell Claude Code to read it). It contains the project vision, the research behind the technology choices, the architecture, quality standards, the milestone roadmap, and the daily working agreement.
>
> "Chronicler" is a working codename. Rename it whenever you like.
>
> *(Saved verbatim at kickoff on 2026-12-12. Where reality has since diverged — versions, layout — `docs/DECISIONS.md` is authoritative.)*

---

## 0. Instructions to Claude Code (read first)

You are the lead engineer on a long-running, portfolio-grade project with me, **Blake Rossi**. We will work on this **every day for months**. Your job in this first session is to:

1. Read this entire document carefully.
2. Verify the current stable versions of every tool and library named here (.NET, SvelteKit, Svelte, PixiJS, the Anthropic C# SDK, Delaunator, etc.). Things move fast. If something here is outdated, choose the current equivalent and record the change in `docs/DECISIONS.md`.
3. Set up the repository skeleton, the documentation system (Section 11), CI, and the deterministic random number foundation (Milestone 0).
4. Write the backlog for Milestone 1 as small, independent tasks that each fit in one session.
5. Stop and show me what you built, what you decided, and what's next.

**Ground rules for every session:**
- Do not try to build everything at once. Ship small, tested, working increments. A working ugly thing beats a beautiful plan.
- Every change keeps the build green and the tests passing.
- When you make a non-obvious technical decision, write 2–5 lines about it in `docs/DECISIONS.md` (lightweight ADR format). I'll use these to explain the project in job interviews.
- When you're unsure about a product or design choice (not a technical detail), ask me instead of guessing.
- The world must be **original**. This project is inspired by the *feel* of A Song of Ice and Fire / Game of Thrones (feudal houses, succession crises, feuds, wars, dynasties), but it must never use names, houses, places, terms or text from those works, or any other copyrighted setting.

---

## 1. Who I am and why this project exists

- I'm Blake Rossi, a recent RIT graduate in **Game Design and Development**. I'm a **C#/.NET and full-stack developer**, and I build frontends in **SvelteKit**.
- My coursework included **Game AI**: behavior trees, BSP procedural generation, pathfinding and reinforcement learning. This project should put those skills to work.
- I previously built a "Targaryen dynasty explorer" (an information hub for an existing fictional dynasty). This project is the evolution of that idea: **instead of exploring a dynasty someone else wrote, the engine generates the dynasties, the world and the history itself.**
- I'm job hunting. This must be **resume and portfolio worthy**: clean architecture, real tests, a live demo, a great README with GIFs, and a story I can tell in interviews.
- I want something I'm **proud to show my friends**: they press a button, a beautiful new world appears, and they can lose 30 minutes reading about the betrayals and wars of houses that never existed.
- It has to be **scalable**: an endless backlog of small, satisfying daily tasks, each of which makes every world richer.

### The one-sentence pitch
> *Press "Generate." Get a hand-drawn-looking fantasy continent and 500 years of simulated history: noble houses with family trees and coats of arms, succession crises, feuds that last generations, wars that redraw the map, all written up as in-world chronicles. Every world is different. Every world is good.*

---

## 2. Research summary: how the best projects in this space were built

These are the reference projects. Study the linked material when you reach the relevant milestone. **Learn from the algorithms; write our own implementation in C#.** If you ever port code directly, respect its license and credit it in `THIRD_PARTY_NOTICES.md`.

### 2.1 Map generation
- **Azgaar's Fantasy Map Generator**: the gold standard for browser fantasy maps. Built on a Voronoi diagram (D3) rendered to SVG. Its heightmaps come from **templates composed of primitive operations** (Hill, Pit, Range, Trough, Strait, and so on) applied to a Voronoi cell grid. Rivers come from **precipitation → flux → flow accumulation**. Read: https://github.com/Azgaar/Fantasy-Map-Generator and its wiki.
  - *Lesson for us:* **templates are the secret to consistent quality.** Pure noise produces random blobs; composed primitives produce continents that look designed.
  - One developer who tried a raw Voronoi generator for a strategy sim found the simulation worked but the maps didn't look good to players, and switched to Azgaar exports. That is exactly the failure we must avoid. **Our maps must look authored.**
- **Red Blob Games (Amit Patel)**: polygon map generation, mapgen2 and mapgen4. Start here for the dual-mesh (Delaunay + Voronoi) data structure, **noisy edges** (to hide the polygon structure), drainage, and stylized rendering.
  - https://www.redblobgames.com/maps/polygon-map-generation/
  - https://www.redblobgames.com/maps/noisy-edges/
  - https://www.redblobgames.com/maps/mapgen4/ (designed to "look pretty instead of generating realistic terrain"; simulates evaporation, wind and rainfall to produce biomes and rivers)
  - https://www.redblobgames.com/x/1638-voronoi-strategy-mapgen/ (stylized renderer: an icon in each Voronoi cell)
  - https://www.redblobgames.com/x/2022-voronoi-maps-tutorial
  - *Lesson:* drawing curves and text in raw WebGL is much more work than in 2D Canvas. Amit eventually draped a 2D canvas over his WebGL map. **Plan the label layer from day one.**
- **Martin O'Leary, "Generating fantasy maps"**: the classic write-up behind the @unchartedatlas bot (erosion, coastline cleanup, rendering, label placement). https://mewo2.com/notes/terrain/ (archive: https://web.archive.org/web/20240516225320/https://mewo2.com/notes/terrain/)
- **Here Dragons Abound (Scott Turner)**: a years-long blog about making procedural fantasy maps *beautiful*: label placement, coastlines, compasses, color theory, and the trade-off between creativity and acceptability ("conservative generators"). https://heredragonsabound.blogspot.com
- **Watabou (Oleg Dolya)**: the Medieval Fantasy City Generator, Perilous Shores and other tools. The visual bar to aim for: restrained, elegant and hand-drawn. https://watabou.github.io

### 2.2 History generation
- **Dwarf Fortress (Tarn Adams)**: the gold standard for simulated history. The world history is generated by the game essentially playing a strategy game against itself. Tarn Adams' four simulation principles (*Game AI Pro 2*, Ch. 41, free PDF: http://www.gameaipro.com/GameAIPro2/GameAIPro2_Chapter41_Simulation_Principles_from_Dwarf_Fortress.pdf):
  1. **Don't overplan your model.** Get something running early and iterate.
  2. **Break down and understand the system.** Model the underlying fields and interactions, not the end result. DF derives biomes from temperature, rainfall, elevation and drainage instead of painting biomes directly.
  3. **Don't overcomplicate.** Only include variables that affect what the player sees, or one layer below that.
  4. **Base the model on real-world analogs.** Rain shadows and drainage made the maps better.
  - Its pipeline order is worth copying: elevation → temperature/rainfall/drainage/vegetation → biomes → rivers → flora and fauna → civilizations (settlements, trade, war).
- **Caves of Qud, Sultan histories (Jason Grinblat & Brian Bucklew)**: paper: https://pcgworkshop.com/archive/grinblat2017subverting.pdf. GDC talk: "Procedurally Generating History in Caves of Qud."
  - Key idea: **generate the event first, then rationalize a cause from the entity's existing properties.** Each event has candidate "explanations" (allied factions, profession, domain). Pick one; if none exists, reroll, then fall back or mutate state to invent one.
  - Text comes from a **Tracery-like replacement grammar** stored as data, keyed by theme ("domains").
  - **Keep the number of shared properties small** so themes recur and read as narrative. Lean on **apophenia**: readers connect the dots themselves.
  - *Lesson for us:* we use a real simulation (like DF) for the big causal backbone (births, deaths, succession, wars), plus Qud-style rationalization and grammars for flavor, motives and prose. We don't need to simulate every motive if the text makes the events feel motivated.
- **Crusader Kings III (Paradox)**: the model for dynasty and character drama. Characters usually have **at most 3 personality traits**, and those traits strongly shape their behavior (a Greedy character should *feel* greedy). Traits are inherited and drive AI decisions.

### 2.3 Character AI
- **Utility AI** is the standard for strategy and sim decision-making. Free *Game AI Pro* chapters:
  - Intro to Utility Theory: http://www.gameaipro.com/GameAIPro/GameAIPro_Chapter09_An_Introduction_to_Utility_Theory.pdf
  - Dual-Utility Reasoning: http://www.gameaipro.com/GameAIPro2/GameAIPro2_Chapter03_Dual-Utility_Reasoning.pdf
  - Choosing Effective Utility-Based Considerations: http://www.gameaipro.com/GameAIPro3/GameAIPro3_Chapter13_Choosing_Effective_Utility-Based_Considerations.pdf
  - Dragon Age Inquisition's utility scoring architecture: http://www.gameaipro.com/GameAIPro3/GameAIPro3_Chapter31_Behavior_Decision_System_Dragon_Age_Inquisition's_Utility_Scoring_Architecture.pdf
  - Utility decisions inside behavior trees: http://www.gameaipro.com/GameAIPro/GameAIPro_Chapter10_Building_Utility_Decisions_into_Your_Existing_Behavior_Tree.pdf

### 2.4 Names and languages
- **Martin O'Leary, "Generating naming languages"**: each culture gets a light "naming language" (phoneme inventory, syllable structure, orthography, common morphemes like "-burg", "river", "castle"), so names within a culture sound consistent and different from other cultures. https://www.mewo2.com/notes/naming-language/
- Also see Frozen Fractal's notes on constructed languages: https://frozenfractal.com/blog/2024/8/9/around-the-world-19-constructing-languages
- C# reference library to evaluate (or learn from): **Syllabore**, a procedural name generator for .NET.

### 2.5 The quality problem
- **Kate Compton's "10,000 Bowls of Oatmeal" problem**: a generator can produce endless mathematically unique outputs that all *feel the same*. She distinguishes **perceptual differentiation** (you can tell two outputs apart at a glance) from **perceptual uniqueness** (each output is memorable, like a main character rather than a face in a crowd).
  - *Lesson:* "every world different but just as good" requires (a) **strong constraints and templates** so quality is consistent, and (b) **a few deliberately distinctive "signature" features per world** so each one is memorable. Section 7 turns this into engineering.

---

## 3. Technology decisions

Verify all versions at kickoff. Record any changes in `docs/DECISIONS.md`.

| Layer | Choice | Why |
|---|---|---|
| Simulation engine | **C# on .NET 10 (LTS)**, pure class libraries | Blake's primary language. Fast, testable, and can later run in the browser (WASM) or inside Godot. |
| Geometry | **Delaunator (C# port, NuGet `Delaunator`)** + our own dual-mesh wrapper; Poisson-disc point sampling | Port of Mapbox's Delaunator, which Red Blob uses. The dual-mesh approach is proven. Alternative to evaluate: SharpVoronoiLib. |
| Randomness | **Our own PRNG (PCG32 or xoshiro256\*\*)** with named sub-streams | `System.Random`'s seeded sequence is **not guaranteed stable across .NET versions**, so seeds would silently break. We own the algorithm and lock it with golden tests. |
| API server | **ASP.NET Core Minimal API** | Serves world generation during development, LLM chronicle generation (the API key stays server-side), caching and later a gallery. |
| LLM prose | **Official Anthropic C# SDK (NuGet `Anthropic`, v10+)** | Official SDK (it was in beta at last check, so verify). Use a Sonnet-class model for long chronicles and a Haiku-class model for short flavor text. Check the docs for current model IDs. Use prompt caching. |
| Frontend | **SvelteKit + Svelte 5 (runes) + TypeScript** | Blake's frontend stack. SvelteKit 3 was released recently; use the latest stable major version and verify adapters. |
| Map rendering | **PixiJS v8** (WebGL/WebGPU) for the map canvas; DOM/Svelte for UI panels | GPU-accelerated 2D with batching, built for panning and zooming large static worlds. Bake static terrain to textures and draw dynamic layers (borders, icons, labels) on top. Evaluate `pixi-viewport` (or equivalent) for pan/zoom with v8. |
| Charts and trees | **d3-hierarchy / d3-shape** (layout math only) rendered in SVG/Svelte | Family trees, war timelines and population charts. These stay as crisp, accessible SVG. |
| Data contract | Versioned JSON (`schemaVersion`) between engine and web; TypeScript types **generated from C#** | One source of truth for the data shapes. MessagePack can come later if payloads get big. |
| Tests | **xUnit** + golden-seed snapshot tests + property-based tests (e.g. FsCheck) + **Playwright** visual tests for the web | Determinism and invariants are the backbone of a simulation. |
| CI | **GitHub Actions**: build, test, lint, and render the seed gallery as an artifact | Visible quality on every push. |
| Hosting (later) | Static frontend (Cloudflare Pages / GitHub Pages) + small API (Azure Container Apps, Fly.io or similar) | Cheap and simple. Blake has Azure experience. |
| In-browser generation (Milestone 8) | **.NET WebAssembly without Blazor** (`[JSExport]`) running in a **Web Worker** | Instant generation with no server. **Risk:** non-Blazor .NET WASM interop has had rough edges (some people reported breakage when moving to .NET 10), so this is a later, spiked milestone behind an interface, never a day-one dependency. |

**Fonts (open-licensed, verify licenses):** a display serif for titles (e.g. Cinzel or IM Fell English), a readable book serif for chronicles (e.g. EB Garamond or Cormorant Garamond), and a clean UI sans-serif (e.g. Inter).

---

## 4. Architecture

### 4.1 Repository layout (proposal; adjust if you have good reasons)
```
chronicler/
  README.md
  CLAUDE.md                      # working agreement for Claude Code (see Section 11)
  THIRD_PARTY_NOTICES.md
  docs/
    KICKOFF.md                   # this file
    ROADMAP.md                   # milestones + status
    BACKLOG.md                   # ordered, bite-sized tasks
    DECISIONS.md                 # lightweight ADRs
    DEVLOG.md                    # one short entry per session
    QUALITY.md                   # quality gates & metrics definitions
    STYLE_GUIDE.md               # visual art direction
    WORLD_BIBLE.md               # rules of the generated worlds (eras, titles, laws)
  engine/
    Chronicler.sln
    src/
      Chronicler.Core/           # PRNG, math, IDs, time, shared types. No I/O.
      Chronicler.Geometry/       # Poisson sampling, dual mesh, noisy edges
      Chronicler.Worldgen/       # heightmap templates, climate, hydrology, biomes
      Chronicler.Peoples/        # cultures, naming languages, settlements, houses, heraldry
      Chronicler.Sim/            # tick loop, systems, utility AI, event log
      Chronicler.Narrative/      # grammars, event phrasing, chronicle assembly, LLM prompts
      Chronicler.Quality/        # metrics, gates, batch evaluation
      Chronicler.Export/         # JSON contract, schema versioning, TS type generation
      Chronicler.Cli/            # `chronicler gen --seed 42`, `chronicler batch --count 500`
      Chronicler.Api/            # ASP.NET Core minimal API
    tests/
      Chronicler.Core.Tests/
      Chronicler.Worldgen.Tests/
      Chronicler.Sim.Tests/
      Chronicler.Golden.Tests/   # seed snapshots
  web/
    (SvelteKit app)
    src/lib/render/              # PixiJS map renderer (layers, styles, labels)
    src/lib/data/                # generated TS types, loaders
    src/routes/                  # /, /w/[seed], /w/[seed]/house/[id], ...
    tests/visual/                # Playwright screenshot tests
  tools/
    gallery/                     # builds a contact sheet of N seeds for daily review
```

### 4.2 The pipeline
```
Seed ──► Worldgen ──► Peoples ──► History Sim ──► Narrative ──► Export ──► Web
          │            │            │               │
          │            │            │               └─ grammar text (deterministic)
          │            │            │                  + LLM chronicles (cached, optional)
          │            │            └─ immutable Event Log = source of truth
          │            └─ cultures, names, settlements, founding houses, heraldry
          └─ mesh, heightmap template, climate, rivers, biomes
     Quality gates run after every stage (Section 7)
```

### 4.3 Core principles
1. **Determinism is sacred.** Same seed + same engine version = byte-identical world. Rules:
   - Use only our PRNG. Never use `System.Random`, `Guid.NewGuid()`, `DateTime.Now` or unordered `HashSet`/`Dictionary` iteration in generation logic.
   - **Named sub-streams:** derive each subsystem's RNG from `Hash(worldSeed, "terrain")`, `Hash(worldSeed, "history")`, and so on. Then adding a feature to history doesn't reshuffle the terrain of every existing seed.
   - No parallelism in simulation logic unless it's provably order-independent.
   - Be careful with floating-point transcendental functions (`Math.Sin`, `Math.Pow`, …), which can differ across platforms. Golden tests must also run on the WASM build when it exists.
   - Golden tests: hash the exported JSON for a fixed set of seeds. A change to the output must be deliberate (bump `engineVersion`, update the goldens, note it in DEVLOG).
2. **The Event Log is the source of truth.** Every meaningful change in history is an immutable event record: `{ id, date, type, participants[], place, causes[], data }`. Current state can be rebuilt by replaying events. The map's timeline slider, family trees, wiki pages and chronicles are all *views* of the log.
3. **Engine has no UI dependencies.** `Chronicler.Core`/`Worldgen`/`Sim` are pure libraries. That keeps them testable, runnable from the CLI, the API, WASM or a future Godot game.
4. **Data-driven content.** Event types, trait definitions, grammar rules, heightmap templates, palettes and naming-language presets live in data files (JSON/YAML) with schema validation, so adding content is a daily task that doesn't touch engine code.
5. **Simple first (Tarn's principle 3).** Only add a variable when it changes something the reader sees.

---

## 5. World generation: detailed spec

### 5.1 Mesh
- Poisson-disc sampling for evenly spaced points (start with roughly 10k–20k cells; make it configurable), optionally relaxed with Lloyd's algorithm.
- Delaunay triangulation → dual-mesh structure (regions = Voronoi cells, triangles, half-edges) following Red Blob's design.
- Store per-cell data as struct-of-arrays (`float[] elevation`, `byte[] biome`, ...) for speed and cheap serialization.

### 5.2 Heightmap via templates (Azgaar-style)
- Primitive ops: `Hill`, `Pit`, `Range`, `Trough`, `Strait`, `Mask`, `Smooth`, `Add`, `Multiply`, plus low-amplitude fractal noise for texture.
- **World archetypes** are templates of primitives with randomized parameters: e.g. *Great Continent*, *Twin Kingdoms* (two landmasses and a contested strait), *Archipelago*, *Inland Sea*, *Peninsula Realm*, *Shattered Coast*, *Highland Heart*. Each archetype naturally produces different political drama: straits become chokepoints, highlands become fortress realms, islands become naval powers.
- Coastline cleanup passes (O'Leary), and removal of tiny islands and lakes below a size threshold.

### 5.3 Climate and hydrology (Tarn's principles 2 and 4)
- Latitude-based temperature, cooled by elevation.
- Prevailing wind direction per world. Moisture is carried from the oceans and dropped on windward slopes, which creates **rain shadows** and deserts.
- Depression filling (e.g. priority-flood) → flow direction → flow accumulation → rivers where flux exceeds a threshold. River width scales with flux, and lakes sit where depressions are kept on purpose.
- Biomes from a temperature × moisture lookup (Whittaker-style), plus special cases: marsh where drainage is poor, alpine where elevation is high.

### 5.4 Peoples and places
- **Cultures** spread from seed points across reachable land (weighted by terrain cost). Each gets a **naming language** (O'Leary method), a color family, heraldic preferences and value biases (honor vs. cunning, martial vs. mercantile).
- **Settlements** are placed by a suitability score: river mouths, confluences, coasts, fertile biomes, defensible high ground. They are ranked as capital, city, town or keep.
- **Regions/provinces** are grown from settlements and become the units that titles control.
- **Founding houses**: one per major holding, each with a founder couple, a motto (from a grammar), a **procedural coat of arms** (SVG; respect the tincture rule of no metal on metal and no color on color; common charges like beasts, weapons, celestial bodies and geometric ordinaries), and a "house domain" theme in the Qud sense (e.g. *the sea*, *iron*, *the old gods*, *winter*, *trade*) that flavors its events and prose.

---

## 6. History simulation: detailed spec

### 6.1 Entities (keep it small at first)
- `Character`: id, name, house, culture, sex, birth/death dates, parents, spouse(s), children, **up to 3 personality traits**, skills (martial, diplomacy, intrigue, stewardship), health, ambitions, `memories[]` (who wronged them, who helped them; they decay over time unless bloody).
- `House`: id, name, culture, arms, motto, domain, head, members, prestige, feuds.
- `Title`: a hierarchy (realm → great lordship → holding). Holder, succession law (primogeniture, gavelkind-like split, elective, seniority), de jure lands.
- `Region`, `Settlement`, `Army`, `War` (belligerents, casus belli, battles, outcome), `Alliance`/`Marriage`.

### 6.2 The tick loop (one tick = one season; ~2,000 ticks ≈ 500 years)
Systems run in a fixed order each tick:
1. **Demography:** aging, births (fertility by age and health), deaths (age, illness, battle, murder).
2. **Matchmaking:** houses arrange marriages to gain alliances, claims and prestige.
3. **Economy (simple):** harvest from regions → income → levies/army size. Bad harvests create unrest.
4. **Opinion and memory:** update relationships and decay grudges; inheritance of feuds.
5. **Ambitions and plots:** utility AI picks actions (Section 6.3).
6. **Diplomacy and war:** declarations, battles (simple strength + terrain + commander skill + luck), sieges, peace terms, territory changes.
7. **Succession:** resolve deaths of title holders. Disputed claims spawn civil wars. **This is the engine of drama.**
8. **Event logging:** every change becomes an Event.

### 6.3 Utility AI
- Each character with power evaluates a menu of actions per tick (or less often, for performance): *arrange marriage, declare war, press claim, form alliance, raise taxes, plot murder, betray liege, reconcile, found a holding, do nothing*.
- Score = product of **considerations** (normalized 0–1 inputs passed through response curves): e.g. relative military strength, opinion of target, claim strength, greed/ambition/honor traits, recent losses, age, heir security.
- Traits multiply weights. A *Vengeful* lord heavily weights targets in his memories. An *Honorable* one almost never betrays. **A trait must visibly change behavior or it doesn't belong.**
- Add a bit of weighted randomness among the top options so behavior isn't robotic.
- Log the **top considerations** behind each decision into the event's `causes[]`. This is what lets the narrative say *why* something happened, and it's a great interview talking point (explainable AI decisions).

### 6.4 Interest detection ("legends")
- A scoring pass over the event log flags **notable events**: kinslaying, an underdog victory, a dynasty's extinction, a usurpation, a marriage that ended a century-long feud, an unusually long reign, a child ruler, a betrayal by a sworn ally.
- Notable events get priority in the UI, the chronicles and the "world signature" (Section 7.3).

---

## 7. The quality system: "every world different, every world good"

This is the heart of the project. Treat it as a first-class feature with its own code (`Chronicler.Quality`) and docs (`docs/QUALITY.md`).

### 7.1 Constrain the generators
- Templates and archetypes for terrain (Section 5.2), not raw noise.
- **Curated palettes and style presets.** Never random colors. Every palette is hand-tuned and stored as data.
- Parameter ranges are tuned so that *every* point in the range looks good. Use the batch tool to find the bad corners.

### 7.2 Quality gates (generate and test)
After each stage, compute metrics and **reject and regenerate deterministically** when a gate fails: the next attempt uses `Hash(seed, stage, attemptIndex)`. Record the attempt count in metadata so we can find weak generators.
- **Terrain gates:** land ratio within the archetype's band; no landmass slivers; at least N major rivers; coastline complexity within range; mountains not hugging the map edge.
- **Political gates:** region sizes not too unequal; every major culture has room; capitals reachable.
- **History gates:** between X and Y surviving houses at the end; at least N wars, but not perpetual war; no single house owns everything (unless the world's signature *is* "the Great Empire"); dynasties have varied lengths; at least K "legendary" events.
- **Render gates (web):** label collisions under a threshold; no labels off-screen at default zoom.

### 7.3 Make every world memorable (perceptual uniqueness)
Each world gets a **signature**: 2–4 distinctive features chosen and *guaranteed* by the generator, then emphasized in the UI and chronicles. Examples:
- A geographic marvel: a great rift, a sea that freezes every winter, a mountain visible from three kingdoms, a river delta of a hundred islands.
- A historical arc: "The Hundred-Year Feud," "The Usurper Dynasty," "The Kingdom That Split in Three," "The Empire That Rose and Fell."
- A cultural hook: a holy order, a city of merchant-princes, a cursed bloodline.
The landing card for each world shows its name, signature and a thumbnail, so even a gallery of 50 worlds feels like 50 different books.

### 7.4 Measure it every day
- `chronicler batch --count 500` outputs a metrics report (CSV + HTML): distributions of every gate metric, the failure rate per gate, and the average attempt count.
- `tools/gallery` renders a **contact sheet of 24 fixed seeds** (plus 24 random ones) as images. CI uploads it as an artifact. **Look at it every session.** If a change makes the gallery worse, it doesn't ship.
- Playwright visual regression on a handful of golden seeds.

---

## 8. Visual design: it must be beautiful

Write `docs/STYLE_GUIDE.md` in Milestone 1 and follow it. Before building any UI, read the `frontend-design` guidance if available.

### 8.1 Art direction
- **Default style, "Atlas":** an antique hand-drawn map. Warm parchment background with subtle paper texture and vignette; ink-colored coastlines with 2–3 fading offset "ripple" lines in the water; soft hillshading; **stylized icons** for mountains (drawn, not realistic) and forest clusters placed by Poisson sampling; rivers as tapered ink lines that widen downstream; settlements as small engraved symbols sized by rank; elegant serif labels, curved along rivers, mountain ranges and region shapes, with letter-spacing for large regions; a procedural compass rose and a cartouche with the world's name.
- **Second style, "Political":** the same base with muted region tints, dashed borders and heraldic shields at capitals.
- **Later:** a "Night Atlas" dark theme.
- Restraint over clutter. Watabou's generators are the bar: elegant, readable, never noisy.

### 8.2 Rendering techniques
- Hide the polygon structure with **noisy edges** (Red Blob).
- Bake static terrain (fills, hillshade, texture) once into a high-resolution texture. Draw dynamic layers (borders over time, highlights, labels) separately so the timeline slider stays smooth.
- **Label placement** is its own subsystem: candidate positions, collision avoidance, priority by importance, zoom-dependent level of detail (more labels as you zoom in). Plan for text early.
- Smooth pan/zoom with momentum. Animate border changes when scrubbing the timeline.

### 8.3 App UX
- **Landing page:** a big "Forge a World" button, an optional seed input, and a gallery of featured worlds.
- **World view `/w/[seed]`:** the full-bleed map, a timeline scrubber along the bottom (year display and era names), and a side panel that shows whatever you clicked (region, settlement, house, character).
- **House page:** coat of arms, motto, domain, family tree (zoomable, generations as rows, deaths and marriages marked), holdings over time, feuds.
- **Character page:** portrait placeholder (heraldic frame), traits, life events timeline, relationships, notable deeds.
- **War page:** belligerents, causes, a battle timeline and the map extent.
- **Chronicle reader:** book-like typography, chapters per era, with inline links to characters and places.
- **Permalinks** for everything (`/w/42/house/17`), so friends can share "look at this guy."
- Mobile-friendly. My friends will open links on their phones.

---

## 9. Narrative layer

### 9.1 Deterministic text (always on, free)
- A Tracery-like grammar engine in C# (`Chronicler.Narrative`): rules stored as JSON, keyed by event type and by house/culture **domain** (the Qud approach), with a small query syntax for pulling entity properties (`#subject.name#`, `#subject.house.domain.epithet#`).
- Every event gets a one-to-two-sentence phrasing. Every character gets an epithet once their life warrants one ("the Bold," "Oathbreaker," "the Twice-Crowned").
- **Rationalized motives (Qud technique):** when an event's recorded causes are thin, pick an explanation from the entity's existing properties (a grudge in memory, a trait, the house domain) and say it confidently.

### 9.2 LLM chronicles (optional, cached)
- Server-side only, via the official Anthropic C# SDK. The API key lives in configuration or user secrets, **never** in the frontend or the repo.
- Input: a **structured summary** of an era, house or war (events, participants, causes, notable flags), never free-form invention. The model writes prose *grounded* in the event log and must not invent major events. Validate that every named entity in the output exists in the world.
- Voice: an in-world chronicler or scholar of *this* world (give the chronicler a generated name and bias: e.g. they favor one house, and the reader can notice).
- **Cache** by `(seed, engineVersion, promptVersion, scope)` so each chronicle is generated once. Show the grammar text instantly and stream the LLM prose in when ready.
- Keep the prompts in version-controlled files under `engine/src/Chronicler.Narrative/Prompts/`, with a `promptVersion`.
- Budget guard: rate limiting and a max-tokens setting, so a viral link can't run up a bill.

---

## 10. Roadmap

Each milestone ends with something **demoable**. Update `docs/ROADMAP.md` as we go.

**M0 — Foundations (first session or two)**
- Repo, solution, projects, `.editorconfig`, nullable enabled, warnings as errors in engine projects.
- PRNG (PCG32 or xoshiro256\*\*) with named sub-streams and **golden tests** (the first 16 draws for seed 42 committed as a fixture).
- CLI skeleton: `chronicler gen --seed 42 --out world.json`.
- SvelteKit app shell with routing and a placeholder `/w/[seed]` page.
- JSON contract v0 + C# → TypeScript type generation.
- GitHub Actions: build + test for engine and web.
- All docs in Section 11 created.

**M1 — Terrain that looks authored**
- Poisson sampling, dual mesh, heightmap primitives, 3+ archetype templates, coastline cleanup.
- PixiJS renderer: land/water, coast ripples, parchment style, noisy edges, pan/zoom.
- Terrain quality gates + `batch` metrics + seed gallery contact sheet.
- **Demo:** 24 seeds, every one a map I'd hang on a wall.

**M2 — Climate, rivers, biomes, icons**
- Wind/moisture/rain shadow, rivers and lakes, biomes, mountain and forest icons, hillshade, first labels (seas, mountain ranges).

**M3 — Peoples**
- Cultures, naming languages, settlements, regions, founding houses, procedural heraldry (SVG), labels for settlements and regions.
- **Demo:** a populated, named, heraldic world at year 0.

**M4 — History core**
- Tick loop, demography, marriages, succession laws, event log, replay to any date, plain-text history log in the UI.
- Golden tests and property-based invariants (e.g. nobody acts after death, children are born after parents, every title has a holder or a recorded vacancy, dates are monotonic).

**M5 — Politics and war**
- Opinions and memories, utility AI with logged causes, feuds, wars, battles, territory changes.
- Timeline scrubber that animates borders.
- History quality gates + "legendary" event detection + world signatures.

**M6 — Explorer**
- House pages with family trees, character pages, war pages, search, permalinks, mobile layout.

**M7 — Chronicles**
- Grammar engine, epithets, rationalized motives, LLM era chronicles with caching and validation, chronicle reader.

**M8 — Generate in the browser**
- Spike first: .NET WASM (no Blazor) in a Web Worker via `[JSExport]`. If it's solid, ship static generation with the API used only for chronicles. If not, document why in DECISIONS and keep generation server-side.

**M9 — Launch polish**
- Landing page, featured-world gallery, Open Graph share images per world, performance budget (target: world + 500 years in under a few seconds), README with GIFs and an architecture diagram, a devlog/blog post.

**M10+ — Beyond**
- Play as a house (web or Godot C#), map styles, more archetypes and event types, multi-continent worlds, religions, legendary artifacts, export to PDF "atlas books," a "compare two worlds" mode, and **a daily "World of the Day"** featured on the landing page.

---

## 11. Daily working agreement (create these files in M0)

### `CLAUDE.md`
Write a concise working agreement for future Claude Code sessions, including:
- Project summary (3 lines) and links to `docs/`.
- Build/test commands for the engine and web.
- **Determinism rules** (Section 4.3), restated briefly.
- "Every session" checklist:
  1. Read `docs/ROADMAP.md`, the top of `docs/BACKLOG.md` and the last 3 entries of `docs/DEVLOG.md`.
  2. Pick the top unblocked backlog item (or the one Blake names). Restate the goal and acceptance criteria before coding.
  3. Implement with tests. Keep the diff focused.
  4. Run all tests, the golden tests, and (when visuals changed) regenerate the seed gallery and look at it.
  5. Update `DEVLOG.md` (what changed, why, what's next, any new decision → `DECISIONS.md`).
  6. Commit with Conventional Commits (`feat(worldgen): add Range primitive`).
  7. Propose the next 2–3 backlog items.
- Never commit secrets. Use .NET user secrets / environment variables for the Anthropic key.
- Originality rule: no names, terms or text from existing fictional settings.

### `docs/BACKLOG.md`
Ordered list of small tasks (each should fit in one session). Format:
```
- [ ] WG-012 Add `Strait` heightmap primitive — AC: carves a water channel between two points; unit test on a 3-cell fixture; visible in gallery seed 7.
```
Prefixes: `CORE`, `GEO`, `WG` (worldgen), `PPL`, `SIM`, `AI`, `NAR`, `QA`, `WEB`, `RENDER`, `DOC`, `OPS`.

### `docs/DECISIONS.md`
```
## D-004: Own PRNG instead of System.Random (2026-12-xx)
Context: seeds must reproduce worlds forever. System.Random's seeded sequence isn't contractual across .NET versions.
Decision: PCG32 with named sub-streams; golden fixture test.
Consequences: we maintain ~60 lines of RNG code; seeds are stable.
```

### `docs/DEVLOG.md`
One short entry per session: date, what shipped, a screenshot path if visual, what's next.

---

## 12. Definition of done (every task)
- Builds without warnings in engine projects; tests pass; goldens unchanged *or* deliberately updated with a DEVLOG note.
- New logic has unit tests; new invariants have property tests where it makes sense.
- Visual changes: gallery regenerated and reviewed; no regressions in the Playwright snapshots (or snapshots deliberately updated).
- Public APIs have XML doc comments; non-obvious code has short "why" comments.
- Docs updated (BACKLOG checked off, DEVLOG entry, DECISIONS if applicable).

---

## 13. Portfolio and interview checklist (keep this in mind as we build)
- README: hero GIF (generate → zoom → scrub timeline → click a house → read chronicle), a feature list, an architecture diagram, the "how it works" story, the tech stack, and how to run it.
- A live demo link.
- Talking points I should be able to explain: the dual mesh, heightmap templates, rain shadows and flow accumulation, deterministic sub-stream RNG, the event-sourced history, utility AI with explainable causes, quality gates and the oatmeal problem, grounding the LLM in structured data with validation and caching, and the WASM spike.
- Metrics to quote: worlds generated, generation time, test count, number of event types and traits, gate pass rates.

---

## 14. First-session task list (do these now)
1. Verify current versions of .NET (10 LTS?), SvelteKit/Svelte, PixiJS v8, Delaunator (C#), the Anthropic C# SDK, Playwright, xUnit and FsCheck. Note any changes in DECISIONS.
2. Create the repo structure (Section 4.1), solution, projects and test projects.
3. Implement `Chronicler.Core`: PRNG + sub-stream derivation + helper distributions (range, float, weighted choice, shuffle) + golden tests.
4. CLI: `chronicler gen --seed N --out file.json` that writes a JSON stub with `schemaVersion`, `engineVersion`, `seed`, and a list of Poisson-sampled points (as a smoke test of the pipeline).
5. SvelteKit shell + PixiJS canvas that loads that JSON and draws the points, with pan/zoom.
6. C# → TypeScript type generation for the export contract.
7. GitHub Actions workflow for engine + web.
8. Create `CLAUDE.md` and all `docs/` files; fill `BACKLOG.md` with the M1 tasks broken into session-sized items (aim for 15–25).
9. Commit, then summarize for me: what's done, decisions made, risks you see, and the next 3 tasks.

Let's build something people can't stop clicking through.
