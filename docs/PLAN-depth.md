# Plan: depth

What Blake asked for on 2026-12-30, in his words, and how each part gets done. One at a time, from the top. Where he suspects something, it is measured first and built after.
Status: `[ ]` open · `[~]` begun · `[x]` done · `[-]` tried and dropped, with the reason.

## What he said
1. "I want vertical improvements. Not new things but improving what's already there. … It should feel realistic and new each generation. It should look genuinely breath taking like a triple a game. There should be no lag whatsoever." Then: "Do all except 1. Continue testing speed the way you have been."
2. "Also, is 10,000 years too many? I feel as though it drowns out the story."
3. "Draw inspiration from game of thrones, lord of the rings, medieval Europe. Without the magic but tales of magic." (Themes and mood only; no names, terms or text from them.)
4. "It looks like some cities sit on top of farming land. That doesn't make sense. It would no longer be farmland or they wouldn't farm where they live."
5. "Analyze the stories to see if they make grammatical and logical sense. Some things just don't make sense or maybe they are lacking context."
6. "It also doesn't really look like cities and forests grow and change over time but that could be because of my limited view from screen shots. Add more templates, bigger grander castles, mega structures for religious communities that have the resources and exist long enough. Maybe rivers should change shape over time. Nothing should
   drastically change in a year though. All change should be gradual. Cities with smaller villages surrounding it. I'm not saying everything should have this, but there just needs to be variety and change over time. Again, I could be wrong … ensure I'm correct with this analysis before changing things and remember to stay on the 5 tasks from before."
7. "Also if I go to a specific year, I should be able to watch a war or mining or building or trees being cut down in real time. I don't know if that is the way it works now, but nothing should ever be still."
8. "Start considering how someone might be able to plug a claude api key into the app to make stories and generation better without making it necessary."
9. "I just want like realistic looking people, realistic looking grass, realistic looking trees, realistic looking brick and houses and wood and castles, and I don't think the lighting alone is going to fix that. … I feel like the textures are the issue. … think about how it's done now, think about how you can do it better, and try and get what I'm looking for." This one goes first: [PLAN-textures](PLAN-textures.md).
10. "Add it all to a doc and do things one at a time. Don't forget anything I said … ensure it all gets done with research and detail and high levels of effort."

## The list
### First: what is half done
- [x] **D1 Years that don't drown the story** (2). The calendar counts from the first realm; the wild years before it are a short prologue on the slider.
- [x] **D2 Rulers who are people**. What they want, whom they hate and why, oaths passed on, friends betrayed, murders with a murderer.
- [x] **D3 Each world's best stories, told as a film** (3, 5). Every sentence says who, where, why and how it ended; nothing is claimed that the simulation doesn't hold, except the tale at the end, which begins with "They say". The same reading for the list of events and the place cards.
- [x] **D4 No town on ploughed land** (4). *Done when*: no field lies under a house, in the last year and in years when towns shrink; a left suburb is waste ground with a few ruins.

### Then: is he right? Measure before building
- [x] **D5 Audit: change over time** (6). The same town, village and forest at ten or more years, from three heights, with numbers: houses, built area, forest share. How much changes from one year to the next, and what jumps.
- [x] **D6 Audit: what stands still** (7). For war, mines, building, felling, farms, ports: two frames a few seconds apart in the same year. What moves, what doesn't.

