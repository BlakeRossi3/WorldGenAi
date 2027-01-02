using Chronicler.Core;
using Chronicler.Core.Random;
using Chronicler.Geometry;
using static Chronicler.Worldgen.Tests.Fixture;

namespace Chronicler.Worldgen.Tests;

public class RiverTests
{
    [Fact]
    public void The_first_course_is_the_greatest_river_from_its_farthest_great_source()
    {
        GeneratedWorld world = WorldGenerator.Generate(new WorldSeed(21));
        Hydrology water = world.Water;
        int[] land = [.. Enumerable.Range(0, water.Cover.Length).Where(r => water.Cover[r] == Water.Land && water.Flux[r] >= Hydrology.RiverFlux)];
        ILookup<int, int> above = land.ToLookup(r => water.Downstream[r]);
        int at = land.MaxBy(r => water.Flux[r]);
        while (above[at].Any())
        {
            at = above[at].MaxBy(r => water.Flux[r]);
        }
        Vec2 source = world.Mesh.RegionPosition(at);
        Assert.Equal((source.X, source.Y), (world.Rivers[0].Points[0], world.Rivers[0].Points[1]), (a, b) => Math.Abs(a.Item1 - b.Item1) + Math.Abs(a.Item2 - b.Item2) < 0.01);
    }

    [Fact]
    public void Courses_start_at_a_source_and_their_surface_never_rises()
    {
        foreach (uint seed in new uint[] { 1, 7, 42, 1337 })
        {
            IReadOnlyList<River> rivers = WorldGenerator.Generate(new WorldSeed(seed)).Rivers;
            Assert.NotEmpty(rivers);
            foreach (River river in rivers)
            {
                double[] p = river.Points;
                Assert.Equal(0, p.Length % Rivers.Stride);
                Assert.True(p.Length >= 2 * Rivers.Stride);
                Assert.True(p[2] < 1 || p[3] == p[Rivers.Stride + 3], "a river grows from a brook, or starts on the level of a lake");
                for (int k = Rivers.Stride; k < p.Length; k += Rivers.Stride)
                {
                    Assert.True(p[k + 3] <= p[k - 1], $"seed {seed}: surface rises from {p[k - 1]} to {p[k + 3]}");
                }
            }
        }
    }
}

public class MeanderTests
{
    [Fact]
    public void A_river_leaves_a_lake_level_with_it()
    {
        GeneratedWorld world = WorldGenerator.Generate(new WorldSeed(3));
        IReadOnlyList<double[]> surfaces = new TerrainDetail(world).RiverSurfaces;
        int river = Enumerable.Range(0, surfaces.Count).First(r => world.Rivers[r].Points[2] > 1);
        double lake = world.Rivers[river].Points[3];
        Assert.True(lake > Heightmap.SeaLevel + 0.01);
        Assert.All(surfaces[river].Take(24), surface => Assert.Equal(lake, surface, 1e-3));
    }

    [Theory]
    [InlineData(1)]
    [InlineData(42)]
    public void Rivers_reach_the_water_they_run_into(uint seed)
    {
        GeneratedWorld world = WorldGenerator.Generate(new WorldSeed(seed));
        var detail = new TerrainDetail(world);
        var ends = world.Rivers.Select(r => (X: r.Points[^4], Y: r.Points[^3])).ToList();
        foreach ((double x, double y) in ends)
        {
            bool joins = world.Rivers.Any(r => Enumerable.Range(0, (r.Points.Length / Rivers.Stride) - 1)
                .Any(k => r.Points[k * Rivers.Stride] == x && r.Points[(k * Rivers.Stride) + 1] == y));
            double size = world.Settings.Width / 2048; // pixels of 4 m: the narrowest channel is 15 m wide
            int px = (int)(x / size * TerrainDetail.TileSize) % TerrainDetail.TileSize, py = (int)(y / size * TerrainDetail.TileSize) % TerrainDetail.TileSize;
            Assert.True(joins || detail.Tile(11, (int)(x / size), (int)(y / size)).Cover[(py * TerrainDetail.TileSize) + px] != Water.Land, $"seed {seed}: a river ends on dry land at ({x}, {y})");
        }
    }

