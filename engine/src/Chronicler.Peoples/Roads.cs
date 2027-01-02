using Chronicler.Core.Random;
using System.Collections.Concurrent;
using Chronicler.Geometry;
using Chronicler.Worldgen;

namespace Chronicler.Peoples;

/// <summary>A road, street or lane: its line, map units, and its width, metres.</summary>
public sealed record Road(Vec2[] Points, double Width)
{
    /// <summary>Width of a main street, and of the road outside its gate.</summary>
    internal const double Street = 8, Gate = 6;
}

// The roads between the towns, and the lanes between villages.
public sealed partial class Settlements
{
    private const double Node = 1.2, LongestRoad = 170, LongestLane = 5, NearRoad = 3.2; // map units

    private readonly Lazy<Land> _land;
    private readonly ConcurrentDictionary<(ulong, ulong), Road?> _lanes = new();
    private readonly ConcurrentDictionary<Road, Building[]> _bridges = new(ReferenceEqualityComparer.Instance);

    /// <summary>The roads between the towns: from a gate or a fork to the next.</summary>
    public IReadOnlyList<Road> Roads => _land.Value.Roads;

    /// <summary>The road between towns nearest to <paramref name="at"/>, for as far as <paramref name="length"/> along it, map units; empty if none is within 25.</summary>
    public IReadOnlyList<Vec2> RoadNear(Vec2 at, double length)
    {
        ((Vec2[] line, int k), double off) = Roads.SelectMany(road => road.Points.Select((point, k) => ((road.Points, k), point.DistanceSquaredTo(at)))).MinBy(spot => spot.Item2);
        if (line is null || off > 25 * 25)
        {
            return [];
        }
        // On from there both ways, by turns.
        (int from, int to) = (k, k);
        for (double far = 0; far < length && (from > 0 || to < line.Length - 1);)
        {
            bool back = from > 0 && (to == line.Length - 1 || k - from <= to - k);
            far += Math.Sqrt(back ? line[from].DistanceSquaredTo(line[--from]) : line[to].DistanceSquaredTo(line[++to]));
        }
        return line[from..(to + 1)];
    }

    // Each town is joined to those around it with no third between, the nearest first, so that later roads fall in with older ones.
    // The roads between these towns, and the ground the towns come to cover along them.
    private Land Settle(Settlement[] founded)
    {
        var pairs = new List<(double Apart, Settlement A, Settlement B)>();
        for (int i = 0; i < founded.Length; i++)
        {
            for (int j = 0; j < i; j++)
            {
                double apart = founded[i].At.DistanceSquaredTo(founded[j].At);
                if (apart < LongestRoad * LongestRoad && Joined(founded[i], founded[j], founded))
                {
                    pairs.Add((apart, founded[j], founded[i]));
                }
            }
        }
        var ground = new RoadMap((int)(_world.Settings.Width / Node) + (2 * RoadMap.Margin), (int)(_world.Settings.Height / Node) + (2 * RoadMap.Margin));
        var ways = new Dictionary<(int X, int Y), SortedDictionary<(int X, int Y), double>>(); // the steps from each place, and their width
        foreach ((_, Settlement a, Settlement b) in pairs.OrderBy(pair => pair.Apart))
        {
            // Two places on land may have a bay between them: the way is looked for again until it goes around.
            List<(int X, int Y)> route;
            int drowned, tries = 0;
            do
            {
                route = Route(NodeAt(a.At), NodeAt(b.At), ground, ways);
                drowned = Enumerable.Range(1, Math.Max(0, route.Count - 1)).FirstOrDefault(k => !ground.Firm(route[k - 1], route[k], _detail));
            }
            while (drowned > 0 && ++tries < 20);
            if (drowned > 0)
            {
                continue;
            }
            double width = a.Kind == SettlementKind.Town || b.Kind == SettlementKind.Town ? 5 : 7;
            for (int k = 1; k < route.Count; k++)
            {
                foreach ((var from, var to) in new[] { (route[k - 1], route[k]), (route[k], route[k - 1]) })
                {
                    SortedDictionary<(int, int), double> steps = ways.TryGetValue(from, out var known) ? known : ways[from] = [];
                    steps[to] = Math.Max(width, steps.GetValueOrDefault(to));
                }
            }
        }
        Dictionary<(int, int), Settlement> towns = founded.ToDictionary(town => NodeAt(town.At));
        var roads = new List<(Road Line, (int, int) From, (int, int) To)>();
        foreach (var end in ways.Keys.Where(node => ways[node].Count != 2 || towns.ContainsKey(node)).Order())
        {
            foreach ((var first, double width) in ways[end].ToList())
            {
                var nodes = new List<(int, int)> { end, first };
                while (ways[nodes[^1]].Count == 2 && !towns.ContainsKey(nodes[^1]))
                {
                    nodes.Add(ways[nodes[^1]].Keys.First(node => node != nodes[^2]));
                }
                if (nodes[^1].CompareTo(end) < 0)
                {
                    continue; // built from its other end
                }
                List<Vec2> line = Drawn([.. nodes.Select(node => towns.TryGetValue(node, out Settlement? town) ? town.At : Place(node))]);
                roads.Add((new Road([.. line], width), end, nodes[^1]));
            }
        }
        foreach ((var at, Settlement town) in towns.ToList())
        {
            towns[at] = Grown(town, [.. roads.Where(road => road.From == at).Select(road => road.Line.Points), .. roads.Where(road => road.To == at).Select(road => road.Line.Points.Reverse().ToArray())]);
        }
        return new Land([.. founded.Select(town => towns[NodeAt(town.At)])], [.. roads.Select(road =>
        {
            List<Vec2> line = [.. road.Line.Points];
            line = towns.TryGetValue(road.From, out Settlement? start) ? FromGate(line, start) : line;
            line = towns.TryGetValue(road.To, out Settlement? goal) ? FromGate(line, goal, last: true) : line;
            return new Road(Rounded(line), road.Line.Width);
        })]);
    }

