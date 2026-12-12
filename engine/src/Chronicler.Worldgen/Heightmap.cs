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
    /// Adds <paramref name="delta"/> to every start region; each further ring of neighbors gets the previous ring's
    /// change × <paramref name="decay"/> × a ±10% jitter (never more than its parent), until it fades out.
    /// Decay is in (0, 1); closer to 1 means a wider shape. The jitter makes outlines irregular.
    /// </summary>
    private static void Spread(DualMesh mesh, float[] elevation, Pcg32 rng, IReadOnlyList<int> starts, float delta, float decay)
    {
        float[] change = new float[mesh.RegionCount];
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
            foreach (int n in neighbors)
            {
                if (change[n] != 0 || mesh.IsBoundaryRegion(n) || n == mesh.GhostRegion)
                {
                    continue;
                }
                change[n] = change[r] * Math.Min(1f, decay * rng.NextFloat(0.9f, 1.1f));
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
