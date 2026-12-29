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

    private static bool Clear(Site site) => site.Dry && site.Metres > 5 && site.Brook > 3 && site.Bank > 25;

    private bool Peopled(Vec2 at)
    {
        bool Near(Settlement? place) => place is not null && Math.Sqrt(place.At.DistanceSquaredTo(at)) * Unit < (1.3 * place.Radius) + 120;
        return Towns.Any(Near) || Mines.Any(Near) || Near(Village((int)(at.X / Parish), (int)(at.Y / Parish)));
    }
}
