using Chronicler.Core;

namespace Chronicler.Worldgen.Tests;

public class OxbowTests
{
    [Theory]
    [InlineData(5)]
    [InlineData(42)]
    public void Loops_leave_their_river_and_come_back_to_it_over_dry_land(uint seed)
    {
        GeneratedWorld world = WorldGenerator.Generate(new WorldSeed(seed));
        Assert.True(world.Oxbows.Count > 50);
        foreach (Oxbow loop in world.Oxbows)
        {
            double[] river = world.Rivers[loop.River].Points;
            Assert.Equal(river[(loop.From * Rivers.Stride)..((loop.From + 1) * Rivers.Stride)], loop.Points[..Rivers.Stride]);
            Assert.Equal(river[((loop.From + Oxbows.Neck) * Rivers.Stride)..((loop.From + Oxbows.Neck + 1) * Rivers.Stride)], loop.Points[^Rivers.Stride..]);
            Assert.InRange(loop.Silted - loop.Year, 600, 1300);
            Assert.True(Length(loop.Points) > 1.4 * Length(river[(loop.From * Rivers.Stride)..((loop.From + Oxbows.Neck + 1) * Rivers.Stride)]), "a loop is a long way round");
        }

        static double Length(double[] p) => Enumerable.Range(1, (p.Length / Rivers.Stride) - 1).Select(k => k * Rivers.Stride)
            .Sum(k => Math.Sqrt(((p[k] - p[k - Rivers.Stride]) * (p[k] - p[k - Rivers.Stride])) + ((p[k + 1] - p[k + 1 - Rivers.Stride]) * (p[k + 1] - p[k + 1 - Rivers.Stride]))));
    }

    [Fact]
    public void Lakes_have_banks_and_old_loops_are_dry_hollows()
    {
        GeneratedWorld world = WorldGenerator.Generate(new WorldSeed(42));
        var detail = new TerrainDetail(world);
        Assert.Equal(world.Rivers.Count + world.Oxbows.Count, detail.RiverSurfaces.Count);
        foreach (Oxbow loop in world.Oxbows)
        {
            Site middle = detail.SiteAt(loop.Points[5 * Rivers.Stride], loop.Points[(5 * Rivers.Stride) + 1]);
            Assert.Equal(loop.Silted >= 10_000, middle.Bank == 0);
        }
    }
}
