# World Bible

Rules every generated world follows. These keep worlds coherent and give the narrative layer a shared vocabulary.
Everything here must be **original**: no names, houses, places or terms from existing fictional settings.

## Water (enforced in code and tests)
- **Water always flows downhill.** Every land cell is strictly higher than the cell it drains into
  (`Water_always_flows_downhill`). Shallow hollows that don't hold a lake are filled, as sediment would fill them.
- Lakes sit in real basins; a lake's outlet is lower than its surface. Lakes under 6 cells are not drawn.
- Every river reaches the sea, possibly through lakes. Rivers widen downstream.

## Archetypes (enforced by templates and tests)
Every world is one of: **Great Continent** (one broad landmass with bays and peninsulas, 28–55% land),
**Twin Kingdoms** (two large realms across a narrow strait, the natural chokepoint), **Archipelago** (several large
islands and islets, 15–40% land). Recipes: `engine/src/Chronicler.Worldgen/Templates/`.

## Time (M4)
- One tick = one season; four seasons per year; histories run ~500 years.
- Dates: `Year N, Season` counted from a founding event; each world names its own calendar (M3).
- Eras are named after the fact from notable events (M5/M7).

## Titles (draft, M4)
Three tiers, named per culture by its naming language:
1. **Realm** (highest), 2. **Great lordship**, 3. **Holding**.

## Succession laws (draft, M4)
Primogeniture · partition (holdings split among heirs) · elective (great lords vote) · seniority (eldest of the house).

## Houses (M3)
Each house has a name, arms, motto, a domain theme (*the sea*, *iron*, *the old gods*, *winter*, *trade*, …),
a seat, and a founder couple.

## Characters (M4)
At most three personality traits. A trait must visibly change behavior or it doesn't belong.

*Fill this in as systems land. If a rule exists in code, it belongs here in plain language.*
