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
    /// <summary>A fence, hedge or garden wall.</summary>
    Fence,
    /// <summary>A market stall under an awning.</summary>
    Stall,
    /// <summary>A haystack.</summary>
    Stack,
    /// <summary>Beds of vegetables.</summary>
    Garden,
    /// <summary>A heap of spoil, as steep as spoil lies.</summary>
    Heap,
    /// <summary>A windlass over the shaft of a mine, under a small roof.</summary>
    Shaft,
    /// <summary>A windmill, without its sails.</summary>
    Windmill = 15,
    /// <summary>The sails of a windmill, their height that of the axle.</summary>
    Sails,
    /// <summary>The wheel of a water mill, its height that of the axle.</summary>
    Wheel,
    /// <summary>A block of cut stone.</summary>
    Rock,
    /// <summary>A quarry, its height that of the pit's floor below the ground.</summary>
    Pit,
    /// <summary>A stack of wood that turns to charcoal under turf; what is left of an old one if it has no height.</summary>
    Clamp = 25,
    /// <summary>A furnace for ore; a wide one burns bricks.</summary>
    Furnace,
    /// <summary>A rack of poles for drying fish.</summary>
    Rack,
    /// <summary>Cut wood in a stack.</summary>
    Logs,
    /// <summary>A tree in an orchard.</summary>
    Fruit,
    /// <summary>A row of vines.</summary>
    Vines,
    /// <summary>A clay pit full of water.</summary>
    Pond,
    /// <summary>What a village puts up for its feasts: a fire or a pole, or, if narrow, a table.</summary>
    Feast,
    /// <summary>A stall of a town's yearly fair.</summary>
    Fair = 34,
    /// <summary>A white heap of salt.</summary>
    Salt,
    /// <summary>A whole town, on tiles that don't show its houses: what most of them are made of.</summary>
    Town = 37,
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
/// <param name="Tint">Which of 16 colours of clay and limewash its country uses (buildings.ts).</param>
public readonly record struct Building(Vec2 At, Vec2 Way, double Width, double Depth, double Height, BuildingKind Kind, byte Look, Walls Walls, Roof Roof, byte Tint = 0);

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
        private readonly Dictionary<(int, int), List<(Vec2 At, Vec2 Way, double Width, double Depth)>> _built = [];
        private readonly List<(Vec2 A, Vec2 B, double Half)> _avenues = []; // no house stands on these

        public List<Building> Buildings { get; } = [];

        public List<Road> Streets { get; } = [];

        public void Village()
        {
            // The street runs along the slope, bending a little. It may part around a green, or meet others in the middle.
            Site site = detail.SiteAt(place.At.X, place.At.Y, true);
            Vec2 way = site.Slope > 0.02 ? new Vec2(-site.South / site.Slope, site.East / site.Slope) : Round(_rng.NextDouble()), aside = new(-way.Y, way.X);
            double long_ = place.Radius, form = _rng.NextDouble(), green = form < 0.4 ? _rng.NextDouble(16, 26) : 0;
            var streets = new List<Vec2[]>();
            if (green > 0)
            {
                foreach (int side in new[] { -1, 1 })
                {
                    streets.Add([.. Enumerable.Range(-5, 11).Select(k => At(way, k / 5.0 * long_, side * green * (1 - (k * k / 25.0))))]);
                }
                Church(At(way, _rng.NextDouble(-0.3, 0.1) * long_, 0), way, 7, 15);
            }
            else
            {
                streets.Add(Street(way, long_, -1));
                if (form > 0.8)
                {
                    streets.Add(Street(At(way, 0.6, 0.8), 0.8 * long_, 0));
                    streets.Add(Street(At(way, -0.5, -0.87), 0.8 * long_, 0));
                }
                else if (long_ > 95)
                {
                    streets.Add(Street(aside, 0.75 * long_, _rng.Chance(0.5) ? -1 : 0));
                }
            }
            foreach (Vec2[] street in streets)
            {
                Avenue(street, 4);
            }
            if (green == 0 && long_ > 60 && _rng.Chance(0.75))
            {
                Church(At(way, _rng.NextDouble(10, 30), 24), way, 7, 15);
            }
            for (int k = 0; k < streets.Count; k++)
            {
                for (int side = -1; side <= 1; side += 2)
                {
                    if (green == 0 || side == (2 * k) - 1) // nobody builds on the green
                    {
                        Crofts(streets[k], side);
                    }
                }
            }
            // Farms out in the fields: house, barn and stable around a yard.
            for (int k = _rng.NextInt(2, 6); k > 0; k--)
            {
                Farm(At(Round(_rng.NextDouble()), _rng.NextDouble(0.35, 0.8) * place.Fields, 0), Round(_rng.NextDouble()));
            }
            Mills(0.35 * place.Fields, 0.8 * place.Fields, 1);
            Trades();
        }

        private void Farm(Vec2 farm, Vec2 front)
        {
            if (Build(farm, front, 13, 7, 3, BuildingKind.Cottage))
            {
                Build(At(front, 13, 14, farm), new Vec2(-front.Y, front.X), 17, 8, 3.5, BuildingKind.Cottage);
                Build(At(front, -11, 13, farm), new Vec2(-front.Y, front.X), 10, 6, 2.6, BuildingKind.Cottage);
                Build(At(front, 5, 32, farm), front, 5, 5, 3, BuildingKind.Stack);
                Fenced(At(front, 1, 12, farm), front, 42, 36);
            }
        }

        public void Mine()
        {
            Vec2 way = Round(_rng.NextDouble());
            Avenue(Street(way, place.Radius, -1), 4);
            for (int k = 0, shafts = 1 + (int)(place.Radius / 45); k < shafts; k++)
            {
                Vec2 at = At(way, (k - ((shafts - 1) / 2.0)) * 45, _rng.Chance(0.5) ? 14 : -14);
                Build(at, way, 4, 4, 2.6, BuildingKind.Shaft);
                // What comes up is tipped as near as it can be, heap on heap.
                for (int n = 0; n < 7; n++)
                {
                    Vec2 out_ = Round((n + _rng.NextDouble()) / 7);
                    double wide = _rng.NextDouble(8, 19);
                    Vec2 heap = At(out_, 6 + (0.75 * wide), 0, at);
                    if (Build(heap, Round(_rng.NextDouble()), wide, wide, 0.1, BuildingKind.Heap))
                    {
                        for (int tip = 0; tip < 4; tip++)
                        {
                            double less = wide * _rng.NextDouble(0.6, 0.95);
                            Build(At(Round((tip + _rng.NextDouble()) / 4), 0.3 * wide, 0, heap), Round(_rng.NextDouble()), less, less * _rng.NextDouble(0.7, 1), 0.1, BuildingKind.Heap, crowded: true);
                        }
                    }
                }
            }
            for (int k = 0; k < 9; k++)
            {
                Build(At(way, _rng.NextDouble(-0.95, 0.95) * place.Radius, _rng.Chance(0.5) ? 9 : -9), way, _rng.NextDouble(6, 9), 5, 2.4, BuildingKind.Cottage);
            }
            Smelters(way);
        }

        // Holdings along one side of a village street: a house, often a barn behind it, and a long fenced croft.
        private void Crofts(Vec2[] street, int side)
        {
            const double Deep = 46; // metres from the street to the back of the crofts
            for (int k = 1; k < street.Length; k++)
            {
                (Vec2 a, Vec2 b) = (street[k - 1], street[k]);
                double length = Math.Sqrt(a.DistanceSquaredTo(b));
                var way = new Vec2((b.X - a.X) / length, (b.Y - a.Y) / length);
                int plots = Math.Max(1, (int)Math.Round(length / _rng.NextDouble(17, 24)));
                double wide = length / plots;
                for (int plot = 0; plot < plots; plot++)
                {
                    double x = (plot + 0.5) * wide, back = _rng.NextDouble(4, 7);
                    Vec2 Spot(double along, double off) => At(way, x + along, side * off, a);
                    bool gable = _rng.Chance(0.35); // its narrow end to the street
                    double deep = gable ? _rng.NextDouble(10, 13) : 6.5;
                    if (_rng.Chance(0.12) || !(gable ? Build(Spot(-0.15 * wide, back + (deep / 2)), new Vec2(-way.Y, way.X), deep, 6.5, 2.8, BuildingKind.Cottage)
                        : Build(Spot(0, back + (deep / 2)), way, Math.Min(wide - 4, _rng.NextDouble(9, 13)), deep, 2.8, BuildingKind.Cottage)))
                    {
                        continue;
                    }
                    if (_rng.Chance(0.55))
                    {
                        Build(Spot(0.22 * wide, back + deep + 9), new Vec2(-way.Y, way.X), _rng.NextDouble(8, 12), 6, 3, BuildingKind.Cottage);
                    }
                    if (_rng.Chance(0.3))
                    {
                        Build(Spot(-0.25 * wide, back + deep + _rng.NextDouble(10, 18)), way, 4.5, 4.5, 2.6, BuildingKind.Stack);
                    }
                    double end = Deep - _rng.NextDouble(0, 5), beds = _rng.NextDouble(8, 15);
                    Build(Spot(0, end - 2 - (beds / 2)), way, wide - 5, beds, 0.15, BuildingKind.Garden);
                    Build(Spot(wide / 2, (3 + end) / 2), new Vec2(-way.Y, way.X), end - 3, 0.3, 1.2, BuildingKind.Fence);
                    Build(Spot(0, end), way, wide - 1, 0.3, 1.2, BuildingKind.Fence);
                }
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

        // A bending street through the middle, or from it.
        private Vec2[] Street(Vec2 way, double long_, int from)
        {
            double bend = _rng.NextDouble(-0.25, 0.25) * long_;
            return [.. Enumerable.Range(4 * from, 5 - (4 * from)).Select(k => At(way, k / 4.0 * long_, bend * k * k / 16))];
        }

        public void Town(Vec2[][] roads)
        {
            double radius = place.Radius, keep = _keep;
            bool great = place.Kind != SettlementKind.Town, walled = great || _rng.Chance(0.7);
            Survey();
            // Roads come in by the gates and run to the market, a little crooked.
            Vec2[][] outside = [.. roads.Select(road => road.Take(12).Select(at => new Vec2((at.X - place.At.X) * Unit, (at.Y - place.At.Y) * Unit)).ToArray())];
            List<Vec2> gates = [.. outside.Select(road => new Vec2(road[0].X / Length(road[0]), road[0].Y / Length(road[0]))).Select(way => new Vec2(way.X * Reach(way), way.Y * Reach(way)))];
            // The market is long, along the greatest road; the church stands at its end.
            Vec2 along = place.Laid is { } main ? main : gates.Count > 0 ? new Vec2(gates[0].X / Length(gates[0]), gates[0].Y / Length(gates[0])) : Round(_rng.NextDouble());
            (int count, double step, double nave, double long_) = great ? (radius > 500 ? 5 : radius > 300 ? 4 : 3, 56, Math.Clamp(0.022 * radius, 8, 13), Math.Clamp(0.17 * radius, 48, 104)) : (2, 42, 9, 24);
            step = place.Laid is null ? step : Pitch;
            // Or it lies broad where the roads meet.
            bool broad = count > 2 && _out.Chance(0.4);
            int length = broad ? 2 : count;
            double end_ = (length - 1) * step / 2;
            for (int k = 0; k < count; k++)
            {
                _sites.Add((At(along, ((k % length) - ((length - 1) / 2.0)) * step, k / length * 48 * (1 - (k / length % 2 * 2))), Market));
            }
            Vec2 castle = default;
            if (_wards.Chance(great ? 0.8 : 0.5)) // some are ruled by their merchants
            {
                Vec2 hill = Enumerable.Range(0, 16).Select(k => Round(k / 16.0)).Where(way => gates.TrueForAll(gate => (gate.X * way.X) + (gate.Y * way.Y) < 0.85 * Length(gate)))
                    .DefaultIfEmpty(along).MaxBy(way => Height(way, 0.8 * Reach(way)));
                castle = new(hill.X * ((0.98 * Reach(hill)) - (1.4 * keep)), hill.Y * ((0.98 * Reach(hill)) - (1.4 * keep)));
                _sites.Add((castle, Castled));
            }
            // The cathedral at its end, or in a close of its own; other squares, and houses of monks in their gardens.
            (Vec2 At, Vec2 Way)? second = null;
            Vec2 see = At(along, end_, 0), seeWay = new(-along.X, -along.Y);
            if (great && _out.Chance(0.6))
            {
                Vec2 out_ = Round(_out.NextDouble());
                Vec2 spot = Snapped(At(out_, _out.NextDouble(0.35, 0.6) * Reach(out_), 0), along, count);
                seeWay = place.Laid is null ? Round(_out.NextDouble()) : along;
                if (Cleared(spot, seeWay, long_ > 80 ? 3 : 2, Close))
                {
                    see = spot;
                }
                else
                {
                    seeWay = new(-along.X, -along.Y);
                }
            }
            if (place.Laid is null && place.Growth == Growth.Twin)
            {
                // The other town, with a market and a church of its own.
                Vec2 out_ = Enumerable.Range(0, 48).Select(k => Round(k / 48.0)).MaxBy(way => Reach(way)), twin = At(out_, 0.64 * Reach(out_), 0), cross = new(-out_.Y, out_.X);
                Cleared(twin, cross, 2, Market);
                Vec2 minster = At(out_, 0.64 * Reach(out_) + 62, 0);
                if (Cleared(minster, cross, 1, Close))
                {
                    second = (minster, cross);
                }
                Faced([.. Enumerable.Range(0, 25).Select(k => At(Round(k / 24.0), 0.3 * radius, 0, twin)).Where(at => Inside(at, 20))], 5.5);
            }
            for (int k = great ? 2 + (int)(radius / 170) : _out.NextInt(2); k > 0; k--)
            {
                // Beasts are sold inside a gate, fish by the water, corn and cloth where there is room.
                Vec2 out_ = k % 2 == 0 && gates.Count > 0 ? gates[_out.NextInt(gates.Count)] : Round(_out.NextDouble());
                out_ = new(out_.X / Length(out_), out_.Y / Length(out_));
                double far = k % 2 == 0 ? Reach(out_) - 90 : _out.NextDouble(0.45, 0.8) * Reach(out_);
                Cleared(Snapped(At(out_, far, 0), along, count), place.Laid ?? (_out.Chance(0.5) ? out_ : new(-out_.Y, out_.X)), _out.NextInt(1, 4), Market);
            }
            Vec2 Stalls(Vec2 towards) => _sites.Where(site => site.Use == Market).MinBy(site => site.At.DistanceSquaredTo(towards)).At;
            var through = new List<Vec2>(); // where streets pass the old wall
            void Radial(Vec2 end, double width)
            {
                double off = Length(end), bend = _rng.NextDouble(-0.12, 0.12) * off;
                var out_ = new Vec2(end.X / off, end.Y / off);
                Vec2[] street = [At(out_, 0.6 * 56, 0, Stalls(end)), At(out_, 0.4 * off, bend), At(out_, 0.75 * off, 0.7 * bend), end];
                Faced(street, width);
                through.Add(Leaves(street));
            }
            if (place.Laid is not null)
            {
                Grid(along, gates, count);
            }
            else
            {
                gates.ForEach(gate => Radial(gate, Road.Street));
            }
            if (great && place.Laid is null && place.Growth is Growth.Round or Growth.OneSided)
            {
                // Where the first wall stood, a street runs around the old town.
                Faced([.. Enumerable.Range(0, 25).Select(k => Round(k / 24.0)).Select(way => At(way, Reach(way, Old), 0))], 5.5);
            }
            // Lesser streets lead where no road does.
            var ends = gates.ToList();
            for (int k = place.Laid is not null ? 0 : place.Kind switch { SettlementKind.Capital => 6, SettlementKind.City => 4, _ => 2 }; k > 0; k--)
            {
                double Near(Vec2 way) => ends.Count == 0 ? 0 : ends.Max(end => ((end.X * way.X) + (end.Y * way.Y)) / Length(end));
                Vec2 free = Enumerable.Range(0, 24).Select(n => Round((n + _rng.NextDouble()) / 24)).MinBy(Near);
                ends.Add(At(free, Reach(free) - 12, 0));
                if (castle == default || ends[^1].DistanceSquaredTo(castle) > 4 * keep * keep)
                {
                    Radial(ends[^1], 5);
                }
            }
            for (int k = 0; k < outside.Length; k++)
            {
                Vec2[] road = [gates[k], .. outside[k]];
                Avenue(road, Road.Gate);
                Suburb(road);
            }
            // Past the old wall a lord may have laid out a new town, all in straight streets, on one side of the old.
            Vec2 newer = Round(_wards.NextDouble());
            bool grew = great && place.Laid is null && _wards.Chance(0.6);
            bool New(Vec2 at) => grew && (at.X * newer.X) + (at.Y * newer.Y) > 0.25 * Length(at) && !Inside(at, -14, Old);
            for (int i = 0; grew && i * Pitch < 2 * place.Radius; i++)
            {
                for (int j = (int)(-2 * place.Radius / 46); j < 2 * place.Radius / 46; j++)
                {
                    Vec2 at = At(newer, i * Pitch, j * 46);
                    if (New(at) && Inside(at, 12) && Room(at, 38))
                    {
                        _sites.Add((at, 0));
                    }
                }
            }
            // The rest fills up outwards from the market, in blocks that grow larger.
            double grain = _wards.NextDouble(0.85, 1.5);
            for (double ring = 30; place.Laid is null && ring < _far.Max(); ring += 30)
            {
                double turn = _rng.NextDouble(), size = (_rng.NextDouble(42, 58) + (14 * ring / radius)) * grain;
                for (int k = 0, around = (int)(6.28 * ring / 22); k < around; k++)
                {
                    Vec2 way = Round(turn + ((k + _rng.NextDouble(-0.3, 0.3)) / around)), at = At(way, ring + _rng.NextDouble(-8, 8), 0);
                    if (!New(at) && Inside(at, 16) && Room(at, size))
                    {
                        _sites.Add((at, _rng.Chance(0.06) ? Churchyard : 0));
                    }
                }
            }
            Wards(great);
            if (castle != default)
            {
                Castle(castle, new Vec2(castle.X / Length(castle), castle.Y / Length(castle)), keep);
            }
            if (great)
            {
                Cathedral(see, seeWay, nave, long_);
                if (second is { } minster)
                {
                    Cathedral(minster.At, minster.Way, 0.75 * nave, Math.Min(0.75 * long_, 62));
                }
            }
            else
            {
                Church(At(along, end_ - (0.25 * long_), 0), along, nave, long_);
            }
            for (int k = 0; k < _sites.Count; k++)
            {
                Block(k);
            }
            // Stalls in rows, and the hall where the market is held.
            Vec2 other = At(along, -end_ - 4, 0);
            if (great && _wards.Chance(0.6))
            {
                // The hall of the guilds, and the bell that tells the hours over it.
                Build(other, along, 12 + (4 * count), 12, 9, BuildingKind.Church);
                Build(At(along, -10 - (2 * count), 0, other), along, 7.5, 7.5, _wards.NextDouble(30, 48), BuildingKind.Keep, crowded: true, look: Part);
            }
            else
            {
                Build(other, along, 9 + (3 * count), 9, 5.5, BuildingKind.House);
            }
            foreach ((Vec2 at, _) in _sites.Where(site => site.Use == Market).Skip(count))
            {
                Vec2 way = Round(_out.NextDouble());
                if (_out.Chance(0.4))
                {
                    Church(At(way, 6, 0, at), way, _out.NextDouble(6.5, 8), _out.NextDouble(14, 20));
                }
                for (int k = 0; k < 9; k++)
                {
                    Build(At(way, ((k / 3) - 1) * 6.5, ((k % 3) - 1) * 8, at), way, 3.4, 2.6, 2.1, BuildingKind.Stall);
                }
            }
            for (int k = 0; k < 16 * length; k++)
            {
                if (_rng.Chance(0.7))
                {
                    Build(At(along, 14 + (k / 4 * 5.5), ((k % 4) - 1.5) * 7.5, other), along, 3.4, 2.6, 2.1, BuildingKind.Stall);
                }
            }
            if (walled)
            {
                Ring(gates, great ? 9 : 7);
                if (great && place.Laid is null && place.Growth is not Growth.Star && _wards.Chance(0.6))
                {
                    Ring(through, 7, Old);
                }
            }
            Jetties();
            Outside(great);
            Mills(500, 900, great ? 5 : 2);
            if (materials.Great == Walls.Stone)
            {
                Quarry();
            }
            Trades();
        }

        private const int Main = 1, Market = 2, Castled = 3, Churchyard = 4, Gardens = 5, Rich = 6, Close = 7; // what blocks are for; 0: houses
        private const double Old = 0.5; // the share of its radius that the first town had
        private readonly Settlement _first = place with { Outline = [], Radius = Old * place.Radius };
        private readonly List<(Vec2 At, int Use)> _sites = []; // the middles of the blocks
        private readonly double _keep = place.Kind == SettlementKind.Town ? 22 : Math.Clamp((0.065 + (0.05 * ((place.Key >> 44) % 16) / 15)) * place.Radius, 30, 66); // half the width of its castle, metres
        private readonly double _core = place.Radius > 300 ? 5.0 * ((place.Key >> 48) % 16) / 15 : 0; // how much higher than elsewhere houses are built where ground is dear, metres
        private const byte Part = 255; // the look of what belongs to a greater building

        // No quarter is like the next: gardens and orchards where walls took in more than was ever built on, the rich in wide houses around courts,
        // and in some towns families that build towers against each other.
        private void Wards(bool great)
        {
            double green = _wards.NextDouble(), rich = great ? _wards.NextDouble(0.12, 0.32) : 0.1;
            List<(Vec2 At, double Far)> gardens = [.. Enumerable.Range(0, green < 0.25 ? 0 : (int)(6 * green)).Select(_ => Round(_wards.NextDouble()))
                .Select(way => (At(way, _wards.NextDouble(0.62, 0.95) * Reach(way), 0), _wards.NextDouble(0.14, 0.34) * place.Radius))];
            Vec2 court = Round(_wards.NextDouble());
            court = At(court, _wards.NextDouble(0.3, 0.6) * Reach(court), 0);
            for (int k = 0; k < _sites.Count; k++)
            {
                (Vec2 at, int use) = _sites[k];
                if (use == 0)
                {
                    _sites[k] = (at, gardens.Exists(garden => garden.At.DistanceSquaredTo(at) < garden.Far * garden.Far) ? Gardens
                        : court.DistanceSquaredTo(at) < rich * rich * place.Radius * place.Radius ? Rich : 0);
                }
            }
            if (great && materials.Great is Walls.Stone or Walls.Brick && _wards.Chance(0.4))
            {
                _towers = _wards.NextInt(8, 36);
            }
        }

        private readonly Pcg32 _out = new(place.Key, 23);

        // Keeps `many` blocks in a row clear for `use`, if none of them is taken.
        private bool Cleared(Vec2 at, Vec2 way, int many, int use)
        {
            Vec2[] all = [.. Enumerable.Range(0, many).Select(k => At(way, (k - ((many - 1) / 2.0)) * (place.Laid is null ? 46 : Pitch), 0, at))];
            if (!all.All(one => Inside(one, 34) && Room(one, 90) && Buildable(one, 4, out _)))
            {
                return false;
            }
            _sites.AddRange(all.Select(one => (one, use)));
            return true;
        }

        // The middle of the block of a laid-out town (Grid) that is nearest.
        private Vec2 Snapped(Vec2 at, Vec2 main, int markets)
        {
            if (place.Laid is null)
            {
                return at;
            }
            double x = markets % 2 == 0 ? Pitch / 2 : 0, u = (at.X * main.X) + (at.Y * main.Y), v = (at.Y * main.X) - (at.X * main.Y);
            return At(main, x + (Pitch * Math.Round((u - x) / Pitch)), 48 * Math.Round(v / 48));
        }

        private int _towers; // of its families, still to be built

        // A street with houses facing each other: each block along it has its mirror image on the other side.
        private void Faced(Vec2[] way, double width)
        {
            Avenue(way, width);
            double x = 12;
            for (int k = 1; k < way.Length; k++)
            {
                double length = Math.Sqrt(way[k - 1].DistanceSquaredTo(way[k]));
                var on = new Vec2((way[k].X - way[k - 1].X) / length, (way[k].Y - way[k - 1].Y) / length);
                for (; x < length; x += _rng.NextDouble(56, 74))
                {
                    (Vec2 left, Vec2 right) = (At(on, x, 27, way[k - 1]), At(on, x, -27, way[k - 1]));
                    if (Room(left, 42) && Room(right, 42) && Inside(left, 16) && Inside(right, 16))
                    {
                        _sites.AddRange([(left, Main), (right, Main)]);
                    }
                }
                x -= length;
            }
        }

        // Straight streets, crossing squarely: the main one passes the market, another crosses it there, and each gate has one that leads to them.
        private void Grid(Vec2 main, List<Vec2> gates, int markets)
        {
            const double Deep = 48; // of a block, across the main street
            double x = markets % 2 == 0 ? 0 : Pitch / 2, y = Deep / 2; // where the two cross
            double Along(Vec2 at) => (at.X * main.X) + (at.Y * main.Y);
            double Aside(Vec2 at) => (at.Y * main.X) - (at.X * main.Y);
            double long_ = Reach(main), back = Reach(new Vec2(-main.X, -main.Y)), left = Reach(new Vec2(-main.Y, main.X)), right = Reach(new Vec2(main.Y, -main.X));
            Avenue([At(main, 12 - back, y), At(main, long_ - 12, y)], Road.Street);
            Avenue([At(main, x, 12 - right), At(main, x, left - 12)], Road.Street);
            foreach (Vec2 gate in gates)
            {
                (double u, double v) = (Along(gate), Aside(gate));
                if (Math.Abs(u) * (left + right) > Math.Abs(v) * (long_ + back)) // by its short side
                {
                    double line = y + (Deep * Math.Round((v - y) / Deep));
                    Avenue([gate, At(main, 0.93 * u, line), At(main, x, line)], Road.Street);
                }
                else
                {
                    double line = x + (Pitch * Math.Round((u - x) / Pitch));
                    Avenue([gate, At(main, line, 0.93 * v), At(main, line, y)], Road.Street);
                }
            }
            for (int i = (int)(-2 * place.Radius / Pitch); i < 2 * place.Radius / Pitch; i++)
            {
                for (int j = (int)(-2 * place.Radius / Deep); j < 2 * place.Radius / Deep; j++)
                {
                    Vec2 at = At(main, x + ((i + 0.5) * Pitch), y + ((j + 0.5) * Deep));
                    if (Inside(at, 10) && Room(at, 40))
                    {
                        _sites.Add((at, j is 0 or -1 || i is 0 or -1 ? Main : _rng.Chance(0.03) ? Churchyard : 0));
                    }
                }
            }
        }

        private const double Pitch = 58; // how far apart the cross streets of a laid-out town are, metres

        private bool Room(Vec2 at, double apart) => _sites.TrueForAll(site => site.At.DistanceSquaredTo(at) > (site.Use == Castled ? ((1.4 * _keep) + 42) * ((1.4 * _keep) + 42) : apart * apart));

        // The block around a site: all that lies nearer to it than to any other, less half the street between them.
        private void Block(int k)
        {
            (Vec2 middle, int use) = _sites[k];
            var edges = new List<(Vec2 From, double Half)>(); // corners from the middle, and half the street along the edge that starts there
            foreach ((int x, int y) in new[] { (-1, -1), (1, -1), (1, 1), (-1, 1) })
            {
                edges.Add((new Vec2(90 * x, 90 * y), 0));
            }
            double off = Length(middle);
            for (int n = 0; n < _edge.Length; n++)
            {
                (Vec2 a, Vec2 b) = (_edge[n], _edge[(n + 1) % _edge.Length]);
                double length = Math.Sqrt(a.DistanceSquaredTo(b));
                if (length > 1 && Away(middle, a, b) < 100)
                {
                    var out_ = new Vec2((b.Y - a.Y) / length, (a.X - b.X) / length);
                    Clip(edges, out_, ((a.X - middle.X) * out_.X) + ((a.Y - middle.Y) * out_.Y) - 7, 2); // a lane runs along the wall
                }
            }
            foreach ((Vec2 at, int other) in _sites)
            {
                double apart = Math.Sqrt(at.DistanceSquaredTo(middle));
                if (apart is > 0 and < 180)
                {
                    double half = use == Market && other == Market ? 0 : use == Main && other == Main && apart < 55 ? 3.9 : 1.6 + (0.9 * ((int)apart % 2)); // 55: across a main street
                    Clip(edges, new Vec2((at.X - middle.X) / apart, (at.Y - middle.Y) / apart), (apart / 2) - half, half);
                }
            }
            if (edges.Count < 3)
            {
                return;
            }
            if (use == Market)
            {
                int rings = 1 + (int)(edges.Max(edge => Length(edge.From)) / 7);
                for (int ring = 0; ring < rings; ring++)
                {
                    double share = 0.95 * (1 - ((double)ring / rings));
                    Streets.Add(Paved([.. edges.Append(edges[0]).Select(edge => new Vec2(middle.X + (share * edge.From.X), middle.Y + (share * edge.From.Y)))], 7.9));
                }
            }
            if (use is Market or Castled or Close)
            {
                return;
            }
            double outer = Math.Min(1, off / place.Radius);
            if (_towers > 0 && use != Gardens && outer < 0.6 && _wards.Chance(0.4))
            {
                (Vec2 corner, Vec2 next) = (edges[0].From, edges[1].From);
                double side = Math.Max(1, Math.Sqrt(corner.DistanceSquaredTo(next)));
                Vec2 along = new((next.X - corner.X) / side, (next.Y - corner.Y) / side);
                double wide = _wards.NextDouble(6, 8.5);
                _towers -= Build(At(along, wide, (wide / 2) + 0.2, new Vec2(middle.X + corner.X, middle.Y + corner.Y)), along, wide, wide, _wards.NextDouble(19, 26) + (22 * _wards.NextDouble() * (1 - outer)), BuildingKind.Keep, look: Part) ? 1 : 0;
            }
            var lanes = new List<Road>();
            var fronts = new List<(Building House, Vec2 At, Vec2 Inward, double Room)>();
            for (int e = 0; e < edges.Count; e++)
            {
                ((Vec2 from, double half), Vec2 to) = (edges[e], edges[(e + 1) % edges.Count].From);
                double length = Math.Sqrt(from.DistanceSquaredTo(to));
                if (length < 1)
                {
                    continue;
                }
                Vec2 way = new((to.X - from.X) / length, (to.Y - from.Y) / length), inward = new(-way.Y, way.X), a = new(middle.X + from.X, middle.Y + from.Y);
                double room = -((from.X * inward.X) + (from.Y * inward.Y)); // from the street to the middle
                lanes.Add(Paved([At(way, -half, -half, a), At(way, length + half, -half, a)], 2 * half)); // twice, once from each side: no harm
                if (use == Churchyard)
                {
                    Build(At(way, length / 2, 0.5, a), way, length - 5, 0.5, 1.5, BuildingKind.Fence);
                    continue;
                }
                for (double x = 0.2; x < length - 4.5;)
                {
                    // Narrow and tall by the market, low and wide by the wall.
                    double wide = Math.Min((_rng.NextDouble(5, 8) + (3 * outer)) * (use == Rich ? 1.9 : 1), length - x), deep = Math.Min(_rng.NextDouble(8.5, 12) + (use == Rich ? 2.5 : 0), room - 2);
                    double high = use == Rich ? _rng.NextDouble(7.5, 10.5) : _rng.NextDouble(3.4, 5.6) + (3.4 * (use == Main ? 1 : _rng.NextDouble()) * (1 - outer)) + (_core * (1 - outer) * (1 - outer));
                    bool empty = _rng.NextDouble() < (use == Gardens ? 0.88 : (0.45 * outer * outer * outer) + 0.03);
                    Vec2 at = At(way, x + (wide / 2), deep / 2, a);
                    if (deep > 4.5 && !empty && Build(at, way, wide - 0.1, deep, high, BuildingKind.House))
                    {
                        fronts.Add((Buildings[^1], at, inward, room));
                        x += wide;
                    }
                    else
                    {
                        x += empty ? wide : 1;
                    }
                }
            }
            if (fronts.Count > 0 || use == Churchyard)
            {
                Streets.AddRange(lanes);
            }
            if (use == Churchyard)
            {
                double room = edges.Min(edge => Length(edge.From));
                if (off > 0.65 * place.Radius && _out.Chance(0.5))
                {
                    Cloister(middle, Round(_rng.NextDouble()), room); // friars came last, and got what land was left
                }
                else
                {
                    Parish(middle, Round(_out.NextDouble()), room);
                }
            }
            if (use == Gardens)
            {
                // Beds and rows of fruit trees behind the few houses.
                Vec2 rows = new(edges[1].From.X - edges[0].From.X, edges[1].From.Y - edges[0].From.Y);
                rows = new(rows.X / Math.Max(1, Length(rows)), rows.Y / Math.Max(1, Length(rows)));
                double far = 0.62 * edges.Min(edge => Length(edge.From));
                bool trees = _wards.Chance(0.55);
                for (int n = 0; n < (trees ? 16 : 6); n++)
                {
                    Vec2 at = trees ? At(rows, far * (((n % 4) / 1.5) - 1), far * (((n / 4) / 1.5) - 1), middle) : At(rows, 0, far * ((n / 2.5) - 1), middle);
                    Build(at, rows, trees ? 3 : 1.6 * far, trees ? 3 : 0.34 * far, trees ? 5 : 0.15, trees ? BuildingKind.Fruit : BuildingKind.Garden);
                }
            }
            // Behind the houses their wings, then sheds, and fences between the yards.
            foreach ((Building house, Vec2 at, Vec2 inward, double room) in fronts)
            {
                double left = room - house.Depth - 1, wing = Math.Min(left, _rng.NextDouble(5, 9)), narrow = _rng.NextDouble(0.5, 0.66) * house.Width;
                if (left > 5 && _rng.NextDouble() < 0.75 - (0.35 * outer))
                {
                    Build(At(inward, (house.Depth + wing) / 2, (_rng.Chance(0.5) ? 0.5 : -0.5) * (house.Width - narrow), at), inward, wing, narrow - 0.2, 0.72 * house.Height, BuildingKind.House, like: house);
                }
                if (left > 9 && _rng.Chance(0.6))
                {
                    double beds = Math.Min(0.4 * left, 9);
                    Build(At(inward, (house.Depth / 2) + (0.72 * left) - (beds / 2), 0, at), inward, beds, house.Width - 1.5, 0.15, BuildingKind.Garden);
                }
                if (left > 6 && _rng.Chance(0.6))
                {
                    Build(At(inward, (house.Depth + (0.8 * left)) / 2, house.Width / 2, at), inward, (0.8 * left) - 1, 0.25, 1.6, BuildingKind.Fence);
                }
            }
        }

        // Cuts off what lies further than `off` along `way`; the new edge has a street of twice `half` along it.
        private static void Clip(List<(Vec2 From, double Half)> edges, Vec2 way, double off, double half)
        {
            double Over((Vec2 From, double Half) edge) => (edge.From.X * way.X) + (edge.From.Y * way.Y) - off;
            (Vec2, double)[] old = [.. edges];
            edges.Clear();
            for (int k = 0; k < old.Length; k++)
            {
                ((Vec2 From, double Half) a, (Vec2 From, double Half) b) = (old[k], old[(k + 1) % old.Length]);
                (double here, double there) = (Over(a), Over(b));
                if (here <= 0)
                {
                    edges.Add(a);
                }
                if (here <= 0 != there <= 0)
                {
                    double t = here / (here - there);
                    edges.Add((new Vec2(a.From.X + (t * (b.From.X - a.From.X)), a.From.Y + (t * (b.From.Y - a.From.Y))), here <= 0 ? half : a.Half));
                }
            }
        }

        private void Ring(List<Vec2> gates, double high, double share = 1)
        {
            // A corner every 13 m along the edge, however steeply that runs in or out.
            var ring = new List<Vec2>();
            Vec2 last = At(Round(0), Reach(Round(0), share), 0);
            double since = 13;
            foreach (Vec2 at in Enumerable.Range(1, 2400).Select(k => Round(k / 2400.0)).Select(way => At(way, Reach(way, share), 0)))
            {
                since += Math.Sqrt(at.DistanceSquaredTo(last));
                last = at;
                if (since >= 13)
                {
                    ring.Add(at);
                    since = 0;
                }
            }
            int count = ring.Count;
            for (int k = 0; k < count; k++)
            {
                (Vec2 a, Vec2 b) = (ring[k], ring[(k + 1) % count]);
                double length = Math.Sqrt(a.DistanceSquaredTo(b));
                var middle = new Vec2((a.X + b.X) / 2, (a.Y + b.Y) / 2);
                var way = new Vec2((b.X - a.X) / length, (b.Y - a.Y) / length);
                byte turn = (byte)(k * 254 / count); // it is built stretch after stretch (buildings.ts)
                int at = gates.FindIndex(gate => gate.DistanceSquaredTo(middle) < 100);
                if (at >= 0)
                {
                    // What is left of the stretch runs up to the tower beside the gate.
                    foreach (Vec2 end in new[] { a, b }.Where(end => end.DistanceSquaredTo(gates[at]) > 100))
                    {
                        Vec2 tower = Beside(gates[at], -8), other = Beside(gates[at], 8);
                        tower = other.DistanceSquaredTo(end) < tower.DistanceSquaredTo(end) ? other : tower;
                        double left = Math.Sqrt(end.DistanceSquaredTo(tower));
                        Build(new Vec2((end.X + tower.X) / 2, (end.Y + tower.Y) / 2), new Vec2((end.X - tower.X) / left, (end.Y - tower.Y) / left), left + 1, 2.4, high, BuildingKind.Wall, crowded: true, look: turn);
                    }
                }
                else
                {
                    Build(middle, way, length + 1, 2.4, high, BuildingKind.Wall, crowded: true, look: turn);
                    if (k % 4 == 0)
                    {
                        Build(a, way, 7, 7, high + 3.5, BuildingKind.Tower, crowded: true, look: turn);
                    }
                }
            }
            foreach (Vec2 gate in gates)
            {
                Build(Beside(gate, 8), Out(gate), 9, 8, high + 6, BuildingKind.Tower, crowded: true, look: 0);
                Build(Beside(gate, -8), Out(gate), 9, 8, high + 6, BuildingKind.Tower, crowded: true, look: 0);
                Build(gate, Out(gate), 5, 9, high + 1, BuildingKind.Wall, crowded: true, look: 0);
            }

            static Vec2 Out(Vec2 gate) => new(gate.X / Length(gate), gate.Y / Length(gate));
            static Vec2 Beside(Vec2 gate, double metres) => At(Out(gate), Length(gate), metres);
        }

        // A keep within walls; that of a city has a gatehouse, a tower on every side, a great hall and a chapel, the greatest a second wall within.
        private void Castle(Vec2 at, Vec2 way, double half)
        {
            bool great = place.Kind != SettlementKind.Town;
            Vec2 keep = At(way, great ? 0.3 * half : 0, great ? 0.25 * half : 0, at);
            if (!Build(keep, way, 0.55 * half, 0.6 * half, Math.Min(0.7 * half, 31), BuildingKind.Keep, look: Part))
            {
                return;
            }
            Vec2 aside = new(-way.Y, way.X);
            Walled(at, way, half, 9, 8, great);
            if (great)
            {
                foreach (int side in new[] { -1, 1 })
                {
                    Build(At(way, -half - 2, 6.5 * side, at), way, 12, 7, 16, BuildingKind.Tower, crowded: true, look: Part); // towards the town
                    foreach (int end in new[] { -1, 1 })
                    {
                        Build(At(way, (0.3 * half) + (0.27 * half * end), (0.25 * half) + (0.3 * half * side), at), way, 5, 5, Math.Min(0.7 * half, 31) + 4, BuildingKind.Tower, crowded: true, look: Part);
                    }
                }
                Build(At(way, 0.1 * half, -0.62 * half, at), way, 1.1 * half, 0.26 * half, 9, BuildingKind.Church, crowded: true, look: Part); // the great hall
                Build(At(way, -0.55 * half, 0.6 * half, at), way, 0.5 * half, 8, 8, BuildingKind.Church, crowded: true, look: Part);
                Build(At(way, -0.27 * half, 0.6 * half, at), way, 5, 5, 13, BuildingKind.Steeple, crowded: true, look: Part);
                Build(At(way, -0.75 * half, -0.6 * half, at), aside, 0.6 * half, 8, 5, BuildingKind.House, crowded: true); // the stables
                if (half > 45)
                {
                    Walled(keep, way, 0.5 * half, 12, 7, false);
                }
            }
            else
            {
                Build(At(way, -0.55 * half, 0, at), aside, 0.9 * half, 7, 5, BuildingKind.House); // the hall
            }
            Streets.Add(Paved([At(way, -0.5 * half, 0, at), At(way, 0.5 * half, 0, at)], half));
            _avenues.Add((At(way, -1, 0, at), At(way, 1, 0, at), 1.35 * half));
        }

        // Four walls with a tower at each corner, and one in the middle of each if they are long.
        private void Walled(Vec2 at, Vec2 way, double half, double high, double tower, bool long_)
        {
            for (int k = 0; k < 4; k++)
            {
                Vec2 out_ = k switch { 0 => way, 1 => new(-way.Y, way.X), 2 => new(-way.X, -way.Y), _ => new(way.Y, -way.X) };
                Build(At(out_, half, half, at), way, tower, tower, high + 4, BuildingKind.Tower, crowded: true, look: Part);
                foreach (int side in long_ ? new[] { -1, 1 } : [0])
                {
                    Build(At(out_, half, side * half / 2, at), new Vec2(-out_.Y, out_.X), (long_ ? half : 2 * half) - 3, 2.6, high, BuildingKind.Wall, crowded: true, look: Part);
                }
                if (long_ && k != 2)
                {
                    Build(At(out_, half, 0, at), way, tower, tower, high + 3, BuildingKind.Tower, crowded: true, look: Part);
                }
            }
        }

        // A great church looking along `way`: a nave between lower aisles, crossed by another, and a round end. Which towers it has is what a town is known by from afar.
        private void Cathedral(Vec2 at, Vec2 way, double wide, double long_)
        {
            if (!Build(at, way, long_, 2 * wide, 0.7 * wide, BuildingKind.Church))
            {
                return;
            }
            Building whole = Buildings[^1] with { Look = Part };
            void Add(double along, double aside, Vec2 front, double width, double depth, double high, BuildingKind kind, Roof? roof = null) =>
                Build(At(way, along, aside, at), front, width * wide, depth * wide, high * wide, kind, crowded: true, like: whole with { Roof = roof ?? whole.Roof });
            void Both(double along, double aside, double thick, double high)
            {
                Add(along, aside, way, thick, thick, high, BuildingKind.Steeple);
                Add(along, -aside, way, thick, thick, high, BuildingKind.Steeple);
            }
            Vec2 across = new(-way.Y, way.X);
            double front = long_ / 2, crossing = -0.18 * long_;
            Add(0, 0, way, long_ / wide, 1, 1.6, BuildingKind.Church);
            Add(crossing, 0, across, 3, 0.95, 1.6, BuildingKind.Church);
            Add(-front, 0, new Vec2(0.7071 * (way.X + across.X), 0.7071 * (way.Y + across.Y)), 0.9, 0.9, 1.3, BuildingKind.Church);
            switch (_wards.NextInt(4))
            {
                case 0: // two towers at the front
                    Add(crossing, 0, way, 0.8, 0.8, 2.5, BuildingKind.Steeple);
                    Both(front, 0.65 * wide, 0.72, 2.8);
                    break;
                case 1: // one, as high as they dared
                    Add(front, 0, way, 1.15, 1.15, 4.3, BuildingKind.Steeple);
                    break;
                case 2: // a dome, and the bells in a tower of their own
                    Add(crossing, 0, way, 1.5, 1.5, 2.1, BuildingKind.Steeple, Roof.Flat);
                    Add(0.3 * long_, 1.9 * wide, way, 0.7, 0.7, 4, BuildingKind.Steeple);
                    break;
                default: // four, about a great one
                    Add(crossing, 0, way, 1, 1, 3.3, BuildingKind.Steeple);
                    Both(front, 0.8 * wide, 0.55, 2.1);
                    Both(-0.42 * long_, 0.8 * wide, 0.55, 2.1);
                    break;
            }
        }

        // The church of a quarter: some small, some as rich as its people; its tower at the front, over the crossing or to one side.
        private void Parish(Vec2 at, Vec2 way, double room)
        {
            double wide = _out.NextDouble(6.5, 11), long_ = Math.Min(1.7 * room, _out.NextDouble(2.4, 3.6) * wide), thick = 0.7 * wide, high = 8 + (_out.NextDouble(1.6, 3.6) * wide);
            if (!Build(at, way, long_, wide, _out.NextDouble(0.7, 1) * wide, BuildingKind.Church))
            {
                return;
            }
            Building nave = Buildings[^1];
            int form = _out.NextInt(4);
            if (form > 1)
            {
                Build(At(way, -0.15 * long_, 0, at), new Vec2(-way.Y, way.X), 2.1 * wide, 0.85 * wide, nave.Height, BuildingKind.Church, crowded: true, like: nave);
            }
            Vec2 tower = form switch { 0 => At(way, (long_ + thick) / 2, 0, at), 1 => At(way, 0.3 * long_, (wide + thick) / 2, at), 2 => At(way, -0.15 * long_, 0, at), _ => At(way, long_ / 2, 0, at) };
            Build(tower, way, thick, thick, high, BuildingKind.Steeple, crowded: true, like: nave);
        }

        // A house of monks or nuns: a church with a court beside it, low wings around that, and a garden.
        private void Cloister(Vec2 at, Vec2 way, double room)
        {
            Church(room > 22 ? At(way, 0, -9, at) : at, way, 8, 19);
            if (room > 22)
            {
                Vec2 across = new(-way.Y, way.X);
                Build(At(way, 0, 14, at), way, 24, 5.5, 4, BuildingKind.House);
                Build(At(way, -9.2, 3.2, at), across, 15, 5.5, 4, BuildingKind.House);
                Build(At(way, 9.2, 3.2, at), across, 15, 5.5, 4, BuildingKind.House);
                Build(At(way, 0, 3.2, at), way, 9, 9, 0.15, BuildingKind.Garden);
            }
        }

        // Where a street leaves the old town.
        private Vec2 Leaves(Vec2[] street)
        {
            int k = Array.FindLastIndex(street, at => Inside(at, 0, Old));
            if (k < 0 || k == street.Length - 1)
            {
                return street[^1];
            }
            Vec2 On(int n) => new(street[k].X + (n / 50.0 * (street[k + 1].X - street[k].X)), street[k].Y + (n / 50.0 * (street[k + 1].Y - street[k].Y)));
            return On(Enumerable.Range(0, 50).First(n => !Inside(On(n + 1), 0, Old)));
        }

        // Where a town ends at the water, planks on piles go out to the ships.
        private void Jetties()
        {
            for (int k = 0; k < _far.Length; k++)
            {
                Vec2 way = new(_edge[k].X / _far[k], _edge[k].Y / _far[k]);
                bool Wet(double far)
                {
                    Vec2 at = Map(At(way, far, 0));
                    return !detail.SiteAt(at.X, at.Y, true).Dry;
                }
                double shore = Enumerable.Range(0, 12).Select(n => _far[k] + (6.0 * n)).FirstOrDefault(Wet), long_ = _wards.NextDouble(26, 48);
                if (shore > 0 && Wet(shore + long_) && Wet(shore + (long_ / 2)))
                {
                    Buildings.Add(new Building(Map(At(way, shore + (long_ / 2) - 6, 0)), way, long_, 3.4, 1.2, BuildingKind.Bridge, 0, Walls.Log, Roof.Flat));
                }
            }
        }

        private void Church(Vec2 at, Vec2 way, double wide, double long_)
        {
            if (Build(at, way, long_, wide, 0.75 * wide, BuildingKind.Church))
            {
                Build(At(way, (long_ + (0.7 * wide)) / 2, 0, at), way, 0.7 * wide, 0.7 * wide, 1.7 * wide, BuildingKind.Steeple, crowded: true);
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

        // Who can't live within the walls or needn't: houses in rows along the road before the gate, thinning out along it, an inn with its yard,
        // sometimes a church, and an open market where the road is wide.
        private void Suburb(Vec2[] road)
        {
            double far = Math.Max(220, _out.NextDouble(0.6, 2) * place.Radius), wide = _out.Chance(0.4) ? 16 : 0;
            foreach (int side in new[] { -1, 1 })
            {
                Row(road, side, far, 4.2, wide);
                Row(road, side, 0.5 * far, 30, wide);
            }
            Vec2 inn = Along(road, 34, out Vec2 way), church = Along(road, far * _out.NextDouble(0.3, 0.6), out Vec2 there);
            int across = _out.Chance(0.5) ? 1 : -1;
            Vec2 yard = At(way, 0, across * (wide + 17), inn);
            foreach ((double x, double y, bool turned) in new[] { (0.0, -10.0, false), (-10, 2, true), (10, 2, true) })
            {
                Build(At(way, x, across * y, yard), turned ? new Vec2(-way.Y, way.X) : way, turned ? 15 : 26, 6.5, 6, BuildingKind.House, crowded: false);
            }
            if (place.Kind != SettlementKind.Town || _out.Chance(0.4))
            {
                Parish(At(there, 0, -across * 38, church), there, 18);
            }
        }

        // The point so many metres along a road, and which way it runs there.
        private static Vec2 Along(Vec2[] road, double metres, out Vec2 way)
        {
            for (int k = 1; ; k++)
            {
                double length = Math.Sqrt(road[k - 1].DistanceSquaredTo(road[k]));
                way = new Vec2((road[k].X - road[k - 1].X) / Math.Max(length, 1e-6), (road[k].Y - road[k - 1].Y) / Math.Max(length, 1e-6));
                if (metres <= length || k == road.Length - 1)
                {
                    return At(way, Math.Min(metres, length), 0, road[k - 1]);
                }
                metres -= length;
            }
        }

        private void Row(Vec2[] road, int side, double far, double back, double square)
        {
            double gone = 0;
            for (int k = 1; k < road.Length; k++)
            {
                (Vec2 a, Vec2 b) = (road[k - 1], road[k]);
                double length = Math.Sqrt(a.DistanceSquaredTo(b));
                var way = new Vec2((b.X - a.X) / length, (b.Y - a.Y) / length);
                for (double x = 2; x < length - 5;)
                {
                    double wide = _rng.NextDouble(6.5, 11), deep = _rng.NextDouble(7, 9);
                    double off = (gone + x) / far, open = gone + x is > 60 and < 190 ? back + square : back;
                    if (gone + x > 14 && _rng.NextDouble() > off * off)
                    {
                        Build(At(way, x + (wide / 2), side * (open + (deep / 2)), a), way, wide, deep, _rng.NextDouble(2.8, 4.5), BuildingKind.House);
                        if (_rng.Chance(0.5))
                        {
                            Build(At(way, x + wide + 0.6, side * (open + 2 + deep + 8), a), new Vec2(-way.Y, way.X), 18, 0.3, 1.2, BuildingKind.Fence);
                        }
                    }
                    x += wide + (_rng.NextDouble(0.3, 14) * Math.Min(1, 0.15 + off));
                }
                gone += length;
            }
        }

        // What a town keeps outside: gardens and orchards under its walls, an abbey in its own walls, a house for the sick well away.
        private void Outside(bool great)
        {
            for (int k = (int)(place.Radius / 22); k > 0; k--)
            {
                Vec2 out_ = Round(_out.NextDouble()), at = At(out_, Reach(out_) + _out.NextDouble(35, 0.6 * place.Radius), 0), way = new(-out_.Y, out_.X);
                double wide = _out.NextDouble(26, 52), deep = _out.NextDouble(22, 40);
                bool trees = _out.Chance(0.45);
                if (!Free(at, way, wide, deep) || !Build(At(way, wide / 2 - 4, 0, at), way, 6, 5, 2.6, BuildingKind.House))
                {
                    continue;
                }
                Fenced(at, way, wide, deep);
                for (int n = 0; n < (trees ? 15 : 4); n++)
                {
                    Vec2 spot = trees ? At(way, ((n % 5) - 2.4) * wide / 5.6, ((n / 5) - 1) * deep / 3.6, at) : At(way, -4, (n - 1.5) * deep / 4.4, at);
                    Build(spot, way, trees ? 3 : wide - 14, trees ? 3 : deep / 5.5, trees ? 5 : 0.15, trees ? BuildingKind.Fruit : BuildingKind.Garden);
                }
            }
            // Farms that feed it, alone or a few together, further than its own gardens.
            for (int k = (int)(place.Radius / 25); k > 0; k--)
            {
                Vec2 out_ = Round(_out.NextDouble()), at = At(out_, Reach(out_) + _out.NextDouble(250, 2200), 0);
                for (int n = _out.NextInt(1, 5); n > 0; n--)
                {
                    Farm(At(Round(_out.NextDouble()), 65 * n, 0, at), Round(_out.NextDouble()));
                }
            }
            for (int k = great ? _out.NextInt(1, 4) : _out.NextInt(2); k > 0; k--)
            {
                Vec2 out_ = Round(_out.NextDouble());
                Abbey(At(out_, Reach(out_) + _out.NextDouble(170, 900), 0), Round(_out.NextDouble()));
            }
            Vec2 sick = Round(_out.NextDouble()), front = Round(_out.NextDouble());
            sick = At(sick, Reach(sick) + _out.NextDouble(450, 900), 0);
            Parish(sick, front, 9);
            Build(At(front, 0, 17, sick), front, 26, 6.5, 3.2, BuildingKind.House);
            Fenced(At(front, 0, 8, sick), front, 48, 42);
        }

        // Monks with land of their own: a great church, a court beside it, barns, a pond for fish and an orchard, and a wall around it all.
        private void Abbey(Vec2 at, Vec2 way)
        {
            if (!Free(at, way, 150, 120) || Enumerable.Range(0, 8).Any(k => !Buildable(At(Round(k / 8.0), 60, 0, at), 5, out _)))
            {
                return;
            }
            Vec2 across = new(-way.Y, way.X);
            Cathedral(At(way, 0, -20, at), way, 7, _out.NextDouble(42, 58));
            Build(At(way, 0, 21, at), way, 32, 7, 6.5, BuildingKind.House);
            Build(At(way, -13, 7, at), across, 21, 6.5, 6, BuildingKind.House);
            Build(At(way, 13, 7, at), across, 21, 6.5, 6, BuildingKind.House);
            Build(At(way, 0, 7, at), way, 13, 13, 0.15, BuildingKind.Garden);
            Build(At(way, 48, 24, at), across, 34, 11, 5, BuildingKind.House);
            Build(At(way, 48, -20, at), across, 18, 8, 3.5, BuildingKind.House);
            Build(At(way, -50, 34, at), way, 22, 13, 0.1, BuildingKind.Pond);
            for (int n = 0; n < 20; n++)
            {
                Build(At(way, -64 + (n % 4 * 7), -38 + (n / 4 * 8), at), way, 3, 3, 5, BuildingKind.Fruit);
            }
            foreach (int side in new[] { -1, 1 })
            {
                Build(At(way, 0, side * 58, at), way, 150, 0.6, 2.6, BuildingKind.Fence);
                Build(At(way, side * 75, side * 8, at), across, 100, 0.6, 2.6, BuildingKind.Fence);
            }
            Build(At(way, 75, -50, at), way, 6, 9, 7, BuildingKind.House); // the gate
        }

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

        // How far the town reaches looking this way: to its outline, or as far as there is good ground.
        private double Reach(Vec2 way, double share = 1)
        {
            double at = Settlement.Turns(way) * (_edge.Length / 4);
            (int k, double t) = ((int)at, at - (int)at);
            double all = ((1 - t) * _far[k % _far.Length]) + (t * _far[(k + 1) % _far.Length]);
            return share < 1 ? Math.Min(0.85 * all, _first.Reach(way)) : all;
        }

        // Walks out from the market in every direction until the ground gets too wet, low or steep to build on.
        private void Survey()
        {
            Vec2 Way(int k)
            {
                double s = k % 12 / 12.0, x = (1 - (s * s)) / (1 + (s * s)), y = 2 * s / (1 + (s * s));
                return (k / 12) switch { 0 => new(x, y), 1 => new(-y, x), 2 => new(-x, -y), _ => new(y, -x) };
            }
            for (int k = 0; k < _far.Length; k++)
            {
                (Vec2 way, double good) = (Way(k), 60);
                double most = place.Reach(way);
                for (double far = 60; far <= most && far - good < 110; far += 12) // but over a river
                {
                    Vec2 at = Map(At(way, far, 0));
                    good = detail.SiteAt(at.X, at.Y, true) is { Dry: true, Metres: >= 1.5, Slope: <= Steepest } ? far : good; // a brook may run through it
                }
                _far[k] = most - good < 24 ? most : good;
            }
            for (int k = 0; k < 4 * _far.Length; k++) // no spikes
            {
                int n = k % _far.Length;
                double Share(int at) => _far[at % _far.Length] / place.Reach(Way(at % _far.Length));
                _far[n] = Math.Min(_far[n], (((Share(n + 1) + Share(n + _far.Length - 1)) / 2) + 0.03) * place.Reach(Way(n)));
            }
            for (int k = 0; k < _edge.Length; k++)
            {
                _edge[k] = At(Way(k), _far[k], 0);
            }
        }

        private readonly double[] _far = new double[48]; // how far the town reaches, by direction, and the points there
        private readonly Vec2[] _edge = new Vec2[48];

        private const double Steepest = 0.45; // ground that is built on

        // Whether a building with this much ground around its middle can stand there.
        private bool Buildable(Vec2 at, double half, out Vec2 map, double lowest = 1.5)
        {
            map = Map(at);
            Site site = detail.SiteAt(map.X, map.Y, true);
            return site.Dry && site.Bank >= 4 + half && site.Metres >= lowest && site.Slope <= Steepest;
        }

        // Whether this lies so far within the town, or within the part of it that reaches `share` as far.
        private bool Inside(Vec2 at, double margin, double share = 1)
        {
            double far = Math.Max(Length(at), 1e-6);
            return far < Reach(new Vec2(at.X / far, at.Y / far), share) - margin;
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
        public static Vec2 Round(double turn)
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
