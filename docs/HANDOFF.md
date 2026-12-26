# Handoff — continue from here (2026-12-13)

This picks up a long cloud session with Blake so a new session (on Blake's own computer) can carry on as if nothing
changed. Read [CLAUDE.md](../CLAUDE.md) first (working agreement, determinism rules), then this, then the last entries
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
Engine **0.19.0**, contract **v13**, all tests green (engine 105, web 39), `main` = `1495050` plus this file.

Shipped this session (details in DEVLOG):
1. **ZOOM-004 forests of individual trees** (D-022). Close up (z13, ~1 m/px and finer) every forest is single
   procedural trees: 24 species chosen by temperature, rain and wetness (conifers north, oak/beech temperate,
   Mediterranean cypress/olive/stone pine, rainforest with flowering emergents, mangroves, acacia savanna, coconut
   palms on warm beaches, date palms at desert water). GPU-drawn crowns, shadows, sway. Tiles carry rain, HAND (height
   above drainage) and river-bank distance. Zoom goes to 15 cm/px. Code: `web/src/lib/render/vegetation.ts`,
   `trees.ts`, `terrainShade.ts`; engine `TerrainDetail.cs`, `TileExporter.cs`.
2. Follow-up fix: far canopy colour matched to the trees (no pop at the z12→z13 step); palm leaflets fade when tiny.
3. **RENDER-006 mountain icons and names** (D-023). Atlas draws engraved side-view peaks (lit NW, hatched SE, snow
   caps above the snowline), hill mounds, a real volcano icon. Mountain ranges (≥ 12 connected mountain cells) are
   found in `Geography.cs` and named by a per-world **naming language** (`engine/src/Chronicler.Peoples/
   NamingLanguage.cs`, `Placenames.cs`, stream `"names"`) after Martin O'Leary. Range names curve along the range in
   spaced capitals (Imhof rules), constant size on screen, collision-free, more appear as you zoom; summits and
   volcanoes get italic names with heights. Code: `web/src/lib/render/relief.ts`, `labels.ts`.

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
Playwright scripts kept outside the repo (put them in a scratch folder; `npm i playwright` there and
`npx playwright install chromium` on a fresh machine). Fit view:
```js
// fit.js — node fit.js name seed [dpr]: the whole map as the page opens
const { chromium } = require('playwright');
const [name, seed, dpr] = process.argv.slice(2);
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: Number(dpr || 1) });
  page.on('pageerror', (e) => console.log('pageerror:', e.message));
  await page.goto(`http://localhost:5173/w/${seed}`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(3000);
  await page.screenshot({ path: `${name}.png`, timeout: 180000 });
  await browser.close();
})();
```
Zoomed view: since D-033 open `/w/<seed>#mapX,mapY,mpp,pitch,bearing` (metres a pixel, degrees) and wait for
`data-settled="true"` on the map element. The old way: load the page, drag the map point to the centre (fit scale is
`0.92 * min(w/1600, h/1000)`), then wheel in with `page.mouse.wheel(0, -300)`; each event zooms by `2^(1.1*0.6)`, so
`events = round(log(mpp/target) / log(2^0.66))` starting from `mpp = 1250 / fit`. Wait for `networkidle` plus a few
seconds before each shot (tiles stream in). Don't edit web files while a tour runs: HMR resets the page.
Useful spots: seed 1 Sazh summit (365.76, 470) at 520 m/px; seed 1337 Zischlun range (1000, 330) at 700 m/px; seed 42
palm coast (711.594, 722.433) at 0.2 m/px; seed 42 rainforest (712, 595); seed 1337 temperate forest (409, 823).
Map units: 1 unit = 1.25 km; the atlas fades to the realistic close-up between 400 and 200 m/px.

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
- Hill mounds repeat a lot on big plains; a sparser or varied hill symbol would help.
- Some generated names still read oddly ("Uych Mountains", "Schugpazh Peaks"); the rules in `NamingLanguage.Allowed`
  can be tightened.
- Worlds without a 12-cell mountain area (e.g. seed 10) have no range names.
- Not yet eyeballed close up: a forest edge at the treeline and date palms at a desert oasis (tests cover both).

## Next (proposed to Blake)
1. PERF-004: Blake's `?fps` readings on his phone, a tilted mountain range first (WG-030 made those heavier).
2. Names for seas, lakes and rivers with the same naming language (realm names wait for M3 cultures).
3. CLIM-003 seasonal weather.
Then the hosting decision above whenever Blake wants the phone to work without the computer.
