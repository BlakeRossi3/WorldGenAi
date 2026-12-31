# Quality

"Every world different, every world good." See [KICKOFF §7](KICKOFF.md#7-the-quality-system-every-world-different-every-world-good)
for the philosophy (Kate Compton's *10,000 bowls of oatmeal*).

## Mechanics
1. **Constrain**: templates and archetypes, curated palettes, parameter ranges where every point looks good.
2. **Gate**: after each stage compute metrics; if a gate fails, regenerate that stage from
   `WorldRng.DeriveAttempt(seed, stage, attempt)` (attempt 0 is the normal stream). Record attempts in metadata.
   Retries are deterministic, so a seed always lands on the same accepted world.
3. **Signature**: each world guarantees 2–4 distinctive features (M5).
4. **Measure**: `chronicler batch` reports and the daily gallery contact sheet.

## Gates (bands are filled in as generators land)
| Stage | Metric | Definition | Band | Status |
|---|---|---|---|---|
| Terrain | Land ratio | land cells / all cells | ≥ 0.15 | gated (QA-002) |
| Terrain | Slivers | land cells with ≤ 1 land neighbor | 0 | gated (1 first roll in 450) |
| Terrain | Edge contact | share of cells along the map edge that are land | ≤ 0.05 | gated (QA-002) |
| Terrain | Landmasses | count and largest share | twin kingdoms: ≥ 2, largest ≤ 0.7; great continent: largest ≥ 0.9; archipelago: ≥ 10, largest 0.2–0.75; great isles: ≥ 3, largest ≤ 0.65; island arc: ≥ 4, largest ≤ 0.8; inland sea: largest ≥ 0.5; highland heart: ≥ 0.85; narrow land: ≥ 0.8; shattered coast: ≥ 0.55 and complexity ≥ 22 | gated (QA-002, WG-025, WG-044) |
| Terrain | Coastline complexity | coast edges / √(land cells); a round hex island is 3.5 | none yet (see below) | measured |
| Hydrology | Major rivers | rivers with flux ≥ threshold | ≥ N | M2 |
| Political | Region size spread | max/median region area | ≤ ? | M3 |
| History | Surviving houses | at year 500 | X–Y | M5 |
| History | Wars | count; share of years at war | ≥ N, ≤ ? | M5 |
| History | Legendary events | notable-score above threshold | ≥ K | M5 |
| Render | Label collisions | overlapping label boxes at default zoom | ≤ ? | M2+ |

## Terrain, measured (QA-001)
`chronicler batch --count 450`, seeds 1–450, engine 0.84.0. p5–p50–p95 (min–max); no slivers, and never over 5% of the edge is land:

| Kind (worlds) | Land ratio | Landmasses | Largest share | Coast complexity | Passed at once |
|---|---|---|---|---|---|
| Archipelago (49) | 0.17–0.23–0.28 (0.17–0.32) | 32–46–58 (28–66) | 0.25–0.45–0.71 (0.24–0.73) | 43–56–64 (38–66) | 80% |
| Great continent (39) | 0.33–0.39–0.45 (0.32–0.48) | 2–7–15 (2–26) | 0.93–0.99–1.00 (0.92–1.00) | 13–17–22 (12–24) | 97% |
| Great isles (53) | 0.16–0.21–0.28 (0.15–0.30) | 5–13–22 (5–24) | 0.33–0.45–0.62 (0.30–0.64) | 22–28–34 (21–35) | 62% |
| Highland heart (55) | 0.40–0.46–0.52 (0.37–0.57) | 1–4–12 (1–14) | 0.97–1.00–1.00 (0.97–1.00) | 14–16–21 (13–22) | 60% |
| Inland sea (60) | 0.33–0.42–0.48 (0.30–0.49) | 2–6–13 (1–15) | 0.53–0.89–1.00 (0.50–1.00) | 16–21–27 (14–29) | 87% |
| Island arc (46) | 0.16–0.20–0.25 (0.15–0.27) | 5–10–17 (5–18) | 0.30–0.61–0.79 (0.25–0.80) | 24–28–34 (23–37) | 72% |
| Narrow land (48) | 0.20–0.27–0.32 (0.19–0.33) | 1–4–7 (1–10) | 0.94–0.99–1.00 (0.87–1.00) | 14–17–20 (13–21) | 98% |
| Shattered coast (47) | 0.16–0.23–0.27 (0.15–0.29) | 16–29–49 (14–51) | 0.58–0.82–0.95 (0.55–0.95) | 25–34–45 (23–51) | 79% |
| Twin kingdoms (53) | 0.28–0.35–0.41 (0.27–0.41) | 5–9–21 (4–22) | 0.49–0.54–0.68 (0.45–0.70) | 19–23–30 (18–31) | 96% |

363 of 450 pass on the first roll, 65 on the second, 22 later, none after more than 6. Highland hearts reroll most, as their tablelands reach the map's edge; great isles and island arcs when their lands run
together. A reroll is a whole new terrain: the middle world takes 177 ms, one in twenty over 305 ms.

## Daily review
- Look at the gallery every session that changes visuals. If it got worse, it doesn't ship.
- Track: gate failure rate per gate, mean attempts per stage, generation time (p50/p95).
