# Third-party notices

## Algorithms (our own implementations, credited)
- **PCG32** random number generator — Melissa E. O'Neill, https://www.pcg-random.org. Our C# implementation in
  `engine/src/Chronicler.Core/Random/Pcg32.cs` reproduces the output of the reference `pcg32_random_r`
  (pcg-c-basic, Apache-2.0 / MIT). No code was copied.
- **FNV-1a** hash — Glenn Fowler, Landon Curt Noll, Kiem-Phong Vo (public domain).
- **SplitMix64 finalizer** — Sebastiano Vigna / Guy Steele et al. (public domain constants).
- **Fast Poisson Disk Sampling** — Robert Bridson, SIGGRAPH 2007.
- **Priority-Flood** depression filling — Richard Barnes, Clarence Lehman, David Mulla, *Computers & Geosciences* 2014.
- **Dual mesh layout and ghost structure** — Amit Patel, Red Blob Games (https://github.com/redblobgames/dual-mesh,
  Apache-2.0). `DualMeshBuilder.AddGhostStructure` follows the same approach, rewritten in C#.

## Engine packages
| Package | License |
|---|---|
| System.CommandLine | MIT |
| Delaunator (delaunator-sharp, by Patryk Grech; port of Mapbox Delaunator) | MIT |
| Anthropic (C# SDK for Claude; API server only) | Apache-2.0 |
| Microsoft.CodeAnalysis.BannedApiAnalyzers (build only) | MIT |
| xunit.v3, FsCheck, FsCheck.Xunit.v3 (tests only) | Apache-2.0 / BSD-3-Clause |

## Web packages
| Package | License |
|---|---|
| svelte, @sveltejs/kit, adapter-static, vite-plugin-svelte | MIT |
| three (three.js) | MIT |
| @fontsource/cinzel (Cinzel by Natanael Gama) | SIL OFL 1.1 |
| @fontsource/eb-garamond (EB Garamond by Georg Duffner, Octavio Pardo) | SIL OFL 1.1 |
| @fontsource-variable/inter (Inter by Rasmus Andersson) | SIL OFL 1.1 |

## Photo scans
`web/src/lib/render/scans/colour.webp` and `relief.webp` are made from texture scans by [Poly Haven](https://polyhaven.com) ([CC0](https://polyhaven.com/license)); `tools/scans/pack.py` names each.
`boughs.webp` shows boughs of its scanned trees and `grass.webp` its scanned grasses (also CC0); `tools/scans/boughs.cjs` names each. `crowns.json` holds where the boughs of its trees stand (`tools/scans/crowns.py`).

## People
`web/src/lib/render/people/bodies.bin` and `faces.webp` are made from the base body, body shapes and skin photos of [MakeHuman](http://www.makehumancommunity.org) (released CC0 by Data Collection AB, Joel Palmius and Jonas Hauquier), as packed in the npm package `ara3d-data` 1.4.0 (CC0); `tools/people/pack.py` says how.
