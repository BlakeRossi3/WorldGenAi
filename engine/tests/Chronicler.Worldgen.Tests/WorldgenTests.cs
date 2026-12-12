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

public class PrimitiveTests
{
    private static readonly DualMesh Mesh = DualMeshBuilder.Build(
        BoundaryPoints.Generate(200, 120, 5),
        PoissonDiscSampler.Sample(new Pcg32(1, 1), 200, 120, 5));

    private static int CellNear(double x, double y) =>
        Enumerable.Range(Mesh.BoundaryRegionCount, Mesh.SolidRegionCount - Mesh.BoundaryRegionCount)
            .MinBy(r => Mesh.RegionPosition(r).DistanceSquaredTo(new Vec2(x, y)));

    [Fact]
    public void Pit_lowers_around_its_center()
    {
        float[] elevation = Enumerable.Repeat(0.5f, Mesh.RegionCount).ToArray();
        int center = CellNear(100, 60);
        Heightmap.Pit(Mesh, elevation, new Pcg32(2, 2), center, depth: 0.3f, decay: 0.8f);
        Assert.Equal(0.2f, elevation[center], 5);
        Assert.Equal(elevation.Min(), elevation[center]);
    }

    [Fact]
    public void Range_raises_a_connected_ridge_between_its_ends()
    {
        float[] elevation = new float[Mesh.RegionCount];
        int from = CellNear(30, 60), to = CellNear(170, 60);
        Heightmap.Range(Mesh, elevation, new Pcg32(3, 3), from, to, height: 0.5f, decay: 0.7f);
        Assert.Equal(0.5f, elevation[from]);
        Assert.Equal(0.5f, elevation[to]);
        // The ridge cells (exactly at full height) form one connected path from end to end.
        var ridge = new HashSet<int> { from };
        var queue = new Queue<int>([from]);
        var neighbors = new List<int>();
        while (queue.TryDequeue(out int r))
        {
            neighbors.Clear();
            Mesh.RegionsAroundRegion(r, neighbors);
            foreach (int n in neighbors.Where(n => n < Mesh.SolidRegionCount && elevation[n] == 0.5f && ridge.Add(n)))
            {
                queue.Enqueue(n);
            }
        }
        Assert.Contains(to, ridge);
    }
}

public class HydrologyTests
{
    private static readonly GeneratedWorld World = WorldGenerator.Generate(new WorldSeed(42));

    [Fact]
    public void Every_land_or_lake_cell_drains_to_the_ocean_without_cycles()
    {
        Hydrology h = World.Water;
        for (int r = 0; r < h.Cover.Length; r++)
        {
            int steps = 0;
            for (int c = r; h.Cover[c] != Water.Ocean; c = h.Downstream[c])
            {
                Assert.True(++steps < h.Cover.Length, $"cycle from {r}");
            }
        }
    }

    [Theory]
    [InlineData(1u)]
    [InlineData(7u)]
    [InlineData(42u)]
    [InlineData(1337u)]
    public void Water_always_flows_downhill(uint seed)
    {
        GeneratedWorld world = WorldGenerator.Generate(new WorldSeed(seed));
        Hydrology h = world.Water;
        for (int r = 0; r < h.Cover.Length; r++)
        {
            if (h.Cover[r] == Water.Land)
            {
                Assert.True(world.Elevation[h.Downstream[r]] < world.Elevation[r], $"seed {seed}: region {r} drains uphill");
            }
        }
    }

    [Fact]
    public void Flux_grows_downstream_and_rivers_exist()
    {
        Hydrology h = World.Water;
        for (int r = 0; r < h.Cover.Length; r++)
        {
            if (h.Cover[r] != Water.Ocean)
            {
                Assert.True(h.Flux[h.Downstream[r]] > h.Flux[r] || h.Cover[h.Downstream[r]] == Water.Ocean);
            }
        }
        Assert.True(Enumerable.Range(0, h.Cover.Length).Count(r => h.Cover[r] == Water.Land && h.Flux[r] >= Hydrology.RiverFlux) > 50);
    }

    [Fact]
    public void Inland_basin_becomes_a_lake()
    {
        DualMesh mesh = DualMeshBuilder.Build(BoundaryPoints.Generate(200, 120, 5), PoissonDiscSampler.Sample(new Pcg32(1, 1), 200, 120, 5));
        float[] elevation = new float[mesh.RegionCount];
        int center = Enumerable.Range(mesh.BoundaryRegionCount, mesh.SolidRegionCount - mesh.BoundaryRegionCount)
            .MinBy(r => mesh.RegionPosition(r).DistanceSquaredTo(new Vec2(100, 60)));
        var rng = new Pcg32(4, 4);
        Heightmap.Hill(mesh, elevation, rng, center, 0.8f, 0.97f);
        Heightmap.Pit(mesh, elevation, rng, center, 0.4f, 0.6f); // steep and narrow: a closed basin

        Hydrology h = Hydrology.Compute(mesh, elevation);
        Assert.Equal(Water.Lake, h.Cover[center]);
        Assert.True(h.Cover.Count(c => c == Water.Lake) >= 6, "lakes below the minimum size are dropped");
        Assert.Contains(Water.Land, h.Cover);
        Assert.Contains(Water.Ocean, h.Cover);
    }
}
