using Chronicler.Core;
using Chronicler.Core.Random;
using Chronicler.Geometry;

namespace Chronicler.Worldgen.Tests;

public class HeightmapTests
{
    private static readonly DualMesh Mesh = DualMeshBuilder.Build(
        BoundaryPoints.Generate(200, 120, 5),
        PoissonDiscSampler.Sample(new Pcg32(1, 1), 200, 120, 5));

    private static int CenterCell()
    {
        var center = new Vec2(100, 60);
        return Enumerable.Range(Mesh.BoundaryRegionCount, Mesh.SolidRegionCount - Mesh.BoundaryRegionCount)
            .MinBy(r => Mesh.RegionPosition(r).DistanceSquaredTo(center));
    }

    [Fact]
    public void Hill_peaks_at_start_and_falls_off_with_distance()
    {
        float[] elevation = new float[Mesh.RegionCount];
        int start = CenterCell();
        Heightmap.Hill(Mesh, elevation, new Pcg32(5, 5), start, height: 0.8f, decay: 0.9f);

        Assert.Equal(0.8f, elevation[start]);
        Assert.Equal(elevation.Max(), elevation[start]);
        Vec2 c = Mesh.RegionPosition(start);
        double Mean(double from, double to) => Enumerable.Range(0, Mesh.SolidRegionCount)
            .Where(r => Mesh.RegionPosition(r).DistanceSquaredTo(c) is var d && d >= from * from && d < to * to)
            .Average(r => elevation[r]);
        Assert.True(Mean(0, 15) > Mean(15, 30) && Mean(15, 30) > Mean(30, 45));
    }

    [Fact]
    public void Hill_leaves_boundary_untouched_and_clamps_to_one()
    {
        float[] elevation = new float[Mesh.RegionCount];
        for (int i = 0; i < 3; i++)
        {
            Heightmap.Hill(Mesh, elevation, new Pcg32(9, 9), CenterCell(), height: 0.7f, decay: 0.98f);
        }
        Assert.All(elevation, e => Assert.InRange(e, 0f, 1f));
        Assert.All(Enumerable.Range(0, Mesh.BoundaryRegionCount), r => Assert.Equal(0f, elevation[r]));
    }

    [Fact]
    public void Generated_worlds_have_land_and_sea_and_are_deterministic()
    {
        GeneratedWorld a = WorldGenerator.Generate(new WorldSeed(42));
        GeneratedWorld b = WorldGenerator.Generate(new WorldSeed(42));
        Assert.Equal(a.Elevation, b.Elevation);
        double land = a.Elevation.Count(e => e > Heightmap.SeaLevel) / (double)a.CellCount;
        Assert.InRange(land, 0.15, 0.7);
    }
}
