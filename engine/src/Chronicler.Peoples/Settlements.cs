using System.Collections.Concurrent;
using Chronicler.Core.Hashing;
using Chronicler.Core.Random;
using Chronicler.Geometry;
using Chronicler.Worldgen;

namespace Chronicler.Peoples;

/// <summary>How great a settlement is.</summary>
public enum SettlementKind
{
    /// <summary>The first city of the world.</summary>
    Capital,
    /// <summary>A walled city that a wide country looks to.</summary>
    City,
    /// <summary>A walled market town.</summary>
    Town,
    /// <summary>A few dozen houses and their fields.</summary>
    Village,
    /// <summary>Shafts, heaps of spoil and a few sheds.</summary>
    Mine,
}

/// <summary>How a town grew: evenly about its market; away from it to one side; both ways along a road or a river; towards a second one, an abbey's or a bishop's, until they were one; or out along its roads.</summary>
internal enum Growth
{
    Round,
    OneSided,
    Long,
    Twin,
    Star,
}

/// <summary>A place where people live.</summary>
/// <param name="Name">Its name; empty for a village or a mine.</param>
/// <param name="Kind">How great it is.</param>
/// <param name="At">Its middle, map units.</param>
/// <param name="Radius">How far its houses reach on average, metres.</param>
/// <param name="Fields">How far its fields reach, metres.</param>
/// <param name="Key">What its plan is drawn from.</param>
public sealed record Settlement(string Name, SettlementKind Kind, Vec2 At, double Radius, double Fields, ulong Key)
{
    /// <summary>When it is settled, among the places around it: 0 a town, the first; villages 2 to 250; mines of coal 251, copper 252, iron 253, silver, gold and gems 254.</summary>
    public byte Rank => Kind switch { SettlementKind.Village => (byte)Math.Min(250, 2 + ((Key >> 40) % 250)), SettlementKind.Mine => Metal switch { Metal.Coal => 251, Metal.Gems => 254, _ => (byte)(252 + (int)Metal) }, _ => 0 };

    /// <summary>What a mine yields.</summary>
    public Metal Metal { get; init; }

    /// <summary>How far a town's houses reach, metres, at even turns from east towards south; empty for a village or a mine.</summary>
    public IReadOnlyList<double> Outline { get; init; } = [];

    /// <summary>How a town that was not laid out grew.</summary>
    internal Growth Growth => ((Key >> 32) % 10) switch { 0 => Growth.Round, 1 or 2 => Growth.OneSided, 3 or 4 => Growth.Long, 5 or 6 or 7 => Growth.Twin, _ => Growth.Star };

    /// <summary>The way the main street runs in a town that a lord laid out at one stroke, all its streets straight; null if it grew.</summary>
    public Vec2? Laid { get; init; }

    /// <summary>How far its houses reach looking this way (a unit vector), metres: no town is round.</summary>
    public double Reach(Vec2 way)
    {
        // Straight sides between corners: walls run straight from tower to tower. Those of a town are its outline's; a village is an oval turned some way.
        int each = Outline.Count > 0 ? Outline.Count / 4 : 3; // corners to a quarter turn
        double Lean(int k) => (((Key >> (4 * k)) & 15) / 7.5) - 1;
        Vec2 Corner(int k)
        {
            if (Outline.Count > 0)
            {
                (Vec2 to, double out_) = (Turned(3.0 * k / each), Outline[(k + Outline.Count) % Outline.Count]);
                return new Vec2(out_ * to.X, out_ * to.Y);
            }
            Vec2 at = Turned(k + (0.25 * Math.Round(Lean((k + 12) % 12))));
            double far = Radius * (1 + (0.17 * ((Lean(13) * ((at.X * at.X) - (at.Y * at.Y))) + (Lean(14) * 2 * at.X * at.Y))) + (0.07 * Lean((k + 15) % 12)));
            return new Vec2(far * at.X, far * at.Y);
        }
        static double Across(Vec2 a, Vec2 b) => (a.X * b.Y) - (a.Y * b.X);
        int side = (int)(each * Turns(way));
        side += Across(Corner(side), way) < 0 ? -1 : Across(Corner(side + 1), way) >= 0 ? 1 : 0;
        (Vec2 a, Vec2 b) = (Corner(side), Corner(side + 1));
        return Across(a, b) / Across(way, new Vec2(b.X - a.X, b.Y - a.Y));
    }

