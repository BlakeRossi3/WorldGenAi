# World Bible

Rules every generated world follows. These keep worlds coherent and give the narrative layer a shared vocabulary.
Everything here must be **original**: no names, houses, places or terms from existing fictional settings.

## Scale (enforced in the contract)
- 1 map unit = 1.25 km: the default map is 2,000 × 1,250 km. A world cell is ~12 km across.
- Elevation 0–1 maps to metres as (e − sea level) × 5,000: sea level 0, highest peaks ~4,000 m, deepest sea −1,000 m.
- Close zoom reaches ~1 m per pixel (tile zoom 13): a house is 10–20 pixels wide.

## Water (enforced in code and tests)
- **Water always flows downhill.** Every land cell is strictly higher than the cell it drains into
  (`Water_always_flows_downhill`). Shallow hollows that don't hold a lake are filled, as sediment would fill them.
- Lakes sit in real basins; a lake's outlet is lower than its surface. Lakes under 6 cells are not drawn.
- Every river reaches the sea, possibly through lakes. Rivers widen downstream.
- Big rivers that meet shallow, ice-free seas build **deltas** of 20–45 km: marsh and lagoons between forking arms.

## Archetypes (enforced by templates and tests)
Every world is one of: **Great Continent** (one broad landmass with bays and peninsulas, 28–55% land),
**Twin Kingdoms** (two large realms across a narrow strait, the natural chokepoint), **Archipelago** (several large
islands, middling ones and many islets, 15–40% land, as real island groups mix their sizes), **Great Isles** (three to five lands,
each large enough for realms of its own), **Inland Sea** (highlands around a sea in the middle, with a strait to the ocean), **Highland Heart**
(a continent around high tablelands where its rivers rise), **Island Arc** (islands along a bow, with volcanoes, as where one plate dives under
another), **Narrow Land** (one long country with a spine of mountains) or **Shattered Coast** (a land torn by long inlets, with skerries before it).
The same recipe lies another way in each world: mirrored, or turned on its side. Recipes: `engine/src/Chronicler.Worldgen/Templates/`.

## How the land came to be (WG-026..028)
Each world has plates that drift. Where they close, ranges rise, or island arcs out at sea with volcanoes behind them; where
they part, rifts open. Rivers then wear the land down over geological time, so ranges branch and valleys grade to the
sea. Hard rock stands in walls; young, high and icy ranges are steeper, old ones gentler. Ice left troughs with broad floors and bowls at their heads in cold
ranges, and broke cold coasts into fjords and skerries; warm, flat coasts are smooth. On bold stretches the sea has cut the land back to **cliffs** (WG-043), up to about
200 m high, with coves and buttresses, rocks standing off some headlands, and beaches in the bays between.

## Landforms (WG-010..012)
Dry countries have **sand seas** with dunes as high as 120 m across the prevailing wind, **mesas** of red rock, dry riverbeds that hold
water under their gravel (bushes mark them), and **salt pans**. A great river through one is a green ribbon.

Every world has **mountains**; many have **plateaus** (flat high tablelands with steep
escarpments: natural fortresses); some have **volcanoes** (active or dormant; most common in archipelagos); warm
shallow seas have **coral reefs** (rich fishing, dangerous for ships). Weather follows from latitude, elevation, wind
and season (CLIM-001..003).

## Terrain shapes history (design intent, M3–M5)
Geography is the first cause of history. Every cell carries terrain-derived numbers the simulation reads
(D-015): **resources** (food, timber, game, stone, ore, fish), **defense**, **movement cost**, **concealment** and
**hazard**. They are kept separate on purpose, so places can be *rich but exposed*:
- A holding in a forest has timber and game and can thrive, but its wealth draws raiders and the forest hides them.
- Plateaus and mountain passes are hard to take and poor to farm; river valleys are the reverse.
- Straits (twin kingdoms) are chokepoints worth a war; islands breed naval powers; reefs feed fishermen and wreck fleets.
- Weather decides harvests, famines and when armies can march; winter closes high passes.
- Active volcanoes erupt rarely, burying holdings and leaving rich soil.
AI decisions cite these factors in their logged causes ("seized the valley for its harvests").

**No magic, but tales of magic (Blake, 2026-12-30).** Nothing supernatural ever happens: volcanoes erupt by themselves. But people tell of it, as they did in medieval Europe: of a
sleeper under the hill, a dead ruler in the hall, a woman in grey who knocks before the plague. What is only told says so ("They say") and stands apart from what happened.
The mood is that of old chronicles and hard thrones: oaths that outlive those who swore them, friends who turn, murder for a crown, realms that forget how they began. Never a name, term or line from an existing setting.

## Time (M4)
*Since 2026-12-29 ([PLAN-time](PLAN-time.md), [SIMULATION](SIMULATION.md)): history runs 10,000 years from the first wanderers to the high age, decided by decades; the seasons and ~500
years below become its last stretch, where named people live.*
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