    // The ground a town covers: what is quickest to reach from its market, as much of it as the town is large. Walking is easy along
    // a road, hard up a slope, and a river is crossed where a road crosses it, or by boat. So towns lie along their roads and on one bank of their river.
    // Most have grown further one way than another, for a road, an abbey or a harbour drew people there.
    // One in three of those on level ground was founded instead: a rectangle about its main street.
    private Settlement Grown(Settlement town, Vec2[][] ways)
    {
        const int Corners = 24; // of the outline
        int across = town.Kind == SettlementKind.Town ? 7 : 11; // squares in the town's radius
        double square = town.Radius / across / Unit;
        (int, int) SquareAt(Vec2 at) => ((int)Math.Round((at.X - town.At.X) / square), (int)Math.Round((at.Y - town.At.Y) / square));
        var road = new HashSet<(int, int)>();
        foreach (Vec2[] way in ways)
        {
            for (int k = 1; k < way.Length && way[k].DistanceSquaredTo(town.At) < 9 * across * across * square * square; k++)
            {
                int steps = 1 + (int)(2 * Math.Sqrt(way[k].DistanceSquaredTo(way[k - 1])) / square);
                for (int n = 0; n <= steps; n++)
                {
                    double t = (double)n / steps;
                    road.Add(SquareAt(new Vec2(way[k - 1].X + (t * (way[k].X - way[k - 1].X)), way[k - 1].Y + (t * (way[k].Y - way[k - 1].Y)))));
                }
            }
        }
        double[] covered = new double[Corners];
        bool level = (town.Key >> 52) % 3 == 0 && ways.Length > 0;
        // The way each road leaves it.
        Vec2[] leaving = [.. ways.Select(way =>
        {
            Vec2 on = way.FirstOrDefault(at => at.DistanceSquaredTo(town.At) > across * across * square * square, way[^1]);
            double off = Math.Sqrt(on.DistanceSquaredTo(town.At));
            return new Vec2((on.X - town.At.X) / off, (on.Y - town.At.Y) / off);
        })];
        Vec2 main = leaving.FirstOrDefault(new Vec2(1, 0));
        // Some keep to one long street, on a ridge or beside a river.
        Vec2? street = (town.Key >> 56) % 4 == 0 && ways.Length > 0 ? main : null;
        var rng = new Pcg32(town.Key, 29);
        Vec2[] drawn = town.Growth switch
        {
            Growth.Round => [],
            Growth.Long => [main, new(-main.X, -main.Y)],
            Growth.Star => leaving.Length > 1 ? leaving : [main, Settlement.Turned(rng.NextDouble(0, 12)), Settlement.Turned(rng.NextDouble(0, 12))],
            _ => [rng.Chance(0.75) ? main : Settlement.Turned(rng.NextDouble(0, 12))],
        };
        double broad = rng.NextDouble(0.62, 0.88);
        var done = new HashSet<(int, int)>();
        var open = new PriorityQueue<(int X, int Y), double>([((0, 0), 0)]);
        for (int left = (int)(3.1416 * across * across); left > 0 && open.TryDequeue(out var here, out double gone);)
        {
            if (!done.Add(here))
            {
                continue;
            }
            Vec2 at = new(town.At.X + (here.X * square), town.At.Y + (here.Y * square));
            Site site = _detail.SiteAt(at.X, at.Y);
            if (AtSea(site) || site.Metres < 1.5)
            {
                continue;
            }
            bool wet = !site.Dry || site.Bank < square * Unit / 2;
            double effort = road.Contains(here) ? 0.3 : wet ? 10 : (1 + (site.Slope * site.Slope / 0.02)) * (1 + (0.35 * _wander.Sample(4 * at.X, 4 * at.Y)));
            if (drawn.Length > 0 && here != (0, 0) && !road.Contains(here))
            {
                double off = Math.Sqrt((here.X * here.X) + (here.Y * here.Y));
                double pull = drawn.Max(to =>
                {
                    double ahead = Math.Max(0, ((here.X * to.X) + (here.Y * to.Y)) / off);
                    return ahead * ahead * ahead * ahead;
                });
                effort *= Math.Min(1, off / 3) * (3 - (2.8 * pull));
            }
            if (street is { } line)
            {
                double aside = ((here.X * line.Y) - (here.Y * line.X)) / across;
                effort *= 1 + (9 * aside * aside);
            }
            left -= wet ? 0 : 1;
            level &= !wet && site.Slope < 0.1;
            for (int k = 0; k < 16; k++)
            {
                // Each piece of the square counts for the two corners it lies between.
                double turn = Settlement.Turns(new Vec2(here.X + (((k % 4) - 1.5) / 4), here.Y + (((k / 4) - 1.5) / 4))) * Corners / 4;
                (int corner, double share) = ((int)turn, turn - (int)turn);
                covered[corner % Corners] += (1 - share) / 16;
                covered[(corner + 1) % Corners] += share / 16;
            }
            for (int k = 0; k < 9; k++)
            {
                (int X, int Y) next = (here.X + (k % 3) - 1, here.Y + (k / 3) - 1);
                if (!done.Contains(next))
                {
                    open.Enqueue(next, gone + (effort * (k % 2 == 0 ? 1.4142 : 1)));
                }
            }
        }
        if (level)
        {
            return town with
            {
                Laid = main,
                Outline = [.. Enumerable.Range(0, Corners).Select(k => Settlement.Turned(3.0 * k / (Corners / 4))).Select(way => Math.Round(town.Radius * Math.Min(0.79 / broad / Math.Max(Math.Abs((way.X * main.X) + (way.Y * main.Y)), 0.01), broad / Math.Max(Math.Abs((way.X * main.Y) - (way.Y * main.X)), 0.01))))],
            };
        }
        // As far each way as covers as much there; to 1 m, as servers send each other towns.
        return town with { Outline = [.. covered.Select(squares => Math.Round(Math.Sqrt(2 * squares * Corners / 6.2832) * square * Unit))] };
    }

