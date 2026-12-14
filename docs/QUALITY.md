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
| Terrain | Landmasses | count and largest share | twin kingdoms: ≥ 2, largest ≤ 0.7; great continent: largest ≥ 0.9 | gated (QA-002) |
| Terrain | Coastline complexity | coast edges / √(land cells); a round hex island is 3.5 | none yet (see below) | measured |
| Hydrology | Major rivers | rivers with flux ≥ threshold | ≥ N | M2 |
| Political | Region size spread | max/median region area | ≤ ? | M3 |
| History | Surviving houses | at year 500 | X–Y | M5 |
| History | Wars | count; share of years at war | ≥ N, ≤ ? | M5 |
| History | Legendary events | notable-score above threshold | ≥ K | M5 |
| Render | Label collisions | overlapping label boxes at default zoom | ≤ ? | M2+ |

## Terrain, measured (QA-001)
`chronicler batch --count 300 --out reports/terrain.csv`, seeds 1–300, engine 0.26.0 (before the gates). p5–p50–p95
(min–max):

| Metric | Archipelago (101) | Great continent (99) | Twin kingdoms (100) |
|---|---|---|---|
| Land ratio | 0.27–0.34–0.42 (0.17–0.46) | 0.26–0.35–0.48 (0.22–0.53) | 0.31–0.39–0.47 (0.28–0.50) |
| Landmasses | 1–3–7 (1–9) | 1–1–3 (1–3) | 2–2–3 (2–4) |
| Largest share | 0.52–0.92–1.00 (0.38–1.00) | 0.98–1.00–1.00 (0.95–1.00) | 0.50–0.55–0.64 (0.49–0.66) |
| Slivers | 0 | 0 | 0 |
| Edge contact | 0–0–0.02 (max 0.04) | 0–0–0.06 (max 0.13) | 0–0–0.06 (max 0.13) |
| Coast complexity | 14.8–18.4–23.9 | 9.7–11.5–13.9 | 13.3–14.5–16.3 |
| Generation | 54–67–89 ms | 55–67–88 ms | 53–63–85 ms |

What the outliers look like: seeds 126 and 166 (edge contact 0.13) are land cut off by the map edge, a fragment of
a bigger continent; 172 (0.09) grazes the edge and reads fine. Hence ≤ 0.05, which ~5% of seeds fail. The sparsest
archipelago (108, land 0.17) is fine, hence a land floor of 0.15. Half the archipelagos are one big island with islets (largest share > 0.9):
a product question (should an archipelago be several islands of similar size?) before it becomes a gate.

With the gates (engine 0.27.0), the same 300 seeds: 284 pass on the first roll, 15 on the second, 1 on the fourth;
none uses all 8. Edge contact is now at most 0.049; generation p50 71 ms, p95 101 ms.

## Daily review
- Look at the gallery every session that changes visuals. If it got worse, it doesn't ship.
- Track: gate failure rate per gate, mean attempts per stage, generation time (p50/p95).
