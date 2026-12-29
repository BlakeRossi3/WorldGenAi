# Plan: a world you can scroll through time (2026-12-29)

Blake's brief (2026-12-29): homes should follow evolution. At the start of the timeline there are none; people begin as cavemen, and
fully advanced civilizations are medieval. "The world should change as time progresses. You should be able to scroll through it like a god
who can control time." Civilizations move, expand and fight; volcanoes erupt, rivers become lakes, forests are cut down. The worry: loading
the world anew every time the timeline moves.

**Phase 1 is built** (2026-12-29, engine 0.51.0). What is simulated, the maths and the long list are in [SIMULATION](SIMULATION.md). The numbers in section 2
come from the throwaway experiments before it. Section 8 has Blake's answers.

![Prototype: world 3 over 10,000 years](devlog/2026-12-29-history-prototype.jpg)
*Prototype, world 3. Dots are people: pale for foragers, then darker with each age. Colours are realms.*

## 1. Summary

1. **The past is decided once, when the world is made, and never while you scroll.** The same seed always has the same history. The
   prototype plays out 10,000 years in 1 to 2 seconds.
2. **The whole history travels to the browser once, as one small file** (140 to 410 KB for the prototype). Moving the slider asks the
   server for nothing.
3. **The land is loaded once too, and holds for every year.** Each field, road, house and clearing carries a *rank*: how settled its place
   must be before it exists. The history says how settled each place is in each year. The browser compares the two.
4. **When the land itself changes, it is a dated local edit**: an eruption, a dammed valley, a silted lake. Only the tiles it touches
   load again.
5. **Decided every 10 years, shown for any year.** Events get an exact year. Days and seasons stay what they are now: light and weather.

Seven phases, each one worth looking at on its own. The first gives a working slider over real history on the whole map.

## 2. What was measured

Worlds 3, 42 and 99, engine 0.50.0, 4-core cloud container without a graphics card.

**What remaking the world for another year would cost** (worlds 3 and 42):

| Step | Time |
|---|---|
| World mesh, climate, rivers | 0.7 s |
| Terrain detail | 5.2 to 6.2 s |
| Towns, then roads | 0.5 to 0.9 s, 3.2 to 3.7 s |
| All villages (11,700 to 12,500) | 1.7 to 2.1 s |

More than 10 seconds before a single tile. Remaking is out of the question, on any computer.

**What a tile is made of.** Making the ground takes 83 to 477 ms and the people's part 7 to 27 ms. Compressed, the ground is 43 to 189 KB and the
people's part 2 to 40 KB. So the ground must not be sent twice, and the people's part is cheap even if it grows.

**A phone-sized view** took 35 tiles (3.1 MB) for the whole of world 3 and 41 tiles (3.9 MB) for a town.

**Repainting is not free.** Seasons already repaint tiles without loading them. Here, drawing in software, that took 14.6 s for the
whole map and 27.6 s for the town, against 12.5 s and 34.2 s to load them. A real graphics chip is far faster, but how much is
**unknown until measured on a phone**. So the plan does not rely on repainting while the slider moves.

**A history** (prototype: 4,600, 2,900 and 3,900 land cells of ~12 km, 1,000 steps of 10 years):

| | World 3 | World 42 | World 99 |
|---|---|---|---|
| Time to play out | 1.8 s | 0.9 s | 1.5 s |
| Years ages 2, 3 and 6 begin | 2790, 4130, 6210 | 2840, 4170, 6330 | 2680, 4210, 6470 |
| People at the end | 15.7 M | 6.7 M | 6.3 M |
| Realms ever; places conquered | 550; 21,905 | 262; 2,044 | 280; 10,021 |
| Forest left at the end | 33% | 67% | 49% |
| Size to send | 413 KB | 141 KB | 273 KB |

The size is people, craft and forest per cell every 100 years, plus every change of ruler to the decade. Blending all cells
between two of those frames takes 0.09 ms in JavaScript.

**Rivers into lakes.** Damming the rivers 30 or 70 m high at 700 to 2,300 spots a world gave 174 to 1,003 workable lakes, at about 12 ms a
spot. The largest need dams 4 to 5 km wide, which only a lava flow or a glacier's moraine makes; a landslide needs a narrower valley.

**What the prototype got wrong**, and the real one must fix: the last age starts too early, so nearly 4,000 years pass
with no new age; realms that break up get ruler-straight borders; people did not reach the far islands of world 42.

## 3. The questions, answered

### Blake's
**Every day, every year or every 10 years?** The slider shows any year. The engine decides every 10 years, because nothing at the scale of peoples
changes faster, and every event draws its own year inside the decade. Days would be 3.65 million steps in which almost nothing happens. In the last ~500 years,
where named people live (phase 7), the engine goes down to seasons, as KICKOFF planned.