    // Whether no third place lies in the circle between two.
    private static bool Joined(Settlement a, Settlement b, IEnumerable<Settlement> all) =>
        !all.Any(c => c != a && c != b && c.At.DistanceSquaredTo(a.At) + c.At.DistanceSquaredTo(b.At) < a.At.DistanceSquaredTo(b.At));

    private static (int X, int Y) NodeAt(Vec2 at) => ((int)Math.Round(at.X / Node), (int)Math.Round(at.Y / Node));

    private static Vec2 Place((int X, int Y) node) => new(node.X * Node, node.Y * Node);

    // What finding a way needs to know of each place of the grid: arrays, for a world's roads look at millions (PERF-008).
    private sealed class RoadMap(int columns, int rows)
    {
        public const int Margin = 20; // places past the map's edges

        public int Columns { get; } = columns;
        public double[] Metres { get; } = [.. Enumerable.Repeat(double.NaN, columns * rows)]; // NaN where no one has looked yet
        public double[] Slope { get; } = new double[columns * rows];
        public bool[] Sea { get; } = new bool[columns * rows];
        public double[] Cost { get; } = new double[columns * rows]; // the best way to it that the search `Seen` has found, and from where
        public int[] Before { get; } = new int[columns * rows];
        public int[] Seen { get; } = new int[columns * rows];
        public int[] Done { get; } = new int[columns * rows]; // the last search that has gone on from it
        public int Search { get; set; }
        private readonly bool?[] _firm = new bool?[4 * columns * rows]; // whether the way to each of the four places next to one that come after it is dry, as far as anyone has looked

