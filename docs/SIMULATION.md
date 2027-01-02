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
| Building and working, a head a year | 0.02 as wanderers, 0.1, 0.3, 0.45, 0.6, 0.7 in the high age (*ours*) |
| To smelt a tonne of copper or iron | 150, burnt to charcoal first (up to 94 kg of wood went into a kilogram of copper; for iron it is *ours*); of silver, 20 times that (*ours*) |
| The land a person keeps open: fields, fallow, pasture and heath | 5 ha up to the age of strongholds, 4.2 in that of kingdoms, 2.2 in the high age. England in 1086: 4 to 6 ha a head, for 60% of it was open and 1.25 to 2 million lived there; around 1300 some 2 |

### When do the trees run out?
**Never, because of campfires.** A full forest drops 125 trees a km² a year by itself. Wanderers number at most a few to a km² and burn 1 to 3 each.
They pick up fallen wood and fell nothing.

**Farmers clear them for fields** long before they burn them. Take the high age in a mild climate, with D people to a km²:

- Their open land takes 2.2 ha each, so 0.022·D of the country. Forest is left on 1 − 0.022·D.
- That forest yields most when it is kept half grown: 250 trees a km² grown and 62 fallen, 312 a year.
- People need 2 for fire and 0.7 for building and working: 2.7·D.
- It balances where 312 × (1 − 0.022·D) = 2.7·D, at **D = 33 people per km²**. In a hot climate, 36.

Above that the woods shrink every year, faster and faster. England had roughly 46 people to a km² around 1300 (our estimate: 6 million people on
130,000 km²), and was short of wood. A cell with 41 people a km² (9,300 in all) has cleared 90% of its land, and no more than
that is ever cleared. If nothing grew back, the rest would last **23 years**.

When wood runs short, people cart it from the cell next door, up to a tenth of what stands there. If that is not enough, the land feeds up to 20% fewer
people, and the realm has a reason to go to war for timber.

**Furnaces** eat woods near their mine. In the high age a copper mine burns 5,600 trees a year. That is 8% of what a full forest cell can grow at best, so one mine alone clears no forest; but where people already crowd the land and wood is
short, the furnaces stand cold for part of the time.

**Woods no one may fell**: a tenth of a cell's trees where the faith reveres the forest; and where a lord rules, a twentieth from the age of strongholds and a tenth from that of kingdoms on, for his hunt and as the coppice villages fence (*ours*).
Of the land Domesday Book took down in 1086, some 15% was wood or wooded pasture, nearly all of it looked after. Woods are felled in stretches large and small, from some 25 to 400 m across, so what is left has ragged edges.

**Trees among the fields** (*ours*, how many): over half the furlongs have a hedge, and in it one tree every 15 m or so comes with the field; two in five trees within 9 m of a river are left when the land is ploughed.

**Coppice**: close up, nine in ten trees that shed their leaves near a village are cut to the stump every 15 years (*ours*) and grow again, a stand at a time. The tenth is left tall for beams.

### Food
Farmers fed by a km² of the best fresh land: 2, 6, 14, 28 and 50 in the high age. Herders on good grass: 0.3, 1, 1.3, 1.6 and 1.8. Soil, slope, warmth, rain and rivers lower that. Wanderers live on game and
fish: up to about 0.2 a km², as real foragers do. Weather swings harvests by up to 45% over some 500 km and a few decades. Hunger is what is missing after that.

- **Tired soil**: where all of it is worked, the first farmers' soil falls to half, that of the high age, with fallow and dung, to 90%. It rests when people leave. So early
  farmers grow fast, then shrink, as Europe's first ones seem to have done (30 to 60% down in many regions, though how many is disputed).
- **Salt**: fields watered from a river in a dry land lose half their yield in 600 years, and up to 65% in the end. Southern Mesopotamia's fell from about 2,540 to 900 litres a hectare between 2400 and 1700 BC,
  if the old accounts are read rightly.
- **Canals**: a ruler with an eye for building leads a river's water into level land beside it that is too dry to farm. It then bears four fifths of what the river's own land does, and salts up like it (*ours*). In 24 worlds the middle one dug 8 and the
  busiest 39; 6 worlds dug none, as they have no rivers through dry plains. The first came in the year 6,127.
- **Cold centuries**: up to about 1 °C either way. A degree costs 5% of the grain where summers are cool, more where they are cold.
- **Granaries**: from strongholds on, a wise ruler's stores make up to half of a bad harvest good.
- **Capitals** live on the rest of the realm: about 5,000 people for one of 100,000, 24,000 for one of a million (*ours*).

### Who does what
Of 100 people who farm (shown when you tap a place; *ours*, from the rule that more can leave the fields as each farmer feeds more):

| | First farmers | Villages | Strongholds | Kingdoms | High age |
|---|---|---|---|---|---|
| Farm and herd | 96 | 90 | 84 | 77 | 72 |
| Cut wood | 2 to 3 | 2 to 3 | 2 to 3 | 2 to 3 | 2 to 4 |
| Build, weave, smith | 1 | 4 | 8 | 11 | 14 |
| Trade, bear arms, pray, rule | 1 | 4 | 6 | 9 | 11 |

### Caves
At the foot of a steep slope a crag may open into a cave: one to each cell of the map at most, where the ground drops off sharply enough. Bands of wanderers live in them by turns, some 20 years at a time, the more often the more people the
country has, until they farm (*ours*). Afterwards the caves stay empty. The first people's fire in the chronicle leads to one, if there is one near by; so does the card of a place.

### Town walls
Every town had them here once; now the history decides. A place that was ruled from or traded in walls itself within ten years after war has come to the realm ruled from there, or after it was stormed, or when a ruler is known for walls: a palisade
from about the time of strongholds, stone in the high age. Market towns that war never reached stay open, as many in England did (*ours*, the rule).

