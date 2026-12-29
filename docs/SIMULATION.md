# What the world simulates

Blake, 2026-12-29: "I want more detail with the simulation. Population numbers, who does what, how many trees are there and how many trees does
it take to build a house or a campfire? Do the actual math for when trees should run out. … More more more. Keep adding to this list. I want it 5x
the length." And: "it shouldn't be pre set - it should be accurate and realistic. As civilizations progress only the strongest survive. And the
strongest take over those around them. A civilization should also be able to split of course, but there has to be reasoning - political,
religious, resources."

So **nothing here decides how a history must end**. No quota of civilizations, no re-roll if the result is dull. Rules and numbers go in; what comes
out is what happened. Code: `engine/src/Chronicler.Sim`. Plan of the phases: [PLAN-time](PLAN-time.md).

## 1. The maths

The map is ~11,000 cells of ~228 km² each. One step is 10 years. Figures marked *ours* are set by us to fit the rest; the others follow a source in section 4.

### Trees
| | Value | |
|---|---|---|
| One tree | 1 m³ of wood | full-grown; *ours*, close to a 40 cm oak |
| Dense forest | 25,000 trees per km², 5.7 million per cell | 250 m³/ha; Europe's managed forests hold 163 to 174 |
| Falls by itself | 0.5% a year | *ours* |
| Grows back | at most 1% of a full forest a year | 2.5 m³/ha; measured near 2.3 in older surveys |

| Use | Trees |
|---|---|
| A campfire kept all year | ~10 a year: one fallen tree every five weeks, ~16 kg of wood a day (*ours*) |
| Fire for cooking and warmth | 1 a head a year where it is hot, 3 where it is cold (Sweden: ~3) |
| A hut of poles and thatch | ~8 small ones (*ours*) |
| A longhouse; a timber hall | ~40; ~50 (*ours*) |
| A timber-framed house of six rooms | 72 small oaks (Cambridgeshire, about 1600); over 300 for a large one |
| Building and smelting, a head a year | 0.02 as wanderers, 0.1, 0.3, 0.45, 0.6, 0.7 in the high age (*ours*) |
| A person's fields and pasture | 3 ha for the first farmers, 2.2, 1.8, 1.5, 1.4 in the high age |

### When do the trees run out?
**Never, because of campfires.** A full forest drops 125 trees a km² a year by itself. Wanderers number at most a few to a km² and burn 1 to 3 each.
They pick up fallen wood and fell nothing.

**Farmers clear them for fields** long before they burn them. Take the high age in a mild climate, with D people to a km²:

- Fields take 1.4 ha each, so 0.014·D of the land. Forest is left on 1 − 0.014·D.
- That forest yields most when it is kept half grown: 250 trees a km² grown and 62 fallen, 312 a year.
- People need 2 for fire and 0.7 for building and smelting: 2.7·D.
- It balances where 312 × (1 − 0.014·D) = 2.7·D, at **D = 44 people per km²**. In a hot climate, 51.

Above that the woods shrink every year, faster and faster. England had roughly 46 people to a km² around 1300 (our estimate: 6 million people on
130,000 km²), and was short of wood. A cell with 45 people a km² (10,300 in all) has cleared 63% of its land. If nothing grew back, the rest
would last **76 years**.

When wood runs short, people cart it from the cell next door, up to a tenth of what stands there. If that is not enough, the land feeds up to 20% fewer
people, and the realm has a reason to go to war for timber.

### Food
Farmers fed by a km² of the best land: 1.5, 5, 12, 25 and 45 in the high age. Soil, slope, warmth, rain and rivers lower that. Wanderers live on game and
fish: up to about 0.2 a km², as real foragers do. Weather swings harvests by up to 45% over some 500 km and a few decades. Hunger is what is missing after that.

### Who does what
Of 100 people who farm (shown when you tap a place; *ours*, from the rule that more can leave the fields as each farmer feeds more):

| | First farmers | Villages | Strongholds | Kingdoms | High age |
|---|---|---|---|---|---|
| Farm and herd | 96 | 90 | 84 | 77 | 72 |
| Cut wood | 2 to 3 | 2 to 3 | 2 to 3 | 2 to 3 | 2 to 4 |
| Build, weave, smith | 1 | 4 | 8 | 11 | 14 |
| Trade, bear arms, pray, rule | 1 | 4 | 6 | 9 | 11 |

### Metal
Copper, iron, silver and gold lie in hills and mountains, a little iron in bogs and woods. A deposit holds 50 to 60,000 tonnes; few are rich. A mine
opens when people know the metal, digs more with better craft (about 5 tonnes of copper a year at first, 38 in the high age) and closes when it is worked out. Without
copper of their own or by trade, people come to strongholds at under half the speed; without iron, to kingdoms and the high age at a fifth.

