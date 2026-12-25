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
| Terrain | Slivers | land cells with ≤ 1 land neighbor | 0 | gated (0 in 300 worlds anyway) |
| Terrain | Edge contact | share of cells along the map edge that are land | ≤ 0.05 | gated (QA-002) |
| Terrain | Landmasses | count and largest share | twin kingdoms: ≥ 2, largest ≤ 0.7; great continent: largest ≥ 0.9; archipelago: ≥ 10, largest 0.2–0.75 | gated (QA-002, WG-025) |
| Terrain | Coastline complexity | coast edges / √(land cells); a round hex island is 3.5 | none yet (see below) | measured |
| Hydrology | Major rivers | rivers with flux ≥ threshold | ≥ N | M2 |
| Political | Region size spread | max/median region area | ≤ ? | M3 |
| History | Surviving houses | at year 500 | X–Y | M5 |
| History | Wars | count; share of years at war | ≥ N, ≤ ? | M5 |
| History | Legendary events | notable-score above threshold | ≥ K | M5 |
| Render | Label collisions | overlapping label boxes at default zoom | ≤ ? | M2+ |

## Terrain, measured (QA-001)
`chronicler batch --count 300`, seeds 1–300, engine 0.29.1. p5–p50–p95 (min–max):

| Metric | Archipelago (101) | Great continent (99) | Twin kingdoms (100) |
|---|---|---|---|
| Land ratio | 0.18–0.22–0.29 (0.16–0.32) | 0.32–0.39–0.46 (0.31–0.50) | 0.30–0.36–0.42 (0.28–0.49) |
| Landmasses | 33–46–65 (25–72) | 1–6–14 (1–26) | 4–8–19 (3–26) |
| Largest share | 0.29–0.51–0.73 (0.21–0.75) | 0.93–0.99–1.00 (0.91–1.00) | 0.49–0.56–0.64 (0.47–0.69) |
| Slivers | 0 | 0 | 0 |
| Edge contact | 0–0.02–0.05 | 0–0–0.03 | 0–0–0.02 |
| Coast complexity | 44.5–54.4–64.4 | 13.2–17.1–23.9 | 18.6–21.7–27.2 |
| Generation | 108–125–304 ms | 125–149–209 ms | 127–145–202 ms |

268 pass on the first roll, 24 on the second, 8 on the third or fourth. Archipelagos reroll most (26%): islands touching the
map's edge, or one island too large. Generation p95 is 200–300 ms because a reroll is a whole new terrain; the 200 ms
aim for WG-027 holds for first rolls only.

## Daily review
- Look at the gallery every session that changes visuals. If it got worse, it doesn't ship.
- Track: gate failure rate per gate, mean attempts per stage, generation time (p50/p95).
