using System.Collections.Concurrent;
using Chronicler.Geometry;

namespace Chronicler.Worldgen;

// The brooks and streams too small for the world's rivers (HYD-014). The relief's drainage says which node runs to which; the
// course between them is found on the fine ground when somebody looks, since the whole continent's would take minutes.
public sealed partial class TerrainDetail
{
    /// <summary>Values to a point of <see cref="TerrainTile.Brooks"/>.</summary>
    public const int BrookStride = 5;

    private const double LeastBrook = 0.035; // rain draining through it, as Hydrology.Flux has it: ~8 km² of fairly wet country
    private const double BrookReach = 60 / MetresPerUnit; // how far off a brook shapes the ground at most
    private const double BrookBlock = 0.1; // map units: squares whose pieces of brook are kept together
    private const int LongestStream = 12; // nodes (~8 km): longer ones are cut up, so that one look doesn't need them whole
    private const double BrookValley = 1.2; // map units (1.5 km) that a brook may stray from the relief's drainage to go round a hill
    private const int BrookPieces = 12; // of the curve between two of its points, some 80 m apart
    private const int BrooksKept = 3000, BlocksKept = 100_000;

    // A stream from its spring to where it joins another, a river or the sea: the points it runs by, how wide it is there
    // (half, map units), and which stream it runs into at which of its points (-1: none).
    private sealed record Stream(Vec2[] Nodes, double[] Half, int Into, int At, bool Ends);

    // A point of a stream's course: how wide it is (half, 0 where a lake or ice covers it, -1 where it is lost), its level, metres from the spring.
    private readonly record struct BrookPoint(double X, double Y, double Half, double Level, double Along);

    private readonly List<Stream> _streams = [];
    private readonly Dictionary<(int Column, int Row), List<int>> _reaches = []; // the streams that may run through each map unit
    private readonly ConcurrentDictionary<int, Lazy<BrookPoint[]>> _brooks = new(); // their courses
    private readonly ConcurrentDictionary<(int Column, int Row), Lazy<(BrookPoint A, BrookPoint B)[]>> _blocks = new();

    /// <summary>Spots some 50 m apart along the brooks at least <paramref name="width"/> metres wide within <paramref name="reach"/> map units east or west and north or south of (<paramref name="x"/>, <paramref name="y"/>).</summary>
    public IEnumerable<Vec2> BrooksNear(double x, double y, double reach, double width) =>
        BrooksWithin(x - reach, y - reach, 2 * reach, 0, width / 2 / MetresPerUnit).SelectMany(run => run.Where((_, k) => k % 6 == 0)).Select(at => new Vec2(at.X, at.Y));

    // Gathers the relief's drainage into streams, each with the most water running on where two meet. `mouths` are the nodes on rivers.
    private void Gather(Flow water, int columns, double step, Dictionary<int, Vec2> mouths)
    {
        float[] flow = new float[water.Still.Length];
        int[] joining = new int[water.Still.Length], main = new int[water.Still.Length];
        Array.Fill(main, -1);
        double share = step * step * World.Mesh.SolidRegionCount / (World.Settings.Width * World.Settings.Height * Hydrology.ReferenceRain);
        float[] rain = new float[columns];
        for (int n = 0; n < water.Still.Length; n++)
        {
            if (n % columns == 0)
            {
                ReadRow(_rain, _columns, _rows, _step, 0, ((n / columns) - 2) * step, rain);
            }
            if (!water.Still[n])
            {
                joining[water.Below(n, columns)]++;
                flow[n] = (float)(share * Math.Max(0, rain[n % columns]));
            }
        }
        for (int top = 0; top < water.Still.Length; top++)
        {
            for (int n = top; !water.Still[n] && joining[n] == 0;)
            {
                int below = water.Below(n, columns);
                main[below] = flow[n] >= LeastBrook && (main[below] < 0 || flow[n] > flow[main[below]]) ? n : main[below];
                flow[below] += water.Still[below] ? 0 : flow[n];
                joining[n] = -1; // done
                joining[below]--;
                n = below;
            }
        }
        var ends = new Stack<(int Node, int Into, int At)>();
        for (int n = 0; n < water.Still.Length; n++)
        {
            if (!water.Still[n] && flow[n] >= LeastBrook && water.Still[water.Below(n, columns)])
            {
                ends.Push((n, -1, 0));
            }
        }
        while (ends.TryPop(out (int Node, int Into, int At) end))
        {
            var path = new List<int> { water.Below(end.Node, columns) };
            for (int n = end.Node; n >= 0; n = main[n])
            {
                path.Add(n);
                if (path.Count > LongestStream && main[n] >= 0)
                {
                    ends.Push((main[n], _streams.Count, 0));
                    break;
                }
            }
            path.Reverse();
            for (int k = 0; k < path.Count - 1; k++)
            {
                for (int d = 0; d < 8; d++)
                {
                    int n = path[k] + Neighbours[2 * d] + (Neighbours[(2 * d) + 1] * columns);
                    if (!water.Still[n] && n != main[path[k]] && flow[n] >= LeastBrook && water.Below(n, columns) == path[k])
                    {
                        ends.Push((n, _streams.Count, k));
                    }
                }
            }
            bool river = mouths.TryGetValue(path[^1], out Vec2 mouth);
            Vec2[] nodes = [.. path.Select(n => new Vec2(((n % columns) - 2 + water.East[n + columns + 1]) * step, ((n / columns) - 2 + water.South[n + columns + 1]) * step))];
            nodes[^1] = river ? mouth : nodes[^1];
            var squares = new HashSet<(int, int)>();
            foreach (Vec2 at in nodes)
            {
                for (int j = (int)Math.Floor(at.Y - BrookValley); j <= at.Y + BrookValley; j++)
                {
                    for (int i = (int)Math.Floor(at.X - BrookValley); i <= at.X + BrookValley; i++)
                    {
                        squares.Add((i, j));
                    }
                }
            }
            foreach ((int, int) square in squares)
            {
                (_reaches.TryGetValue(square, out List<int>? found) ? found : _reaches[square] = []).Add(_streams.Count);
            }
            _streams.Add(new Stream(nodes, [.. path.Select(n => BrookHalf(flow[n])).SkipLast(1), BrookHalf(flow[path[^2]])], end.Into, end.At, river));
        }
    }