### Strength
What a realm brings to a battle: its loyal people, thinned out the more land it holds, times craft, iron and its ruler's gift for war, less with distance from its seat.
Hills and mountains help the defender. A battle is won with 1.2 times the other's strength, give or take luck.

### Why a region leaves
Each region adds up what it holds against its ruler: hunger, no wood, distance from the seat, another faith (worse under a pious ruler), the memory of
conquest, and misrule. It rises when that stays high for decades, and wins only if it is stronger than what the seat can send. Otherwise it is
put down. If the seat rises too, the ruler falls, or over hunger the whole realm.

## 2. What comes out
24 worlds, engine 0.51.0, nothing re-rolled. Median, with lowest and highest:

| | |
|---|---|
| First farmers; villages | year 3,100; 5,000 |
| First strongholds; kingdoms; high age | year 7,000; 7,900; 8,900 (some worlds never) |
| Realms that ever were; still there in the end | 531 (219 to 795); 55 (18 to 95) |
| **Realms that reach the high age and last** | **4 (0 to 13), under 1% of all; none in 8 of the 24 worlds** |
| Conquered; fell apart | 405; 60 |
| The largest realm ever, share of the land | 19% (6 to 47%) |
| Life of a realm | 287 years |
| People in the last year | 8.9 million (1.4 to 24.9) |
| Trees left | 79% (59 to 94%) |
| Why regions left | hunger 41%, distance 28%, misrule 26%, faith 5% |
| Why wars began | land 72%, faith 10%, glory 7%, timber 4%, metal 4%, revenge 3% |

## 3. The list
Blake's list had about 14 things. **In** means simulated and shown today, on the whole map. The rest name the phase of PLAN-time they belong to.

**People**
1. How many live in every cell, every decade. **In**
2. How many live in a realm and in the world. **In**
3. Growth, hunger and decline by what the land feeds. **In**
4. People moving on when their land is full. **In**
5. Boats that reach other coasts, further with better craft. **In**
6. What share farms, herds, cuts wood, builds, trades, fights, prays. **In**
7. People you can see walking: to the fields at dawn, home at dusk. Phase 6
8. Carts and pack animals on the roads. Phase 6
9. Children, elders, how long people live. Phase 7
10. Refugees who leave a war or a famine, and where they go. Phase 4
11. Towns drawing people in from the villages. Phase 2
12. Languages that drift apart as peoples do. Phase 7

**Trees and wood**

13. How many trees stand in every cell. **In**
14. Trees felled for fields, fire, houses and smelting. **In**
15. Woods that grow back when people are gone. **In**
16. Wood shortage: carting it in, fewer mouths fed, wars for timber. **In**
17. Trees felled one by one, leaving a stump. Phase 2
18. Stumps that rot, saplings that grow up between them. Phase 2
19. Woodcutters, log piles, charcoal burners' smoke. Phase 6
20. Coppiced woods near villages, tall timber kept for ships and halls. Phase 2
21. Woods kept by a lord or a faith, which no one may fell. Phase 7
22. Forest fires in dry summers. Phase 5
23. Bare slopes that wash away, and silt that fills the river mouth. Phase 5

**Food**

24. Farmland by soil, slope, warmth, rain and rivers. **In**
25. Good and bad harvests over decades. **In**
26. Herds that fit the land: reindeer, goats, horses, pigs, camels. **In** (as words)
27. Wild animals you can see, fewer where they are hunted. Phase 6
28. Flocks and herds on the pastures. Phase 6
29. Crops by climate: wheat, barley, rye, millet, rice. Phase 3
30. Vines, olives, orchards. Phase 3
31. Ploughs, then heavy ploughs, watermills and windmills. Phase 3
32. Fishing boats and drying racks. Phase 6
33. Granaries that carry a realm over a bad year. Phase 4
34. Ditches that water dry land, and salt that ruins it. Phase 5
35. Tired soil, fallow years, manure. Phase 4

**Metal, stone and salt**

36. Deposits of copper, iron, silver and gold, by terrain. **In**
37. Mines that open, yield and are worked out. **In**
38. Craft held back without metal. **In**
39. Buying metal through neighbours at peace. **In**
40. Wars for another's mines. **In**
41. Mines you can see: adits, spoil heaps, wheels, scarred hills. Phase 3
42. Smelters and forges, and the woods they eat. Phase 3
43. Quarries for castles, clay pits for brick. Phase 3
44. Salt works, and roads named for salt. Phase 6
45. Coal, once wood is dear. Phase 3
46. Gems, amber, and what they are traded for. Phase 7

**Homes and crafts**

47. Six ages, thought of where many live together, learnt from neighbours. **In**
48. Craft that is lost when a realm falls. **In**
49. Homes of each age: caves, huts, longhouses, halls, houses, castles. **In** as words; drawn in phase 3
50. A house that takes its trees from the wood beside it. Phase 2
51. Towns that grow outwards, and shrink. Phase 2
52. Great works a realm is known for: walls, temples, bridges, canals. Phase 3
53. Clothes, pots and patterns of each people. Phase 7
54. Writing, and what is only known once someone writes it down. Phase 7
55. Discoveries with a name and a place. Phase 7

