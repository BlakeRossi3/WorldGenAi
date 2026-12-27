using System.Collections.Concurrent;
using Chronicler.Core.Random;
using Chronicler.Geometry;
using Chronicler.Worldgen;

namespace Chronicler.Peoples;

/// <summary>What a building is.</summary>
public enum BuildingKind : byte
{
    /// <summary>A house or barn in the country.</summary>
    Cottage,
    /// <summary>A house in town.</summary>
    House,
    /// <summary>The nave of a church.</summary>
    Church,
    /// <summary>A church's tower, under a spire.</summary>
    Steeple,
    /// <summary>A stretch of wall.</summary>
    Wall,
    /// <summary>A tower of a wall or a castle.</summary>
    Tower,
    /// <summary>A castle's great square tower.</summary>
    Keep,
    /// <summary>A bridge, its height that of its deck.</summary>
    Bridge,
}

/// <summary>A building.</summary>
/// <param name="At">Its middle, map units.</param>
/// <param name="Way">The way its front runs, a unit vector.</param>
/// <param name="Width">Along <paramref name="Way"/>, metres.</param>
/// <param name="Depth">Across it, metres.</param>
/// <param name="Height">Of its walls, up to the eaves, metres.</param>
/// <param name="Kind">What it is.</param>
/// <param name="Look">Its own number, for its colours.</param>
/// <param name="Walls">What its walls are made of.</param>
/// <param name="Roof">What its roof is made of.</param>
public readonly record struct Building(Vec2 At, Vec2 Way, double Width, double Depth, double Height, BuildingKind Kind, byte Look, Walls Walls, Roof Roof);

/// <summary>How a settlement is laid out.</summary>
public sealed record Plan(IReadOnlyList<Building> Buildings, IReadOnlyList<Road> Streets);

// Where the houses, streets and walls of a settlement stand (ZOOM-005).
public sealed partial class Settlements
{
    private readonly ConcurrentDictionary<ulong, Plan> _plans = new();

    /// <summary>The plan of a settlement.</summary>
    public Plan PlanOf(Settlement place)
    {
        ArgumentNullException.ThrowIfNull(place);
        return _plans.GetOrAdd(place.Key, _ =>
        {
            var plot = new Plot(_detail, place, MaterialsOf(place));
            if (place.Kind == SettlementKind.Village)
            {
                plot.Village();
            }
            else
            {
                double near = place.Radius / Unit * 1.02;
                plot.Town([.. Roads.SelectMany(road => new[] { road.Points, [.. road.Points.Reverse()] }).Where(way => way[0].DistanceSquaredTo(place.At) < near * near)]);
            }
            return new Plan(plot.Buildings, plot.Streets);
        });
    }

    // A settlement as it is built, in metres east and south of its middle.
    private sealed class Plot(TerrainDetail detail, Settlement place, Materials materials)
    {
        private const int Square = 32; // metres
        private readonly Pcg32 _rng = new(place.Key, 3);
        private readonly Pcg32 _made = new(place.Key, 7);
        private readonly SimplexNoise _noise = new(new Pcg32(place.Key, 5));
        private readonly Dictionary<(int, int), List<(Vec2 At, Vec2 Way, double Width, double Depth)>> _built = [];
        private readonly List<(Vec2 A, Vec2 B, double Half)> _avenues = []; // no house stands on these

        public List<Building> Buildings { get; } = [];

        public List<Road> Streets { get; } = [];

        public void Village()
        {
            // The street runs along the slope, bending a little; a larger village has another across it.
            Site site = detail.SiteAt(place.At.X, place.At.Y, true);
            Vec2 way = site.Slope > 0.02 ? new Vec2(-site.South / site.Slope, site.East / site.Slope) : Round(_rng.NextDouble());
            double long_ = place.Radius;
            if (_rng.Chance(0.75))
            {
                Church(At(way, _rng.NextDouble(-20, 20), 24), way, 7, 15);
            }
            var streets = new List<Vec2[]> { Street(way, long_, -1) };
            if (long_ > 95)
            {
                streets.Add(Street(new Vec2(-way.Y, way.X), 0.75 * long_, _rng.Chance(0.5) ? -1 : 0));
            }
            foreach (Vec2[] street in streets)
            {
                Avenue(street, 4);
            }
            foreach (Vec2[] street in streets)
            {
                Row(street, 1, false, 0);
                Row(street, -1, false, 0);
            }
            // Farms out in the fields.
            for (int k = _rng.NextInt(2, 6); k > 0; k--)
            {
                (Vec2 out_, double far) = (Round(_rng.NextDouble()), _rng.NextDouble(0.35, 0.8) * place.Fields);
                (Vec2 farm, Vec2 front) = (new Vec2(out_.X * far, out_.Y * far), Round(_rng.NextDouble()));
                if (Build(farm, front, 13, 7, 3, BuildingKind.Cottage))
                {
                    Build(At(front, 3, 19, farm), new Vec2(-front.Y, front.X), 16, 8, 3.5, BuildingKind.Cottage);
                }
            }
        }