### Work close up
- **Charcoal burners** in the woods: at one village in three, at towns and at mines, where there is timber. Two heaps smoulder under turf, 6 to 9 m wide; a village's heap in a modern handbook is about 4 m. Black rings show where older ones stood.
- **Salt**: on warm, dry shores some 40 shallow pans, 14 by 9 m, that the sun dries up to a white crust; at brine springs three long boiling houses with a furnace and stacks of logs each. Sizes are *ours*.
- **Grain**: a great field grows one kind of winter corn and one of spring corn. Wheat; more rye the colder it is below 12 °C; barley, oats where it is cool and wet, millet from 14 °C up, all of it at 19 (*ours*). Rye stands tallest, barley and oats lowest.
- **Rice** where it is hotter than 20 °C and wetter than 900 mm, near those limits on some great fields only: small plots in steps that keep to the slope, some under water. Ditches in place of hedges where canals were dug.
- **Furnaces** at every mine, 2.1 m high: a bloomery was 1 m or more.
- **Brick kilns and clay pits** full of water, where people build with brick.
- **Fruit trees** 7.5 m apart, as the Romans set olives on poor soil: apples and pears where it is mild, olives where it is warm and dry, dates in the desert, palms in the wet heat. **Vines** on slopes that face the sun, from 9.5 to 20 °C.
- **Drying racks** on the shore, twice as many where it is cold, as stockfish hangs in Norway from February to May. Villages with a coast now stand by it: in world 7, 131 of the 466 coastal ones we looked at, 16 before.
- **Feasts**, one for each season: a fire with dancers at midsummer and midwinter, a pole in spring, tables after the harvest. Which feasts there are is *ours*, after Europe's.

### Metal
Copper, iron, silver and gold lie in hills and mountains, a little iron in bogs and woods. A deposit holds 50 to 60,000 tonnes; few are rich. A mine
opens when people know the metal, digs more with better craft (about 5 tonnes of copper a year at first, 38 in the high age) and closes when it is worked out. People who
must buy their copper or iron learn from there on at 45% of the speed; those who can't get copper at 35%, those who can't get iron at 15% (*ours*).

### Coal, gems and amber
- **Coal** lies in fields under plains and hills. Who works iron digs it once half the woods around are gone, or when neighbours short of wood will buy it: at least 50 tonnes a year to begin with, at most 5,000 (*ours*). A tonne stands in for 3 m³ of
  wood (*ours*), and furnaces can't use it. London burnt sea coal from the 13th century, mostly because firewood is dear to cart, and went back to wood for a time. Here, too, pits open and shut as woods thin and grow back. Of 12 worlds we looked at,
  one never dug any; the middle one opened some 26 pits in 10,000 years, and the busiest gave 800 to 2,800 tonnes a year.
- **Gems** lie in hills and mountains, and are few. **Amber** washes up on some cold coasts; it went from the Baltic to the Mediterranean from the 16th century BC on, probably for metal. In 8 of the 12 worlds it is the main load of no route.
- **What for**: each market remembers what its own people bought most, and the card tells it: "lives off the trade in amber, and buys iron".

### Clothes, pots and houses
- **Cloth**: before farming people wear hides. After it nearly half go in wool as it grows, the others in one of their people's two colours, paler or stronger. The dyes are what the country gives: madder red, woad blue and weld yellow where it is
  mild, lichen purple in the cold, indigo and saffron in the heat.
- **Patterns**: one of eight, on hems, cloth and pots. A people that grows apart from another keeps one of its colours, and in half the cases its pattern. Clay is pale where it is dry, black from smoke where it is cold, red elsewhere. All this is *ours*.
- **Houses going up**: in any ten years 3 of 100 houses in a village are a bare frame, so one stands about 300 years (*ours*). In the woods of the village as many trees are fresh stumps, for timber mostly came from near by, as roads were poor.

### Trade
Every 50 years each good finds the cheapest way from where it is had to those who lack it, as far as its price bears. Nobody draws a route: a sea lane, a road or a market is where many of those ways fall together.

| To carry a load one map unit (1.25 km) | Cost |
|---|---|
| By sea, along the coast or anywhere with a compass | 1 |
| Over open sea without a compass | 3 with a sail, 500 without |
| Along a coast before the sail | 5 |
| On a river | 7 |
| Over land | 50 on open plains, 60 to 80 in woods, up to 190 in high mountains; 40% less on a beaten road; twice as much where no one lives, three times where there is war |
| Onto or off a ship; over a border | 1,000; 400 |

The first, the river and the land follow the Romans' prices: a river cost 5 to 10 times as much as the sea, a wagon about 50 times. The rest is *ours*.

| Good | From | Goes as far as (cost) |
|---|---|---|
| Obsidian, for blades | volcanoes, until bronze | 40,000 |
| Grain | good land with no hunger | 4,000 |
| Timber | dense woods, at most 20,000 m³ a year from a cell | 3,000 |
| Salt | brine springs, and warm dry coasts | 20,000 |
| Copper; iron; silver | mines | 60,000; 30,000; 150,000 |
| Furs | cold woods | 100,000 |
| Spices | hot rainforest | 200,000 |
| Wine | mild dry slopes | 15,000 |
| Coal | pits, to those short of wood | 4,000 |
| Amber; gems | some cold coasts; mines | 250,000; 300,000 |

So grain goes 4,000 units by sea, but only 80 (100 km) over land. How far each goes is *ours*.

- **Living off it**: a tenth of a load feeds the harbour that ships it and the place it comes from, a fiftieth each place it passes. Towns lie at least 40 units (50 km) apart; the smaller ones near by lose half their trade
  to the greatest. One where more than 1,000 people live off trade is a market. It closes below 500.
- **What it changes**: grain from elsewhere makes up to half of a bad harvest good. Timber comes to bare land, and is felled where it came from. Harbours that deal with each other learn from each other, and pass on faiths and plagues.
  Merchants may throw out their lord and rule themselves. Rich harbours draw raiders.
- **Worth a war**: a town where at least 200 live off trade takes toll of what comes through (*ours*). Each realm knows through which foreign town its goods come last before its border, and what share of all it buys. The larger that share in a
  neighbour's hands, the stronger the reason to attack, and stronger still for a ruler who wants rich markets; how rich the neighbour is doesn't count. Its army marches on the town that matters most, and the war is over when that falls. An attacker who
  wins land and is the stronger has it handed over at the peace, if it lies next to their land and isn't the other's seat. Of 42,613 wars in 32 worlds 1,193 were over trade (2.8%; 1.2 to 6.9% in a world): 46% for copper, 35% for salt, 15% for iron. 61% of the
  attackers won land, and half of those had the town and its tolls after it.

### Strength
What a realm brings to a battle: its loyal people, thinned out the more land it holds, times craft, iron and its ruler's gift for war, less with distance from its seat.
Hills and mountains help the defender. A battle is won with 1.2 times the other's strength, give or take luck.

On grass every man rides, so herders fight like up to 2.5 times as many (*ours*; the Mongols fielded some 100,000 of perhaps a million people).

