using Chronicler.Core.Random;
using Chronicler.Geometry;

namespace Chronicler.Worldgen;

/// <summary>
/// Heightmap primitives in the style of Azgaar's templates. Elevation is one float per mesh region in [0, 1];
/// cells above <see cref="SeaLevel"/> are land. Boundary regions are never touched, so they stay ocean.
/// </summary>
public static class Heightmap
{
    /// <summary>Elevation at which land begins.</summary>
    public const float SeaLevel = 0.2f;

    private const double LobeScale = 160; // map units over which a shape's reach varies (see Spread)

    /// <summary>Raises a blob around <paramref name="start"/> (see <see cref="Spread"/>).</summary>
    public static void Hill(DualMesh mesh, float[] elevation, Pcg32 rng, int start, float height, float decay) =>
        Spread(mesh, elevation, rng, [start], height, decay);

    /// <summary>Lowers a blob around <paramref name="start"/>; inland pits become lakes.</summary>
    public static void Pit(DualMesh mesh, float[] elevation, Pcg32 rng, int start, float depth, float decay) =>
        Spread(mesh, elevation, rng, [start], -depth, decay);

    /// <summary>Raises a ridge along a wandering path from <paramref name="from"/> to <paramref name="to"/>.</summary>
    public static void Range(DualMesh mesh, float[] elevation, Pcg32 rng, int from, int to, float height, float decay) =>
        Spread(mesh, elevation, rng, Path(mesh, rng, from, to), height, decay);

    /// <summary>
    /// Raises a tableland around <paramref name="start"/>: a hill's shape scaled up 3× and capped at
    /// <paramref name="height"/>, which gives a flat top and steep escarpments. Ground already higher is left alone.
    /// </summary>
    public static void Plateau(DualMesh mesh, float[] elevation, Pcg32 rng, int start, float height, float decay)
    {
        float[] rise = new float[elevation.Length];
        Spread(mesh, rise, rng, [start], height, decay);
        for (int r = 0; r < rise.Length; r++)
        {
            elevation[r] = Math.Max(elevation[r], Math.Min(3 * rise[r], height));
        }
    }

    /// <summary>Lowers a channel along a wandering path; cut deep from coast to coast, it becomes a strait.</summary>
    public static void Trough(DualMesh mesh, float[] elevation, Pcg32 rng, int from, int to, float depth, float decay) =>
        Spread(mesh, elevation, rng, Path(mesh, rng, from, to), -depth, decay);

    /// <summary>Adds fractal simplex noise of the given amplitude; <paramref name="scale"/> is its feature size in map units.</summary>
    public static void Noise(DualMesh mesh, float[] elevation, Pcg32 rng, float amplitude, float scale)
    {
        var noise = new SimplexNoise(rng);
        for (int r = mesh.BoundaryRegionCount; r < mesh.SolidRegionCount; r++)
        {
            Vec2 p = mesh.RegionPosition(r);
            elevation[r] = Math.Clamp(elevation[r] + (amplitude * (float)noise.Fractal(p.X / scale, p.Y / scale, 4)), 0f, 1f);
        }
    }

    /// <summary>
    /// Fades elevation toward the map edges: each cell is scaled by (1 − nx⁴)(1 − ny⁴), where nx and ny run from −1 to 1
    /// across the map, blended in by <paramref name="strength"/> (0 = no change, 1 = full fade).
    /// Keeps land off the map frame.
    /// </summary>
    public static void Mask(DualMesh mesh, float[] elevation, double width, double height, float strength)
    {
        for (int r = mesh.BoundaryRegionCount; r < mesh.SolidRegionCount; r++)
        {
            Vec2 p = mesh.RegionPosition(r);
            double nx = (2 * p.X / width) - 1, ny = (2 * p.Y / height) - 1, nx2 = nx * nx, ny2 = ny * ny;
            double fade = Math.Clamp((1 - (nx2 * nx2)) * (1 - (ny2 * ny2)), 0, 1);
            elevation[r] *= (float)(1 - (strength * (1 - fade)));
        }
    }

