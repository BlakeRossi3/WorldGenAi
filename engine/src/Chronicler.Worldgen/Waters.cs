using Chronicler.Geometry;

namespace Chronicler.Worldgen;

/// <summary>What people would call a body of water.</summary>
public enum WaterKind
{
    /// <summary>A lake, or lakes that touch.</summary>
    Lake,
    /// <summary>Open sea.</summary>
    Sea,
    /// <summary>Sea that one coast folds around.</summary>
    Bay,
    /// <summary>A narrow between two lands.</summary>
    Strait,
}

/// <summary>A body of water worth a name (WG-037).</summary>
/// <param name="Kind">What it is.</param>
/// <param name="Size">How many regions it covers.</param>
/// <param name="Heart">Its widest part, where its name belongs: regions, ascending.</param>
public sealed record WaterBody(WaterKind Kind, int Size, int[] Heart);

/// <summary>Divides the water into lakes, seas, bays and straits.</summary>
public static class Waters
{
    private const int MinSea = 60, MinBay = 18; // regions; smaller ones go unnamed
    private const int StraitWidth = 4; // steps from the middle of a strait to its shores, at most

    /// <summary>
    /// The bodies of water, lakes first, then the parts of the sea, largest first of each. The sea is parted where it narrows: by steps
    /// from the shore (or the map's edge), it is filled from its widest places outwards, and two parts that meet stay two if
    /// both are clearly wider than the place where they meet.
    /// </summary>
    public static IReadOnlyList<WaterBody> Find(DualMesh mesh, Water[] cover, int[] landmass)
    {
        ArgumentNullException.ThrowIfNull(mesh);
        ArgumentNullException.ThrowIfNull(cover);
        ArgumentNullException.ThrowIfNull(landmass);
        int[] lake = Geography.Label(mesh, r => cover[r] == Water.Lake, out List<int> lakes);
        ILookup<int, int> inLake = Enumerable.Range(0, cover.Length).ToLookup(r => lake[r]);
        var found = new List<WaterBody>(Enumerable.Range(0, lakes.Count).OrderByDescending(i => lakes[i]).Select(i => new WaterBody(WaterKind.Lake, lakes[i], [.. inLake[i]])));

        bool Sea(int r) => cover[r] == Water.Ocean && !mesh.IsBoundaryRegion(r);
        int[] width = Geography.Distances(mesh, r => !Sea(r));
        int[] part = new int[cover.Length]; // the widest region of the part each belongs to, by way of others
        int Part(int r)
        {
            while (part[r] != r)
            {
                r = part[r] = part[part[r]];
            }
            return r;
        }
        Array.Fill(part, -1);
        var around = new List<int>(8);
        List<int> Around(int r)
        {
            around.Clear();
            mesh.RegionsAroundRegion(r, around);
            around.RemoveAll(n => n >= cover.Length);
            return around;
        }
        foreach (int r in Enumerable.Range(0, cover.Length).Where(Sea).OrderByDescending(r => width[r]))
        {
            part[r] = r;
            foreach (int n in Around(r).Where(n => part[n] >= 0))
            {
                (int a, int b) = (Part(r), Part(n));
                (int wide, int narrow) = width[a] > width[b] || (width[a] == width[b] && a < b) ? (a, b) : (b, a);
                if (narrow == r || width[narrow] < width[r] + 2 || width[narrow] < 1.4 * width[r])
                {
                    part[narrow] = wide;
                }
            }
        }

        return [.. found, .. Enumerable.Range(0, cover.Length).Where(Sea).GroupBy(Part).OrderByDescending(p => p.Count()).ThenBy(p => p.Key)
            .Select(p => Describe([.. p])).OfType<WaterBody>()];

        WaterBody? Describe(int[] regions)
        {
            int own = Part(regions[0]), open = 0;
            var shores = new SortedDictionary<int, int>(); // regions on the shore of each landmass
            foreach (int r in regions)
            {
                foreach (int n in Around(r))
                {
                    if (landmass[n] >= 0)
                    {
                        shores[landmass[n]] = shores.GetValueOrDefault(landmass[n]) + 1;
                    }
                    else if (!Sea(n) || Part(n) != own)
                    {
                        open++;
                    }
                }
            }
            int[] lands = [.. shores.Values.OrderDescending()];
            int shore = lands.Sum();
            WaterKind kind = lands.Length > 0 && lands[0] > 0.75 * shore && shore > 2 * open ? WaterKind.Bay
                : lands.Length > 1 && lands[1] > 0.25 * shore && width[own] <= StraitWidth && shore > 2 * open ? WaterKind.Strait
                : WaterKind.Sea;
            return regions.Length < (kind == WaterKind.Sea ? MinSea : MinBay) ? null
                : new WaterBody(kind, regions.Length, [.. regions.Where(r => 2 * width[r] >= width[own])]);
        }
    }
}