        // A bending street through the middle, or from it.
        private Vec2[] Street(Vec2 way, double long_, int from)
        {
            double bend = _rng.NextDouble(-0.25, 0.25) * long_;
            return [.. Enumerable.Range(4 * from, 5 - (4 * from)).Select(k => At(way, k / 4.0 * long_, bend * k * k / 16))];
        }

        public void Town(Vec2[][] roads)
        {
            double radius = place.Radius;
            bool great = place.Kind != SettlementKind.Town, walled = great || _rng.Chance(0.7);
            // The market with its church, then the castle on the highest ground by the wall.
            double market = 16 + (0.05 * radius);
            Vec2 front = Round(_rng.NextDouble());
            Streets.Add(Paved([new(-3, 0), new(3, 0)], 2 * market));
            (double nave, double long_) = place.Kind switch { SettlementKind.Capital => (20, 62), SettlementKind.City => (15, 44), _ => (9, 24) };
            Church(At(front, 0, market + (0.6 * nave)), front, nave, long_);
            _avenues.Add((new(-1, 0), new(1, 0), market));
            if (great || _rng.Chance(0.5))
            {
                Vec2 hill = Enumerable.Range(0, 16).Select(k => Round(k / 16.0)).MaxBy(way => Height(way, 0.86 * Reach(way)));
                Castle(new Vec2(hill.X * 0.86 * Reach(hill), hill.Y * 0.86 * Reach(hill)), hill, great ? 34 : 22);
            }
            // Main streets run from the gates to the market, with houses shoulder to shoulder; the road outside has some, too.
            var gates = new List<Vec2>();
            foreach (Vec2[] road in roads)
            {
                Vec2[] way = [.. road.Take(12).Select(at => new Vec2((at.X - place.At.X) * Unit, (at.Y - place.At.Y) * Unit))];
                double off = Length(way[0]);
                Vec2 out_ = new(way[0].X / off, way[0].Y / off);
                double bend = _rng.NextDouble(-0.15, 0.15) * radius;
                var gate = new Vec2(out_.X * Reach(out_), out_.Y * Reach(out_));
                gates.Add(gate);
                Avenue([new(0, 0), At(out_, 0.5 * radius, bend), gate, way[0]], 7);
                Avenue(way, 6);
            }
            foreach (Vec2[] way in _streets.ToList())
            {
                for (int side = -1; side <= 1; side += 2)
                {
                    Row(way, side, true, way.Length > 4 ? 1 / (1.1 * radius) : 0);
                }
            }
            Blocks(radius);
            if (walled)
            {
                Ring(gates, great ? 9 : 7);
            }
        }