    // Half a brook's width, map units: ~1.2 m wide where it begins, 4 m from the rain of 230 km², near the 15 m at which a river begins.
    private static double BrookHalf(double flow)
    {
        double root = Math.Sqrt(Math.Sqrt(Math.Min(1, flow / Hydrology.RiverFlux)));
        return 7.5 * root * Math.Sqrt(root) / MetresPerUnit;
    }

    // The ground a brook finds, and the water on it.
    private (float Elevation, float Depth, Water Cover, double Drain, double Bank, float Silt) BrookGround(double x, double y)
    {
        Relief ground = Base(x, y, true);
        double detail = Detail(x, y, ground, CountryAt(x, y), default, 0, Octaves(0.05)).H;
        return Sample(x, y, ground.H + detail + Desert(x, y, ground, Smooth(_rain, x, y).H, 0.05).Rise);
    }

    private double BrookLevel(Vec2 at) => BrookGround(at.X, at.Y) is (float ground, float depth, _, _, _, _) ? ground + depth : 0;

    // The lowest spot near node k of a stream, where its water runs.
    private Vec2 Lowest(Stream stream, int k)
    {
        Vec2 node = stream.Nodes[k];
        for (double reach = 0.35 * _reliefStep; reach > 0.05 * _reliefStep; reach /= 4)
        {
            Vec2 middle = node;
            node = Enumerable.Range(0, 25).Select(n => new Vec2(middle.X + (((n % 5) - 2) * reach / 2), middle.Y + (((n / 5) - 2) * reach / 2))).MinBy(BrookLevel);
        }
        return node;
    }

    private BrookPoint[] Course(int stream) => Recall(_brooks, BrooksKept, stream, key => Follow(_streams[key]));

