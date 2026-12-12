using Chronicler.Core;
using Chronicler.Geometry;

namespace Chronicler.Worldgen;

/// <summary>The in-memory result of world generation. Grows a stage at a time as milestones land.</summary>
/// <param name="Seed">The seed the world was generated from.</param>
/// <param name="Settings">The settings used.</param>
/// <param name="Points">Poisson-disc mesh sites (future Voronoi cell centres).</param>
public sealed record GeneratedWorld(WorldSeed Seed, WorldGenSettings Settings, IReadOnlyList<Vec2> Points);