        // Streets between blocks of houses, as they grow without a plan: cells around points in rough rings about the market,
        // longer around it than towards it. Each block has houses along its streets and yards behind them.
        private void Blocks(double radius)
        {
            const double Deep = 46, Long = 76; // metres
            var middles = new List<Vec2>();
            for (double ring = 0.05 * radius; ring < 1.1 * radius; ring += Deep)
            {
                int count = Math.Max(1, (int)Math.Round(6.2832 * ring / Long));
                double turn = _rng.NextDouble();
                for (int k = 0; k < count; k++)
                {
                    Vec2 way = Round(((k + _rng.NextDouble(-0.17, 0.17)) / count) + turn);
                    double far = (ring + _rng.NextDouble(-7, 7)) * Reach(way) / radius;
                    var at = new Vec2(far * way.X, far * way.Y);
                    if (Inside(at, 14))
                    {
                        middles.Add(at);
                    }
                }
            }
            Vec2[] around = [.. Enumerable.Range(0, 24).Select(k => Round(k / 24.0)).Select(way => new Vec2(way.X * (Reach(way) + 30), way.Y * (Reach(way) + 30)))];
            DualMesh mesh = DualMeshBuilder.Build(around, middles);
            var corners = new List<int>();
            for (int r = mesh.BoundaryRegionCount; r < mesh.SolidRegionCount; r++)
            {
                corners.Clear();
                mesh.TrianglesAroundRegion(r, corners);
                Vec2 middle = mesh.RegionPosition(r);
                for (int k = 0; k < corners.Count; k++)
                {
                    Vec2 a = mesh.TrianglePosition(corners[k]), b = mesh.TrianglePosition(corners[(k + 1) % corners.Count]);
                    double length = Math.Sqrt(a.DistanceSquaredTo(b));
                    if (length < 6)
                    {
                        continue;
                    }
                    Vec2 way = new((b.X - a.X) / length, (b.Y - a.Y) / length), inward = new(-way.Y, way.X);
                    double deep = ((middle.X - a.X) * inward.X) + ((middle.Y - a.Y) * inward.Y);
                    (inward, deep) = deep < 0 ? (new Vec2(-inward.X, -inward.Y), -deep) : (inward, deep);
                    if (Inside(a, 6) && Inside(b, 6) && Dry(a) && Dry(b) && Dry(new Vec2((a.X + b.X) / 2, (a.Y + b.Y) / 2)))
                    {
                        Streets.Add(Paved([a, b], 3.6)); // twice, once from each side: no harm
                    }
                    double x = 9;
                    while (x < length - 4)
                    {
                        double wide = _rng.NextDouble(5.5, 10), depth = Math.Min(_rng.NextDouble(8, 12.5), (0.95 * deep) - 2.5);
                        var at = new Vec2(a.X + ((x + (wide / 2)) * way.X) + ((2.3 + (depth / 2)) * inward.X), a.Y + ((x + (wide / 2)) * way.Y) + ((2.3 + (depth / 2)) * inward.Y));
                        double out_ = Length(at) / radius;
                        if (depth > 4 && Inside(at, 9) && _rng.NextDouble() > (0.35 * out_ * out_) + 0.03)
                        {
                            Build(at, way, wide - 0.2, depth, _rng.NextDouble(4, 6) + (3.5 * _rng.NextDouble() * (1 - out_)), BuildingKind.House);
                        }
                        x += wide;
                    }
                }
            }
        }

        private void Ring(List<Vec2> gates, double high)
        {
            int count = (int)(place.Radius * 6.28 / 13);
            Vec2[] ring = [.. Enumerable.Range(0, count).Select(k => Round((double)k / count)).Select(way => new Vec2(way.X * Reach(way), way.Y * Reach(way)))];
            for (int k = 0; k < count; k++)
            {
                (Vec2 a, Vec2 b) = (ring[k], ring[(k + 1) % count]);
                double length = Math.Sqrt(a.DistanceSquaredTo(b));
                var middle = new Vec2((a.X + b.X) / 2, (a.Y + b.Y) / 2);
                var way = new Vec2((b.X - a.X) / length, (b.Y - a.Y) / length);
                if (!gates.Exists(gate => gate.DistanceSquaredTo(middle) < 100))
                {
                    Build(middle, way, length + 1, 2.4, high, BuildingKind.Wall, crowded: true);
                    if (k % 4 == 0)
                    {
                        Build(a, way, 7, 7, high + 3.5, BuildingKind.Tower, crowded: true);
                    }
                }
            }
            foreach (Vec2 gate in gates)
            {
                double off = Length(gate);
                var out_ = new Vec2(gate.X / off, gate.Y / off);
                Build(At(out_, off, 8), out_, 9, 8, high + 6, BuildingKind.Tower, crowded: true);
                Build(At(out_, off, -8), out_, 9, 8, high + 6, BuildingKind.Tower, crowded: true);
                Build(gate, out_, 5, 9, high + 1, BuildingKind.Wall, crowded: true);
            }
        }

        private void Castle(Vec2 at, Vec2 way, double half)
        {
            if (!Build(at, way, 0.55 * half, 0.6 * half, 0.7 * half, BuildingKind.Keep))
            {
                return;
            }
            Vec2 aside = new(-way.Y, way.X);
            for (int k = 0; k < 4; k++)
            {
                (double u, double v) = (k is 0 or 1 ? half : -half, k is 1 or 2 ? half : -half);
                Build(At(way, u, v, at), way, 8, 8, 13, BuildingKind.Tower, crowded: true);
                Vec2 along = k % 2 == 0 ? way : aside;
                Vec2 side = k switch { 0 => At(way, 0, -half, at), 1 => At(way, half, 0, at), 2 => At(way, 0, half, at), _ => At(way, -half, 0, at) };
                Build(side, along, (2 * half) - 6, 2.6, 9, BuildingKind.Wall, crowded: true);
            }
            Build(At(way, -0.55 * half, 0, at), aside, 0.9 * half, 7, 5, BuildingKind.House); // the hall
            Streets.Add(Paved([At(way, -0.5 * half, 0, at), At(way, 0.5 * half, 0, at)], half));
            _avenues.Add((At(way, -1, 0, at), At(way, 1, 0, at), 1.35 * half));
        }

