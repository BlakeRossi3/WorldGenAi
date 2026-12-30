# CLAUDE.md — working agreement

**Chronicler** generates a fantasy continent and ~500 years of simulated history (noble houses, successions, feuds,
wars) from a seed, and presents it as a beautiful explorable atlas. Engine: C#/.NET 10. Web: SvelteKit 3 + three.js.
Owner: Blake Rossi. Portfolio-grade: clean architecture, real tests, every world good.

Docs: [KICKOFF](docs/KICKOFF.md) (vision, full spec) · [ROADMAP](docs/ROADMAP.md) · [BACKLOG](docs/BACKLOG.md) ·
[DECISIONS](docs/DECISIONS.md) · [DEVLOG](docs/DEVLOG.md) · [QUALITY](docs/QUALITY.md) ·
[STYLE_GUIDE](docs/STYLE_GUIDE.md) · [WORLD_BIBLE](docs/WORLD_BIBLE.md) · [SIMULATION](docs/SIMULATION.md) · [HANDOFF](docs/HANDOFF.md)

## Commands
```bash
# Engine (from engine/)
dotnet build                                   # warnings are errors
dotnet test                                    # unit + property + golden tests
dotnet run --project src/Chronicler.Cli -- gen --seed 42 --out ../artifacts/42.json
dotnet run --project src/Chronicler.Cli -- types --out ../web/src/lib/data/contract.ts   # after contract changes
dotnet run -c Release --project src/Chronicler.Cli -- batch --out ../artifacts/batch   # 500 worlds: terrain.csv + terrain.html
dotnet run -c Release --project src/Chronicler.Cli -- histories --count 24   # what came of 24 histories: the table in SIMULATION.md
dotnet run --project src/Chronicler.Cli -- templates validate src/Chronicler.Worldgen/Templates/*.json
dotnet run --project src/Chronicler.Api        # http://localhost:5080
CHRONICLER_UPDATE_GOLDENS=1 dotnet test        # ONLY for deliberate output changes (see below)

# Web (from web/) — needs the API running for /w/[seed]
npm install
npm run dev            # http://localhost:5173, proxies /api -> :5080
npm run lint && npm run check && npm test && npm run build
npm run test:e2e       # Playwright smoke tests of the build (engine stubbed; D-029)
npm run build && npm run preview -- --host   # phone speed checks: production build on :4173; add ?fps for a meter

# Zoom benchmark and profile (both servers running; Playwright installed in a scratch folder, NODE_PATH at it)
node tools/perf/zoom.js 1 365.76 470 4         # phone-like: 390x780 at DPR 2, CPU slowed 4x
node tools/perf/profile.js 1 624.465 853.619
node tools/gallery/gallery.cjs http://localhost:5173   # QA-004 contact sheet of 48 seeds -> artifacts/gallery/
```

## Determinism rules (sacred)
Same seed + same engine version = byte-identical world.
- Randomness only from `WorldRng.Derive(seed, "<stream>")` / `Pcg32`. Stream names are public API: never rename one.
- New subsystem → new named stream, so it can't reshuffle existing ones.
- Banned at compile time (BannedSymbols.txt): `System.Random`, `Guid.NewGuid`, clocks, `GetHashCode`, `HashCode`, `Parallel`.
- Never iterate `Dictionary`/`HashSet` where order affects output; sort or use lists.
- Transcendental math (`Sin/Cos/Tan/Atan/Exp/Log/Pow`) is banned in engine code (D-012): their results differ
  across platforms. Use `+ - * /`, `Sqrt`, `Floor`, `Abs`, `Min/Max`, `Round` (all exactly rounded) and polynomial curves.
- If world output changes on purpose: bump `EngineInfo.EngineVersion`, rerun with `CHRONICLER_UPDATE_GOLDENS=1`,
  explain in DEVLOG. An unexplained golden diff is a bug.
- Contract shape change: bump `ContractInfo.SchemaVersion` and regenerate `contract.ts` (CI checks drift).

## Keep it lean (Blake's standing rule)
We tend to over-engineer and to write simple things in too many lines. Push against that:
- Write the simplest code that meets the acceptance criteria. No speculative overloads, options, layers, interfaces or
  "for later" hooks: add them in the task that needs them.
- Delete unused members as soon as they appear. Prefer one clear line over five defensive ones.
- No wrapper types, helper classes or config knobs that are used once. Inline them.
- Tests check behaviour that matters, not every getter.
- End every session with a trim pass over the files you touched; each milestone ends with a whole-repo trim (QA-TRIM).

## Every session
1. Read `docs/ROADMAP.md`, the top of `docs/BACKLOG.md`, and the last 3 entries of `docs/DEVLOG.md`.
2. Pick the top unblocked backlog item (or the one Blake names). Restate goal + acceptance criteria before coding.
3. Implement with tests. Keep the diff focused and small (see "Keep it lean").
4. Run all engine tests and web checks. When visuals change, regenerate the gallery (QA-004, `tools/gallery`) and actually
   look at it.
5. Update DEVLOG (what, why, next); new non-obvious decision → DECISIONS (2–5 lines); tick BACKLOG.
6. Commit with Conventional Commits, e.g. `feat(worldgen): add Range primitive`, and push to `main` (Blake tests every
   push on his phone).
7. Propose the next 2–3 backlog items.

Ask Blake about product/design choices; decide technical details yourself and record them.

## Definition of done
Builds without warnings · tests pass · goldens unchanged or deliberately updated · new logic has tests (property
tests for invariants) · public APIs have XML docs · visual changes reviewed · docs updated.

## Never
- Commit secrets. The Anthropic key goes in `dotnet user-secrets` or environment variables, server-side only.
- Use names, terms or text from existing fictional settings (no ASOIAF/GoT or any other IP). Worlds are original.
- Add a dependency without noting it in DECISIONS (and THIRD_PARTY_NOTICES if it ships).
