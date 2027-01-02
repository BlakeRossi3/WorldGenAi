using Chronicler.Core.Random;
using Chronicler.Geometry;

namespace Chronicler.Worldgen.Tests;

/// <summary>A small 200×120 mesh and helpers shared by the tests below.</summary>
internal static class Fixture
{
    public static readonly DualMesh Mesh = DualMeshBuilder.Build(
        BoundaryPoints.Generate(200, 120, 5),
        PoissonDiscSampler.Sample(new Pcg32(1, 1), 200, 120, 5));

    public static int CellNear(double x, double y) =>
        Enumerable.Range(Mesh.BoundaryRegionCount, Mesh.SolidRegionCount - Mesh.BoundaryRegionCount)
            .MinBy(r => Mesh.RegionPosition(r).DistanceSquaredTo(new Vec2(x, y)));

    /// <summary>Sizes (in cells) of the connected land areas, largest first.</summary>
    public static IReadOnlyList<int> Landmasses(DualMesh mesh, float[] elevation) =>
        Geography.Compute(mesh, elevation, [.. elevation.Take(mesh.SolidRegionCount).Select(e => e > Heightmap.SeaLevel ? Water.Land : Water.Ocean)]).LandmassSizes;
}
