using Chronicler.Geometry;
using Chronicler.Worldgen;

namespace Chronicler.Peoples;

/// <summary>A lake that a landslide holds back in a valley.</summary>
/// <param name="Level">Height of its water, metres above the sea.</param>
/// <param name="Foot">Height of the valley's floor under the dam, metres.</param>
/// <param name="From">One end of the dam, map units.</param>
/// <param name="To">The other end.</param>
/// <param name="Pixel">Width of the squares its water is told in, map units.</param>
/// <param name="Water">Where the water lies, by stretches of squares from west to east: their row, the first and the last, counted from the map's north-west corner.</param>
public sealed record DammedLake(double Level, double Foot, Vec2 From, Vec2 To, double Pixel, IReadOnlyList<(int Row, int First, int Last)> Water);

// Lakes behind landslides (TIME-040): the engine looks for the valley near a place that the least rubble would turn into the most lake.
public sealed partial class Settlements
{
    private const int LakeZoom = 8, Longest = 800, Most = 8000; // squares of 30 m; metres of the longest dam; squares of the largest lake

    /// <summary>The lake a landslide near <paramref name="cell"/> would make, clear of towns, villages and other water; null if no valley there would hold one.</summary>
    public DammedLake? LakeFor(Vec2 cell)
    {
        const int Side = TerrainDetail.TileSize;
        double size = _world.Settings.Width / (1 << LakeZoom), pixel = size / Side, metres = pixel * Unit;
        (int left, int top) = ((int)(cell.X / size), (int)(cell.Y / size));
        TerrainTile tile = _detail.Tile(LakeZoom, left, top);
        List<Settlement> places = [.. VillagesIn(left * size, top * size, size, 0.5), .. Mines, .. Towns];
        places.RemoveAll(place => Math.Abs(place.At.X - ((left + 0.5) * size)) > size || Math.Abs(place.At.Y - ((top + 0.5) * size)) > size);

        // Metres above the sea; beyond the tile and in other water, a pit without floor.
        double High(int x, int y)
        {
            int k = (y * Side) + x;
            return x < 0 || y < 0 || x >= Side || y >= Side || tile.Cover[k] != Water.Land ? double.NegativeInfinity
                : (tile.Elevation[TerrainTile.Inside(k)] - Heightmap.SeaLevel) * TerrainDetail.MetresPerElevation;
        }

        (double most, DammedLake? best) = (0, null);
        for (int y = 12; y < Side - 12; y += 2)
        {
            for (int x = 12; x < Side - 12; x += 2)
            {
                // Down the valley for a while; its sides must rise on both hands.
                double foot = High(x, y);
                (int ax, int ay) = (x, y);
                for (int k = 0; k < 6; k++)
                {
                    (ax, ay) = Enumerable.Range(0, 9).Select(n => (X: ax + (n % 3) - 1, Y: ay + (n / 3) - 1)).MinBy(at => High(at.X, at.Y));
                }
                double length = Math.Sqrt(((ax - x) * (ax - x)) + ((ay - y) * (ay - y)));
                if (length < 2)
                {
                    continue;
                }
                (double dx, double dy) = ((ax - x) / length, (ay - y) / length);
                (int X, int Y) Along(double across, double up = 0) => ((int)Math.Round(x - (across * dy) - (up * dx)), (int)Math.Round(y + (across * dx) - (up * dy)));
                double Across(double across) => High(Along(across).X, Along(across).Y);
                if (Across(-6) < foot + 12 || Across(6) < foot + 12)
                {
                    continue;
                }
                foreach (double deep in new[] { 80.0, 55, 35 })
                {
                    double level = foot + deep;
                    var dam = new HashSet<(int X, int Y)>();
                    double Reach(int side)
                    {
                        double reach = 0;
                        for (; reach * metres < Longest && Across(side * reach) is > double.NegativeInfinity and double high && high < level; reach += 0.5)
                        {
                            (int X, int Y) at = Along(side * reach);
                            dam.UnionWith([at, (at.X + 1, at.Y), (at.X, at.Y + 1)]);
                        }
                        return reach;
                    }
                    (double west, double east) = (Reach(-1), Reach(1));
                    (int X, int Y) behind = Along(0, 3);
                    double wide = (west + east) * metres;
                    if (wide >= Longest || High(behind.X, behind.Y) >= level || dam.Contains(behind))
                    {
                        continue;
                    }
                    List<(int X, int Y)> water = [behind];
                    var seen = new HashSet<(int X, int Y)>(water);
                    bool holds = true;
                    for (int k = 0; k < water.Count && holds; k++)
                    {
                        (int wx, int wy) = water[k];
                        foreach ((int X, int Y) next in new[] { (wx + 1, wy), (wx - 1, wy), (wx, wy + 1), (wx, wy - 1) })
                        {
                            double high = High(next.X, next.Y);
                            holds &= high > double.NegativeInfinity;
                            if (high < level && !dam.Contains(next) && seen.Add(next))
                            {
                                water.Add(next);
                            }
                        }
                        holds &= water.Count < Most;
                    }
                    double worth = water.Count / (wide + 200);
                    if (!holds || worth <= most || places.Exists(place => water.Exists(at => Math.Sqrt(place.At.DistanceSquaredTo(new Vec2((left * size) + (at.X * pixel), (top * size) + (at.Y * pixel)))) * Unit < place.Radius + 60)))
                    {
                        continue;
                    }
                    Vec2 End(double across) => new(((left * Side) + x + 0.5 - (across * dy)) * pixel, ((top * Side) + y + 0.5 + (across * dx)) * pixel);
                    (most, best) = (worth, new DammedLake(level, foot, End(-west), End(east), pixel, Stretches(water, left * Side, top * Side)));
                }
            }
        }
        return best;
    }

    private static List<(int Row, int First, int Last)> Stretches(List<(int X, int Y)> water, int left, int top)
    {
        var rows = new List<(int Row, int First, int Last)>();
        foreach ((int x, int y) in water.OrderBy(at => at.Y).ThenBy(at => at.X))
        {
            if (rows.Count > 0 && rows[^1].Row == y + top && rows[^1].Last == x + left - 1)
            {
                rows[^1] = rows[^1] with { Last = x + left };
            }
            else
            {
                rows.Add((y + top, x + left, x + left));
            }
        }
        return rows;
    }
}
