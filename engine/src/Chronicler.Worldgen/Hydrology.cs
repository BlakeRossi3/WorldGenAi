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
/// <param name="Flux">Rain draining through each region, itself included, in regions' worth of <see cref="ReferenceRain"/>.</param>
/// <param name="Level">Surface height: sea level for ocean, the spill level for lakes, the ground for land.</param>
public sealed record Hydrology(Water[] Cover, int[] Downstream, float[] Flux, float[] Level)
{
    /// <summary>Land regions with at least this much flux carry a river.</summary>
    public const int RiverFlux = 30;

    /// <summary>Rainfall (mm a year) that adds one to <see cref="Flux"/> per region.</summary>
    public const float ReferenceRain = 1000;

    // A depression this deep (after filling) holds a lake; shallower ones are just flat ground.
    private const float LakeDepth = 0.015f;

    // Lakes smaller than this read as noise ("pockmarks") on the map, so they are treated as land.
    private const int MinLakeCells = 6;

    /// <summary>
    /// Classifies water and routes drainage. Ocean is flood-filled from the map edge; then a priority flood
    /// (Barnes et al. 2014) climbs from the ocean, so every land region gets a downstream neighbor and depressions are
    /// filled up to their spill level. Deep enough fills become lakes. Flux assumes <see cref="ReferenceRain"/> everywhere
    /// until <see cref="Rain"/> weights it.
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

        bool[] sea = Sea(mesh, elevation);

        // Priority flood. The region index breaks ties, so the order never depends on the heap's implementation.
        var flood = new PriorityQueue<int, (float, int)>();
        for (int r = 0; r < count; r++)
        {
            downstream[r] = -1;
            if (sea[r])
            {
                cover[r] = Water.Ocean;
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

        foreach (int r in landOrder)
        {
            bool lake = elevation[r] <= Heightmap.SeaLevel || filled[r] - elevation[r] > LakeDepth;
            cover[r] = lake ? Water.Lake : Water.Land;
        }
        DropSmallLakes(mesh, cover);
        for (int r = 0; r < count; r++)
        {
            if (cover[r] == Water.Land)
            {
                elevation[r] = filled[r];
            }
        }
        float[] level = [.. Enumerable.Range(0, count).Select(r => cover[r] == Water.Ocean ? Heightmap.SeaLevel : filled[r])];
        return new Hydrology(cover, downstream, [], level).Rain([.. Enumerable.Repeat(ReferenceRain, count)]);
    }

    /// <summary>
    /// This drainage with flux accumulated from <paramref name="rainfall"/> (mm a year per region). Every surface is
    /// strictly above the one it drains into (see <see cref="Compute"/>), so the highest-first order visits everything
    /// upstream of a region before the region itself.
    /// </summary>
    public Hydrology Rain(float[] rainfall)
    {
        float[] flux = new float[Cover.Length];
        foreach (int r in Enumerable.Range(0, Cover.Length).Where(r => Cover[r] != Water.Ocean).OrderByDescending(r => Level[r]).ThenBy(r => r))
        {
            flux[r] += rainfall[r] / ReferenceRain;
            flux[Downstream[r]] += flux[r];
        }
        return this with { Flux = flux };
    }

    /// <summary>Which solid regions are sea: at or below sea level and reachable from the boundary ring.</summary>
    public static bool[] Sea(DualMesh mesh, float[] elevation)
    {
        bool[] sea = new bool[mesh.SolidRegionCount];
        var queue = new Queue<int>(Enumerable.Range(0, mesh.BoundaryRegionCount));
        Array.Fill(sea, true, 0, mesh.BoundaryRegionCount);
        var neighbors = new List<int>(8);
        while (queue.TryDequeue(out int r))
        {
            neighbors.Clear();
            mesh.RegionsAroundRegion(r, neighbors);
            foreach (int n in neighbors)
            {
                if (n < sea.Length && !sea[n] && elevation[n] <= Heightmap.SeaLevel)
                {
                    sea[n] = true;
                    queue.Enqueue(n);
                }
            }
        }
        return sea;
    }

    private static void DropSmallLakes(DualMesh mesh, Water[] cover)
    {
        int[] lake = Geography.Label(mesh, r => cover[r] == Water.Lake, out List<int> sizes);
        for (int r = 0; r < cover.Length; r++)
        {
            if (lake[r] >= 0 && sizes[lake[r]] < MinLakeCells)
            {
                cover[r] = Water.Land;
            }
        }
    }
}