    // How many quarter turns a way is from east towards south, near enough evenly.
    internal static double Turns(Vec2 way)
    {
        (double x, double y, int quarter) = (way.X > 0, way.Y > 0) switch { (true, true) => (way.X, way.Y, 0), (false, true) => (way.Y, -way.X, 1), (false, false) => (-way.X, -way.Y, 2), _ => (-way.Y, way.X, 3) };
        return quarter + (y / (1 + x));
    }

    // The way so many thirds of such a quarter from east.
    internal static Vec2 Turned(double thirds)
    {
        int quarter = (int)Math.Floor(thirds / 3);
        double s = (thirds / 3) - quarter, x = (1 - (s * s)) / (1 + (s * s)), y = 2 * s / (1 + (s * s));
        return (quarter & 3) switch { 0 => new(x, y), 1 => new(-y, x), 2 => new(-x, -y), _ => new(y, -x) };
    }
}

/// <summary>A cell that was ever ruled from or traded in, the most people who ever lived there, and whether ships came to it.</summary>
public sealed record Centre(int Cell, double People, bool Port);

/// <summary>What takes long to find of a world's settlements: its towns and the roads between them.</summary>
public sealed record Land(IReadOnlyList<Settlement> Towns, IReadOnlyList<Road> Roads);

/// <summary>
/// Where people live (PPL-TERRAIN): towns where history made them (D-092), and elsewhere where the land favours them - on rivers and good harbours, in farmland, on ground that is
/// easy to build on and hard to flood - and villages over the country they feed on, a parish each, thinning out into the wild.
/// Towns are found once; villages are worked out where they are asked for. Streams "settlements", "villages", "roads", "stone" and "mines".
/// </summary>
public sealed partial class Settlements
{
    /// <summary>Metres per map unit.</summary>
    internal const double Unit = TerrainDetail.KilometresPerUnit * 1000;

    private const double TownSpacing = 62, Apart = 24; // map units, between two towns the land favours, and between one of them and one of history's
    private const double Usual = 5000; // people in the country of a town whose houses reach 230 m
    private const double Parish = 2.6; // side of the square a village has to itself, map units: a cell holds some 21, as England did in 1086
    private const double MostFields = 2700; // how far those of the largest village reach, metres

    private readonly TerrainDetail _detail;
    private readonly GeneratedWorld _world;
    private readonly ulong _villages;
    private readonly SimplexNoise _belts; // where good stone lies under the plains
    private readonly Vec2[] _springs; // of brine
    private readonly SimplexNoise _wander; // how roads stray where the ground does not lead them
    private readonly ConcurrentDictionary<(int, int), Settlement?> _parishes = new();
    private readonly ConcurrentDictionary<(int, int), IReadOnlyList<Settlement>> _hamlets = new();

    /// <summary>Settles the world of <paramref name="detail"/>, with towns at the <paramref name="centres"/> of its history.</summary>
    public Settlements(TerrainDetail detail, IReadOnlyList<Centre> centres)
        : this(detail, centres, null)
    {
    }

    /// <summary>Settles the world of <paramref name="detail"/> as it was found before.</summary>
    public Settlements(TerrainDetail detail, Land land)
        : this(detail, [], land)
    {
    }

    private Settlements(TerrainDetail detail, IReadOnlyList<Centre> centres, Land? land)
    {
        ArgumentNullException.ThrowIfNull(detail);
        (_detail, _world) = (detail, detail.World);
        _villages = StableHash.Combine(_world.Seed.Key, "villages");
        _land = new(() => land ?? Settle(FindTowns(centres)));
        _belts = new SimplexNoise(WorldRng.Derive(_world.Seed.Key, "stone"));
        _wander = new SimplexNoise(WorldRng.Derive(_world.Seed.Key, "roads"));
        _springs = [.. Ore.Springs(_world).Index().Where(cell => cell.Item).Select(cell => _world.Mesh.RegionPosition(_world.RegionOfCell(cell.Index)))];
        _mines = new(() => [.. FindMines()]);
    }

    /// <summary>The towns, greatest first: the capital, the cities, the rest.</summary>
    public IReadOnlyList<Settlement> Towns => _land.Value.Towns;

