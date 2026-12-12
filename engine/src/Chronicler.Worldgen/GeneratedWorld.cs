using Chronicler.Core;
using Chronicler.Geometry;

namespace Chronicler.Worldgen;

/// <summary>The in-memory result of world generation. Grows a stage at a time as milestones land.</summary>
/// <param name="Seed">The seed the world was generated from.</param>
/// <param name="Settings">The settings used.</param>
/// <param name="Mesh">Dual mesh. Regions <c>[0, Mesh.BoundaryRegionCount)</c> are the boundary ring outside the map;
/// the following <see cref="CellCount"/> regions are the map's cells.</param>
/// <param name="Elevation">Elevation per mesh region in [0, 1] (see <see cref="Heightmap.SeaLevel"/>).</param>
public sealed record GeneratedWorld(WorldSeed Seed, WorldGenSettings Settings, DualMesh Mesh, float[] Elevation)
{
    /// <summary>Number of real map cells (interior regions).</summary>
    public int CellCount => Mesh.SolidRegionCount - Mesh.BoundaryRegionCount;

    /// <summary>Mesh region id of map cell <paramref name="cell"/>.</summary>
    public int RegionOfCell(int cell) => Mesh.BoundaryRegionCount + cell;
}