**When is it decided?** When the world is made, before you see the slider. It needs only the mesh, so it can run while the terrain detail is
being prepared, which takes longer.

**How is it decided?** By simple rules on the ~11,000 cells of the map, each step:
1. *Land feeds people*: foragers by game and fish, farmers by soil, warmth and water, more with every age.
2. *People grow, and the surplus moves* to the nearest land with room; over water once they have boats.
3. *Ideas* arise where many live close together, and spread to neighbours. Farming starts only on good soil.
4. *Realms* rise where the land is full, and fight at their borders. Strength is people times how well they hold together, less with
   distance from the capital, more with better craft; hills and mountains help the defender. Large realms break up.
5. *Forest* falls with the people a cell feeds, and grows back when they are gone.
6. *Fate*: famine, plague, eruptions, floods, all from named random streams.

**Will scrolling reload the world?** No. See section 4.

### Added
**How long is history?** 10,000 years. Farming spread over Europe at about 1 km a year, which would take some 2,000 years to cross our 2,000 km
map; squeezing cavemen to castles into 500 years could not look right.

**Is the slider even?** No. Each age gets a similar width, so the slow stone age does not eat most of the bar. The year is always written out.

**Does every people reach the last age?** Very few do (section 8), and no rule says how many.

**How does one town grow without jumping around?** Its site never moves. Each age has its own plan for the site (camp, hamlet, village, town),
drawn from the same key. Houses of a plan appear from the middle outwards, and those of the older plan go one by one.

**What happens when a place declines?** The outer houses go first. A house whose rank was reached once and no longer is stands as a
ruin for some decades, then as a mound. Fields turn to scrub, then woods.

**Where do the villages come from?** As now, each 4 km parish has its own chance of a village, worked out only where you look. A parish is settled in the
years its cell is full enough for that chance, so ~12,000 villages have a history without anyone storing it.

**Do names change?** A town keeps its name from its founding. New rulers may rename a capital (phase 7).

**Do rivers move, seas rise, mountains grow?** Mountains no, in 10,000 years. Seas and glaciers after an ice age, yes, but that touches every coast tile, so
it is left out at first (section 7).

**How often do volcanoes erupt?** Each has its own rhythm. Small flows are common and big ones rare. Each world has few volcanoes, so each is an event worth seeing.

**Can you link to a moment?** Yes: the year joins the address, as the view does already.

**Can it play by itself?** Yes: a play button. Speed follows the slider, so ages pass at a similar pace.

**What about the light?** Time of day and season stay separate buttons. While time runs, the sun stands still, or the map would flicker.

**What if the slider moves fast?** Realms, dots and names follow at every frame. Houses and fields up close catch up when it rests.

**Must the past explain itself?** Yes. Every event stores what caused it (KICKOFF §5), so "why did this town burn?" has an answer.

**How do we know a history is good?** By its rules and its numbers against real ones, looked at over many worlds. Not by gates with a fresh roll, as terrain has: Blake
wants what happens to be what the rules give, not what we asked for.

**Does it stay deterministic?** Yes. The prototype used exponents and logarithms, which are banned (D-012); the real one uses polynomials and square roots.

**Can a visitor change history?** Not at first. Later it is possible: an act is a line in the address, and 1 to 2 seconds replay everything after it.

## 4. How the slider stays smooth

| What | Where it comes from | When the year changes |
|---|---|---|
| Realms, borders, how settled the land is | history file, as a small texture | the shader blends two frames, every frame |
| Names of towns | history file: founded, fell, size over time | shown or hidden |
| Houses, ruins | tile: each has a rank and a kind per age | the graphics chip compares; nothing is rebuilt |
| Trees | tile: planted as if no one lived there, each with the rank at which it is felled | the same |
| Fields, clearings, roads | tile: one more plane, the rank | the tile's ground is repainted at rest, middle of the view first, and only if something in it changed |
| Lava, ash, new lakes | list of dated edits; tiles are asked for with the edits that touch them | only those tiles load, faded in |

**Rank** is the main idea. For any spot: *exists in year t if settled(place, t) ≥ rank(spot)*. One number a spot covers growth, decline and
regrowth over all 10,000 years. The alternatives:

- *A tile per year or age*: 35 to 41 tiles and 3 to 4 MB per step in time.
- *A founding year per spot*: cannot shrink, burn and recover.
- *Playing the history in the browser*: a second copy of the rules that must agree to the last bit (D-010).

The rank plane costs under 1% of a tile (five tiles of world 42, zipped).

## 5. The ages