    private Settlement[] FindTowns(IReadOnlyList<Centre> centres)
    {
        Pcg32 rng = WorldRng.Derive(_world.Seed.Key, "settlements");
        DualMesh mesh = _world.Mesh;
        var towns = new List<(Vec2 At, double People)>();
        foreach (Centre centre in centres.OrderByDescending(centre => centre.People))
        {
            if (Ground(_world.RegionOfCell(centre.Cell), centre.Port) is Vec2 spot && towns.TrueForAll(town => town.At.DistanceSquaredTo(spot) > 9)) // two harbours on one bay are one town
            {
                towns.Add((spot, centre.People));
            }
        }
        double[] worth = [.. Enumerable.Range(0, _world.Biomes.Length).Select(r => mesh.IsBoundaryRegion(r) ? 0 : Worth(r) * rng.NextDouble(0.85, 1.15))];
        List<Vec2> old = [.. towns.Select(town => town.At)], chosen = [];
        foreach (int r in Enumerable.Range(0, worth.Length).Where(r => worth[r] > 0.22).OrderByDescending(r => worth[r]))
        {
            Vec2 at = mesh.RegionPosition(r);
            if (chosen.TrueForAll(other => other.DistanceSquaredTo(at) > TownSpacing * TownSpacing) && old.TrueForAll(other => other.DistanceSquaredTo(at) > Apart * Apart)
                && !_world.Volcanoes.Any(v => mesh.RegionPosition(v.Region).DistanceSquaredTo(at) < 144))
            {
                chosen.Add(at);
                if (Ground(r) is Vec2 spot)
                {
                    towns.Add((spot, Usual));
                }
            }
        }
        IReadOnlyList<string> names = Placenames.Name(_world, towns.Count).Towns;
        return [.. towns.Select((town, i) =>
        {
            double radius = Math.Min(750, 230 * Math.Sqrt(Math.Max(Usual, town.People) / Usual));
            return new Settlement(names[i], i == 0 ? SettlementKind.Capital : town.People > 2 * Usual ? SettlementKind.City : SettlementKind.Town, town.People > 2 * Usual ? Waterside(town.At, radius) : town.At, radius, 3800 + (8 * (radius - 230)),
                StableHash.Combine(StableHash.Combine(_world.Seed.Key, "towns"), (ulong)i));
        })];
    }

    // What a region offers a town, 0 to about 1: food from it and its neighbours, a river, a coast, level ground, a mild climate.
    private double Worth(int r)
    {
        if (_world.Water.Cover[r] != Water.Land)
        {
            return 0;
        }
        var around = new List<int>(8);
        _world.Mesh.RegionsAroundRegion(r, around);
        around.RemoveAll(n => n >= _world.Biomes.Length);
        double food = around.Append(r).Average(n => Math.Max(Biomes.Traits[(int)_world.Biomes[n]].Food, Biomes.Traits[(int)_world.Biomes[n]].Fish)) / 5.0;
        double river = Math.Clamp(Math.Sqrt(_world.Water.Flux[r] / (Hydrology.RiverFlux * 12)), 0, 1) * (_world.Water.Flux[r] >= Hydrology.RiverFlux ? 1 : 0);
        double coast = _world.Land.CoastDistance[r] == 1 ? 1 : 0;
        double level = _world.Land.Landforms[r] switch { Landform.Plains => 1, Landform.Hills => 0.75, Landform.Plateau => 0.7, _ => 0.15 };
        double mild = Ease((_world.Climate.Temperature[r] + 1) / 6);
        double rain = Math.Max(Ease((_world.Climate.Rainfall[r] - 250) / 350), 0.8 * river); // or a river from wetter country
        return level * mild * rain * ((0.4 * food) + (0.35 * river) + (0.15 * coast) + (0.2 * coast * river));
    }

