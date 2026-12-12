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

    // Below this, a blob stops spreading.
    private const float MinChange = 0.01f;

    /// <summary>
    /// Raises a blob: <paramref name="start"/> rises by <paramref name="height"/>, and each ring of neighbors rises by
    /// the previous ring's amount × <paramref name="decay"/> × a ±10% jitter, which makes the outline irregular.
    /// Decay is in (0, 1); closer to 1 means a wider blob.
    /// </summary>
    public static void Hill(DualMesh mesh, float[] elevation, Pcg32 rng, int start, float height, float decay)
    {
        ArgumentNullException.ThrowIfNull(mesh);
        ArgumentNullException.ThrowIfNull(elevation);
        ArgumentNullException.ThrowIfNull(rng);
        float[] change = new float[mesh.RegionCount];
        change[start] = height;
        var queue = new Queue<int>([start]);
        var neighbors = new List<int>(8);
        while (queue.Count > 0)
        {
            int r = queue.Dequeue();
            elevation[r] = Math.Clamp(elevation[r] + change[r], 0f, 1f);
            neighbors.Clear();
            mesh.RegionsAroundRegion(r, neighbors);
            foreach (int n in neighbors)
            {
                if (change[n] != 0 || n == start || mesh.IsBoundaryRegion(n) || n == mesh.GhostRegion)
                {
                    continue;
                }
                // Never larger than the parent, so jitter can't make a blob grow outward.
                change[n] = Math.Min(change[r], change[r] * decay * rng.NextFloat(0.9f, 1.1f));
                if (change[n] >= MinChange)
                {
                    queue.Enqueue(n);
                }
            }
        }
    }
}