        private void Church(Vec2 at, Vec2 way, double wide, double long_)
        {
            if (Build(at, way, long_, wide, 0.75 * wide, BuildingKind.Church))
            {
                Build(At(way, (long_ + (0.7 * wide)) / 2, 0, at), way, 0.7 * wide, 0.7 * wide, 1.7 * wide, BuildingKind.Steeple, crowded: true);
            }
        }

        private readonly List<Vec2[]> _streets = [];

        private void Avenue(Vec2[] way, double width)
        {
            _streets.Add(way);
            Streets.Add(Paved(way, width));
            for (int k = 1; k < way.Length; k++)
            {
                _avenues.Add((way[k - 1], way[k], width / 2));
            }
        }

        private Road Paved(Vec2[] way, double width) => new([.. way.Select(Map)], width);

        // Houses along one side of a street: in town shoulder to shoulder, in a village each in its yard, some with a barn
        // behind. `thin`: how quickly they thin out along it, per metre.
        private void Row(Vec2[] street, int side, bool town, double thin)
        {
            double gone = 0;
            for (int k = 1; k < street.Length; k++)
            {
                (Vec2 a, Vec2 b) = (street[k - 1], street[k]);
                double length = Math.Sqrt(a.DistanceSquaredTo(b));
                var way = new Vec2((b.X - a.X) / length, (b.Y - a.Y) / length);
                for (double x = _rng.NextDouble(2, 5); x < length - 5;)
                {
                    bool gable = !town && _rng.Chance(0.3); // its narrow end to the street
                    double wide = town ? _rng.NextDouble(5.5, 9.5) : gable ? 6.5 : _rng.NextDouble(9, 14), deep = town ? _rng.NextDouble(9, 13) : gable ? _rng.NextDouble(9, 13) : 6.5;
                    double back = town ? 4.2 : _rng.NextDouble(5, 9);
                    if (_rng.NextDouble() > ((gone + x) * thin) + (town ? 0.02 : 0.12))
                    {
                        Vec2 at = At(way, x + (wide / 2), side * (back + (deep / 2)), a);
                        bool built = gable ? Build(at, new Vec2(-way.Y, way.X), deep, wide, 2.8, BuildingKind.Cottage)
                            : Build(at, way, wide, deep, town ? _rng.NextDouble(4.5, 8.5) : 2.8, town ? BuildingKind.House : BuildingKind.Cottage);
                        if (built && !town && _rng.Chance(0.35))
                        {
                            Build(At(way, x + (wide / 2) + 3, side * (back + deep + 13), a), way, _rng.NextDouble(8, 14), 7, 3.2, BuildingKind.Cottage);
                        }
                    }
                    x += wide + (town ? thin > 0 ? _rng.NextDouble(0, 9) : 0.3 : _rng.NextDouble(5, 16));
                }
                gone += length;
            }
        }

        // Puts up a building where there is room on dry ground that is not too steep; `crowded`: whatever stands there.
        private bool Build(Vec2 at, Vec2 way, double wide, double deep, double high, BuildingKind kind, bool crowded = false)
        {
            double half = Math.Min(wide, deep) / 2;
            if (!crowded && (_avenues.Exists(street => Away(at, street.A, street.B) < street.Half + half) || Around(at).Any(other => Overlap(at, way, wide, deep, other))))
            {
                return false;
            }
            Vec2 map = Map(at);
            Site site = detail.SiteAt(map.X, map.Y, true);
            if (!site.Dry || site.Bank < 4 + half || site.Metres < 1.5 || site.Slope > 0.45)
            {
                return false;
            }
            (int, int) square = ((int)Math.Floor(at.X / Square), (int)Math.Floor(at.Y / Square));
            (_built.TryGetValue(square, out var there) ? there : _built[square] = []).Add((at, way, wide, deep));
            (Walls walls, Roof roof) = materials.Next(_made, kind);
            if (kind is BuildingKind.Cottage or BuildingKind.House)
            {
                // How high each can be built, and is worth heating; stilts lift it.
                high = walls switch { Walls.Turf => 2.1, Walls.Log => Math.Min(high, 5.4), Walls.Earth => Math.Min(high, 6.2), Walls.Reed => Math.Min(high, 4.2) + 1.1, _ => high };
            }
            Buildings.Add(new Building(map, way, wide, deep, high, kind, (byte)_rng.NextInt(256), walls, roof));
            return true;
        }

