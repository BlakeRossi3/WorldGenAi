using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using Chronicler.Core.Random;

namespace Chronicler.Core.Tests;

public class SimplexNoiseTests
{
    private static double[] Grid(SimplexNoise noise, int size, Func<SimplexNoise, double, double, double> sample) =>
        [.. Enumerable.Range(0, size * size).Select(i => sample(noise, (i % size) * 0.173, (i / size) * 0.173))];

    [Fact]
    public void Golden_sample_for_seed_42()
    {
        double[] grid = Grid(new SimplexNoise(WorldRng.Derive(42, "noise")), 64, (n, x, y) => n.Fractal(x, y, 4));
        string[] values = [.. grid.Select(v => v.ToString("R", CultureInfo.InvariantCulture))];
        string hash = Convert.ToHexStringLower(SHA256.HashData(Encoding.ASCII.GetBytes(string.Join(',', values))));
        GoldenFile.Verify("noise-seed42.txt", $"fractal 64x64 sha256: {hash}\nfirst: {string.Join(' ', values[..6])}\n");
    }

    [Fact]
    public void Stays_in_range_and_uses_it()
    {
        double[] grid = Grid(new SimplexNoise(new Pcg32(1, 1)), 100, (n, x, y) => n.Sample(x, y));
        Assert.All(grid, v => Assert.InRange(v, -1.0, 1.0));
        Assert.True(grid.Max() > 0.6 && grid.Min() < -0.6, $"range [{grid.Min()}, {grid.Max()}]");
    }

    [Fact]
    public void Is_continuous()
    {
        var noise = new SimplexNoise(new Pcg32(2, 2));
        for (double x = 0; x < 20; x += 0.37)
        {
            Assert.True(Math.Abs(noise.Sample(x, 3.1) - noise.Sample(x + 0.001, 3.1)) < 0.02);
        }
    }

    [Fact]
    public void Gradient_matches_finite_differences()
    {
        var noise = new SimplexNoise(new Pcg32(3, 3));
        const double H = 1e-6;
        for (double x = 0.1; x < 8; x += 0.53)
        {
            for (double y = 0.2; y < 8; y += 0.71)
            {
                (double n, double dx, double dy) = noise.SampleWithGradient(x, y);
                Assert.Equal(noise.Sample(x, y), n);
                Assert.Equal((noise.Sample(x + H, y) - noise.Sample(x - H, y)) / (2 * H), dx, 4);
                Assert.Equal((noise.Sample(x, y + H) - noise.Sample(x, y - H)) / (2 * H), dy, 4);
            }
        }
    }

    [Fact]
    public void Different_seeds_differ()
        => Assert.NotEqual(new SimplexNoise(new Pcg32(1, 1)).Sample(0.5, 0.5), new SimplexNoise(new Pcg32(2, 1)).Sample(0.5, 0.5));
}