        // Whether the way from a place to the one next to it in direction k is known to lead through water, k counting a square of nine from 0.
        public bool Drowned(int at, int k) => _firm[Step(at, k)] == false;

        // The same on dry land, after a look.
        public bool Firm((int X, int Y) from, (int X, int Y) to, TerrainDetail detail)
        {
            (Vec2 p, Vec2 q) = (Place(from), Place(to));
            return _firm[Step(At(from), (3 * (to.Y - from.Y + 1)) + to.X - from.X + 1)]
                ??= Enumerable.Range(1, 3).All(k => !AtSea(detail.SiteAt(p.X + (k * (q.X - p.X) / 4), p.Y + (k * (q.Y - p.Y) / 4))));
        }

        // Where a step stands in _firm: with whichever of its ends comes first.
        private int Step(int at, int k) => k > 4 ? (4 * at) + k - 5 : (4 * (at + (k % 3) - 1 + (((k / 3) - 1) * Columns))) + 3 - k;

        public int At((int X, int Y) node) => ((node.Y + Margin) * Columns) + node.X + Margin;

        public (int X, int Y) Node(int at) => ((at % Columns) - Margin, (at / Columns) - Margin);
    }

    // The easiest way from one place to another over a grid (A*): short, level, by land, on roads already there where it can.
    // Empty if there is none.
    private List<(int, int)> Route((int X, int Y) start, (int X, int Y) end, RoadMap ground, Dictionary<(int X, int Y), SortedDictionary<(int X, int Y), double>> ways)
    {
        void Look(int at)
        {
            if (double.IsNaN(ground.Metres[at]))
            {
                Vec2 place = Place(ground.Node(at));
                Site site = _detail.SiteAt(place.X, place.Y);
                (ground.Metres[at], ground.Slope[at], ground.Sea[at]) = (site.Metres, site.Slope, AtSea(site));
            }
        }
        (int search, int goal, int from) = (++ground.Search, ground.At(end), ground.At(start));
        (ground.Cost[from], ground.Before[from], ground.Seen[from]) = (0, -1, search);
        var open = new PriorityQueue<int, double>();
        open.Enqueue(from, 0);
        for (int gone = 0; open.TryDequeue(out int here, out _) && gone < 30_000;)
        {
            if (here == goal)
            {
                var route = new List<(int, int)>();
                for (int at = goal; at >= 0; at = ground.Before[at])
                {
                    route.Add(ground.Node(at));
                }
                return route;
            }
            if (ground.Done[here] == search)
            {
                continue;
            }
            (ground.Done[here], gone) = (search, gone + 1);
            Look(here);
            _ = ways.TryGetValue(ground.Node(here), out SortedDictionary<(int X, int Y), double>? worn);
            for (int k = 0; k < 9; k++)
            {
                int next = here + (k % 3) - 1 + (((k / 3) - 1) * ground.Columns);
                Look(next);
                if (ground.Done[next] == search || (ground.Sea[next] && next != goal) || ground.Drowned(here, k))
                {
                    continue;
                }
                double so = ground.Cost[here] + (Effort(ground.Metres[here], ground.Metres[next], ground.Slope[next], k % 2 == 0 ? Node * 1.4142 : Node) * (worn is not null && worn.ContainsKey(ground.Node(next)) ? 0.5 : 1));
                if (ground.Seen[next] != search || so < ground.Cost[next])
                {
                    (ground.Cost[next], ground.Before[next], ground.Seen[next]) = (so, here, search);
                    open.Enqueue(next, so + (0.5 * Math.Sqrt(Place(ground.Node(next)).DistanceSquaredTo(Place(end)))));
                }
            }
        }
        return [];
    }

    // Water that no bridge spans: the sea or a lake.
    private static bool AtSea(Site site) => !site.Dry && site.Bank > 0;