### Armies and mills close up
Of each war of the year, up to the eight that kill most, the attackers' army is on the road between towns that is nearest to where the arrow points. One in a hundred of the realm's people marches (*ours*), of whom 40 to 600 are drawn;
one in twenty rides once they have horses. England had 6,000 watermills in 1086, a mill to some 40 households, and perhaps 10,000 mills in 1300. A brook 1.8 m wide turns a wheel here (*ours*). When we counted (engine 0.59.0), nearly half of
world 42's towns and villages had a watermill, and nearly half of its towns windmills.

### Battles and sieges close up
In the ten years after a battle, both sides stand on a field in its cell. A side draws up as many men as the dead allow, 50 to 400 of them drawn, five deep. The winners lose 5% and the losers 20%, most of them in the front ranks;
one historian takes 3 to 5% and 15 to 25% for Greek battles. The history says who won: whoever holds the land after it. A mound rises over more than 1,000 dead.
The lines charge, meet after some eleven seconds and fight for 75: man against man, who strike and cover themselves in turns; one falls when the man against him strikes. Weapons are spears, axes and, from high craft on, swords. How they fight is *ours*, and so is how soon.

A siege shows in the ten years before a city is stormed, if the war was already on. In world 42 that holds for 73 of 180 stormings; the others fell in the first year of a war. The camp stands 210 m from the last houses.
From the age of strongholds on it has stone throwers, which shoot every 14 seconds, as fast as those hauled by men did in a test. All but the shares of the dead is *ours*.

### Brooks
A river on the map drains some 7,000 km². Close up, brooks begin where about 8 km² drain in fairly wet country, 1.2 m wide, and grow with the water: about 4 m from 230 km² and 15 m where the river begins (*ours*). World 42 has about 180,000 km of them, of which
a tenth can't be seen: there the ground would have to be cut 30 m deep.

### Rulers
Each year a ruler has a 1% chance of being murdered and 2.5% of dying of a fever or a fall; else they die at 24 to 84, mostly around 54. More die at the head of their army. That
gives reigns of 14.7 years and 15% murdered. Europe's kings from 600 to 1800 ruled 14.5 years, and about 15% were murdered.

- **Children**: one ruler's marriage in six stays childless; the others have a child every 2 to 4 years for some 20 years, 4.2 on average with the childless and those who died early. Of 100 born, 27 die in their first year and 49 before they are 15.
  Those who grow up die at 46 on average. That was so for nearly all peoples of the past whose children were counted (26.8 and 48.8 in 100).
- **Who follows**: the eldest living child. While a realm is young, a grown brother or sister comes before a child under 16; from about the time of kingdoms the law puts the child first, as in western Europe between 1000 and 1300. Those passed over
  may claim the throne later. Where no one is left there is a cousin, or a new house. In 24 worlds 49% of rulers followed a parent, 36% a brother or sister, 5% a cousin, 9% no one. A quarter of the children who followed were under 16.
- **Marriages**: a grown child may marry into the house of a neighbour of the same faith, about 5 times in 1,000 years of a realm.

The further off an heir, or the younger, the more often others claim the throne. For 20 years then the realm
fights with 70% of its strength, its regions are readier to leave, and neighbours may come for the crown. Where no one is left, a ruler who married into the house can inherit the realm.

### What rulers want, and whom they hate
A ruler who has settled in wants something: to keep what there is, to rule more, to leave a great work, rich markets, an end to a tribute, the holy place of their faith, one realm for all who speak their tongue, safety from a stronger neighbour, or revenge.
Which of them follows from who they are (brave, wise, pious) and from what lies around them. Few get it: of 104,000 rulers in six worlds 8% of those who swore revenge had it, 9% of those who wanted to be free of a lord, 7% finished their great work and 2% won much land.
What a parent swore and left undone, a child or sibling takes up six times in ten (*ours*). That is how a feud outlives those who began it.

Houses also **remember** each other, from hatred to friendship: a marriage or help in a war brings them closer; land taken, a seat sacked, a ruler killed in battle or murdered, a friend who did not come or who attacked, drive them apart. It cools with the years, and heirs of the blood keep most of it.
Friends attack each other seldom, less so under a ruler of honour, but one war in ten was begun against a friend all the same. Four murders in ten have a murderer: who took the throne by it, or an enemy without honour. Of the others no one ever knew.

### Where the seat is
A realm rules from one town. When that falls and the rest holds out, the seat goes to its greatest town left. A new ruler may also move it: one in five of those with a realm of 8 cells or more and a town to choose from looks for a better one (*ours*),
and takes it if armies and raiders keep coming to the old one and leave the new one alone, if it is much nearer to most of the people, or if far more trade goes through it. Over 24 worlds seats moved 4,229 times: 44% because the old one fell, 27% to
be nearer, 21% to be safe and 8% for trade. One realm in ten ever does it. Honorius left Milan for Ravenna in 402, behind its marshes and with a port, when the Goths had come into Italy.

### Where the towns are
History decides it. Wherever a realm was ruled from or a market held once people lived in villages, a town stands on the ground, in the same country of 15 km across, on the best spot there: dry, level, by a river or a harbour if there is one. World 7
has 318 such places in its 10,000 years, world 42 388, world 11 87. Nearly all found a spot; the rest are in marsh or on slopes. A place that ever was a port
lies on the shore, if there is ground fit to build on: 73 of 91 in worlds 3, 7 and 42 do. Between them stand market towns where the land favours them, as before.

