using Chronicler.Core.Random;

namespace Chronicler.Geometry;

/// <summary>
/// Evenly spaced random points (blue noise) via Bridson's algorithm,
/// "Fast Poisson Disk Sampling in Arbitrary Dimensions" (SIGGRAPH 2007).
/// </summary>
/// <remarks>
/// Candidates around an active point are drawn uniformly from the square <c>[-2r, 2r]²</c> and rejected unless
/// they fall in the annulus <c>r ≤ d &lt; 2r</c>. That avoids sin/cos (whose results can differ between
/// platforms) so the output is bit-identical everywhere; see DECISIONS D-007.
/// </remarks>
public static class PoissonDiscSampler
{
    /// <summary>Default number of candidates tried around each active point before retiring it.</summary>
    public const int DefaultMaxAttempts = 30;

    /// <summary>
    /// Samples points in <c>[0, width) × [0, height)</c> such that no two are closer than <paramref name="minDistance"/>.
    /// </summary>
    /// <param name="rng">Random stream; the result depends only on its state and the other arguments.</param>
    /// <param name="width">Domain width (positive).</param>
    /// <param name="height">Domain height (positive).</param>
    /// <param name="minDistance">Minimum spacing between points (positive).</param>
    /// <param name="maxAttempts">Candidates tried per active point (Bridson's <c>k</c>).</param>
    /// <returns>Points in generation order.</returns>
    public static IReadOnlyList<Vec2> Sample(Pcg32 rng, double width, double height, double minDistance, int maxAttempts = DefaultMaxAttempts)
    {
        ArgumentNullException.ThrowIfNull(rng);
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(width);
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(height);
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(minDistance);
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(maxAttempts);

        // A cell of side r/√2 can hold at most one point, so a 5×5 neighbourhood covers distance 2r.
        double cellSize = minDistance / Math.Sqrt(2.0);
        int columns = (int)Math.Ceiling(width / cellSize);
        int rows = (int)Math.Ceiling(height / cellSize);
        if ((long)columns * rows > 50_000_000)
        {
            throw new ArgumentOutOfRangeException(nameof(minDistance), "Spacing is too small for the domain.");
        }

        int[] grid = new int[columns * rows];
        Array.Fill(grid, -1);
        List<Vec2> points = [];
        List<int> active = [];
        double minDistanceSquared = minDistance * minDistance;
        double outerSquared = 4.0 * minDistanceSquared;

        void Add(Vec2 p)
        {
            int index = points.Count;
            points.Add(p);
            active.Add(index);
            grid[(CellRow(p) * columns) + CellColumn(p)] = index;
        }

        int CellColumn(Vec2 p) => Math.Min(columns - 1, (int)(p.X / cellSize));
        int CellRow(Vec2 p) => Math.Min(rows - 1, (int)(p.Y / cellSize));

        bool IsFarEnough(Vec2 candidate)
        {
            int cx = CellColumn(candidate);
            int cy = CellRow(candidate);
            for (int y = Math.Max(0, cy - 2); y <= Math.Min(rows - 1, cy + 2); y++)
            {
                for (int x = Math.Max(0, cx - 2); x <= Math.Min(columns - 1, cx + 2); x++)
                {
                    int other = grid[(y * columns) + x];
                    if (other >= 0 && points[other].DistanceSquaredTo(candidate) < minDistanceSquared)
                    {
                        return false;
                    }
                }
            }
            return true;
        }

        Add(new Vec2(rng.NextDouble() * width, rng.NextDouble() * height));

        while (active.Count > 0)
        {
            int slot = rng.NextInt(active.Count);
            Vec2 origin = points[active[slot]];
            bool placed = false;

            for (int attempt = 0; attempt < maxAttempts; attempt++)
            {
                Vec2 candidate = SampleAnnulus(rng, origin, minDistance, minDistanceSquared, outerSquared);
                if (candidate.X < 0 || candidate.X >= width || candidate.Y < 0 || candidate.Y >= height)
                {
                    continue;
                }
                if (IsFarEnough(candidate))
                {
                    Add(candidate);
                    placed = true;
                    break;
                }
            }

            if (!placed)
            {
                // Swap-remove keeps retirement O(1); order changes are deterministic because the RNG drives them.
                active[slot] = active[^1];
                active.RemoveAt(active.Count - 1);
            }
        }

        return points;
    }

    private static Vec2 SampleAnnulus(Pcg32 rng, Vec2 origin, double r, double innerSquared, double outerSquared)
    {
        while (true)
        {
            double dx = rng.NextDouble(-2.0 * r, 2.0 * r);
            double dy = rng.NextDouble(-2.0 * r, 2.0 * r);
            double d2 = (dx * dx) + (dy * dy);
            if (d2 >= innerSquared && d2 < outerSquared)
            {
                return new Vec2(origin.X + dx, origin.Y + dy);
            }
        }
    }
}