    // The course of a stream down the fine ground: the way with the least to climb, then by the lowest spots across it, curved,
    // with small bends of its own.
    private BrookPoint[] Follow(Stream stream)
    {
        // It ends in the river or stream it joins, wherever it first meets it, or where the next piece of it begins.
        BrookPoint[] into = stream.At > 0 ? Course(stream.Into) : [];
        Vec2 last = stream.Nodes[^1];
        last = stream.Ends ? last : into.Length > 0 ? into.Select(at => new Vec2(at.X, at.Y)).MinBy(last.DistanceSquaredTo) : Lowest(stream, stream.Nodes.Length - 1);
        List<Vec2> way = Way(Lowest(stream, 0), last, stream.Nodes);
        for (int round = 0; round < 2; round++)
        {
            for (int k = way.Count - 1; k > 0; k--)
            {
                (Vec2 a, Vec2 b) = (way[k - 1], way[k]);
                (double dx, double dy) = (b.X - a.X, b.Y - a.Y);
                way.Insert(k, Enumerable.Range(-4, 9).Select(n => 0.07 * n).Select(t => (At: new Vec2(((a.X + b.X) / 2) - (t * dy), ((a.Y + b.Y) / 2) + (t * dx)), Off: 25 * t * t))
                    .MinBy(spot => (BrookLevel(spot.At) * MetresPerElevation) + spot.Off).At);
            }
        }
        var course = new BrookPoint[((way.Count - 1) * BrookPieces) + 1];
        double[] heights = new double[course.Length];
        double size = 0.05 + (10 * stream.Half[^1]); // of a bend, map units; the same all along, or its bends would tangle
        double level = double.MaxValue, along = 0, least = stream.Into >= 0 && into.Length == 0 ? BrookLevel(last) : 0;
        for (int n = 0; n < course.Length; n++)
        {
            (int k, double t) = (n / BrookPieces, (double)(n % BrookPieces) / BrookPieces);
            double x = 0, y = 0;
            for (int c = -1; c <= 2; c++)
            {
                Vec2 p = way[Math.Clamp(k + c, 0, way.Count - 1)];
                (x, y) = (x + (CatmullRom(t, c) * p.X), y + (CatmullRom(t, c) * p.Y));
            }
            double grown = (double)n / course.Length, half = stream.Half[0] + (grown * (stream.Half[^1] - stream.Half[0]));
            double swing = 0.22 * size * Math.Min(1, 0.05 * Math.Min(n, course.Length - 1 - n));
            (x, y) = (x + (swing * _noise.Sample((x / size) + 13.7, (y / size) - 88.1)), y + (swing * _noise.Sample((x / size) - 51.9, (y / size) + 37.3)));
            (float ground, float depth, Water cover, _, double bank, _) = BrookGround(x, y);
            level = Math.Min(n > 0 && course[n - 1].Half == 0 ? double.MaxValue : level, heights[n] = ground + depth); // out of a lake it starts anew
            along += n > 0 ? Math.Sqrt(Square(x - course[n - 1].X) + Square(y - course[n - 1].Y)) * MetresPerUnit : 0;
            course[n] = new BrookPoint(x, y, cover == Water.Land && IceLevel(x, y) < ground ? half : 0, level, along);
            BrookPoint met = into.FirstOrDefault(at => Square(at.X - x) + Square(at.Y - y) < Square(at.Half + 0.01));
            if (bank == 0 || cover == Water.Ocean || met.Level > 0)
            {
                (course, least) = (course[..(n + 1)], met.Level);
            }
        }
        // It cannot run in below the other's water: it ends in the hollow that keeps it from it, if there is one. Where it
        // would stand on a bank or cut a gorge it isn't seen either, nor beyond the country it is listed in.
        int hollow = Array.IndexOf(heights, heights[..course.Length].Min());
        for (int n = 0; n < course.Length; n++)
        {
            level = n > hollow || course[n].Level > least - (3 / MetresPerElevation) ? Math.Max(course[n].Level, least) : course[n].Level;
            double cut = (heights[n] - level) * MetresPerElevation;
            var spot = new Vec2(course[n].X, course[n].Y);
            bool seen = cut is > -3 and < 30 && stream.Nodes.Any(at => at.DistanceSquaredTo(spot) < BrookValley * BrookValley);
            course[n] = course[n] with { Level = level, Half = seen ? course[n].Half : -1 };
        }
        return course;
    }

    // The way from one spot to another along a stream's nodes that climbs the least, a point every other step of the spurs' grid.
    private List<Vec2> Way(Vec2 from, Vec2 to, Vec2[] nodes)
    {
        double step = _reliefStep / SpurFiner;
        int left = (int)((nodes.Min(at => at.X) - BrookValley) / step), top = (int)((nodes.Min(at => at.Y) - BrookValley) / step);
        int columns = (int)((nodes.Max(at => at.X) + BrookValley) / step) - left + 2, rows = (int)((nodes.Max(at => at.Y) + BrookValley) / step) - top + 2;
        Vec2 Spot(int n) => new(((n % columns) + left) * step, ((n / columns) + top) * step);
        int Node(Vec2 at) => ((Math.Clamp((int)Math.Round(at.Y / step) - top, 1, rows - 2)) * columns) + Math.Clamp((int)Math.Round(at.X / step) - left, 1, columns - 2);
        double[] height = new double[columns * rows], cost = new double[height.Length];
        int[] before = new int[height.Length];
        Array.Fill(cost, double.MaxValue);
        int start = Node(from), end = Node(to);
        (cost[start], height[start]) = (0, BrookLevel(Spot(start)) * MetresPerElevation);
        var queue = new PriorityQueue<(int Node, double Cost), (double, int)>();
        queue.Enqueue((start, 0), (0, start));
        while (queue.TryDequeue(out (int Node, double Cost) was, out _) && was.Node != end)
        {
            int n = was.Node;
            for (int k = 0; k < 8 && was.Cost == cost[n]; k++)
            {
                int m = n + Neighbours[2 * k] + (Neighbours[(2 * k) + 1] * columns);
                if (!Inside(m, columns, rows) || (height[m] == 0 && nodes.Append(to).All(at => at.DistanceSquaredTo(Spot(m)) > BrookValley * BrookValley)))
                {
                    continue;
                }
                height[m] = height[m] == 0 ? BrookLevel(Spot(m)) * MetresPerElevation : height[m];
                // A metre up is worth going 60 m round.
                double sum = cost[n] + ((k < 4 ? 1 : Math.Sqrt(2)) * step * MetresPerUnit) + (60 * Math.Max(0, height[m] - height[n]));
                if (sum < cost[m])
                {
                    (cost[m], before[m]) = (sum, n);
                    queue.Enqueue((m, sum), (sum + (Math.Sqrt(Spot(m).DistanceSquaredTo(Spot(end))) * MetresPerUnit), m));
                }
            }
        }
        var way = new List<Vec2> { to };
        for (int n = before[end], k = 1; n != start && end != start && cost[end] < double.MaxValue; n = before[n], k++)
        {
            if (k % 2 == 0)
            {
                way.Add(Spot(n));
            }
        }
        way.Add(from);
        way.Reverse();
        return way;
    }