| Age | What people build | On the land |
|---|---|---|
| 1. Wanderers | Caves in cliffs, skin tents, fire pits; camps move | Nothing lasting |
| 2. First farmers | Round huts and pit houses of the nearest material, 5 to 15 together | Small clearings, paths |
| 3. Villages | Longhouses, a fence or palisade, graves on the hill | Fields, forest edges pushed back |
| 4. Strongholds | Timber halls, hill forts, the first market towns, boats and harbours | Roads between towns |
| 5. Kingdoms | Walled towns, stone keeps, temples, villages in every good valley | Most good soil farmed |
| 6. High age | What the map shows today: cities, half-timber, stone and brick, suburbs | Woods left on poor soil, commons |

Materials keep following the land (D-064) in every age: reed, hide, turf and bone join timber, stone, clay and brick.

## 6. Phases

Each ends with a push that can be tried on the phone.

1. **The slider.** The real history in `Chronicler.Sim`, sent as a file. A timeline along the bottom with ages, year and play. On the whole map:
   realms with borders, settled land, town names that come and go. *Up close nothing changes yet.*
   AC: no request while scrolling; the same history on all three operating systems; the 500-world gates pass; frame time on Blake's phone while scrolling no worse than while panning.
2. **Places live.** *(built, engine 0.53.0, D-068; towns keep their places and take their size from the history)* Ranks for houses, fields, roads and trees; towns come from the history. AC: year 0 is wilderness everywhere; any year needs no new tiles; tiles
   grow by at most 30%; the last year looks as good as today's map.
3. **Homes through the ages.** Camps, huts, longhouses, halls, towns: plans and models per age. AC: six pictures of one place, each clearly its age.
4. **War and ruin.** *(mostly built, D-072)* Burnt towns, ruins, abandoned fields, walls that follow danger; a list of events that takes you to the place and year, with the cause.
5. **The land changes.** Eruptions with fresh lava that weathers and greens over; rivers dammed into lakes, which drain or silt up; deltas that grow. AC: only touched tiles load again.
6. **The look of it.** Smoke by day, herds, boats, camp fires at night, transitions while time runs.
7. **Named people.** Houses, rulers, feuds and marriages in the last ~500 years, by the season (the old M4 and M5), and chronicles (M7).

## 7. Risks

| Risk | What we do |
|---|---|
| Repainting is slow on phones | Phase 1 needs none. Its first task is to time a repaint on Blake's phone; if it is slow, people's colours are drawn on top instead of painted in. |
| Histories all feel alike | Variety is measured across worlds too, not only in each world alone. |
| Sudden pops while scrolling | Houses rise and sink as they already do when they load; ranks spread changes over years. |
| Today's towns move | They will: history places them. The gallery is reviewed before phase 2 is pushed. |
| Tuning eats the time | `chronicler batch` gets a history report with pictures by year, before any 3D work. |

**Left out for now**: ice ages and sea level, rivers that change course, tides of climate, trade routes, visitors who change history.

## 8. Blake's choices (2026-12-29)

1. **Do you only watch, or also act?** "Right now just watch."
2. **Does everyone reach the medieval age?** "Very few make it to the end", and "it shouldn't be pre set": the strongest
   survive and take over those around them, and a split needs a political, religious or resource reason.
3. **Which year does a world open on?** The last, the finished map, with a play button that starts from the first camp fire: "yes".

## 9. What others do

Read as search summaries, not full papers.

- [Turchin and others 2013](https://pmc.ncbi.nlm.nih.gov/articles/PMC3799307): realms from warring cells on a map of Africa and Eurasia, driven by spreading war technology; reported to match where empires arose fairly well. The model for our realms.
- [Speed of farming](https://pmc.ncbi.nlm.nih.gov/articles/PMC5293084): about 1 km a year over Europe, several times faster along coasts and great rivers.
- [Kaplan and others 2009](https://infoscience.epfl.ch/handle/20.500.14299/38057): cleared forest follows population density, less per head as technology improves; much was gone by 1000 BC.
- [Dwarf Fortress](https://dwarffortresswiki.org/index.php/DF2014:World_gen): history played out in full before you play, and longer histories take longer. Same idea; ours stays short by working on cells, not on single people, until the last age.
- [OpenHistoricalMap](https://cdn.jsdelivr.net/npm/@openhistoricalmap/maplibre-gl-dates@1.3.0/README.md): tiles carry start and end dates, and the browser filters. Close to our ranks.
- [Natural dams](https://pubs.usgs.gov/publication/70013832): about half of the failures studied came within 10 days, yet some dams last thousands of years. So most lakes are brief, and a few stay.
- [Neolithic longhouses](https://en.wikipedia.org/wiki/Longhouse) and [roundhouses](https://archaeology.co.uk/articles/features/roundhouses.htm): the models for ages 2 and 3.