        private IEnumerable<(Vec2 At, Vec2 Way, double Width, double Depth)> Around(Vec2 at)
        {
            (int i, int j) = ((int)Math.Floor(at.X / Square), (int)Math.Floor(at.Y / Square));
            for (int k = 0; k < 9; k++)
            {
                if (_built.TryGetValue((i + (k % 3) - 1, j + (k / 3) - 1), out var there))
                {
                    foreach (var building in there)
                    {
                        yield return building;
                    }
                }
            }
        }

        // Whether two rectangles overlap: none of their four directions tells them apart.
        private static bool Overlap(Vec2 at, Vec2 way, double wide, double deep, (Vec2 At, Vec2 Way, double Width, double Depth) other)
        {
            (double x, double y) = (other.At.X - at.X, other.At.Y - at.Y);
            double along = Math.Abs((way.X * other.Way.X) + (way.Y * other.Way.Y)), across = Math.Abs((way.X * other.Way.Y) - (way.Y * other.Way.X));
            bool Apart(Vec2 axis, double own, double theirs) => Math.Abs((x * axis.X) + (y * axis.Y)) > ((own + theirs) / 2) - 0.1;
            return !Apart(way, wide, (along * other.Width) + (across * other.Depth)) && !Apart(new Vec2(-way.Y, way.X), deep, (across * other.Width) + (along * other.Depth))
                && !Apart(other.Way, other.Width, (along * wide) + (across * deep)) && !Apart(new Vec2(-other.Way.Y, other.Way.X), other.Depth, (across * wide) + (along * deep));
        }

        // How far the wall stands from the middle, looking this way.
        private double Reach(Vec2 way) => place.Radius * (1 + (0.15 * _noise.Sample(1.1 * way.X, 1.1 * way.Y)));

        private bool Inside(Vec2 at, double margin)
        {
            double far = Math.Max(Length(at), 1e-6);
            return far < Reach(new Vec2(at.X / far, at.Y / far)) - margin;
        }

        private bool Dry(Vec2 at)
        {
            Vec2 map = Map(at);
            return detail.SiteAt(map.X, map.Y, true).Dry;
        }

        private double Height(Vec2 way, double far)
        {
            Vec2 at = Map(new Vec2(way.X * far, way.Y * far));
            Site site = detail.SiteAt(at.X, at.Y, true);
            return site.Dry ? site.Metres : double.MinValue;
        }

        private Vec2 Map(Vec2 at) => new(place.At.X + (at.X / Unit), place.At.Y + (at.Y / Unit));

        // The point so far along `way` from `from`, and so far to its side.
        private static Vec2 At(Vec2 way, double along, double aside, Vec2 from = default) => new(from.X + (along * way.X) - (aside * way.Y), from.Y + (along * way.Y) + (aside * way.X));

        private static double Length(Vec2 v) => Math.Sqrt((v.X * v.X) + (v.Y * v.Y));

        // The way at a share of a full turn, near enough evenly.
        private static Vec2 Round(double turn)
        {
            int quarter = (int)Math.Floor(4 * turn);
            double u = (4 * turn) - quarter, s = u * (0.7854 + (0.2146 * u * u)), x = (1 - (s * s)) / (1 + (s * s)), y = 2 * s / (1 + (s * s));
            return (quarter & 3) switch { 0 => new(x, y), 1 => new(-y, x), 2 => new(-x, -y), _ => new(y, -x) };
        }
    }

    // Distance of a point from the line between a and b.
    internal static double Away(Vec2 at, Vec2 a, Vec2 b)
    {
        (double dx, double dy) = (b.X - a.X, b.Y - a.Y);
        double t = Math.Clamp((((at.X - a.X) * dx) + ((at.Y - a.Y) * dy)) / Math.Max((dx * dx) + (dy * dy), 1e-12), 0, 1);
        return Math.Sqrt(at.DistanceSquaredTo(new Vec2(a.X + (t * dx), a.Y + (t * dy))));
    }
}
