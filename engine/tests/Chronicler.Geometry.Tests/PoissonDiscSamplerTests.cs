using Chronicler.Core.Random;
using FsCheck;
using FsCheck.Fluent;
using FsCheck.Xunit;

namespace Chronicler.Geometry.Tests;

public class PoissonDiscSamplerTests
{
    [Property(MaxTest = 25)]
    public Property Points_respect_bounds_and_minimum_distance(uint seed)
    {
        const double width = 200, height = 120, r = 6;
        IReadOnlyList<Vec2> points = PoissonDiscSampler.Sample(new Pcg32(seed, 0), width, height, r);

        bool inBounds = points.All(p => p.X >= 0 && p.X < width && p.Y >= 0 && p.Y < height);
        bool spaced = true;
        for (int i = 0; i < points.Count && spaced; i++)
        {
            for (int j = i + 1; j < points.Count; j++)
            {
                if (points[i].DistanceSquaredTo(points[j]) < r * r)
                {
                    spaced = false;
                    break;
                }
            }
        }
        return (inBounds && spaced).Label($"inBounds={inBounds} spaced={spaced}");
    }

    [Fact]
    public void Is_deterministic()
    {
        IReadOnlyList<Vec2> a = PoissonDiscSampler.Sample(new Pcg32(42, 1), 300, 200, 5);
        IReadOnlyList<Vec2> b = PoissonDiscSampler.Sample(new Pcg32(42, 1), 300, 200, 5);
        Assert.Equal(a, b);
    }

    [Fact]
    public void Fills_the_domain_densely()
    {
        // Maximal Poisson-disc sets cover roughly 0.6–0.7 points per r² area unit... we only need "dense".
        const double width = 400, height = 300, r = 5;
        int count = PoissonDiscSampler.Sample(new Pcg32(9, 9), width, height, r).Count;
        double density = count * r * r / (width * height);
        Assert.InRange(density, 0.55, 0.80);
    }

    [Fact]
    public void Leaves_no_large_gaps()
    {
        // Bridson's output is maximal: no point of the domain is farther than 2r from a sample.
        const double width = 120, height = 80, r = 4;
        IReadOnlyList<Vec2> points = PoissonDiscSampler.Sample(new Pcg32(3, 3), width, height, r);
        for (double y = 0.5; y < height; y += 3)
        {
            for (double x = 0.5; x < width; x += 3)
            {
                var probe = new Vec2(x, y);
                double nearest = points.Min(p => p.DistanceSquaredTo(probe));
                Assert.True(nearest <= 4 * r * r + 1e-9, $"Gap at ({x}, {y})");
            }
        }
    }

    [Fact]
    public void Rejects_bad_arguments()
    {
        var rng = new Pcg32(1, 1);
        Assert.Throws<ArgumentOutOfRangeException>(() => PoissonDiscSampler.Sample(rng, 0, 10, 1));
        Assert.Throws<ArgumentOutOfRangeException>(() => PoissonDiscSampler.Sample(rng, 10, 10, 0));
    }
}