    // The best spot for a town in region `r`: level, dry, beside a river or on a harbour if it can be, a port on the shore above all; null if there is none.
    private Vec2? Ground(int r, bool port = false)
    {
        const double Step = 0.5, Beside = 0.35; // Beside: from the middle of the town to the middle of a small river
        double help = port ? 2.5 : 1.3; // the most that water makes up for
        double reach = port ? 11 : 5.5; // the shore may lie in a cell of the sea
        Vec2 at = _world.Mesh.RegionPosition(r);
        bool coastal = port || _world.Land.CoastDistance[r] <= 2;
        var around = new List<int>(8);
        _world.Mesh.RegionsAroundRegion(r, around);
        List<Vec2> others = [.. around.Where(n => n < _world.Biomes.Length && _world.Water.Cover[n] == Water.Land).Select(_world.Mesh.RegionPosition)];
        var river = new List<(Vec2 At, double Strength)>();
        foreach (double[] p in _world.Rivers.Select(course => course.Points))
        {
            for (int k = 0; k < p.Length; k += Rivers.Stride)
            {
                var point = new Vec2(p[k], p[k + 1]);
                if (point.DistanceSquaredTo(at) < 144)
                {
                    river.Add((point, p[k + 2]));
                }
            }
        }
        (Vec2? best, double most) = (null, 0.2);
        for (double y = at.Y - reach; y <= at.Y + reach; y += Step)
        {
            for (double x = at.X - reach; x <= at.X + reach; x += Step)
            {
                var spot = new Vec2(x, y);
                bool within = Math.Min(x, y) > 6 && x < _world.Settings.Width - 6 && y < _world.Settings.Height - 6;
                double far = spot.DistanceSquaredTo(at) / 200;
                if (!within || 1 - far + help <= most || others.Exists(other => other.DistanceSquaredTo(spot) < at.DistanceSquaredTo(spot)))
                {
                    continue;
                }
                Site site = _detail.SiteAt(x, y);
                if (!site.Dry || Drowns(site, port ? 12 : 90) || site.Metres < (port ? 2 : 6) || site.Brook < 2 || site.Slope > 0.15)
                {
                    continue;
                }
                double score = 1 - (6 * site.Slope) - far - (Ease((site.Brook - 30) / 60) * 0.5);
                if (score + help <= most)
                {
                    continue;
                }
                double water = 0;
                foreach ((Vec2 point, double strength) in river)
                {
                    double off = Math.Sqrt(point.DistanceSquaredTo(spot)) - (Rivers.Width(strength) / 2 / Unit);
                    water = Math.Max(water, Ease(1 - (Math.Abs(off - Beside) / 0.8)) * Math.Min(1.3, 0.6 + (0.2 * strength)));
                }
                if (coastal)
                {
                    int wet = Ways.Count(way => !_detail.SiteAt(x + (0.5 * way.X), y + (0.5 * way.Y)).Dry);
                    water = Math.Max(water, wet is >= 1 and <= 5 ? (port ? 2 : 0.8) + (0.1 * wet) - Ease((site.Metres - 8) / 20) : 0); // the more of a bay, the better
                }
                score += water;
                score -= score > most && Inlet(spot) ? port ? 1 : 9 : 0;
                (best, most) = score > most ? (spot, score) : (best, most);
            }
        }
        return best;
    }

    // Whether an inlet of the sea may run in here between the hills, which shows only close up: never far from a shore that shows from afar.
    private bool Inlet(Vec2 at) => _detail.SiteAt(at.X, at.Y).Worn && Ways.Any(way => !_detail.SiteAt(at.X + (0.9 * way.X), at.Y + (0.9 * way.Y)).Dry || !_detail.SiteAt(at.X + (0.4 * way.X), at.Y + (0.4 * way.Y)).Dry);