### Then: what the audits show, and what he asked for
- [x] **D7 Growth you can see** (6). Towns that begin as a hamlet and grow outwards, in places upwards too; forests cleared from the towns outwards, and coming back.
- [x] **D8 Nothing jumps** (6). Everything that changes with the years eases in and out: houses, fields, walls, borders, lakes, lava, great works (the last two, lakes and borders, with TIME-068).
- [x] **D9 Cities with their villages** (6). Villages thicker round a city and along its roads, hamlets and lone farms further out; not everywhere.
- [x] **D10 Rivers that move** (6). Bends that are cut off over decades and leave oxbow lakes, which silt up over centuries (HYD-015, D-115). What does not move is the course between two cuts: bends don't creep.
- [x] **D11 Castles** (6). From a mound with a palisade to a great castle with rings of walls, by how rich and how old a realm is.
- [x] **D12 Great houses of faith** (6). Holy places that had centuries and the means get something huge, built over generations: you can see it half done.
- [x] **D13 Everything at work** (7). In any year: battles fought, stone and ore dug and carted off, houses and great works going up, trees felled one by one.
- [x] **D14 More kinds of world** (6, and the fourth of the six). More templates, and climate and plates that make each feel different. *Done 2026-12-31 (WG-044, D-117): nine kinds in place of three, each mirrored or turned; a dry belt around 26° north, and seas that give more rain or less. Plates were left as they are: they already shape every world.*
- [x] **D15 Light** (the second of the six). Shadows that move with the sun, haze at dawn (RENDER-055, D-116). Light thrown back by walls was built twice and dropped: nobody could see it beside the warm light houses already get from the ground.
- [x] **D16 Close-ups** (the third of the six). Trees, houses and people that hold up from near by; no change you notice as you zoom. *Done 2026-12-31 (RENDER-056): people, gardens, tufts of grass, roads, and no pattern in the woods. Trees and walls had their turn with RENDER-050 to 053.*

### And beside it
- [x] **D17 Claude, if you have a key** (8). *Done 2026-12-31 as far as it goes without a key (AI-001): stories are retold, and what a retelling makes up is refused, as far as code can see. Reading real answers (AI-002) needs a key; the public site needs AI-003.* The design is in [PLAN-claude](PLAN-claude.md). Research and a design first: what it would add to the stories and the world, what it may never touch (the simulation, the seed), what it costs, and where the key lives (on the server only, as CLAUDE.md says). Without a key nothing is missing.
- **Speed** (1): frame times before and after each step that touches the picture, as before. Nothing ships that makes a frame notably slower without a reason written down.

## Findings
**D5, change over time (2026-12-30).** Half right. Worlds 7, 21 and 42, two towns with their woods, 3 to 5 years each, at 5, 30 and 150 m a pixel:
- From 5 m the change is plain: Saska (world 7) grows from nothing to a city, fields spread, the wood beside it shrinks to half.
- From 30 and 150 m, where one mostly looks, 4,000 years leave the country the same. A city of tens of thousands is a brown spot in the colour of a ploughed field.
- Causes, in numbers: outside the fields, the woods of the middle cell changed by 3% in all that time; tiles drew fields on 15% of the busiest country, where England in 1086 had [35% under the plough, 25% pasture and 15% wood](https://mail.domesdaybook.co.uk/life.html); 12 villages to a cell, where its 13,418 places make 23; and people cleared 1.5 to 3 hectares a head, where England's figures give 4 to 6.
- Per 10 years nothing in a cell changes by more than a few hundredths of its range, but what stands alone still comes at once: great works, dammed lakes, town walls.
- Is the land big enough to compare with England? The map is 2,000 by 1,250 km, and 560,000 to 970,000 km² of it are lived on: four to seven Englands. All comparisons are by the square kilometre.

**D6, what stands still (2026-12-30, read from the code; frames still to be compared).** Moving already: people and carts on roads, herds, boats, sails and mill wheels, smoke, fire, battles, stone throwers, armies on the march, water, trees in the wind. Standing still: houses being built (no one works there, and they never get further),
great works (there from one year to the next, whole), trees (a woodcutter swings his axe for ever and nothing falls), mines and quarries (smoke, but no one digs or carts).

**D7 and D9, after (2026-12-30, engine 0.75.0).** Trees left in the last year, middle of 6 worlds: 58%, was 82%; people and wars about as before. Fields on 21 to 32% of the busiest country of world 21, were 8 to 16%, and 16 to 19 villages to a cell, were 9 to 13. Hamlets stand up to 20 km out from a great city.
What is still weak: from the air a city is one smooth oval of the same roofs, with neither castle nor church to be seen (D11, D12).

**D11 and D12, after (2026-12-30, engine 0.76.0).** Six worlds: a temple that grew once in 20 a world (6 to 41), three times in 4 (0 to 9); castles with a second ring in 8, great castles in 6 (0 to 10). They rise course by course between scaffolds, over 40 to 120 years at the least a stage. Of D8 this does great works and
town walls, which are built stretch after stretch; dammed lakes and borders followed in TIME-068. Masons are seen at work on both since D13.
