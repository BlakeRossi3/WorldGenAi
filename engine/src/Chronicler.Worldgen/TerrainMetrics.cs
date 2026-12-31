using Chronicler.Geometry;

namespace Chronicler.Worldgen;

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
    /// <summary>Measures terrain: water cover and landmass sizes per <see cref="Geography"/>, largest first.</summary>
    public static TerrainMetrics Measure(DualMesh mesh, Water[] cover, IReadOnlyList<int> sizes)
    {
        ArgumentNullException.ThrowIfNull(mesh);
        ArgumentNullException.ThrowIfNull(cover);
        ArgumentNullException.ThrowIfNull(sizes);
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
        return new TerrainMetrics(
            (double)land / (mesh.SolidRegionCount - mesh.BoundaryRegionCount),
            sizes.Count,
            land == 0 ? 0 : (double)sizes[0] / land,
            slivers,
            edge == 0 ? 0 : (double)edgeLand / edge,
            land == 0 ? 0 : coast / Math.Sqrt(land));
    }

    /// <summary>
    /// The terrain gates this roll fails, none if it passes (QA-002, bands in QUALITY.md): enough land, little of it cut by the map edge, no slivers, and
    /// the archetype's shape (twin kingdoms are two lands of similar size, a great continent is one,
    /// an archipelago many islands of mixed sizes, none of them nearly all the land).
    /// </summary>
    public string[] Failures(string archetype) =>
    [
        .. LandRatio < 0.15 ? ["land"] : Array.Empty<string>(),
        .. EdgeContact > 0.05 ? ["edge"] : Array.Empty<string>(),
        .. Slivers > 0 ? ["slivers"] : Array.Empty<string>(),
        .. archetype switch
        {
            "twin-kingdoms" => Landmasses < 2 || LargestShare > 0.7,
            "great-continent" => LargestShare < 0.9,
            "highland-heart" => LargestShare < 0.85,
            "inland-sea" => LargestShare < 0.5,
            "island-arc" => Landmasses < 4 || LargestShare > 0.8,
            "narrow-land" => LargestShare < 0.8,
            "great-isles" => Landmasses < 3 || LargestShare > 0.65,
            "shattered-coast" => LargestShare < 0.55 || CoastComplexity < 22,
            "archipelago" => Landmasses < 10 || LargestShare is < 0.2 or > 0.75,
            _ => false,
        } ? ["shape"] : Array.Empty<string>(),
    ];

    /// <summary>The names of every gate, as <see cref="Failures"/> reports them.</summary>
    public static readonly string[] Gates = ["land", "edge", "slivers", "shape"];
}
