# Style Guide (draft — finalized in M1, DOC-001)

The bar: Watabou's generators. Restrained, elegant, hand-drawn, never noisy.

## Styles
- **Atlas** (default): one natural, shaded terrain at every zoom, from the whole continent down to single trees
  (RENDER-010), with names and a frame inked over it in the atlas style.
- **Political** (M3+): the terrain + muted region tints, dashed borders, heraldic shields at capitals.
- **Night Atlas** (later): dark theme.

## Palette
Overlay (names, frame, page): `web/src/app.css` and `web/src/lib/render/palette.ts`.
| Token | Hex | Use |
|---|---|---|
| parchment | `#efe3c8` | page background, label halos |
| water name / its halo | `#e4eef0` / `#1d3a4c` | names of seas, lakes and rivers |
| ink | `#3b2f24` | text, frame |
| ink-faded | `#776448` | secondary text, frames (cell outlines on the map: `#8a7558`) |
| sea | `#c9d3c4` | the canvas around the map |
| accent | `#7a2e1f` | interactive emphasis (sealing-wax red), used sparingly |

Terrain: the `colours` table in `web/src/lib/render/ground.ts` (ground led by climate, forest, rock, snow, water).
Realism leads: no paper grain or vignette (Blake, 2026-12-25).

Water (RENDER-020) goes from its bed through a shelf tint to a deep one, darker with each doubling of depth. Seas: grey-blue
where cold, turquoise shelves where warm. Lakes take after their country: milky turquoise under the snows, peat brown in
cold wet lowlands, green in the warm, else clear blue; never one colour for all. River mouths and lagoons: silty teal, no surf.

Light (RENDER-022): a slightly warm sun in the north-west, 35° up, a blue sky on whatever sees it, and a little thrown back by the
ground, added up in linear light. Hills cast shadows to the south-east (RENDER-021), and valleys and gorges see less sky: shade is
deep and blue, never black.

Like a game's (RENDER-038 to 042): trees and houses throw real shadows, corners and the foot of walls lie in soft shade, corn and tall grass stand up in the ground's own colour, and the picture gets a gentle film curve. Heaps of cloud hang
over their shadows in a tilted view, never before what you look at. All of it a touch: no haze of bloom, no black shade, no teal and orange. Houses of one street differ in plaster, wear and roof.

Grain (RENDER-041): from 12 m a pixel inwards there is always something small to see: turf, drifts of snow long across the wind, facets of rock. Snow and turf meet rock at a ragged, sharp edge, never a blur. Water mirrors trees and houses
close by; mist lies unbroken along a river. Trees right before the eye give way.

Shine (RENDER-029): snow, bare rock and sand the waves have just left mirror the sun and our own sky, each by its roughness; grass, soil and leaves are matt
(shine turned treetops to grey dust). Light brighter than a screen can show rolls off to white. Rock's relief is a normal map, seen from a few to a few dozen pixels a block.

Fire (RENDER-030, RENDER-032): only active volcanoes. A lake of lava: dark, wrinkled rafts of all sizes that drift and tear, never an even net of cracks; melt takes its colour from its
heat, dull red to yellow, white only by the glow. Sooty walls, lit where they face the lake; sparks where the melt wells up. Two streams run down the gullies, open at the top and crusted
over at the foot, between banks of black rock; older flows lie cold. Ash where snow would lie, grey smoke drifting with the sea's wind. Glow is a touch: lava, the sun on water, never snow or haze. Names keep off the crater.

Air (RENDER-018): haze thickens with distance and over low country, a clear pale blue that takes the ground's blue light first, warmer towards the sun in the
north-west; fair-weather cloud shadows drift over views of 4 to 700 m per pixel; a blue sky from 50° of tilt.
Mist (RENDER-031) lies on valley floors and level ground where it rains enough, in drifting banks: clear in a tilted view, a breath from above, nothing close by; never on dry country or peaks.

Rule: colors are hand-tuned and stored as data. Never random.

## Typography
| Role | Font | License |
|---|---|---|
| Display (titles, map names, cartouche) | Cinzel 500/700 | OFL |
| Book (chronicles, map labels) | EB Garamond 400 + italic | OFL |
| UI (panels, controls) | Inter (variable) | OFL |
Self-hosted through Fontsource npm packages (no third-party font CDN at runtime).

