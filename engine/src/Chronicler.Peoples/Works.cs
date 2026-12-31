using Chronicler.Core.Hashing;
using Chronicler.Core.Random;
using Chronicler.Geometry;
using Chronicler.Worldgen;

namespace Chronicler.Peoples;

/// <summary>Where a great work stands.</summary>
/// <param name="At">Its middle, map units.</param>
/// <param name="Walls">What there is to build it of.</param>
/// <param name="Celsius">The year's mean temperature there.</param>
/// <param name="Rain">Annual rainfall there, mm.</param>
public readonly record struct WorkSite(Vec2 At, Walls Walls, double Celsius, double Rain);

// Great works stand out in the country (TIME-020): forts on heights, the rest on level ground.
public sealed partial class Settlements
{
    private const double Around = 5; // how far from the middle of its map cell a work may stand, map units

    /// <summary>
    /// Where the <paramref name="number"/>th great work of the world's history stands, near <paramref name="cell"/>: on a height or on level ground,
    /// clear of water, towns and villages; null if there is no such place.
    /// </summary>
    public WorkSite? SiteFor(int number, Vec2 cell, bool height)
    {
        ulong key = StableHash.Combine(StableHash.Combine(_world.Seed.Key, "works"), (ulong)number);
        var rng = new Pcg32(key, key ^ 1);
        var spots = new List<(Vec2 At, double Worth)>();
        for (int k = 0; k < 24; k++)
        {
            var at = new Vec2(cell.X + rng.NextDouble(-Around, Around), cell.Y + rng.NextDouble(-Around, Around));
            Site site = _detail.SiteAt(at.X, at.Y);
            if (Clear(site) && !Drowns(site) && site.Slope < 0.35 && !Peopled(at))
            {
                spots.Add((at, height ? (site.Metres / 200) - (4 * site.Slope) : rng.NextDouble() - (30 * site.Slope)));
            }
        }
        foreach ((Vec2 at, _) in spots.OrderByDescending(spot => spot.Worth))
        {
            Site site = _detail.SiteAt(at.X, at.Y, true);
            if (Clear(site) && site.Slope < (height ? 0.25 : 0.12))
            {
                return new WorkSite(at, MaterialsOf(new Settlement("", SettlementKind.Town, at, 0, 0, key)).Great, Celsius(at, site), site.Rain);
            }
        }
        return null;
    }

    /// <summary>
    /// The most level ground <paramref name="metres"/> outside the town nearest to <paramref name="cell"/>, or its middlemost village, and that place: where an
    /// army that besieges it camps, out of bowshot. Null if there is none.
    /// </summary>
    public (WorkSite Camp, Vec2 Town)? Beside(Vec2 cell, double metres)
    {
        (int column, int row) = ((int)(cell.X / Parish), (int)(cell.Y / Parish));
        const int Parishes = (int)(Around / Parish);
        Settlement? town = Towns.Where(t => t.At.DistanceSquaredTo(cell) < 4 * Around * Around)
            .Concat(Enumerable.Range(-Parishes, (2 * Parishes) + 1).SelectMany(j => Enumerable.Range(-Parishes, (2 * Parishes) + 1).Select(i => Village(column + i, row + j))).OfType<Settlement>())
            .OrderByDescending(t => Towns.Contains(t)).ThenBy(t => t.At.DistanceSquaredTo(cell)).FirstOrDefault();
        if (town is null)
        {
            return null;
        }
        var spots = Enumerable.Range(0, 16).Select(k => Plot.Round(k / 16.0))
            .Select(way => (Way: way, Far: (town.Reach(way) + metres) / Unit))
            .Select(to => new Vec2(town.At.X + (to.Way.X * to.Far), town.At.Y + (to.Way.Y * to.Far)))
            .Select(at => (At: at, Site: _detail.SiteAt(at.X, at.Y, true))).Where(spot => spot.Site.Dry && spot.Site.Bank > 25 && spot.Site.Slope < 0.2).ToList();
        return spots.Count == 0 ? null : spots.MinBy(spot => spot.Site.Slope) is var (camp, site)
            ? (new WorkSite(camp, MaterialsOf(town).Great, Celsius(camp, site), site.Rain), town.At) : null;
    }

