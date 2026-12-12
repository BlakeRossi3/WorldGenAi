using Chronicler.Geometry;

namespace Chronicler.Worldgen;

/// <summary>Landmasses and distance to the coast, one entry per solid mesh region.</summary>
/// <param name="Landmass">Landmass id per region, or -1 for ocean. Lakes belong to the land around them.
/// Ids are ordered by size, so 0 is the largest landmass.</param>
/// <param name="LandmassSizes">Regions per landmass, indexed by id (descending).</param>
/// <param name="CoastDistance">Steps to the other side of the coastline: for land (and lakes) to the nearest ocean,
/// for ocean to the nearest land. 1 means on the coast.</param>
public sealed record Geography(int[] Landmass, IReadOnlyList<int> LandmassSizes, int[] CoastDistance)
{
    /// <summary>Islands smaller than this are sunk by <see cref="CleanCoast"/>.</summary>
    public const int MinIslandCells = 5;

    /// <summary>Labels landmasses and measures coast distance from the final water cover.</summary>
    public static Geography Compute(DualMesh mesh, Water[] cover)
    {
        ArgumentNullException.ThrowIfNull(mesh);
        ArgumentNullException.ThrowIfNull(cover);
        int[] found = Label(mesh, r => cover[r] != Water.Ocean, out List<int> sizes);
        int[] bySize = [.. Enumerable.Range(0, sizes.Count).OrderByDescending(i => sizes[i])]; // stable: ties keep discovery order
        int[] rank = new int[sizes.Count];
        for (int i = 0; i < bySize.Length; i++)
        {
            rank[bySize[i]] = i;
        }
        int[] landmass = [.. found.Select(id => id < 0 ? -1 : rank[id])];

        int[] toOcean = Distances(mesh, r => cover[r] == Water.Ocean);
        int[] toLand = Distances(mesh, r => cover[r] != Water.Ocean);
        int[] coast = [.. Enumerable.Range(0, cover.Length).Select(r => cover[r] == Water.Ocean ? toLand[r] : toOcean[r])];
        return new Geography(landmass, [.. bySize.Select(i => sizes[i])], coast);
    }

    /// <summary>
    /// Coastline cleanup (after O'Leary): sinks single-cell spikes (land with at most one land neighbor) and fills
    /// single-cell notches (sea with at most one sea neighbor), then sinks islands under <see cref="MinIslandCells"/>.
    /// Cells are nudged just across sea level, so the shape of the land barely changes.
    /// </summary>
    public static void CleanCoast(DualMesh mesh, float[] elevation)
    {
        ArgumentNullException.ThrowIfNull(mesh);
        ArgumentNullException.ThrowIfNull(elevation);
        const float Nudge = 0.01f;
        bool[] land = [.. elevation.Select(e => e > Heightmap.SeaLevel)];
        var neighbors = new List<int>(8);
        for (int r = mesh.BoundaryRegionCount; r < mesh.SolidRegionCount; r++)
        {
            neighbors.Clear();
            mesh.RegionsAroundRegion(r, neighbors);
            int same = neighbors.Count(n => n < mesh.SolidRegionCount && land[n] == land[r]);
            if (same <= 1)
            {
                elevation[r] = Heightmap.SeaLevel + (land[r] ? -Nudge : Nudge);
            }
        }
        int[] island = Label(mesh, r => elevation[r] > Heightmap.SeaLevel, out List<int> sizes);
        for (int r = 0; r < island.Length; r++)
        {
            if (island[r] >= 0 && sizes[island[r]] < MinIslandCells)
            {
                elevation[r] = Heightmap.SeaLevel - Nudge;
            }
        }
    }

    /// <summary>Connected areas of solid regions where <paramref name="member"/> holds: an id per region (-1 outside).</summary>
    internal static int[] Label(DualMesh mesh, Func<int, bool> member, out List<int> sizes)
    {
        int[] id = new int[mesh.SolidRegionCount];
        Array.Fill(id, -1);
        sizes = [];
        var area = new List<int>();
        var neighbors = new List<int>(8);
        for (int start = 0; start < id.Length; start++)
        {
            if (id[start] >= 0 || !member(start))
            {
                continue;
            }
            id[start] = sizes.Count;
            area.Clear();
            area.Add(start);
            for (int i = 0; i < area.Count; i++)
            {
                neighbors.Clear();
                mesh.RegionsAroundRegion(area[i], neighbors);
                foreach (int n in neighbors.Where(n => n < id.Length && id[n] < 0 && member(n)))
                {
                    id[n] = sizes.Count;
                    area.Add(n);
                }
            }
            sizes.Add(area.Count);
        }
        return id;
    }

    // Breadth-first steps from the nearest source region (0 at sources).
    private static int[] Distances(DualMesh mesh, Func<int, bool> source)
    {
        int[] distance = new int[mesh.SolidRegionCount];
        var queue = new Queue<int>();
        for (int r = 0; r < distance.Length; r++)
        {
            distance[r] = source(r) ? 0 : int.MaxValue;
            if (distance[r] == 0)
            {
                queue.Enqueue(r);
            }
        }
        var neighbors = new List<int>(8);
        while (queue.TryDequeue(out int r))
        {
            neighbors.Clear();
            mesh.RegionsAroundRegion(r, neighbors);
            foreach (int n in neighbors.Where(n => n < distance.Length && distance[n] == int.MaxValue))
            {
                distance[n] = distance[r] + 1;
                queue.Enqueue(n);
            }
        }
        return distance;
    }
}
