using Chronicler.Core;
using Chronicler.Geometry;

namespace Chronicler.Worldgen;

/// <summary>The in-memory result of world generation. Grows a stage at a time as milestones land.</summary>
/// <param name="Seed">The seed the world was generated from.</param>
/// <param name="Settings">The settings used.</param>
/// <param name="Mesh">Dual mesh. Regions <c>[0, Mesh.BoundaryRegionCount)</c> are the boundary ring outside the map;
/// the following <see cref="CellCount"/> regions are the map's cells.</param>
/// <param name="Archetype">Terrain archetype the world was built from.</param>
/// <param name="TerrainRolls">Metrics of each terrain roll until one passed the gates; the last is this world's (see <see cref="WorldGenerator"/>).</param>
/// <param name="Elevation">Elevation per mesh region in [0, 1] (see <see cref="Heightmap.SeaLevel"/>).</param>
/// <param name="Water">Ocean, lakes and drainage per solid mesh region.</param>
/// <param name="Land">Landmasses, coast distance and landforms per solid mesh region.</param>
/// <param name="Volcanoes">Volcanoes raised by the terrain template.</param>
/// <param name="Rivers">River courses, traced from <paramref name="Water"/>, then the arms of the deltas.</param>
/// <param name="Deltas">Where big rivers have built land out into the sea.</param>
/// <param name="Oxbows">Loops the rivers ran through until they cut them off.</param>
/// <param name="Climate">Latitude and temperature.</param>
/// <param name="Reefs">Regions holding coral reefs.</param>
/// <param name="Biomes">Biome per solid mesh region.</param>
public sealed record GeneratedWorld(WorldSeed Seed, WorldGenSettings Settings, DualMesh Mesh, string Archetype, IReadOnlyList<TerrainMetrics> TerrainRolls, float[] Elevation, Hydrology Water, Geography Land, IReadOnlyList<Volcano> Volcanoes, IReadOnlyList<River> Rivers, IReadOnlyList<Delta> Deltas, IReadOnlyList<Oxbow> Oxbows, Climate Climate, int[] Reefs, Biome[] Biomes)
{
    /// <summary>Terrain rolls it took (1 = the first passed).</summary>
    public int TerrainAttempts => TerrainRolls.Count;

    /// <summary>Number of real map cells (interior regions).</summary>
    public int CellCount => Mesh.SolidRegionCount - Mesh.BoundaryRegionCount;

    /// <summary>Mesh region id of map cell <paramref name="cell"/>.</summary>
    public int RegionOfCell(int cell) => Mesh.BoundaryRegionCount + cell;
}