    /// <summary>Where a light for ships stands: on the shore nearest to <paramref name="cell"/>, or null if the sea is not within a cell of it.</summary>
    public WorkSite? LightFor(Vec2 cell)
    {
        for (double far = 0.4; far < 2 * Around; far += 0.2)
        {
            for (int k = 0; k < 48; k++)
            {
                Vec2 way = Plot.Round(k / 48.0), at = new(cell.X + (way.X * far), cell.Y + (way.Y * far));
                if (_detail.SiteAt(at.X + (0.1 * way.X), at.Y + (0.1 * way.Y)) is { Dry: false, Metres: < 0.5 }
                    && _detail.SiteAt(at.X, at.Y, true) is { Dry: true, Metres: > 2 and < 60, Bank: > 15, Slope: < 0.3 } site)
                {
                    return new WorkSite(at, MaterialsOf(new Settlement("", SettlementKind.Town, at, 0, 0, 0)).Great, Celsius(at, site), site.Rain);
                }
            }
        }
        return null;
    }

    /// <summary>
    /// A cave at the foot of a cliff or a steep slope of the <paramref name="number"/>th cell, near <paramref name="cell"/>, and a point in front of it; null if there is none.
    /// </summary>
    public (WorkSite Cave, Vec2 Front)? CaveFor(int number, Vec2 cell)
    {
        ulong key = StableHash.Combine(StableHash.Combine(_world.Seed.Key, "caves"), (ulong)number);
        var rng = new Pcg32(key, key ^ 1);
        // Down from the steepest slopes to where each ends.
        IEnumerable<Vec2> slopes = Enumerable.Range(0, 64).Select(_ => new Vec2(cell.X + rng.NextDouble(-Around, Around), cell.Y + rng.NextDouble(-Around, Around)))
            .Select(at => (At: at, Site: _detail.SiteAt(at.X, at.Y))).Where(spot => spot.Site.Dry && spot.Site.Slope > 0.15).OrderByDescending(spot => spot.Site.Slope).Take(5).Select(spot => spot.At);
        const double Step = 12;
        (WorkSite Cave, Vec2 Front)? best = null;
        double sharpest = 0.1;
        foreach (Vec2 slope in slopes)
        {
            Vec2 at = slope;
            Site site = _detail.SiteAt(at.X, at.Y, true);
            double back = 0;
            for (int k = 0; k < 25 && Clear(site) && site.Slope > 0.05; k++)
            {
                var front = new Vec2(at.X - (site.East / site.Slope * Step / Unit), at.Y - (site.South / site.Slope * Step / Unit));
                Site next = _detail.SiteAt(front.X, front.Y, true);
                double fore = (site.Metres - next.Metres) / Step;
                if (back - (fore / 2) > sharpest && back > 0.2 && fore is > -0.05 and < 0.4)
                {
                    (sharpest, best) = (back - (fore / 2), (new WorkSite(at, Walls.Stone, Celsius(at, site), site.Rain), front));
                }
                (at, site, back) = (front, next, fore);
            }
        }
        return best is (WorkSite cave, _) && !Peopled(cave.At) ? best : null;
    }

    private static bool Clear(Site site) => site.Dry && site.Metres > 5 && site.Brook > 3 && site.Bank > 25;

    private bool Peopled(Vec2 at)
    {
        bool Near(Settlement? place) => place is not null && Math.Sqrt(place.At.DistanceSquaredTo(at)) * Unit < ((place.Outline.Count > 0 ? 2 : 1.3) * place.Radius) + 120;
        return Towns.Any(Near) || Mines.Any(Near) || VillagesIn(at.X, at.Y, 0, 0).Exists(Near);
    }
}
