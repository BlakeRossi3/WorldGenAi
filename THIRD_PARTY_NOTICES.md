# Third-party notices

## Algorithms (our own implementations, credited)
- **PCG32** random number generator — Melissa E. O'Neill, https://www.pcg-random.org. Our C# implementation in
  `engine/src/Chronicler.Core/Random/Pcg32.cs` reproduces the output of the reference `pcg32_random_r`
  (pcg-c-basic, Apache-2.0 / MIT). No code was copied.
- **FNV-1a** hash — Glenn Fowler, Landon Curt Noll, Kiem-Phong Vo (public domain).
- **SplitMix64 finalizer** — Sebastiano Vigna / Guy Steele et al. (public domain constants).
- **Fast Poisson Disk Sampling** — Robert Bridson, SIGGRAPH 2007.

## Engine packages
| Package | License |
|---|---|
| System.CommandLine | MIT |
| Microsoft.CodeAnalysis.BannedApiAnalyzers (build only) | MIT |
| xunit.v3, FsCheck, FsCheck.Xunit.v3 (tests only) | Apache-2.0 / BSD-3-Clause |

## Web packages
| Package | License |
|---|---|
| svelte, @sveltejs/kit, adapter-static, vite-plugin-svelte | MIT |
| pixi.js | MIT |
| pixi-viewport | MIT |
| @fontsource/cinzel (Cinzel by Natanael Gama) | SIL OFL 1.1 |
| @fontsource/eb-garamond (EB Garamond by Georg Duffner, Octavio Pardo) | SIL OFL 1.1 |
| @fontsource-variable/inter (Inter by Rasmus Andersson) | SIL OFL 1.1 |
