# Plan: surfaces that look real

Blake, 2026-12-30: "I just want like realistic looking people, realistic looking grass, realistic looking trees, realistic looking brick and houses and wood and castles, and I don't think the lighting alone is going to fix that. … I feel like the textures are the issue." On the castle of engine 0.76.0:
"It kinda looks like shit. … Be more intelligent how you use the poly haven stuff. We are going for realism. And don't compromise performance." And: "Also why are all cities circular".

## Why it looks drawn
1. **Shapes.** A castle is cylinders and boxes with flat tops, set in circles. At the distance one looks from, half a metre a pixel, a stone is smaller than a pixel: what one sees is outline, shadow and proportion. No picture of a stone wall mends a wall without battlements.
2. **Surfaces.** Every wall, roof and blade is a formula. Formulas repeat one idea; real walls have stains under the eaves, patches, odd stones.
3. **Colour.** Formulas are given colours by eye. Scans carry measured ones.

## How, without a slower frame
- [x] **T1 One set of scans for everything** ([Poly Haven](https://polyhaven.com/license), CC0): some twenty layers in one texture array, so that a frame binds two textures however many materials it shows. Small ones: at the closest zoom a pixel is centimetres wide. A read of a scan replaces many lines of formula, so walls should get cheaper.
- [ ] **T2 Castles (done), churches (done) and town walls with real shapes**: round towers that widen at the foot, battlements, pointed roofs, arched gates, buttresses, a plan that follows its hill. They are few, so triangles are cheap; pixels are what costs.
- [x] **T3 Houses**: scanned stone, plaster, planks, thatch, slate and tile, tinted by the country's own stone as now.
- [x] **T4 Towns that aren't round**: along their roads, on one bank of their river, off the steep ground, walls with corners where the land has them.
- [x] **T5 Ground**: grass, soil, forest floor, gravel, sand, rock and snow from scans.
- [x] **T6 Trees**: crowns of scanned twigs near by, the same trees as pictures further off.
- [x] **T7 People and animals**: modelled bodies that walk, in the place of boxes.

Each step: pictures before and after from the same spots, the frame's time and the download's size measured. A step that slows the frame gets faster or goes.
