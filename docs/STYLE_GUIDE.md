# Style Guide (draft — finalized in M1, DOC-001)

The bar: Watabou's generators. Restrained, elegant, hand-drawn, never noisy.

## Styles
- **Atlas** (default): antique hand-drawn map on warm parchment.
- **Political** (M3+): Atlas base + muted region tints, dashed borders, heraldic shields at capitals.
- **Night Atlas** (later): dark theme.

## Palette — Atlas
Source of truth in code: `web/src/app.css` (CSS variables) and `web/src/lib/render/palette.ts`.
| Token | Hex | Use |
|---|---|---|
| parchment | `#efe3c8` | land, page background |
| ink | `#3b2f24` | coastlines, text, icons |
| ink-faded | `#8a7558` | secondary text, ripples, frames |
| sea | `#c9d3c4` | ocean and lakes |
| river | `#6d8584` | rivers (a darker sage so they read as water, not roads) |
| accent | `#7a2e1f` | interactive emphasis (sealing-wax red), used sparingly |

Rule: colors are hand-tuned and stored as data. Never random.

## Typography
| Role | Font | License |
|---|---|---|
| Display (titles, map names, cartouche) | Cinzel 500/700 | OFL |
| Book (chronicles, map labels) | EB Garamond 400 + italic | OFL |
| UI (panels, controls) | Inter (variable) | OFL |
Self-hosted through Fontsource npm packages (no third-party font CDN at runtime).

## Map rendering rules
- Layers bottom → top: terrain (baked), borders, icons, labels. Labels never under icons.
- Hide polygon structure with noisy edges. Coastlines: ink line + 2–3 fading offset ripples in the water.
- Mountains and forests are drawn icons, not shaded relief; forests placed by Poisson sampling.
- Rivers: tapered ink lines widening downstream.
- Labels: serif, curved along features, letter-spaced for large regions, zoom-dependent detail, collision-free.
- Restraint: when in doubt, remove.

## Resolved with Blake
- 2026-12-12 — **Sea color: muted sage** (`#c9d3c4`), not pale blue-grey or hatched parchment.
- 2026-12-12 — **Map frame: simple double rule** (heavy inner ink rule + thin faded outer rule), not ornamental.