    // What a stretch of road between two places costs: its length, more the steeper it is and the hill it crosses.
    private static double Effort(double from, double to, double slope, double length)
    {
        double grade = (to - from) / (length * Unit) / 0.05;
        return length * (1 + (grade * grade) + (4 * slope));
    }

    // A route over the grid as a road runs: straight where nothing stands in the way, then bent to the ground.
    private List<Vec2> Drawn(Vec2[] route)
    {
        const int Ahead = 9;
        const double Step = Node / 2;
        var line = new List<Vec2> { route[0] };
        double Straight(Vec2 a, Vec2 b)
        {
            double length = Math.Sqrt(a.DistanceSquaredTo(b)), sum = 0;
            int steps = (int)Math.Ceiling(length / Step);
            Site before = _detail.SiteAt(a.X, a.Y);
            for (int k = 1; k <= steps; k++)
            {
                Site here = _detail.SiteAt(a.X + (k * (b.X - a.X) / steps), a.Y + (k * (b.Y - a.Y) / steps));
                sum += AtSea(here) ? 1000 : Effort(before.Metres, here.Metres, here.Slope, length / steps);
                before = here;
            }
            return sum;
        }
        for (int from = 0, to; from < route.Length - 1; from = to)
        {
            double along = Straight(route[from], route[to = from + 1]);
            for (int next = from + 2; next < Math.Min(route.Length, from + Ahead); next++)
            {
                along += Straight(route[next - 1], route[next]);
                to = Straight(route[from], route[next]) < 1.05 * along ? next : to;
            }
            int before = line.Count;
            if (!Bend(route[from], route[to], line))
            {
                line.RemoveRange(before, line.Count - before);
                line.AddRange(route[(from + 1)..(to + 1)]); // it bent into a bay: from place to place then
            }
        }
        return line;
    }

    // Adds the way from a to b to `line`, halved again and again, each middle moved aside to where the ground is easiest, or
    // where it happened to be trodden. False if it runs into the sea or a lake.
    private bool Bend(Vec2 a, Vec2 b, List<Vec2> line) => Bend(a, _detail.SiteAt(a.X, a.Y).Metres, b, _detail.SiteAt(b.X, b.Y).Metres, line);

    private bool Bend(Vec2 a, double ha, Vec2 b, double hb, List<Vec2> line)
    {
        double run = Math.Sqrt(a.DistanceSquaredTo(b));
        if (run < 0.3)
        {
            line.Add(b);
            return true;
        }
        (Vec2 middle, double metres, double least, bool dry) = (default, 0, double.MaxValue, true);
        for (int k = -3; k <= 3; k++)
        {
            double aside = 0.08 * k;
            var at = new Vec2((0.5 * (a.X + b.X)) + (aside * (b.Y - a.Y)), (0.5 * (a.Y + b.Y)) - (aside * (b.X - a.X)));
            Site site = _detail.SiteAt(at.X, at.Y);
            double cost = ((Math.Abs(site.Metres - ha) + Math.Abs(site.Metres - hb)) / (run * Unit)) + (0.5 * site.Slope) + (0.012 * Math.Abs(k)) + (0.08 * _wander.Sample(1.7 * at.X, 1.7 * at.Y))
                + (AtSea(site) ? 1 : site.Dry ? site.Brook < 1.5 ? 0.05 : 0 : 0.3);
            (middle, metres, least, dry) = cost < least ? (at, site.Metres, cost, !AtSea(site)) : (middle, metres, least, dry);
        }
        return Bend(a, ha, middle, metres, line) & Bend(middle, metres, b, hb, line) & dry;
    }

    // Corners cut once, rounded to 1 cm: servers send each other roads (D-103).
    private static Vec2[] Rounded(List<Vec2> line)
    {
        var round = new List<Vec2> { line[0] };
        for (int k = 1; k < line.Count; k++)
        {
            (Vec2 a, Vec2 b) = (line[k - 1], line[k]);
            round.Add(new Vec2((0.75 * a.X) + (0.25 * b.X), (0.75 * a.Y) + (0.25 * b.Y)));
            round.Add(new Vec2((0.25 * a.X) + (0.75 * b.X), (0.25 * a.Y) + (0.75 * b.Y)));
        }
        round.Add(line[^1]);
        return [.. round.Select(at => new Vec2(Math.Round(at.X, 5), Math.Round(at.Y, 5)))];
    }

