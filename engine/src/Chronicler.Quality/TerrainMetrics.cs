using Chronicler.Worldgen;

namespace Chronicler.Quality;

/// <summary>
/// Measures of a world's terrain that the quality gates judge (QA-001, docs/QUALITY.md). "Land" is everything that
/// is not ocean, lakes included, as for landmasses.
/// </summary>
/// <param name="LandRatio">Land cells over all cells.</param>
/// <param name="Landmasses">Number of separate landmasses.</param>
/// <param name="LargestShare">The largest landmass's cells over all land cells.</param>
/// <param name="Slivers">Land cells with at most one land neighbour.</param>
/// <param name="EdgeContact">Share of the cells along the map edge that are land.</param>
/// <param name="CoastComplexity">Coast edges (land cell next to ocean) over √(land cells): 2√π ≈ 3.5 for a round
/// hex island, higher the more ragged or broken the coast.</param>
public sealed record TerrainMetrics(double LandRatio, int Landmasses, double LargestShare, int Slivers, double EdgeContact, double CoastComplexity)
{
    /// <summary>Measures <paramref name="world"/>.</summary>
    public static TerrainMetrics Measure(GeneratedWorld world)
    {
        ArgumentNullException.ThrowIfNull(world);
        var mesh = world.Mesh;
        Water[] cover = world.Water.Cover;
        bool Land(int r) => r < cover.Length && !mesh.IsBoundaryRegion(r) && cover[r] != Water.Ocean;
        int land = 0, slivers = 0, edge = 0, edgeLand = 0;
        var around = new List<int>(8);
        for (int r = mesh.BoundaryRegionCount; r < mesh.SolidRegionCount; r++)
        {
            around.Clear();
            mesh.RegionsAroundRegion(r, around);
            bool atEdge = around.Exists(n => n >= cover.Length || mesh.IsBoundaryRegion(n));
            (edge, edgeLand) = (edge + (atEdge ? 1 : 0), edgeLand + (atEdge && Land(r) ? 1 : 0));
            if (Land(r))
            {
                land++;
                slivers += around.Count(Land) <= 1 ? 1 : 0;
            }
        }
        int coast = 0;
        for (int s = 0; s < mesh.SolidSideCount; s++)
        {
            int end = mesh.EndRegion(s);
            coast += Land(mesh.BeginRegion(s)) && end < cover.Length && !mesh.IsBoundaryRegion(end) && cover[end] == Water.Ocean ? 1 : 0;
        }
        IReadOnlyList<int> sizes = world.Land.LandmassSizes;
        return new TerrainMetrics(
            (double)land / world.CellCount,
            sizes.Count,
            land == 0 ? 0 : (double)sizes[0] / land,
            slivers,
            edge == 0 ? 0 : (double)edgeLand / edge,
            land == 0 ? 0 : coast / Math.Sqrt(land));
    }
}