    // Moves a city to its water, if there is some near: so near that its houses come down to it, but with ground for most of them.
    private Vec2 Waterside(Vec2 spot, double radius)
    {
        int region = Enumerable.Range(0, _world.Biomes.Length).MinBy(r => _world.Mesh.RegionPosition(r).DistanceSquaredTo(spot));
        Vec2 middle = _world.Mesh.RegionPosition(region);
        var around = new List<int>(8);
        _world.Mesh.RegionsAroundRegion(region, around);
        (Vec2 best, double most, int first) = (default, double.MinValue, 0);
        foreach ((int k, Vec2 at) in Enumerable.Range(0, 49).Select(k => new Vec2(spot.X + (0.28 * ((k % 7) - 3)), spot.Y + (0.28 * ((k / 7) - 3)))).Index()
            .Where(near => !around.Exists(n => _world.Mesh.RegionPosition(n).DistanceSquaredTo(near.Item) < middle.DistanceSquaredTo(near.Item)))
            .OrderBy(near => near.Item.DistanceSquaredTo(spot)))
        {
            if (3 - Away(at) < most)
            {
                break; // the best of ground does not make up for the way
            }
            double fits = Fits(at);
            (best, most, first) = fits > most || (fits == most && k < first) ? (at, fits, k) : (best, most, first);
        }
        return best;

        // Close looks are dear, so only where water may run in between the hills.
        Site Look(Vec2 at, bool inlet = false) => _detail.SiteAt(at.X, at.Y) is var site && site is { Dry: true, Metres: >= 2.5 } && (inlet || Drowns(site)) ? _detail.SiteAt(at.X, at.Y, true) : site;
        double Away(Vec2 at) => 0.15 * Math.Sqrt(at.DistanceSquaredTo(spot));
        double Fits(Vec2 at)
        {
            if (Look(at, Inlet(at)) is not { Dry: true, Metres: >= 2.5, Slope: < 0.15 })
            {
                return at == spot ? 0 : -1;
            }
            (double land, double water) = (0, 0);
            for (int n = 0; n < 16; n++)
            {
                Vec2 way = Settlement.Turned(n * 12 / 16.0);
                double far = radius * (n % 2 == 0 ? 0.5 : 0.85) / Unit;
                Site there = Look(new Vec2(at.X + (far * way.X), at.Y + (far * way.Y)));
                land += there is { Dry: true, Metres: >= 1.5, Slope: < 0.3 } ? 1 : 0;
                water += there.Dry && there.Bank > 40 ? 0 : 1;
            }
            return (2 * Math.Min(1, land / 11)) + Math.Min(1, water / 4) - Away(at);
        }
    }

    // Whether the sea may cover the site close up, where hollows are cut into the hills: seldom above 12 m, hardly ever above 90 but by an Inlet.
    private static bool Drowns(Site site, double most = 90) => site.Worn && site.Metres < most;

    /// <summary>The village of parish (<paramref name="column"/>, <paramref name="row"/>), if people live there.</summary>
    internal Settlement? Village(int column, int row) => _parishes.GetOrAdd((column, row), at =>
    {
        ulong key = StableHash.Combine(StableHash.Combine(_villages, (ulong)at.Item1), (ulong)at.Item2);
        var rng = new Pcg32(key, key ^ 1);
        double chance = rng.NextDouble();
        (Vec2 best, double most, double settled, Vec2? land, Vec2? sea) = (default, double.MinValue, 0, null, null);
        for (int k = 0; k < 10; k++)
        {
            var spot = new Vec2((at.Item1 + rng.NextDouble(0.12, 0.88)) * Parish, (at.Item2 + rng.NextDouble(0.12, 0.88)) * Parish);
            Site site = _detail.SiteAt(spot.X, spot.Y);
            double score = Ease(1 - (Math.Abs(site.Brook - 12) / 40)) - (8 * site.Slope) + rng.NextDouble(0, 0.3);
            if (score > most && Fit(site) && !Drowns(site) && site.Brook > 2)
            {
                (best, most, settled) = (spot, score, Settled(spot, site));
            }
            (land, sea) = site.Dry ? (land ?? spot, sea) : (land, site.Metres < 0.5 ? spot : sea);
        }
        double size = rng.NextDouble() * rng.NextDouble();
        if (land is { } from && sea is { } to && chance < Settled(from, _detail.SiteAt(from.X, from.Y)))
        {
            // On a coast people live off the sea: as near the shore as there is room for their houses.
            const double Stride = 40 / Unit;
            int steps = (int)(Math.Sqrt(to.DistanceSquaredTo(from)) / Stride);
            Vec2 Along(int k) => new(from.X + ((to.X - from.X) * k / steps), from.Y + ((to.Y - from.Y) * k / steps));
            Site There(int k) => _detail.SiteAt(Along(k).X, Along(k).Y, true);
            int shore = Enumerable.Range(1, steps).FirstOrDefault(k => There(k) is { Dry: false, Metres: < 0.5 });
            foreach (int k in Enumerable.Range(1, 12).Select(back => shore - 1 - (int)(2.5 * size) - back).Where(k => k >= 0 && Fit(There(k))).Take(1))
            {
                (best, settled) = (Along(k), 1);
            }
        }
        return chance >= settled ? null
            : new Settlement("", SettlementKind.Village, best, 60 + (130 * size), MostFields * (0.4 + (0.6 * Math.Sqrt(size))), key);
    });

