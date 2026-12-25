using Chronicler.Geometry;

namespace Chronicler.Worldgen;

/// <summary>
/// Rivers wearing the land down while it rises (WG-027), after Cordonnier et al. 2016: the stream-power law, solved with
/// Braun and Willett's implicit scheme, which stays stable however long the steps. Ranges come out branched, with
/// valleys that flatten towards the sea.
/// </summary>
public static class Erosion
{
    private const float Uplift = 0.35f; // share of the land's first height that rises again each step
    private const float Lift = 0.03f; // height every region counts as having on top of its own, so plains rise too
    private const float Wear = 0.45f; // how fast a stream draining one region cuts down to the ground below it
    private const float Creep = 0.06f; // share of the difference to its neighbours a region loses to soil creep each step

    /// <summary>Wears <paramref name="elevation"/> down over <paramref name="passes"/> steps, then scales it so its
    /// highest fiftieth stands <paramref name="summit"/> or more above the sea. The coast stays where it was; hollows inland
    /// fill with sediment.</summary>
    public static void Wash(DualMesh mesh, float[] elevation, int passes, float summit)
    {
        int solid = mesh.SolidRegionCount;
        bool[] sea = Hydrology.Sea(mesh, elevation);
        float[] rise = new float[solid], h = new float[solid];
        for (int r = 0; r < solid; r++)
        {
            h[r] = Math.Max(0, elevation[r] - Heightmap.SeaLevel);
            rise[r] = h[r] + Lift;
        }
        int[] receiver = new int[solid], order = new int[solid];
        float[] area = new float[solid];
        bool[] reached = new bool[solid];
        var flood = new PriorityQueue<int, (float, int)>();
        var neighbors = new List<int>(8);
        for (int pass = 0; pass < passes; pass++)
        {
            // A priority flood from the sea: each region drains to the one the water reaches it from, over the lowest
            // pass of any hollow.
            Array.Clear(reached);
            for (int r = 0; r < solid; r++)
            {
                if (sea[r])
                {
                    (receiver[r], reached[r]) = (r, true);
                    flood.Enqueue(r, (0, r));
                }
            }
            int count = 0;
            while (flood.TryDequeue(out int r, out (float Level, int) top))
            {
                order[count++] = r;
                area[r] = 1;
                neighbors.Clear();
                mesh.RegionsAroundRegion(r, neighbors);
                foreach (int n in neighbors)
                {
                    if (n < solid && !reached[n])
                    {
                        (receiver[n], reached[n]) = (r, true);
                        flood.Enqueue(n, (Math.Max(h[n], top.Level), n));
                    }
                }
            }
            for (int k = count - 1; k >= 0; k--)
            {
                int r = order[k];
                area[receiver[r]] += receiver[r] == r ? 0 : area[r];
            }
            for (int k = 0; k < count; k++)
            {
                int r = order[k], to = receiver[r];
                if (to != r)
                {
                    float cut = Wear * MathF.Sqrt(area[r]), raised = h[r] + (Uplift * rise[r]);
                    h[r] = Math.Max((raised + (cut * h[to])) / (1 + cut), h[to]);
                }
            }
            for (int r = 0; r < solid; r++)
            {
                if (!sea[r])
                {
                    neighbors.Clear();
                    mesh.RegionsAroundRegion(r, neighbors);
                    float mean = neighbors.Where(n => n < solid).Average(n => h[n]);
                    h[r] += Creep * (mean - h[r]);
                }
            }
        }
        float[] ranked = [.. Enumerable.Range(0, solid).Where(r => !sea[r]).Select(r => h[r]).OrderDescending()];
        float scale = ranked.Length == 0 ? 1 : summit / Math.Max(ranked[ranked.Length / 50], 1e-6f);
        for (int r = 0; r < solid; r++)
        {
            if (!sea[r])
            {
                elevation[r] = Math.Min(1, Heightmap.SeaLevel + Math.Max(h[r] * scale, 1e-4f));
            }
        }
    }
}