    // The line without what lies within the town it starts from, or ends in.
    private static List<Vec2> FromGate(List<Vec2> line, Settlement town, bool last = false)
    {
        List<Vec2> way = [.. last ? line.AsEnumerable().Reverse() : line];
        // The share of the way out to a point at which the houses end.
        double Edge(Vec2 at)
        {
            double off = Math.Max(Math.Sqrt(at.DistanceSquaredTo(town.At)), 1e-9);
            return town.Reach(new Vec2((at.X - town.At.X) / off, (at.Y - town.At.Y) / off)) / Unit / off;
        }
        int first = Math.Min(Math.Max(1, way.FindLastIndex(at => Edge(at) > 1) + 1), way.Count - 1);
        Vec2 out_ = way[first];
        double share = Math.Min(1, Edge(out_));
        way.RemoveRange(0, first);
        way.Insert(0, new Vec2(town.At.X + (share * (out_.X - town.At.X)), town.At.Y + (share * (out_.Y - town.At.Y))));
        if (last)
        {
            way.Reverse();
        }
        return way;
    }

    // The lanes among these villages, and from each to a road that passes near; none through water or up steep hills.
    private IEnumerable<(Road Line, byte Rank)> Lanes(List<Settlement> villages, List<Vec2> onRoads)
    {
        for (int i = 0; i < villages.Count; i++)
        {
            Settlement a = villages[i];
            for (int j = 0; j < i; j++)
            {
                Settlement b = villages[j];
                if (a.At.DistanceSquaredTo(b.At) < LongestLane * LongestLane && Joined(a, b, villages) && Lane(b.At, a.At, b.Key, a.Key) is { } lane)
                {
                    yield return (lane, Math.Max(a.Rank, b.Rank)); // as old as the younger of the two
                }
            }
            (Vec2 on, double near) = (default, NearRoad * NearRoad);
            foreach (Vec2 at in onRoads)
            {
                double away = at.DistanceSquaredTo(a.At);
                (on, near) = away < near ? (at, away) : (on, near);
            }
            if (near < NearRoad * NearRoad && Lane(a.At, on, a.Key, 0) is { } link)
            {
                yield return (link, a.Rank);
            }
        }
    }

    private Road? Lane(Vec2 from, Vec2 to, ulong a, ulong b) => _lanes.GetOrAdd((a, b), _ =>
    {
        var line = new List<Vec2> { from };
        Bend(from, to, line);
        double before = double.NaN;
        foreach (Vec2 at in line)
        {
            Site site = _detail.SiteAt(at.X, at.Y);
            if (AtSea(site) || Math.Abs(site.Metres - before) > 50)
            {
                return null;
            }
            before = site.Metres;
        }
        return new Road(Rounded(line), 3);
    });

    // The bridges that carry a road over rivers.
    private IEnumerable<Building> Bridges(Road road)
    {
        const double Step = 4, Widest = 200; // metres
        Vec2? last = null, shore = null;
        for (int k = 1; k < road.Points.Length; k++)
        {
            (Vec2 a, Vec2 b) = (road.Points[k - 1], road.Points[k]);
            double length = Math.Sqrt(a.DistanceSquaredTo(b));
            for (double t = 0; t < length; t += Step / Unit)
            {
                var at = new Vec2(a.X + (t / length * (b.X - a.X)), a.Y + (t / length * (b.Y - a.Y)));
                bool wet = _detail.SiteAt(at.X, at.Y).Bank == 0;
                shore = wet ? shore ?? last : shore;
                if (!wet && shore is { } from)
                {
                    double span = Math.Sqrt(from.DistanceSquaredTo(at));
                    var middle = new Vec2((from.X + at.X) / 2, (from.Y + at.Y) / 2);
                    double deck = Math.Max(_detail.SiteAt(from.X, from.Y).Metres, _detail.SiteAt(at.X, at.Y).Metres) - _detail.SiteAt(middle.X, middle.Y).Metres;
                    if (span * Unit < Widest)
                    {
                        yield return new Building(middle, new Vec2((at.X - from.X) / span, (at.Y - from.Y) / span),
                            (span * Unit) + 8, road.Width + 1, Math.Clamp(deck + 1, 2.5, 12), BuildingKind.Bridge, 0, Walls.Stone, Roof.Flat);
                    }
                    shore = null;
                }
                last = at;
            }
        }
    }
}