- **How large** is laid out for the most people its country ever had: 230 m from middle to edge for up to 5,000, more by the square root of their number, never over 750 m (*ours*). Real cities were denser the larger they were, by
  [a study of 173 of them](https://pmc.ncbi.nlm.nih.gov/articles/PMC5051806) around 1300, so their ground grew more slowly than their people.
- **How much stands** goes by how many live there now against that most, and by how far they have come. So a fallen capital is a small town with fields where streets were.
- **Named on the map** are the greatest of the year: one from afar, 18 from nearer, and so on. A realm's seat counts for twice its size.
- Around a great city, up to 20 km out, most parishes have a hamlet of a dozen houses besides their village: all a city eats and burns comes from there. In full farmland some 16 to 20 villages stand in a cell of 228 km²; England had 23 in 1086 (13,418 places in Domesday Book).
- Seats without a town are chiefdoms whose people never got past villages: 37 of 98 in world 42's last year.

### How long people live
Of 100 born to foragers 57 reach 15, to farmers 51, in market towns 45, for more fevers go round there (*ours*). After that 12 in 1,000 die each year, until age takes the rest at 45 to 84. So about one in three people alive is a child, and 6 in 100
are over 60. Close up, 3 in 10 on the roads and in the fields are children, and 7 in 100 of those on the roads walk with a stick.

### Coats of arms
A realm bears a sign: what it is known for, or what its faith reveres. From about the time of kingdoms the sign stands on a shield, in the colour the map gives the realm; in Europe that began between 1120 and 1160. A region that breaks away keeps the sign and
changes the colours, as younger branches of a house did, unless it left over its faith, its tongue or an old conquest. A realm that inherits another bears both arms in quarters. Armies carry the colours.

### Alliances and tribute
A ruler whose own harvests have failed may march on a neighbour whose haven't, for its grain. That starts one war in a hundred.
When one realm attacks another, the other's lord and those who pay it tribute must help. So may neighbours of the attacker who are weaker than it, above all if it has conquered much.
Those the victim once robbed may join the attack. Houses joined by marriage go to war half as often. A war ends when the attacker can no longer win it, when ten years pass without a battle, or when people tire of it, sooner each decade (*ours*). Half last up to 11 years and one in a hundred over 40; nearly all of those were sworn by the ruler who fights them.
Where no tribute is paid, a marriage may seal the peace, if both houses share a faith and have a child of age. After a war there is peace for 20 years. A realm beaten by one much stronger may
pay tribute instead of being swallowed. It stops when it is strong enough, fights for that, or in time becomes part of its lord's realm.

### Taxes, coins and soldiers for hire
A ruler is used to taking 5% of what people make, once there are officials who can write; a war adds 4 points and a poor ruler up to 3. Rome took some 5 to 7%. A court eats 3 points of it, and what is left, with the tolls, is saved for war.
From about the time of kingdoms coins make taxes easier to collect. A realm that has silver strikes its own; one that runs out of it in a war may put less in them, and for 50 years no one there forgets it.

- **Soldiers for hire**: a realm at war hires up to 4 for every 1,000 of its people, and one for every ten who live off its trade, at the pay of two farmers each, as long as the money lasts. Each is worth 50 of its people in a battle (*ours*).
- **When no one pays them** they often live off the land they last fought over, as the free companies did in France after the peace of 1360. That happened 1,492 times in 24 worlds.
- **Towns that go free**: merchants feel taxes most, and have money for soldiers. A market town may rise alone, which no village can. In 24 worlds 125 city republics came about, most over the distance to the seat (30%), taxes (22%) or a
  disputed throne (21%). Six in ten were conquered in the end.
- **Leagues**: a free town that others threaten swears with another within 250 units to stand by it, like the towns of Lombardy in 1167. There were 20 leagues; 14 of the 24 worlds never had one.

Laws once written make a poor ruler easier to bear.

### Who is free
From the first villages on lords bind farmers: the more so the more land there is to every hand, and the conquered first. A town near by offers a way out, and in the high age rents in coin do. Over 24 worlds a quarter or so of all people are not free in the
end (8 to 36%). About half of England's country people were not in 1300. Historians argue whether scarce hands make people less free or more; we follow Domar, who says less.

### Risings
Where a rising is too weak it is put down, and three in two hundred die (*ours*; until engine 0.74.0 one in twenty, which made risings deadlier than all wars; the German peasants' war of 1524 to 1526 killed some 100,000, and there was one like it in centuries). In six worlds they now kill a quarter as many as wars do. The median world has 622 with over 500 dead, against 466 regions that got away and 318 rulers overthrown. Half are over the distance to the seat, then faith, misrule and hunger; hardly any over serfdom alone.

### Who wrote it down
Before a people can write, the chronicle gives rough years and says that songs tell of it. A realm that writes has its own chronicle: its wars are just, its losses honourable, and it kills three times as many as really died.

### Why a region leaves
Each region adds up what it holds against its ruler: hunger, no wood, distance from the seat, another faith (worse under a pious ruler), another tongue, the memory of
conquest, a disputed throne, and misrule. It rises when that stays high for decades, and wins only if it is stronger than what the seat can send. Otherwise it is
put down. If the seat rises too, the ruler falls, or over hunger the whole realm.

### Raiders, battles and forts
Those who lack food take it from a neighbour who lacks less, over the border or, from strongholds on, over the sea: most often people no one rules, seafarers, and herders, who come on horseback and count for up to
2.5 times as many. They kill or carry off 4.5% of the smaller side's number (*ours*). People raided trust their ruler less. In China, dry years brought more nomad attacks, though how much weather explains is disputed.

Where a place has been attacked more than twice or so in a few decades, a wise ruler builds a fort; then an army needs 1.6 times the strength it did, and raiders 2.5 times the men. No one places them: they gather at borders and passes.
Each war remembers its deadliest battle. One that killed over 1,000 keeps its name on the map for 250 years.

### Sickness
Every decade one cell of 15 km is drawn from all the land; if 6,000 people live in it, the chance of an outbreak is one in five, and so by how crowded it is (*ours*). So a full world has more of them. It is one of three:
- **A sickness nobody has had**: one outbreak in seven, but at least 400 years after the last. It kills 30 to 50% of those it reaches, and reaches far.
- **Its return**, for 200 years after: outbreaks come five times as often and kill 10 to 20%, less each time. After the Black Death of 1347 the plague was back in 1361, 1369 and 1374, and killed 10 to 20% each time; the plague of 541 came back some eighteen times until about 750.
- **An old acquaintance**: all others. It stays near and kills 1 to 6%.

All run through crowded land, from cell to cell, and take ship.

### Volcanoes
An active volcano erupts about every 330 years, a quiet one every 1,250 (*ours*). Seven in ten eruptions reach only the land around the crater and kill a fifth of those there; the others reach every cell next to it and kill
70%. Ash ruins the fields, which take some two centuries to recover. One in 14 dims the sun: 1.5 °C colder for a decade, then 0.6. The years from 536 to 545 were such a decade.
Old ash is among the best soil there is: within some 35 km of a volcano land is 30% better (*ours*). Volcanic soils cover about 1% of the land and feed about 10% of all people. So people come back, and the next one finds them there.

### Landslides and the lakes behind them
About 12 times in a thousand years a hill comes down across a valley, somewhere in the high country (*ours*). Two in three of these dams burst within weeks and one in three holds for years; each of those then has some six chances in ten to
last two to four times as long, and again, up to thousands of years. In reality about a quarter burst within a day and half within ten days, while some last for millennia. A lake that bursts within 800 years drowns up to 6% of those
in its own cell and fewer in each of the next four down the river. Older ones have silted up and hurt no one.
**Lava** can do the same. One in ten eruptions that reach into a rough valley dams it, and six in ten of those dams hold for years (*ours*), as lava is harder than rubble. In 24 worlds that happened 46 times, in 14 of the worlds, and 19 lakes lasted, from
11 to 792 years. Most of the lava dams of the Grand Canyon are thought to have failed after tens to hundreds of years.
The dams are 35 to 80 m high and less than 800 m long, and hold up to about 7 km² of water. The engine looks for the valley near by that gives the most lake for the least rubble, and never one with a village in it.

### Bare slopes, deltas and harbours
Ploughed fields lose about 1 mm of soil a year, 10 to 100 times what land under its own plants does. Here steep fields lose that, level ones a tenth. A slope has 0.8 m of soil (*ours*), so one ploughed all over loses half its worth in some
550 years, for good. Over 24 worlds the last year has 11% fewer people for it (the middle world), and the hills empty first.

A tenth of the fields' silt reaches the sea (*ours*), if no lake lies on the way, on top of the little that wild land always sends. It does two things:
- **Deltas grow.** At the first campfire each has a tenth of its silt and reaches 30% as far as at the end; its reach goes with the root of the silt. Nature brings most of it, ploughs hurry it on.
- **Harbours silt up.** Once 150 million m³ of the fields' silt has come down a river, enough to move the coast some 3 km, ships must unload far out, and loading costs four times as much. So trade goes elsewhere, if there is an elsewhere.
  That closed 18 harbours in 24 worlds, none of them in world 42; trade left most of them within 250 years. Ephesus and Miletus went the same way, and now lie kilometres inland.

### What people remember
- **On the road**: near a holy place pilgrims walk in grey cloaks and broad hats with a staff, the more the closer and the more come, up to 75 km away (*ours*).
- **Shrines**: from the time of strongholds on small ones stand by open roads, a niche under a roof with a light in it at night.
- **Pilgrims**: one in fifty of a faith's people walks to where it began each year, half as many from 125 km off (*ours*). Each spends there what they would live on for two weeks (*ours*), and a town can live off that like off trade.
  Where more than 2,000 a year come, the ruler builds a temple, if of that faith. When someone else holds the place, a war of faith is likelier. In reality no one knows how many walked: for Santiago, guesses run from thousands to millions a year,
  and historians now lower them. In world 3 the most were 35,000 a year.
- **Fairs**: from the time of kingdoms' first towns on, every town has a field for a fair in autumn, with some forty stalls. St Giles's fair at Winchester lasted 16 days in the 1150s, Stourbridge's over a month.
- **Old stones**: a temple whose people have turned to another faith, or a fort no one has manned for 300 years, longer if it is great, is a quarry to those who live near by. Every 50 years one in four of them is taken down (*ours*); the lowest courses stay. Early English
  churches used Roman stone the same way, above all where a ruin was near and no quarry open. In a town that has shrunk, houses built since have a foot of mixed old stones and bricks.
- **Great works grow**: four in 10,000 of a realm's people work on one holy place of its faith, three in 10,000 on one castle, fewer or more by how pious or brave the ruler is; pilgrims leave half of what they spend at the place itself (all *ours*). A temple's three greater forms take 3,000, 12,000 and 80,000 years of
  work, a castle's 1,000, 4,000 and 12,000, and never less than 40, 70 and 120 years. For scale, at some £2.50 to £3 for a man's year (*ours*): Harlech, £8,190, comes to about 3,000 years of work, Caernarfon, £20,000 to £25,000, to 7,000 to 10,000, Salisbury Cathedral, £28,000 over 46 years, to about 10,000. When a realm falls the
  work waits, half built, for someone to go on.
- **Legends**: 250 years after a city's fall, an eruption, a great battle or a flood, a tale is told of it within some 55 km, but only where people have lived ever since. The card tells the tale, and under it what happened. People by Crater
  Lake told of the eruption that made it, 7,600 years ago, though not all scholars believe the tale is that old.
- **Drowned villages**: a lake behind a landslide takes the homes of 15% of those in its cell (*ours*), as mountain people live on the valley floors. Dead trees stand in it for up to 150 years, a church tower for 700 if there was one. The bells you can
  hear under the water are a tale told of lakes all over Europe; at Curon they are still heard, though they were taken away before the flood.

## 2. What comes out
Worlds 1 to 32, engine 0.87.0, nothing re-rolled. `dotnet run -c Release --project src/Chronicler.Cli -- histories --count 32` plays them out and prints this. Figures further up that name 24 worlds are from the engine of their day:

| | Middle | Lowest | Highest |
|---|---|---|---|
| First strongholds, year | 7,400 | 6,700 | 9,200 |
| First kingdoms, year | 8,450 | 7,700 | never |
| High age, year | 9,300 | 8,500 | never (8 worlds) |
| Realms that ever were | 710 | 268 | 1,585 |
| Realms in the end | 34 | 9 | 87 |
| **Of them in the high age** | 2 | 0 | 18 |
| Realms conquered | 502 | 190 | 1,220 |
| Realms inherited or merged | 58 | 24 | 116 |
| Realms that fell apart | 113 | 37 | 235 |
| City republics | 4 | 0 | 22 |
| The largest realm ever, share of the land | 47% | 16% | 84% |
| Life of a realm, years | 148 | 121 | 191 |
| Seats moved because the old one fell | 68 | 17 | 175 |
| Seats moved by choice | 71 | 20 | 188 |
| Reign, years | 14.6 | 14.3 | 15.3 |
| Rulers murdered | 15% | 14% | 16% |
| Wars | 1,186 | 448 | 2,788 |
| Wars with allies | 51% | 30% | 60% |
| Wars with soldiers for hire | 12% | 0% | 32% |
| Risings put down | 232 | 46 | 926 |
| Peoples with a tongue of their own, ever | 41 | 18 | 98 |
| Famines | 46 | 12 | 129 |
| Cities sacked | 130 | 27 | 440 |
| Plagues | 13 | 2 | 37 |
| Raids that killed over 150 | 40 | 0 | 733 |
| Eruptions | 28 | 0 | 166 |
| Forts | 300 | 32 | 1,720 |
| Castles of stone | 22 | 0 | 71 |
| Castles with a second ring of walls | 8 | 0 | 29 |
| Great castles | 4 | 0 | 14 |
| Temples | 108 | 45 | 259 |
| Temples made greater once | 17 | 6 | 55 |
| Temples made greater twice | 8 | 1 | 34 |
| Temples made greater three times | 4 | 0 | 18 |
| Valleys dammed, by lava | 2 | 0 | 10 |
| Valleys dammed, by landslides | 116 | 98 | 136 |
| Markets ever | 35 | 5 | 182 |
| Markets in the last year | 18 | 3 | 106 |
| Of them ports | 14 | 1 | 38 |
| The largest capital and its country, people | 47,306 | 15,314 | 83,377 |
| People in the last year, millions | 6.9 | 1.7 | 25.0 |
| Trees left | 65% | 36% | 82% |

- Why regions left: Throne 24%, Distance 23%, Misrule 22%, Hunger 20%, Faith 10%
- Why wars began: Land 36%, Unity 16%, Glory 10%, Throne 9%, Revenge 9%, Timber 8%, Faith 6%, Trade 3%, Hunger 1%, Metal 1%, Freedom 1%
- What the last year's markets live on: Iron 28%, Copper 15%, Salt 14%, Silver 11%, Grain 8%, Wine 7%, Amber 4%, Gems 4%, Furs 4%, Spices 4%

## 3. The list
Blake's list had about 14 things. **In** means simulated and shown today, on the whole map. The rest name the phase of PLAN-time they belong to.

**People**
1. How many live in every cell, every decade. **In**
2. How many live in a realm and in the world. **In**
3. Growth, hunger and decline by what the land feeds. **In**
4. People moving on when their land is full. **In**
5. Boats that reach other coasts, further with better craft. **In**
6. What share farms, herds, cuts wood, builds, trades, fights, prays. **In**
7. People you can see walking the roads and working by their houses and fields, most of them home by night. **In**, close up
8. Carts and pack animals on the roads. **In**, close up and on the whole map
9. Children, elders, how long people live. **In**
10. Refugees who flee a lost battle to their own side. **In**
11. Capitals that draw people in from the villages, and shrink when the realm does. **In**
12. Languages that drift apart as peoples do, with names of their own. **In**

**Trees and wood**

13. How many trees stand in every cell. **In**
14. Trees felled for fields, fire, houses and smelting. **In**
15. Woods that grow back when people are gone. **In**
16. Wood shortage: carting it in, fewer mouths fed, wars for timber. **In**
17. Trees felled one by one, leaving a stump. **In**, close up
18. Stumps that rot within 40 years, saplings that grow up where people left. **In**, close up
19. Woodcutters, log piles, charcoal burners' smoke. **In**, close up
20. Coppiced woods near villages, tall timber kept for ships and halls. **In**, close up
21. Woods kept by a lord or a faith, which no one may fell. **In**, in the history
22. Forest fires in dry summers. **In**
23. Bare slopes that wash away, and silt that fills the river mouth. **In**

**Food**

24. Farmland by soil, slope, warmth, rain and rivers. **In**
25. Good and bad harvests over decades. **In**
26. Herds that fit the land: reindeer, goats, horses, pigs, camels. **In**
27. Wild animals you can see, gone where people settle. **In**, close up
28. Flocks and herds on the pastures. **In**, close up
29. Crops by climate: wheat, barley, oats, rye, millet, rice. **In**, close up each with its colour and height
30. Vines, olives, orchards. **In**, close up
31. Ploughs, then heavy ploughs, watermills and windmills. **In**, the mills close up
32. Fishing boats and drying racks. **In**, close up, with sails from the third age
33. Granaries that carry a realm over bad years. **In**
34. Rivers that water dry land, and salt that ruins it. **In**
35. Tired soil, fallow years, manure. **In**

**Metal, stone and salt**

36. Deposits of copper, iron, silver and gold, by terrain. **In**
37. Mines that open, yield and are worked out. **In**
38. Craft held back without metal. **In**
39. Buying metal from whoever digs it, dearer the further it comes. **In**
40. Wars for another's mines. **In**
41. Mines you can see: shafts, sheds and heaps of spoil, once people there know the metal. **In**, close up
42. Smelters and forges, and the woods they eat. **In**
43. Quarries where towns build with stone, deeper as the town grows. **In**, close up, with clay pits and kilns for brick
44. Salt from brine springs and warm coasts, carried inland. **In**, close up with pans on the shore and boiling houses at the springs
45. Coal, once wood is dear. **In**, with black heaps close up
46. Gems, amber, and what they are traded for. **In**

**Homes and crafts**

47. Six ages, thought of where many live together, learnt from neighbours. **In**
48. Craft that is lost when a realm falls. **In**
49. Homes of each age: tents of hides, huts, longhouses, halls, houses, castles. **In**, with caves in the hills for the first people
50. A house that takes its trees from the wood beside it. **In**, close up: bare frames, and stumps in the wood
51. Towns that grow outwards, and shrink. **In**, close up
52. Great works a realm is known for: walls, temples, roads, canals, harbours, libraries. **In**; a harbour on the sea has a light for its ships
53. Clothes, pots and patterns of each people. **In**, on the card and close up
54. Writing, and what is only known once someone writes it down. **In**, in the chronicle
55. Discoveries with a year and a place, from the plough to the blast furnace. **In**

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
65. Heirs, houses, disputed thrones, marriages that join realms. **In**
66. Laws and taxes: how much a ruler takes, and what it costs them. **In**
67. Chiefs, kings, city republics, temple states. **In**
68. Realms that pay tribute to another. **In**
69. Capitals that move, because the old one fell, or because a ruler wants it. **In**
70. Banners and coats of arms. **In**

**War**

71. Who began it, who led them, and why. **In**
72. Land, timber, metal, trade, faith, glory, revenge. **In**
73. Land won and lost, and how many died. **In**
74. Mountains that protect. **In**
75. Alliances, and neighbours who gang up on the strongest. **In**
76. Armies you can see marching: riders, those on foot, carts, under their realm's banner. **In**, close up; arrows and banners on the map
77. Capitals stormed and burnt. **In**, with the ruins close up
78. Walls round a capital, and forts where trouble keeps coming. **In**; forts stand on high ground you can visit (D-075)
79. Truces and tribute. **In**
80. Pirates and raiders from beyond the border. **In**
81. Battlefields that keep their name. **In**

**Faith and memory**

82. Faiths that revere what is great where they begin: a volcano, a river, the sea. **In**
83. Faiths that spread, sooner with a ruler's help. **In**
84. Faiths that split far from home. **In**
85. Faith as a reason for war and for leaving. **In**
86. Shrines, temples, places of pilgrimage. **In**, with pilgrims on the roads near by and shrines beside them
87. Feasts by season. **In**, close up
88. Burial mounds. **In**, with stones round the foot
89. Legends that grow out of real events. **In**
90. Chronicles that tell it from their own side. **In**

**Trade**

91. Roads that follow trade. **In** on the whole map; close up the great ones join the towns, which stand where the markets were, and lanes the villages
92. Markets and ports that open where trade passes, and close when it goes elsewhere. **In**
93. Coins, once there is silver. **In**
94. Goods that travel, and towns that live on them. **In**
95. Ideas, faiths and plagues that travel with them. **In**

**Fate and the land**

96. Plagues that run through crowded land. **In**
97. Eruptions that kill near a volcano. **In**, with lava, ash and burnt villages close up
98. Lava that cools and greens over. **In**
99. Valleys dammed into lakes, by landslides and by lava. **In**
100. Floods that kill, and leave good silt. **In**
101. Droughts that last a lifetime. **In** through harvests
102. Colder and warmer centuries. **In**
103. Earthquakes. **In**
104. Harbours that silt up. **In**, in the history; a small river's coast stays as it is drawn

**Watching it**

105. A slider over all 10,000 years, and a play button. **In**
106. Tap a place: who rules, since when, at war with whom and why. **In**
107. One line on what matters most right now. **In**
108. A list of events that takes you to the place and the year. **In**
109. The chronicle of one realm through all its years. **In**
110. Family trees. **In**, of ruling houses

**Added 2026-12-29**

111. Herders on the grass who never plough, and ride to war. **In**
112. Steppe peoples who conquer the farmers next door. **In**
113. Famines that empty a realm. **In**
114. How each ruler died: in bed, in battle, by murder. **In**
115. Children on the throne, and others who rule for them. **In**
116. Wars for a disputed crown. **In**
117. Regions of another tongue that never quite belong. **In**
118. Plagues that take ship. **In**
119. Slaves, serfs and free farmers. **In**
120. Mercenaries, and what they do when no one pays. **In**
121. Villages burnt where land is won in war, and rebuilt in a generation. **In**, close up
122. Places people left: walls without roofs, and woods growing through them. **In**, close up
123. Great eruptions that dim the sun and spoil harvests everywhere. **In**
124. Dams of rubble that burst and drown those down the valley. **In**
125. Old lakes that silt up into meadows. **In**
126. Ruins that tell what they were: a castle, a temple, a palisade. **In**, close up
127. Stone taken from ruins for new houses, which show it. **In**
128. Drowned villages, and people who tell of their bells. **In**
129. Sea lanes that keep to the coast until someone has a compass. **In**
130. Blades of volcano glass that go from hand to hand before there is any metal. **In**
131. Grain ships that carry a country over a bad year. **In**
132. Timber sent to lands that felled their own. **In**
133. Merchants who throw out their lord. **In**
134. Raiders who know which harbour is rich. **In**
135. A yearly fair that fills a town for a week. **In**, all autumn long
136. Towns that league together to keep their ships safe. **In**
137. Brooks that run where the ground lets them, with fords, footbridges and mills. **In**, close up
138. Battles you can watch, and mounds over the dead. **In**, close up
139. Sieges, with a camp, stone throwers and defenders on the walls. **In**, close up
140. New sicknesses, once in many centuries, that come back weaker for two hundred years. **In**

## 4. Sources
- Sickness: [the second plague pandemic](https://en.wikipedia.org/wiki/Second_plague_pandemic); [the first](https://en.wikipedia.org/wiki/First_plague_pandemic), whose death toll [is disputed](https://pmc.ncbi.nlm.nih.gov/articles/PMC6926030).
- Rulers: [Eisner, "Killing kings"](https://www.cam.ac.uk/research/news/killing-kings), 1,513 monarchs in 45 European monarchies, AD 600 to 1800; [reigns](https://sites.exeter.ac.uk/exhistoria/wp-content/uploads/sites/123/2025/04/Morris_1-19.pdf).
- Families: [children's deaths in the past](https://hraf.yale.edu/documents/1064) (Volk and Atkinson); [how long foragers live](https://gurven.anth.ucsb.edu/sites/secure.lsit.ucsb.edu.anth.d7_gurven/files/sitefiles/papers/GurvenKaplan2007pdr.pdf) (Gurven and Kaplan);
  [marriages of British dukes](https://scilit.com/publications/43b177bd548ce9245382b2bef4fd5a3e), one in six childless; [when the eldest child came first](https://www.cambridge.org/core/journals/american-political-science-review/article/delivering-stabilityprimogeniture-and-autocratic-survival-in-european-monarchies-10001800/2399079C174599A840E5230E8827609C).
- What great works cost: [Harlech](https://www.worldhistory.org/Harlech_Castle/), [Caernarfon](https://en.wikipedia.org/wiki/Caernarfon_Castle), [Salisbury Cathedral](https://en.wikipedia.org/wiki/Salisbury_Cathedral).
- Arms: [the history of heraldry](https://en.wikipedia.org/wiki/History_of_heraldry), [coats of arms](https://en.wikipedia.org/wiki/Coat_of_arms).
- First farmers' boom and bust: [Shennan and others](https://pmc.ncbi.nlm.nih.gov/articles/PMC3806351), with [the press figure](https://sciencenews.org/?p=14838) for its size.
- Salt: [a review](https://core.ac.uk/download/18456728.pdf) of Jacobsen and Adams's figures, which others dispute. Soil without dung: [Broadbalk](https://repository.rothamsted.ac.uk/id/eprint/24705).
- Cold: [Kelly and Ó Gráda](https://cepr.org/publications/dp7816), wheat in England. Kinship and war: [a study of Europe's royal houses](https://www.aeaweb.org/doi/10.1257/app.20180521).
- Volcanic soils: [an encyclopedia chapter](https://edepot.wur.nl/484591); the 10% goes back to one estimate. The cold after 536: [tree rings from the Alps and the Altai](https://www.nature.com/articles/ngeo2652).
- Raids and weather: [a study of China](https://blog.oup.com/2014/12/climate-shocks-dynastic-cycles/); [another](https://cp.copernicus.org/articles/12/137/2016/cp-12-137-2016.pdf) finds more war in warm times.
- Trade: [what the Romans paid to carry goods](https://www.ancientportsantiques.com/wp-content/uploads/Documents/ETUDESarchivees/MedNavigationRoutes/ORBISprices-Scheidel2013.pdf) by sea, river and road;
  [a wreck](https://source.washu.edu/?p=616612) with ten tonnes of copper and one of tin, a third of that from Central Asia; [the Black Death](https://www.lse.ac.uk/asset-library/information/wp212.pdf), which went faster by sea than by river or
  road; and [some 600 towns](https://archives.history.ac.uk/cmh/gaz/fullintro.html) in England around 1300.
- Mills: [the Domesday count](https://windmillworld.com/watermills/domesday.htm), [Langdon's 10,000](https://scholarworks.iu.edu/journals/index.php/tmr/article/view/15972) for 1300.
- Horse peoples: [The Mongol military](https://www.cambridge.org/core/books/abs/mongols/mongol-military/489D4E337DB4CE09D8831DF401D78A6D).
- Work: [wood for copper](https://ioc.tfbor.bg.ac.rs/public/2025/Dr_Miljana_Radivojevic_abstract.pdf); [charcoal heaps](https://www.fao.org/4/X5328E/x5328e07.htm); [bloomeries](https://eprints.whiterose.ac.uk/167178/1/Marks%20et%20al.%202020%20Experimental%20insights%20into%20the%20development%20of%20iron%20bloomery%20furnaces.pdf);
  [olives](https://penelope.uchicago.edu/Thayer/E/Roman/Texts/secondary/SMIGRA*/Olea.html); [stockfish](https://en.wikipedia.org/wiki/Stockfish); [clay pits by a tile kiln](https://her.northamptonshire.gov.uk/Monument/MNN26272);
  [the feasts of the year](https://nottingham.ac.uk/manuscriptsandspecialcollections/learning/medievalwomen/theme12/holydays.aspx). No source found for how often coppice was cut.

- Memory: [how many walked to Santiago](https://www.caminodesantiago.me/community/threads/how-many-pilgrims-walked-camino-de-santiago-in-the-middle-ages-medieval-times-was-it-really-500-000-per-year.82223/) (a forum that quotes historians);
  [English fairs](https://archives.history.ac.uk/cmh/gaz/fullintro.html) and [Stourbridge's](https://en.wikipedia.com/wiki/Stourbridge_fair); [Roman stone in early churches](https://etheses.durham.ac.uk/id/eprint/4665/);
  [the Klamath and the eruption](https://www.cambridge.org/core/product/7B2A8E5A00FE8ECF25F4ECA0155034C9), and [doubts](https://www.scientificamerican.com/blog/history-of-geology/the-mythical-fire-mountains-of-the-cascades/);
  [tales of sunken bells](https://sites.pitt.edu/~dash/type7070.html).

- Goods: [firewood and coal for London](https://econpapers.repec.org/RePEc:bla:ehsrev:v:49:y:1996:i:3:p:447-472), [sea coal](https://www.medievalists.net/2019/10/how-coal-played-a-part-in-medieval-air-pollution) and
  [its heat next to wood's](https://www.campop.geog.cam.ac.uk/blog/2025/05/01/the-rise-of-coal/); [the amber road](https://en.wikipedia.org/wiki/Amber_Road) and [what it may have bought](https://www.getty.edu/publications/ambers/intro/11/);
  [dyes](https://acoup.blog/2021/04/02/collections-clothing-how-did-they-make-it-part-iva-dyed-in-the-wool/); [timber from near by](https://bishopshouse.org.uk/building-bishops-house). No source found for what a pit yielded, or how many went undyed.

- Woods kept: [Domesday's woods](https://conservationhandbooks.com/?p=2161) and [Rackham on how they were run](https://macmillan.yale.edu/sites/default/files/files/colloqpapers/07rackham.pdf).
- Seats and dams: [Honorius at Ravenna](https://riviste.unimi.it/index.php/SSMD/article/view/15761), [the marshes around it](https://en.wikipedia.org/wiki/Ravenna); [lava dams in the Grand Canyon](https://gcrg.org/s/Lava-Dams.pdf).

Read as search summaries, not in full.

- Firewood: [Warde's survey](https://www.repository.cam.ac.uk/handle/1810/292463) (Sweden in the 19th century, about 3 m³ solid a head a year).
- Houses: [72 small oaks for a six-room house](https://www.inman.com/2008/10/10/it-takes-a-forest-build-a-house/), over 300 for a larger one.
- Forests: [FAO's 2025 assessment](https://openknowledge.fao.org/server/api/core/bitstreams/2dee6e93-1988-4659-aa89-30dd20b43b15/content/FRA-2025/growing-stock-biomass-carbon.html) for what stands; [an older FAO survey](https://www.fao.org/4/30164E/30164e04.htm) for growth.
- Iron: replica furnaces took [30 to 70 kg of charcoal for 1 to 10 kg of iron](https://warehamforgeblog.blogspot.com/2009/01/charcoal-to-bar-in-colonial-furnaces.html).
- Foragers: [Marlowe](https://pmc.ncbi.nlm.nih.gov/articles/PMC2999363/table/T1), a median of 0.12 and a mean of 0.30 people to a km².
- Fields: about 10.7 million acres ploughed for some 6 million people in England around 1300; pasture is added on top.
- Cleared land falls per head as craft improves: [Kaplan and others](https://infoscience.epfl.ch/handle/20.500.14299/38057). Realms from warring cells: [Turchin and others](https://pmc.ncbi.nlm.nih.gov/articles/PMC3799307).
- Battles: [a review of a book on Greek battles](https://bmcr.brynmawr.edu/?p=38855) for the dead on both sides. Stone throwers: [HistoryNet](https://historynet.com/weaponry-the-trebuchet/), four shots a minute in a test in Toronto. We read only summaries of both.
- Soil and silt: [Montgomery](https://pmc.ncbi.nlm.nih.gov/articles/PMC1948917) on ploughed fields. [Man made deltas](https://www.nature.com/articles/srep01926): Europe's southern ones grew fastest when Romans, and later others, cleared the
  land. [Brückner](https://ancientportsantiques.com/wp-content/uploads/Documents/PLACES/Turkey/Miletos&Ephesos-Brueckner2017.pdf) on Ephesus and Miletus. We read only summaries of all three.
- Money: [the size of the Roman economy](https://cambridge.org/core/services/aop-cambridge-core/content/view/ADBB8C20D8DFDB7F5A8B209718AF7942/S0075435800000071a.pdf/size_of_the_economy_and_the_distribution_of_income_in_the_roman_empire.pdf),
  [free companies](https://en.wikipedia.org/wiki/Free_company), [the Lombard League](https://en.wikipedia.org/wiki/Lombard_League). We read only summaries.
- Serfs: [England in 1300](https://cambridge.org/core/books/decline-of-serfdom-in-late-medieval-england/decline-of-serfdom-and-its-historical-significance/FB4D148DF9E699F853C7132BD145EA95) and
  [Domar's idea](https://cepr.org/voxeu/columns/labour-scarcity-and-labour-coercion-serfdom-bohemia), with what others say against it. We read only summaries.