**Realms and rulers**

56. Realms that rise where the land is full. **In**
57. The strong taking over the weak. **In**
58. Every ruler by name, with years, gift and faith. **In**
59. Rulers whose gifts change war, learning, faith and unrest. **In**
60. Regions that break away, always for a reason. **In**
61. Rulers overthrown, always for a reason. **In**
62. Realms that starve and fall apart. **In**
63. Unrest from distance, hunger, faith, conquest and misrule. **In**
64. What each realm is known for. **In**
65. Heirs, disputed successions, marriages. Phase 7
66. Laws and taxes: how much a ruler takes, and what it costs them. Phase 7
67. Councils, tribes, kings, city republics: ways to rule. Phase 7
68. Vassals who rule for another. Phase 7
69. Capitals that move. **In** only when the seat falls
70. Banners and coats of arms. Phase 7

**War**

71. Who began it, who led them, and why. **In**
72. Land, timber, metal, faith, glory, revenge. **In**
73. Land won and lost, and how many died. **In**
74. Mountains that protect. **In**
75. Alliances, and rivals who gang up on the strongest. Phase 4
76. Armies you can see marching. Phase 6
77. Sieges, burnt towns, ruins. Phase 4
78. Forts and walls where danger comes from. Phase 4
79. Truces, tribute, borders drawn by treaty. Phase 4
80. Pirates and raiders from beyond the border. Phase 4
81. Battlefields that keep their name. Phase 4

**Faith and memory**

82. Faiths that revere what is great where they begin: a volcano, a river, the sea. **In**
83. Faiths that spread, sooner with a ruler's help. **In**
84. Faiths that split far from home. **In**
85. Faith as a reason for war and for leaving. **In**
86. Shrines, temples, places of pilgrimage. Phase 3
87. Feasts by season. Phase 6
88. Burial mounds and graveyards. Phase 3
89. Legends that grow out of real events. Phase 7
90. Chronicles that tell it from their own side. Phase 7

**Trade**

91. Roads that follow trade. Phase 2
92. Markets, fairs, ports. Phase 3
93. Coins, once there is silver. Phase 7
94. Goods that travel, and towns that live on them. Phase 6
95. Ideas and plagues that travel with them. **In** between neighbours only

**Fate and the land**

96. Plagues that run through crowded land. **In**
97. Eruptions that kill near a volcano. **In** as numbers; lava and ash in phase 5
98. Lava that cools, and turns to the best soil. Phase 5
99. Rivers dammed into lakes. Phase 5
100. Floods, and towns that move uphill. Phase 5
101. Droughts that last a lifetime. **In** through harvests
102. Colder and warmer centuries. Phase 5
103. Earthquakes. Phase 5
104. Harbours that silt up. Phase 5

**Watching it**

105. A slider over all 10,000 years, and a play button. **In**
106. Tap a place: who rules, since when, at war with whom and why. **In**
107. One line on what matters most right now. **In**
108. A list of events that takes you to the place and the year. Phase 4
109. Following one people, or one town, through all its years. Phase 4
110. Family trees. Phase 7

## 4. Sources
Read as search summaries, not in full.

- Firewood: [Warde's survey](https://www.repository.cam.ac.uk/handle/1810/292463) (Sweden in the 19th century, about 3 m³ solid a head a year).
- Houses: [72 small oaks for a six-room house](https://www.inman.com/2008/10/10/it-takes-a-forest-build-a-house/), over 300 for a larger one.
- Forests: [FAO's 2025 assessment](https://openknowledge.fao.org/server/api/core/bitstreams/2dee6e93-1988-4659-aa89-30dd20b43b15/content/FRA-2025/growing-stock-biomass-carbon.html) for what stands; [an older FAO survey](https://www.fao.org/4/30164E/30164e04.htm) for growth.
- Iron: replica furnaces took [30 to 70 kg of charcoal for 1 to 10 kg of iron](https://warehamforgeblog.blogspot.com/2009/01/charcoal-to-bar-in-colonial-furnaces.html).
- Foragers: [Marlowe](https://pmc.ncbi.nlm.nih.gov/articles/PMC2999363/table/T1), a median of 0.12 and a mean of 0.30 people to a km².
- Fields: about 10.7 million acres ploughed for some 6 million people in England around 1300; pasture is added on top.
- Cleared land falls per head as craft improves: [Kaplan and others](https://infoscience.epfl.ch/handle/20.500.14299/38057). Realms from warring cells: [Turchin and others](https://pmc.ncbi.nlm.nih.gov/articles/PMC3799307).
