using Chronicler.Geometry;

namespace Chronicler.Worldgen;

/// <summary>What covers a region.</summary>
public enum Water : byte
{
    /// <summary>Dry land.</summary>
    Land,
    /// <summary>Sea connected to the map edge.</summary>
    Ocean,
    /// <summary>Inland water: a depression that fills before it spills.</summary>
    Lake,
}

/// <summary>Water cover and drainage, one entry per mesh region.</summary>
/// <param name="Cover">Land, ocean or lake.</param>
/// <param name="Downstream">Region each region drains into (-1 for ocean).</param>
/// <param name="Flux">Number of regions draining through each region, itself included (uniform rainfall for now).</param>
public sealed record Hydrology(Water[] Cover, int[] Downstream, int[] Flux)
{
    /// <summary>Land regions with at least this much flux carry a river.</summary>
    public const int RiverFlux = 30;

    // A depression this deep (after filling) holds a lake; shallower ones are just flat ground.
    private const float LakeDepth = 0.015f;

    // Lakes smaller than this read as noise ("pockmarks") on the map, so they are treated as land.
    private const int MinLakeCells = 6;

    /// <summary>
    /// Classifies water and routes drainage. Ocean is flood-filled from the map edge; then a priority flood
    /// (Barnes et al. 2014) climbs from the ocean, so every land region gets a downstream neighbor and depressions are
    /// filled up to their spill level. Deep enough fills become lakes. Flux accumulates in reverse flood order, which
    /// is a topological order: everything upstream of a region is processed before it.
    /// </summary>
    /// <remarks>
    /// Water always flows downhill: shallow depressions that don't become lakes are filled in
    /// <paramref name="elevation"/> (modified in place), so every land region is strictly higher than the region it
    /// drains into. Lakes keep their beds; their outlets sit below the lake surface.
    /// </remarks>
    public static Hydrology Compute(DualMesh mesh, float[] elevation)
    {
        ArgumentNullException.ThrowIfNull(mesh);
        ArgumentNullException.ThrowIfNull(elevation);
        int count = mesh.SolidRegionCount;
        var cover = new Water[count];
        int[] downstream = new int[count];
        float[] filled = new float[count];
        bool[] visited = new bool[count];
        var neighbors = new List<int>(8);

        // Ocean: everything at or below sea level reachable from the boundary ring.
        var queue = new Queue<int>(Enumerable.Range(0, mesh.BoundaryRegionCount));
        foreach (int r in queue)
        {
            cover[r] = Water.Ocean;
        }
        while (queue.TryDequeue(out int r))
        {
            neighbors.Clear();
            mesh.RegionsAroundRegion(r, neighbors);
            foreach (int n in neighbors)
            {
                if (n < count && cover[n] != Water.Ocean && elevation[n] <= Heightmap.SeaLevel)
                {
                    cover[n] = Water.Ocean;
                    queue.Enqueue(n);
                }
            }
        }

        // Priority flood. The region index breaks ties, so the order never depends on the heap's implementation.
        var flood = new PriorityQueue<int, (float, int)>();
        for (int r = 0; r < count; r++)
        {
            downstream[r] = -1;
            if (cover[r] == Water.Ocean)
            {
                filled[r] = elevation[r];
                visited[r] = true;
                flood.Enqueue(r, (filled[r], r));
            }
        }
        var landOrder = new List<int>(count);
        while (flood.TryDequeue(out int r, out _))
        {
            neighbors.Clear();
            mesh.RegionsAroundRegion(r, neighbors);
            foreach (int n in neighbors)
            {
                if (n >= count || visited[n])
                {
                    continue;
                }
                visited[n] = true;
                // The tiny epsilon keeps filled flats sloping toward their outlet.
                filled[n] = Math.Max(elevation[n], filled[r] + 1e-5f);
                downstream[n] = r;
                landOrder.Add(n);
                flood.Enqueue(n, (filled[n], n));
            }
        }

        int[] flux = new int[count];
        for (int i = landOrder.Count - 1; i >= 0; i--)
        {
            int r = landOrder[i];
            bool lake = elevation[r] <= Heightmap.SeaLevel || filled[r] - elevation[r] > LakeDepth;
            cover[r] = lake ? Water.Lake : Water.Land;
            flux[r]++;
            flux[downstream[r]] += flux[r];
        }
        DropSmallLakes(mesh, cover);
        for (int r = 0; r < count; r++)
        {
            if (cover[r] == Water.Land)
            {
                elevation[r] = filled[r];
            }
        }
        return new Hydrology(cover, downstream, flux);
    }

    private static void DropSmallLakes(DualMesh mesh, Water[] cover)
    {
        bool[] seen = new bool[cover.Length];
        var lake = new List<int>();
        var neighbors = new List<int>(8);
        for (int start = 0; start < cover.Length; start++)
        {
            if (cover[start] != Water.Lake || seen[start])
            {
                continue;
            }
            lake.Clear();
            lake.Add(start);
            seen[start] = true;
            for (int i = 0; i < lake.Count; i++)
            {
                neighbors.Clear();
                mesh.RegionsAroundRegion(lake[i], neighbors);
                foreach (int n in neighbors.Where(n => n < cover.Length && cover[n] == Water.Lake && !seen[n]))
                {
                    seen[n] = true;
                    lake.Add(n);
                }
            }
            if (lake.Count < MinLakeCells)
            {
                lake.ForEach(r => cover[r] = Water.Land);
            }
        }
    }
}
