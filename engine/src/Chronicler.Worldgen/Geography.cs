using Chronicler.Geometry;

namespace Chronicler.Worldgen;

/// <summary>The shape of the land in a region.</summary>
public enum Landform : byte
{
    /// <summary>Ocean or lake.</summary>
    Water,
    /// <summary>Low land: farmland, river valleys, open ground.</summary>
    Plains,
    /// <summary>Raised, uneven ground.</summary>
    Hills,
    /// <summary>High ground: ridges and peaks.</summary>
    Mountains,
    /// <summary>Raised flat tableland with steep edges: a natural fortress.</summary>
    Plateau,
}

/// <summary>A mountain range: a connected area of mountains.</summary>
/// <param name="Regions">Its regions, ascending.</param>
/// <param name="Peak">Its highest region.</param>
public sealed record MountainRange(int[] Regions, int Peak);

/// <summary>Landmasses and distance to the coast, one entry per solid mesh region.</summary>
/// <param name="Landmass">Landmass id per region, or -1 for ocean. Lakes belong to the land around them.
/// Ids are ordered by size, so 0 is the largest landmass.</param>
/// <param name="LandmassSizes">Regions per landmass, indexed by id (descending).</param>
/// <param name="CoastDistance">Steps to the other side of the coastline: for land (and lakes) to the nearest ocean,
/// for ocean to the nearest land. 1 means on the coast.</param>
/// <param name="Landforms">Plains, hills, mountains or plateau for land; water otherwise.</param>
/// <param name="Ranges">Mountain ranges, largest first.</param>
/// <param name="Waters">Lakes and the parts of the sea (see <see cref="Worldgen.Waters.Find"/>).</param>
public sealed record Geography(int[] Landmass, IReadOnlyList<int> LandmassSizes, int[] CoastDistance, Landform[] Landforms, IReadOnlyList<MountainRange> Ranges, IReadOnlyList<WaterBody> Waters)
{
    /// <summary>Islands smaller than this are sunk by <see cref="CleanCoast"/>.</summary>
    public const int MinIslandCells = 3;

    /// <summary>Land at or above this elevation is hills (or plateau, where flat).</summary>
    public const float HillLevel = 0.4f;

    /// <summary>Land at or above this elevation is mountains.</summary>
    public const float MountainLevel = 0.6f;

    // Raised land whose neighbors all lie within this much of it is flat; flat areas under MinPlateauCells are hills.
    private const float FlatRelief = 0.03f;
    private const int MinPlateauCells = 12;

    /// <summary>Connected mountains of fewer regions than this are peaks, not a range.</summary>
    public const int MinRangeCells = 8;

    /// <summary>Coral grows in ocean at most this many metres deep...</summary>
    public const double ReefDepth = 60;

    /// <summary>...within this many steps of land...</summary>
    public const int ReefReach = 2;

    /// <summary>...where the water's mean annual temperature is at least this, °C.</summary>
    public const double ReefTemperature = 22;

    /// <summary>Map regions (in order) that hold coral reefs: warm, shallow ocean near land.</summary>
    public int[] Reefs(DualMesh mesh, float[] elevation, Water[] cover, float[] temperature) =>
        [.. Enumerable.Range(mesh.BoundaryRegionCount, mesh.SolidRegionCount - mesh.BoundaryRegionCount).Where(r =>
            cover[r] == Water.Ocean && CoastDistance[r] <= ReefReach && temperature[r] >= ReefTemperature
            && (Heightmap.SeaLevel - elevation[r]) * TerrainDetail.MetresPerElevation <= ReefDepth)];

    /// <summary>Labels landmasses, measures coast distance and classifies landforms from the final terrain.</summary>
    public static Geography Compute(DualMesh mesh, float[] elevation, Water[] cover)
    {
        ArgumentNullException.ThrowIfNull(mesh);
        ArgumentNullException.ThrowIfNull(elevation);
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
        Landform[] forms = Classify(mesh, elevation, cover);
        return new Geography(landmass, [.. bySize.Select(i => sizes[i])], coast, forms, FindRanges(mesh, elevation, forms), Worldgen.Waters.Find(mesh, cover, landmass));
    }

    private static MountainRange[] FindRanges(DualMesh mesh, float[] elevation, Landform[] forms)
    {
        int[] range = Label(mesh, r => forms[r] == Landform.Mountains, out List<int> sizes);
        return [.. Enumerable.Range(0, sizes.Count).Where(i => sizes[i] >= MinRangeCells).OrderByDescending(i => sizes[i]).Select(i =>
        {
            int[] regions = [.. Enumerable.Range(0, range.Length).Where(r => range[r] == i)];
            return new MountainRange(regions, regions.MaxBy(r => elevation[r]));
        })];
    }

    private static Landform[] Classify(DualMesh mesh, float[] elevation, Water[] cover)
    {
        var form = new Landform[cover.Length];
        var neighbors = new List<int>(8);
        for (int r = 0; r < form.Length; r++)
        {
            float e = elevation[r];
            neighbors.Clear();
            mesh.RegionsAroundRegion(r, neighbors);
            float relief = neighbors.Where(n => n < form.Length).Max(n => Math.Abs(elevation[n] - e));
            form[r] = cover[r] != Water.Land ? Landform.Water
                : e >= MountainLevel ? Landform.Mountains
                : e < HillLevel ? Landform.Plains
                : relief < FlatRelief ? Landform.Plateau : Landform.Hills;
        }
        int[] plateau = Label(mesh, r => form[r] == Landform.Plateau, out List<int> sizes);
        for (int r = 0; r < form.Length; r++)
        {
            if (plateau[r] >= 0 && sizes[plateau[r]] < MinPlateauCells)
            {
                form[r] = Landform.Hills;
            }
        }
        return form;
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
        var neighbors = new List<int>(8);
        // Repeated: sinking a spike or filling a notch can leave a new one beside it (QA-001 found a few).
        bool changed = true;
        for (int pass = 0; pass < 8 && changed; pass++) // simultaneous flips could in theory oscillate: bounded
        {
            bool[] land = [.. elevation.Select(e => e > Heightmap.SeaLevel)];
            changed = false;
            for (int r = mesh.BoundaryRegionCount; r < mesh.SolidRegionCount; r++)
            {
                neighbors.Clear();
                mesh.RegionsAroundRegion(r, neighbors);
                if (neighbors.Count(n => n < mesh.SolidRegionCount && land[n] == land[r]) <= 1)
                {
                    elevation[r] = Heightmap.SeaLevel + (land[r] ? -Nudge : Nudge);
                    changed = true;
                }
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
    internal static int[] Distances(DualMesh mesh, Func<int, bool> source)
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
