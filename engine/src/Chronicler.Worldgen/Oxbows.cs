using Chronicler.Core.Random;
using Chronicler.Geometry;

namespace Chronicler.Worldgen;

/// <summary>A loop a river ran through until it broke through its neck (D-115): a lake then, which silts up.</summary>
/// <param name="Points">Its course, as in <see cref="River.Points"/>, from and to points of the river's own.</param>
/// <param name="River">Which river's it was.</param>
/// <param name="From">The point of the river where it leaves the course of today; it comes back <see cref="Oxbows.Neck"/> points on.</param>
/// <param name="Year">When the river broke through.</param>
public sealed record Oxbow(double[] Points, int River, int From, int Year)
{
    /// <summary>The year it has silted up: broad ones last longer. Four in Japan were found to last some 600 to 1300 years.</summary>
    public int Silted => Year + 500 + (int)Math.Min(800, 10 * Rivers.Width(Points[2]));
}

/// <summary>Finds where the bends of big rivers in level country were larger once.</summary>
public static class Oxbows
{
    /// <summary>Points of a river from where a loop leaves it to where it comes back: about one bend.</summary>
    public const int Neck = 4;

    private const double Strength = 1.8, Steepest = 0.0015; // the smallest river that has them; fall by run
    private const double Shore = 12; // map units from the middle of a cell of sea or lake: half of it is within the cell
    internal const int Years = 10_000; // of history

    // An overgrown bend, along the river and out from it, in units of its size (about 2.75 times the river's width).
    private static readonly (double Along, double Out)[] Shape =
        [(-0.95, 0.35), (-0.85, 0.95), (-1.05, 1.5), (-0.8, 2.1), (0, 2.45), (0.8, 2.1), (1.05, 1.5), (0.85, 0.95), (0.95, 0.35)];

    /// <summary>The loops of the first <paramref name="count"/> of <paramref name="rivers"/>, clear of one another, of all other rivers and of the sea and lakes.</summary>
    public static IReadOnlyList<Oxbow> Find(DualMesh mesh, Hydrology water, IReadOnlyList<River> rivers, int count, Pcg32 rng)
    {
        ArgumentNullException.ThrowIfNull(mesh);
        ArgumentNullException.ThrowIfNull(water);
        ArgumentNullException.ThrowIfNull(rivers);
        ArgumentNullException.ThrowIfNull(rng);
        var taken = new Dictionary<(int, int), List<(double X, double Y, int River, int Point)>>(); // by squares of 2 map units
        void Take(double x, double y, int river, int point)
        {
            (int, int) square = ((int)Math.Floor(x / 2), (int)Math.Floor(y / 2));
            (taken.TryGetValue(square, out var there) ? there : taken[square] = []).Add((x, y, river, point));
        }
        for (int r = 0; r < rivers.Count; r++)
        {
            for (int k = 0; k < rivers[r].Points.Length; k += Rivers.Stride)
            {
                Take(rivers[r].Points[k], rivers[r].Points[k + 1], r, k / Rivers.Stride);
            }
        }

        Vec2[] wet = [.. Enumerable.Range(0, mesh.SolidRegionCount).Where(r => water.Cover[r] != Water.Land).Select(mesh.RegionPosition)];
        var loops = new List<Oxbow>();
        for (int r = 0; r < count; r++)
        {
            double[] p = rivers[r].Points;
            for (int i = 8; i + Neck + 8 < p.Length / Rivers.Stride; i++)
            {
                if (rng.NextDouble() < 0.6 && Loop(p, r, i) is { } course)
                {
                    loops.Add(new Oxbow(course, r, i, rng.NextInt(500, Years - 20)));
                    for (int k = 0; k < course.Length; k += Rivers.Stride)
                    {
                        Take(course[k], course[k + 1], -1, 0);
                    }
                    i += Neck + 2;
                }
            }
        }
        return loops;

        double[]? Loop(double[] p, int river, int i)
        {
            int a = i * Rivers.Stride, b = (i + Neck) * Rivers.Stride;
            double strength = p[a + 2], width = Rivers.Width(strength) / TerrainDetail.MetresPerUnit;
            double dx = p[b] - p[a], dy = p[b + 1] - p[a + 1], length = Math.Sqrt((dx * dx) + (dy * dy)), size = length / 2.5;
            if (strength < Strength || length < 4.5 * width || (p[a + 3] - p[b + 3]) * TerrainDetail.MetresPerElevation > Steepest * length * TerrainDetail.MetresPerUnit)
            {
                return null;
            }
            // How far the bend of today stands out from the straight line, and to which side.
            (dx, dy) = (dx / length, dy / length);
            double bend = Enumerable.Range(1, Neck - 1).Select(k => ((p[a + (k * Rivers.Stride) + 1] - p[a + 1]) * dx) - ((p[a + (k * Rivers.Stride)] - p[a]) * dy)).MaxBy(Math.Abs);
            if (Math.Abs(bend) < 0.25 * size || Math.Abs(bend) > 0.85 * size)
            {
                return null;
            }
            double side = Math.Sign(bend), high = size * (0.8 + (0.35 * rng.NextDouble())), lean = 0.5 * rng.NextDouble();
            List<double> course = [.. p[a..(a + Rivers.Stride)]];
            foreach (((double along, double out_), int k) in Shape.Select((at, k) => (at, k)))
            {
                double u = (length / 2) + (size * (along + (lean * out_ * out_ / 6) + (0.12 * ((2 * rng.NextDouble()) - 1)))), v = side * high * out_;
                double x = p[a] + (u * dx) - (v * dy), y = p[a + 1] + (u * dy) + (v * dx);
                if (k is > 0 and < 8 && Near(x, y, 2.6 * width, river, i))
                {
                    return null;
                }
                course.AddRange([Math.Round(x, 3, MidpointRounding.ToEven), Math.Round(y, 3, MidpointRounding.ToEven), strength, p[a + 3] + ((p[b + 3] - p[a + 3]) * (k + 1) / (Shape.Length + 1))]);
            }
            course.AddRange(p[b..(b + Rivers.Stride)]);
            Vec2 apex = new(course[5 * Rivers.Stride], course[(5 * Rivers.Stride) + 1]);
            return wet.Any(at => at.DistanceSquaredTo(apex) < Shore * Shore) ? null : [.. course];
        }

        // Whether other water, or the river itself but for the bend, runs within `reach` of a spot.
        bool Near(double x, double y, double reach, int river, int i)
        {
            int column = (int)Math.Floor(x / 2), row = (int)Math.Floor(y / 2);
            return Enumerable.Range(0, 9).Any(k => taken.TryGetValue((column + (k % 3) - 1, row + (k / 3) - 1), out var there)
                && there.Any(at => (at.River != river || at.Point < i || at.Point > i + Neck) && ((at.X - x) * (at.X - x)) + ((at.Y - y) * (at.Y - y)) < reach * reach));
        }
    }
}