    /// <summary>Raises or lowers the whole map until <paramref name="land"/> (a share of its cells) stands above the sea.</summary>
    public static void Flood(DualMesh mesh, float[] elevation, float land)
    {
        float[] sorted = elevation[mesh.BoundaryRegionCount..mesh.SolidRegionCount];
        Array.Sort(sorted);
        float shift = SeaLevel - sorted[(int)((1 - land) * (sorted.Length - 1))];
        for (int r = mesh.BoundaryRegionCount; r < mesh.SolidRegionCount; r++)
        {
            elevation[r] = Math.Clamp(elevation[r] + shift, 0f, 1f);
        }
    }

    /// <summary>Replaces each cell with the mean of itself and its neighbors, <paramref name="passes"/> times.</summary>
    public static void Smooth(DualMesh mesh, float[] elevation, int passes)
    {
        float[] next = new float[elevation.Length];
        var neighbors = new List<int>(8);
        for (int pass = 0; pass < passes; pass++)
        {
            for (int r = mesh.BoundaryRegionCount; r < mesh.SolidRegionCount; r++)
            {
                neighbors.Clear();
                mesh.RegionsAroundRegion(r, neighbors);
                float sum = elevation[r];
                foreach (int n in neighbors)
                {
                    sum += n == mesh.GhostRegion ? 0 : elevation[n];
                }
                next[r] = sum / (neighbors.Count + 1);
            }
            Array.Copy(next, mesh.BoundaryRegionCount, elevation, mesh.BoundaryRegionCount, mesh.SolidRegionCount - mesh.BoundaryRegionCount);
        }
    }

    /// <summary>
    /// Adds <paramref name="delta"/> to every start region; each further ring of neighbors gets the previous ring's
    /// change × <paramref name="decay"/> × a ±10% jitter (never more than its parent), until it fades out.
    /// Decay is in (0, 1); closer to 1 means a wider shape. The shape fades faster in some directions than in others,
    /// which gives it capes and bays; the jitter roughens its outline.
    /// </summary>
    private static void Spread(DualMesh mesh, float[] elevation, Pcg32 rng, IReadOnlyList<int> starts, float delta, float decay)
    {
        float[] change = new float[mesh.RegionCount];
        var noise = new SimplexNoise(rng);
        var queue = new Queue<int>();
        foreach (int s in starts)
        {
            change[s] = delta;
            queue.Enqueue(s);
        }
        var neighbors = new List<int>(8);
        while (queue.Count > 0)
        {
            int r = queue.Dequeue();
            elevation[r] = Math.Clamp(elevation[r] + change[r], 0f, 1f);
            neighbors.Clear();
            mesh.RegionsAroundRegion(r, neighbors);
            Vec2 at = mesh.RegionPosition(r);
            float fade = Math.Max(0, 1 - ((1 - decay) * (1 + (0.8f * (float)noise.Fractal(at.X / LobeScale, at.Y / LobeScale, 2)))));
            foreach (int n in neighbors)
            {
                if (change[n] != 0 || mesh.IsBoundaryRegion(n) || n == mesh.GhostRegion)
                {
                    continue;
                }
                change[n] = change[r] * Math.Min(1f, fade * rng.NextFloat(0.9f, 1.1f));
                if (Math.Abs(change[n]) >= 0.01f)
                {
                    queue.Enqueue(n);
                }
            }
        }
    }

    // Mostly-greedy walk toward the target; 20% random steps make the ridge wander.
    private static List<int> Path(DualMesh mesh, Pcg32 rng, int from, int to)
    {
        Vec2 target = mesh.RegionPosition(to);
        var path = new List<int> { from };
        var neighbors = new List<int>(8);
        for (int r = from; r != to && path.Count < 2000;)
        {
            neighbors.Clear();
            mesh.RegionsAroundRegion(r, neighbors);
            neighbors.RemoveAll(n => mesh.IsBoundaryRegion(n) || n == mesh.GhostRegion);
            r = rng.Chance(0.2) ? rng.Pick(neighbors) : neighbors.MinBy(n => mesh.RegionPosition(n).DistanceSquaredTo(target));
            if (!path.Contains(r))
            {
                path.Add(r);
            }
        }
        return path;
    }
}