    // The pieces of brook that shape the ground of the block holding (x, y).
    private (BrookPoint A, BrookPoint B)[] BrooksAt(double x, double y)
    {
        var block = (Column: (int)Math.Floor(x / BrookBlock), Row: (int)Math.Floor(y / BrookBlock));
        return Recall(_blocks, BlocksKept, block, at =>
            [.. BrooksWithin(at.Column * BrookBlock, at.Row * BrookBlock, BrookBlock, BrookReach, 0).SelectMany(run => run.Zip(run.Skip(1)))]);
    }

    // The stretches of brook at least `half` wide within `margin` of the square at (x, y).
    private IEnumerable<List<BrookPoint>> BrooksWithin(double x, double y, double size, double margin, double half)
    {
        (double left, double top, double right, double bottom) = (x - margin, y - margin, x + size + margin, y + size + margin);
        var streams = new SortedSet<int>();
        for (int j = (int)Math.Floor(top); j <= bottom; j++)
        {
            for (int i = (int)Math.Floor(left); i <= right; i++)
            {
                streams.UnionWith(_reaches.GetValueOrDefault((i, j), []).Where(stream => _streams[stream].Half[^1] >= half));
            }
        }
        foreach (int stream in streams)
        {
            var run = new List<BrookPoint>();
            foreach ((BrookPoint a, BrookPoint b) in Course(stream).Zip(Course(stream).Skip(1)))
            {
                bool here = Math.Max(a.X, b.X) >= left && Math.Min(a.X, b.X) <= right && Math.Max(a.Y, b.Y) >= top && Math.Min(a.Y, b.Y) <= bottom && Math.Min(a.Half, b.Half) >= 0 && a.Half + b.Half > 0;
                if (here)
                {
                    run = run.Count > 0 ? run : [a];
                    run.Add(b);
                }
                else if (run.Count > 0)
                {
                    yield return run;
                    run = [];
                }
            }
            if (run.Count > 0)
            {
                yield return run;
            }
        }
    }

    // The ground at (x, y), which lies `e` high, with the bed of the brook running by, whose banks are the wider the deeper it
    // has cut in; the brook's level (-1: none near) and the distance from its water.
    private (double Elevation, double Level, double Bank) Beside(double x, double y, double e)
    {
        (double nearest, double level) = (BrookReach, -1);
        foreach ((BrookPoint a, BrookPoint b) in BrooksAt(x, y))
        {
            (double dx, double dy) = (b.X - a.X, b.Y - a.Y);
            double t = Math.Clamp((((x - a.X) * dx) + ((y - a.Y) * dy)) / Math.Max((dx * dx) + (dy * dy), 1e-12), 0, 1);
            double off = Math.Max(0, Math.Sqrt(Square(x - a.X - (t * dx)) + Square(y - a.Y - (t * dy))) - a.Half - (t * (b.Half - a.Half)));
            (nearest, level) = off < nearest ? (off, a.Level + (t * (b.Level - a.Level))) : (nearest, level);
        }
        double wide = Math.Min(BrookReach, (4 / MetresPerUnit) + (5 * Math.Abs(e - level) * MetresPerElevation / MetresPerUnit));
        return level < 0 ? (e, -1, double.PositiveInfinity) : (level + ((e - level) * Ease(nearest / wide)), level, nearest);
    }
}
