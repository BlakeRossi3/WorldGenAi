using System.Collections.Concurrent;
using Chronicler.Core.Random;
using Chronicler.Geometry;
using Chronicler.Worldgen;

namespace Chronicler.Peoples;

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
            var plot = new Plot(_detail, place, MaterialsOf(place), _springs.Any(at => at.DistanceSquaredTo(place.At) < 0.6 * Parish * Parish));
            if (place.Kind == SettlementKind.Village)
            {
                plot.Village();
            }
            else if (place.Kind == SettlementKind.Mine)
            {
                plot.Mine();
            }
            else
            {
                double near = place.Radius / Unit * 1.4;
                plot.Town([.. Roads.SelectMany(road => new[] { road.Points, [.. road.Points.Reverse()] }).Where(way => way[0].DistanceSquaredTo(place.At) < near * near)]);
            }
            return new Plan(plot.Buildings, plot.Streets);
        });
    }

    // A settlement as it is built, in metres east and south of its middle.
    private sealed partial class Plot(TerrainDetail detail, Settlement place, Materials materials, bool brine = false)
    {
        private const int Square = 32; // metres
        private readonly Pcg32 _rng = new(place.Key, 3);
        private readonly Pcg32 _made = new(place.Key, 7);
        private readonly Pcg32 _wards = new(place.Key, 17);
        private readonly Pcg32 _out = new(place.Key, 23);
        private readonly Pcg32 _commons = new(place.Key, 31);
        private readonly Dictionary<(int, int), List<(Vec2 At, Vec2 Way, double Width, double Depth)>> _built = [];
        private readonly List<(Vec2 A, Vec2 B, double Half)> _avenues = []; // no house stands on these

        public List<Building> Buildings { get; } = [];

        public List<Road> Streets { get; } = [];

        // Puts up a building where there is room on dry ground that is not too steep; `crowded`: whatever stands there; `like`: of the
        // same make as this one; `look`: its number, if it has a meaning.
        private bool Build(Vec2 at, Vec2 way, double wide, double deep, double high, BuildingKind kind, bool crowded = false, Building? like = null, byte? look = null)
        {
            if ((!crowded && !Free(at, way, wide, deep)) || !Buildable(at, Math.Min(wide, deep) / 2, out Vec2 map, kind is BuildingKind.Pond or BuildingKind.Salt ? 0.3 : 1.5))
            {
                return false;
            }
            (int, int) square = ((int)Math.Floor(at.X / Square), (int)Math.Floor(at.Y / Square));
            (_built.TryGetValue(square, out var there) ? there : _built[square] = []).Add((at, way, wide, deep));
            (Walls walls, Roof roof) = like is { } whole ? (whole.Walls, whole.Roof) : materials.Next(_made, kind);
            if (kind is BuildingKind.Cottage or BuildingKind.House)
            {
                // How high each can be built, and is worth heating; stilts lift it.
                high = walls switch { Walls.Turf => 2.1, Walls.Log => Math.Min(high, 5.4), Walls.Earth => Math.Min(high, 6.2), Walls.Reed => Math.Min(high, 4.2) + 1.1, _ => high };
            }
            Buildings.Add(new Building(map, way, wide, deep, high, kind, like?.Look ?? look ?? (byte)_rng.NextInt(Part), walls, roof, materials.Tint));
            return true;
        }

        // Whether no street and no other building is there.
        private bool Free(Vec2 at, Vec2 way, double wide, double deep) =>
            !_avenues.Exists(street => Away(at, street.A, street.B) < street.Half + (Math.Min(wide, deep) / 2)) && !Around(at).Any(other => Overlap(at, way, wide, deep, other));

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

        private const double Steepest = 0.45; // ground that is built on

        // Whether a building with this much ground around its middle can stand there.
        private bool Buildable(Vec2 at, double half, out Vec2 map, double lowest = 1.5)
        {
            map = Map(at);
            Site site = detail.SiteAt(map.X, map.Y, true);
            return site.Dry && site.Bank >= 4 + half && site.Metres >= lowest && site.Slope <= Steepest;
        }

        // What everyone shares on a square or green: a well where there is room, in a great one a cross on steps, and trees at the sides.
        private void Commons(Vec2 middle, Vec2 way, double reach, bool cross = false)
        {
            bool Somewhere(double size, double high, BuildingKind kind, out Vec2 at)
            {
                at = default;
                bool found = false;
                for (int k = 0; k < 12 && !found; k++)
                {
                    at = At(way, _commons.NextDouble(-reach, reach), 0.6 * _commons.NextDouble(-reach, reach), middle);
                    found = Free(at, way, size + 4, size + 4) && Build(at, way, size, size, high, kind, look: Part);
                }
                return found;
            }
            if (cross && Somewhere(4.4, 0.4, BuildingKind.Rock, out Vec2 steps))
            {
                foreach ((double size, double high) in new[] { (3.2, 0.8), (2.0, 1.2), (0.5, 5.5) })
                {
                    Build(steps, way, size, size, high, BuildingKind.Rock, crowded: true, look: Part);
                }
            }
            Somewhere(2.4, 2.5, BuildingKind.Shaft, out _);
            for (int k = _commons.NextInt(4); k > 0; k--)
            {
                Somewhere(7, 12, BuildingKind.Fruit, out _);
            }
        }

        // A fence around a rectangle, open towards the front.
        private void Fenced(Vec2 middle, Vec2 way, double wide, double deep)
        {
            Build(At(way, 0, deep / 2, middle), way, wide, 0.3, 1.2, BuildingKind.Fence);
            foreach (int side in new[] { -1, 1 })
            {
                Build(At(way, side * wide / 2, 0, middle), new Vec2(-way.Y, way.X), deep, 0.3, 1.2, BuildingKind.Fence);
                Build(At(way, side * wide * 0.3, -deep / 2, middle), way, 0.4 * wide, 0.3, 1.2, BuildingKind.Fence);
            }
        }

        private void Avenue(Vec2[] way, double width)
        {
            Streets.Add(Paved(way, width));
            for (int k = 1; k < way.Length; k++)
            {
                _avenues.Add((way[k - 1], way[k], width / 2));
            }
        }

        private Road Paved(Vec2[] way, double width) => new([.. way.Select(Map)], width);

        private Vec2 Map(Vec2 at) => new(place.At.X + (at.X / Unit), place.At.Y + (at.Y / Unit));

        // The point so far along `way` from `from`, and so far to its side.
        private static Vec2 At(Vec2 way, double along, double aside, Vec2 from = default) => new(from.X + (along * way.X) - (aside * way.Y), from.Y + (along * way.Y) + (aside * way.X));

        private static double Length(Vec2 v) => Math.Sqrt((v.X * v.X) + (v.Y * v.Y));

        private static Vec2 Direction(Vec2 v) => Towards(default, v);

        // The way at a share of a full turn, near enough evenly.
        public static Vec2 Round(double turn)
        {
            int quarter = (int)Math.Floor(4 * turn);
            double u = (4 * turn) - quarter, s = u * (0.7854 + (0.2146 * u * u)), x = (1 - (s * s)) / (1 + (s * s)), y = 2 * s / (1 + (s * s));
            return (quarter & 3) switch { 0 => new(x, y), 1 => new(-y, x), 2 => new(-x, -y), _ => new(y, -x) };
        }
    }

    // The way from one point to another, a unit vector.
    private static Vec2 Towards(Vec2 from, Vec2 to)
    {
        double far = Math.Max(from.DistanceTo(to), 1e-9);
        return new Vec2((to.X - from.X) / far, (to.Y - from.Y) / far);
    }

    // Distance of a point from the line between a and b.
    internal static double Away(Vec2 at, Vec2 a, Vec2 b)
    {
        (double dx, double dy) = (b.X - a.X, b.Y - a.Y);
        double t = Math.Clamp((((at.X - a.X) * dx) + ((at.Y - a.Y) * dy)) / Math.Max((dx * dx) + (dy * dy), 1e-12), 0, 1);
        return at.DistanceTo(new Vec2(a.X + (t * dx), a.Y + (t * dy)));
    }
}