    [Theory]
    [InlineData(3)]
    [InlineData(1337)] // island rivers (seeds 1, 42) reach the sea alone, with no confluence to check
    public void Courses_wind_without_crossing_themselves_and_tributaries_end_on_the_river_they_join(uint seed)
    {
        IReadOnlyList<River> rivers = WorldGenerator.Generate(new WorldSeed(seed)).Rivers;
        int joined = 0;
        foreach (River river in rivers)
        {
            double[] p = river.Points;
            int n = p.Length / Rivers.Stride;
            double X(int i) => p[i * Rivers.Stride];
            double Y(int i) => p[(i * Rivers.Stride) + 1];

            // Over each two bends (a dozen points) a long course runs, on the whole, a tenth longer than straight.
            double Distance(int a, int b) => Math.Sqrt(((X(b) - X(a)) * (X(b) - X(a))) + ((Y(b) - Y(a)) * (Y(b) - Y(a))));
            double along = 0, straight = 0;
            for (int i = 0; n > 36 && i + 12 < n; i += 12)
            {
                straight += Distance(i, i + 12);
                for (int j = i; j < i + 12; j++)
                {
                    along += Distance(j, j + 1);
                }
            }
            Assert.True(n <= 36 || along > 1.1 * straight, $"seed {seed}: a long course barely winds");

            for (int i = 0; i + 1 < n; i++)
            {
                for (int j = i + 2; j + 1 < n; j++)
                {
                    Assert.False(Cross(X(i), Y(i), X(i + 1), Y(i + 1), X(j), Y(j), X(j + 1), Y(j + 1)), $"seed {seed}: a course crosses itself");
                }
            }

            // The end is either exactly on another course or clear of every other course (on a shore).
            double ex = X(n - 1), ey = Y(n - 1), nearest = double.MaxValue;
            bool on = false;
            foreach (River other in rivers)
            {
                for (int k = 0; other != river && k < other.Points.Length; k += Rivers.Stride)
                {
                    double d = Math.Abs(other.Points[k] - ex) + Math.Abs(other.Points[k + 1] - ey);
                    on |= d == 0;
                    nearest = Math.Min(nearest, d);
                }
            }
            joined += on ? 1 : 0;
            Assert.True(on || nearest > 0.05, $"seed {seed}: a course ends {nearest} short of another");
        }
        Assert.True(joined > 0);
    }

    private static bool Cross(double ax, double ay, double bx, double by, double cx, double cy, double dx, double dy)
    {
        double Side(double px, double py, double qx, double qy, double rx, double ry) => ((qx - px) * (ry - py)) - ((qy - py) * (rx - px));
        return Side(ax, ay, bx, by, cx, cy) * Side(ax, ay, bx, by, dx, dy) < 0 && Side(cx, cy, dx, dy, ax, ay) * Side(cx, cy, dx, dy, bx, by) < 0;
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
        float[] elevation = new float[Mesh.RegionCount];
        int center = CellNear(100, 60);
        Array.Fill(elevation, 0.5f, Mesh.BoundaryRegionCount, Mesh.SolidRegionCount - Mesh.BoundaryRegionCount);
        Heightmap.Pit(Mesh, elevation, new Pcg32(4, 4), center, 0.4f, 0.6f); // steep and narrow: a closed basin

        Hydrology h = Hydrology.Compute(Mesh, elevation);
        Assert.Equal(Water.Lake, h.Cover[center]);
        Assert.True(h.Cover.Count(c => c == Water.Lake) >= 6, "lakes below the minimum size are dropped");
        Assert.Contains(Water.Land, h.Cover);
        Assert.Contains(Water.Ocean, h.Cover);
    }
}