## Interface (WEB-005)
- The map comes first. What lies over it is light parchment (`.paper`) with round corners and a soft shadow: search and lists above, the time below, one sheet between, round buttons at the right. An upright phone begins with the land as tall as the room between the bars.
- Something to choose is a pill (`.choices`); the chosen one is sealing-wax red. Every button takes a finger: 44 px each way, seen or not.
- Going back (the phone's gesture too) closes what is open first.
- Book type for words, Cinzel for titles and the year, Inter only for the smallest figures.
- A sheet says in its first line what it is about. Plain words, no jargon: "The whole map", not "Fit".

## Map rendering rules
- Layers bottom → top: terrain (land, rivers, water, trees), borders, icons, labels. Labels never under icons.
- Looks straight down, north up, unless the reader tilts or turns it (D-033); the compass and Fit always lead back.
- One picture at every zoom: no switch between a drawn map and a close-up. Detail grows in smoothly as you zoom.
- Relief by hillshade from the north-west, exaggerated as the view widens (1× up to 30 m per pixel, at most 6×), with
  more contrast the higher the ground.
- Altitude belts: forest up to the treeline (~1,300 m below the snowline, trees stunted towards it), alpine meadow,
  scree, then snow. Bare rock on steep faces, sooner up high; snow patchy near its line, ending raggedly on slopes over ~45°,
  blue-grey in shadow. Rock is angular blocks within blocks, drawn on the face it lies on; scree gathers in the hollows under crags; close up, wet sand and a
  faint wrack line on beaches, whose upper edge wanders in and out of the woods; white sand under warm seas, rock and kelp under cold.
- Nothing grows where waves break (WG-043): on shores too steep for sand, bare rock and boulders for the first several metres, the steeper the higher, black by the water.
- Woods follow the land (RENDER-023): dense and dark along brooks, thinner and yellower on dry spurs, opening into meadows with ragged
  edges. No round clearings, no even carpets.
- Deserts (WG-034): sand from pale gold to orange by region, its dust tinting the plains around; long dunes across the wind, smooth, no grain
  but light; red rock walls; pale washes lined with olive bushes; white salt in basins without water.
- On wide views low hills are drawn less steep than mountains, so the ranges lead.
- Mountains are clean faces that meet in ridges (WG-031), with rock walls where the stone is hard: accents, about a twentieth
  of the ground. No parallel ledges, no net of fine gullies: a pattern repeated at every size reads as worms. Shape comes from
  erosion alone (WG-035); noise only breaks up rock faces.
- People (ZOOM-005): fields in muted corn, green and earth, in blocks that turn with the land, never a camouflage of blobs; soft edges to the woods. Houses are of what the
  country offers (ZOOM-020), each region with one look and a few strangers in it: limewash and dark timber under red-brown tile or thatch; brown logs under shingle, silver with age,
  or sod; the country's own stone under slate; brick; mud with flat roofs where it is dry; sods in the bare cold north; boards on stilts under steep palm thatch in the wet south. A town's name shows only where its houses can't be told apart.
- Settlements (ZOOM-021): tall narrow houses shoulder to shoulder by the market, lower and wider with gardens towards the wall. Streets of a town are paved in warm grey, never blue; yards are earth and
  grass. A town is known by its roofs: all of one clay (orange, deep red, tan, brown) or one slate (blue-grey, silver, green-grey, plum), never a mixture, and never black in the shade (D-111). Awnings are the only bright colours in a town. No two cities of a world share an outline: long, one-sided, starred, twin or round, and only one in ten is round (D-112). In villages each house has its fenced croft with beds at the far end.
- Glaciers: grey-white, blue only in cracks and shade; dark stripes of rubble run with the flow. Never turquoise all over: that is a lake.
- Dusk: gold on what faces the sun, slate blue in the shade. Night: blue-grey, never black; amber for every lamp; warm light only where someone lives, or lava runs.
- Seasons: summer is the look above; the others follow the place's own climate, never one filter over the whole map. Autumn is gold and
  russet, not neon.
- Rivers: true width close up, never thinner than about 1.4 screen pixels.
- Labels: serif, curved along features, letter-spaced for large regions, zoom-dependent detail, collision-free. Waters slant and are pale
  over a dark halo; seas in capitals; a river's name lies beside its straightest stretch in view. Few names at a time (Blake, 2026-12-26):
  four to six on a whole map, the biggest first, with wide space between them.
- Restraint: when in doubt, remove.

## Resolved with Blake
- 2026-12-12 — **Sea color: muted sage** (`#c9d3c4`), not pale blue-grey or hatched parchment.
- 2026-12-12 — **Map frame: simple double rule** (heavy inner ink rule + thin faded outer rule), not ornamental.
- 2026-12-13 — **The far view is the same natural terrain** (PLAN-seamless-zoom decision 1): drawn mountain and forest
  symbols retire; names stay.

## Time
- Realms are a wash of one ink each (`REALMS` in `palette.ts`, picked by hand), darker along the border, over the land's own light. It fades out from 600 to 50 m a pixel.
- Camp fires glow by day too; villages no one rules are ink dots. At most 8 realms carry a name, in a dark shade of their ink.
- The bar and the card are parchment, like the title. One line of news, never a list.
