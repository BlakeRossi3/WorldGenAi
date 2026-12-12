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
| Terrain | Land ratio | land cells / all cells | per archetype | QA-001 |
| Terrain | Slivers | land cells with ≤ 1 land neighbor | ≤ ? | QA-001 |
| Terrain | Edge contact | % of boundary cells that are land | ≤ ? | QA-001 |
| Terrain | Landmasses | count and largest share | per archetype | QA-001 |
| Terrain | Coastline complexity | coast edges / √(land cells) | ? | QA-001 |
| Hydrology | Major rivers | rivers with flux ≥ threshold | ≥ N | M2 |
| Political | Region size spread | max/median region area | ≤ ? | M3 |
| History | Surviving houses | at year 500 | X–Y | M5 |
| History | Wars | count; share of years at war | ≥ N, ≤ ? | M5 |
| History | Legendary events | notable-score above threshold | ≥ K | M5 |
| Render | Label collisions | overlapping label boxes at default zoom | ≤ ? | M2+ |

## Daily review
- Look at the gallery every session that changes visuals. If it got worse, it doesn't ship.
- Track: gate failure rate per gate, mean attempts per stage, generation time (p50/p95).