    /// <summary>The hamlets that parish (<paramref name="column"/>, <paramref name="row"/>) has besides its village: near a city most have one and those next to it more, for all it eats and burns comes from there.</summary>
    internal IReadOnlyList<Settlement> Hamlets(int column, int row) => _hamlets.GetOrAdd((column, row), at =>
    {
        var found = new List<Settlement>();
        for (int n = 0; n < 6; n++)
        {
            if (Hamlet(at.Item1, at.Item2, n) is { } hamlet && found.TrueForAll(other => other.At.DistanceSquaredTo(hamlet.At) > 0.16))
            {
                found.Add(hamlet);
            }
        }
        return found;
    });

    private Settlement? Hamlet(int column, int row, int n)
    {
        ulong key = StableHash.Combine(StableHash.Combine(StableHash.Combine(_villages, "hamlet"), (ulong)column), (ulong)row);
        key = n > 0 ? StableHash.Combine(key, (ulong)n) : key;
        var rng = new Pcg32(key, key ^ 1);
        var spot = new Vec2((column + rng.NextDouble(0.05, 0.95)) * Parish, (row + rng.NextDouble(0.05, 0.95)) * Parish);
        double near = Towns.Max(town => Ease(1.4 * (1 - (Math.Sqrt(town.At.DistanceSquaredTo(spot)) / (n > 0 ? 0.004 * town.Radius + 2 : town.Kind == SettlementKind.Town ? 8 : 16)))));
        if (rng.NextDouble() >= 0.9 * near || (Village(column, row) is { } village && Math.Sqrt(village.At.DistanceSquaredTo(spot)) * Unit < village.Radius + 700))
        {
            return null;
        }
        Site site = _detail.SiteAt(spot.X, spot.Y);
        return Fit(site) && !Drowns(site) && site.Brook > 2 && Settled(spot, site) > 0.2 ? new Settlement("", SettlementKind.Village, spot, rng.NextDouble(30, 55) + (n == 1 ? 25 : 0), 900, key) : null;
    }

    // Level, dry ground above the river's floods.
    private static bool Fit(Site site) => site.Dry && site.Bank > TerrainTile.BankReach && site.Metres > 3 && site.Slope < 0.16;

    /// <summary>The share of parishes around <paramref name="at"/> with a village: the more, the milder the climate and the nearer a town.</summary>
    internal double Settled(Vec2 at, Site site)
    {
        double celsius = Celsius(at, site);
        double watered = Math.Max(Ease((site.Rain - Biomes.DryLimit(celsius)) / 250), 0.9 * Ease((25 - site.Brook) / 15));
        double climate = watered * Ease((celsius - 1) / 5) * (1 - (0.6 * Ease((site.Rain - 1900) / 700)));
        double near = 0.1;
        foreach (Settlement town in Towns)
        {
            double away = Math.Sqrt(town.At.DistanceSquaredTo(at));
            if (away * Unit < (1.5 * town.Radius) + 500)
            {
                return 0; // its own fields
            }
            near = Math.Max(near, 0.95 * Ease(1.25 * (1 - (away / (town.Kind == SettlementKind.Town ? 55 : 90)))));
        }
        return climate * near * Math.Clamp(0.65 + (0.7 * _wander.Sample(at.X / 14, at.Y / 14)), 0.1, 1); // some valleys fill up, others stay wood
    }

    // The year's mean temperature there.
    private double Celsius(Vec2 at, Site site) => _world.Climate.AtSeaLevel(Math.Clamp(at.Y / _world.Settings.Height, 0, 1)) - (Climate.Lapse * Math.Max(0, site.Metres) / 1000);

    // Eight ways around, evenly spread.
    private static readonly Vec2[] Ways = [new(1, 0), new(0.7071, 0.7071), new(0, 1), new(-0.7071, 0.7071), new(-1, 0), new(-0.7071, -0.7071), new(0, -1), new(0.7071, -0.7071)];

    // Smoothstep over [0, 1].
    private static double Ease(double t)
    {
        double u = Math.Clamp(t, 0, 1);
        return u * u * (3 - (2 * u));
    }
}
