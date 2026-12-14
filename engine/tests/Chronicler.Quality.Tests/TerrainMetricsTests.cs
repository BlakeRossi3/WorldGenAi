using Chronicler.Core;
using Chronicler.Worldgen;

namespace Chronicler.Quality.Tests;

public class TerrainMetricsTests
{
    private static readonly GeneratedWorld World = WorldGenerator.Generate(new WorldSeed(42));

    private static GeneratedWorld Covered(Water water)
    {
        Water[] cover = [.. World.Water.Cover.Select((_, r) => World.Mesh.IsBoundaryRegion(r) ? Water.Ocean : water)];
        return World with { Water = World.Water with { Cover = cover }, Land = Geography.Compute(World.Mesh, World.Elevation, cover) };
    }

    [Fact]
    public void Measures_the_extremes_exactly()
    {
        TerrainMetrics sea = TerrainMetrics.Measure(Covered(Water.Ocean));
        Assert.Equal(new TerrainMetrics(0, 0, 0, 0, 0, 0), sea);

        TerrainMetrics land = TerrainMetrics.Measure(Covered(Water.Land));
        Assert.Equal((1.0, 1, 1.0, 0, 1.0, 0.0), (land.LandRatio, land.Landmasses, land.LargestShare, land.Slivers, land.EdgeContact, land.CoastComplexity));
    }

    [Theory]
    [InlineData(1u)]
    [InlineData(42u)]
    [InlineData(1337u)]
    public void Generated_worlds_measure_as_islands_without_slivers(uint seed)
    {
        TerrainMetrics m = TerrainMetrics.Measure(WorldGenerator.Generate(new WorldSeed(seed)));
        Assert.InRange(m.LandRatio, 0.1, 0.8);
        Assert.InRange(m.LargestShare, 1.0 / m.Landmasses, 1);
        Assert.Equal(0, m.Slivers); // the coast cleanup sinks every spike
        Assert.True(m.CoastComplexity > 2 * Math.Sqrt(Math.PI), $"{m.CoastComplexity}"); // no coast is smoother than a disc
    }
}
