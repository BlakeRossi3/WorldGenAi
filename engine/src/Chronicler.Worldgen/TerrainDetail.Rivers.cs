namespace Chronicler.Worldgen;

// The valleys and channels that rivers carve.
public sealed partial class TerrainDetail
{
    private const double BucketSize = 1; // map units: a few meander bends
    private const double FloorRelief = 0.45; // share of the relief kept on valley floors...
    private const double FloodplainHeight = 8 / MetresPerElevation; // ...easing off towards at most this above the river
    private const double EstuaryDepth = 7 / MetresPerElevation;
    private const double ValleyDry = 10 / MetresPerElevation; // how much deeper the water lies under a valley's edge than beside its river

    // Cuts the valley of the river with the course `p`, which has cut off `loops`; returns how high its water stands at each point.
    private double[] Valley(List<double> segments, double[] p, IEnumerable<Oxbow> loops)
    {
        // The valley follows the course with its bends averaged out, and its flat floor spans the meander belt: as
        // far as the course strays from that line within two bends.
        int n = p.Length / Rivers.Stride;
        double[] cx = Mean(Mean(p, 0, n), 0, n), cy = Mean(Mean(p, 1, n), 0, n), belt = new double[n], surface = new double[n], wall = new double[n];
        for (int k = 0; k < n; k++)
        {
            for (int j = Math.Max(0, k - 12); j <= Math.Min(n - 1, k + 12); j++)
            {
                belt[k] = Math.Max(belt[k], Math.Sqrt(Square(p[j * Rivers.Stride] - cx[k]) + Square(p[(j * Rivers.Stride) + 1] - cy[k])));
            }
        }
        foreach (Oxbow loop in loops)
        {
            for (int k = loop.From; k <= loop.From + Oxbows.Neck; k++)
            {
                belt[k] = Enumerable.Range(0, loop.Points.Length / Rivers.Stride).Select(j => j * Rivers.Stride).Max(j => Math.Sqrt(Square(loop.Points[j] - cx[k]) + Square(loop.Points[j + 1] - cy[k])));
            }
        }

        // The water surface may not stand above the ground across the inner part of its valley, nor rise downstream,
        // nor sink below the sea. `wall` is how far the ground across the valley stands above it.
        for (int k = 0; k < n; k++)
        {
            int a = Math.Max(0, k - 1), b = Math.Min(n - 1, k + 1);
            double dx = cx[b] - cx[a], dy = cy[b] - cy[a], length = Math.Max(Math.Sqrt((dx * dx) + (dy * dy)), 1e-9);
            double reach = (belt[k] + (0.4 * ValleyHalfWidth(p[(k * Rivers.Stride) + 2]))) / length;
            double level = Math.Min(p[(k * Rivers.Stride) + 3], k > 0 ? surface[k - 1] : double.MaxValue), high = 0;
            for (int side = -4; side <= 4; side++)
            {
                double g = GroundOrLake(cx[k] - (dy * reach * side / 4), cy[k] + (dx * reach * side / 4));
                (level, high) = (Math.Min(level, g), Math.Max(high, g));
            }
            surface[k] = Math.Max(level, Heightmap.SeaLevel);
            wall[k] = Math.Max(0, high - surface[k]);
        }
        // One valley segment a bend (the averaged course is smooth at that scale), its sides wider the higher they
        // rise (ValleyWidening), so deep valleys are not box canyons.
        for (int k = 0; k + 1 < n; k += ValleyStep)
        {
            int e = Math.Min(k + ValleyStep, n - 1);
            double strength = Math.Max(p[(k * Rivers.Stride) + 2], p[(e * Rivers.Stride) + 2]);
            double floor = Math.Max(belt[k], belt[e]) + RiverHalfWidth(strength);
            double high = Math.Max(wall[k], wall[e]);
            double sides = ValleyHalfWidth(strength) + (ValleyWidening * high / (1 + (high / GorgeWall)));
            AddSegment(segments, cx[k], cy[k], cx[e], cy[e], floor, floor + sides, surface[k], surface[e], channel: false);
        }
        return surface;
    }

    // Where a river runs down steeply, its valley further down has cut into the slope above. There its water comes down to that
    // ground, in falls that have eaten their way back into it.
    private void Lower(double[] surface, double[] p)
    {
        for (int k = 0; k < surface.Length; k++)
        {
            double x = p[k * Rivers.Stride], y = p[(k * Rivers.Stride) + 1];
            double left = Math.Max(Carve(x, y, GroundOrLake(x, y), false).Elevation, p[^1]);
            surface[k] = Math.Min(surface[k], Math.Min(left, k > 0 ? surface[k - 1] : double.MaxValue));
        }
    }

    // How high the water of a loop stands at each point, or its floor if it has silted up, from that of the river it was cut off.
    private double[] Surface(Oxbow loop, double[] river)
    {
        (double from, double to) = (river[loop.From], river[loop.From + Oxbows.Neck]);
        int last = (loop.Points.Length / Rivers.Stride) - 1;
        // The older a hollow, the more of it has filled up, but for its ends, which meet the river.
        double full = loop.Silted < Oxbows.Years ? 0.2 + (0.7 * Math.Min(1, (Oxbows.Years - loop.Silted) / 5000.0)) : 0;
        return [.. Enumerable.Range(0, last + 1).Select(k =>
        {
            (double level, double x, double y) = (from + ((to - from) * k / last), loop.Points[k * Rivers.Stride], loop.Points[(k * Rivers.Stride) + 1]);
            return k == 0 || k == last ? level : level + (full * Math.Max(0, Carve(x, y, GroundOrLake(x, y), false).Elevation - level));
        })];
    }

    // Cuts the channel of a river or loop, its water at the height of `surface`.
    // It follows a Catmull-Rom curve through the points of the course, in four straight pieces a step, so it has no corners close up
    // (HYD-010); the first is short, and a fall comes down in it. Its banks are ChannelBank wide.
    private void Channel(List<double> segments, double[] p, double[] surface)
    {
        int n = surface.Length;
        double px = p[0], py = p[1];
        for (int k = 0; k + 1 < n; k++)
        {
            double bank = RiverHalfWidth(Math.Max(p[(k * Rivers.Stride) + 2], p[((k + 1) * Rivers.Stride) + 2]));
            double level = surface[k];
            for (int piece = 1; piece <= 4; piece++)
            {
                double along = (0.3 * piece) - 0.2, qx = 0, qy = 0;
                for (int c = -1; c <= 2; c++)
                {
                    int at = Math.Clamp(k + c, 0, n - 1) * Rivers.Stride;
                    (qx, qy) = (qx + (CatmullRom(along, c) * p[at]), qy + (CatmullRom(along, c) * p[at + 1]));
                }
                double to = surface[k] + ((surface[k] - surface[k + 1] > LeastFall ? 1 : along) * (surface[k + 1] - surface[k]));
                AddSegment(segments, px, py, qx, qy, bank, bank + ChannelBank, level, to, channel: true);
                (px, py, level) = (qx, qy, to);
            }
        }
    }

    private double GroundOrLake(double x, double y)
    {
        (double ground, double lake, double inside) = (Ground(x, y, SurfaceDetail), _lake[Node(x, y)], Height(_inLake, x, y));
        return lake < 0 ? ground : inside > 0.5 ? Math.Max(ground, lake) : Contain(ground, lake, inside);
    }

    // Adds a carving segment to the valley buckets or the channel cells its reach overlaps.
    private void AddSegment(List<double> segments, double ax, double ay, double bx, double by, double floor, double reach, double from, double to, bool channel)
    {
        int id = segments.Count / SegmentStride;
        double left = Math.Min(ax, bx) - reach, right = Math.Max(ax, bx) + reach, top = Math.Min(ay, by) - reach, bottom = Math.Max(ay, by) + reach;
        segments.AddRange((ReadOnlySpan<double>)[ax, ay, bx, by, floor, reach, from, to, left, top, right, bottom]);
        if (channel)
        {
            for (long j = Cell(top); j <= Cell(bottom); j++)
            {
                for (long i = Cell(left); i <= Cell(right); i++)
                {
                    (_channels.TryGetValue((j << 32) + i, out List<int>? ids) ? ids : _channels[(j << 32) + i] = []).Add(id);
                }
            }
            return;
        }
        for (int j = Math.Max(0, Bucket(top)); j <= Math.Min(_bucketRows - 1, Bucket(bottom)); j++)
        {
            for (int i = Math.Max(0, Bucket(left)); i <= Math.Min(_bucketColumns - 1, Bucket(right)); i++)
            {
                (_buckets[(j * _bucketColumns) + i] ??= []).Add(id);
            }
        }
    }

    private static long Cell(double position) => (long)Math.Floor(position / ChannelCell);

    private static int Bucket(double position) => (int)Math.Floor(position / BucketSize);

    // In map units; the web draws the same widths.
    private static double RiverHalfWidth(double strength) => Rivers.Width(strength) / 2 / MetresPerUnit;

    // Mean of each window of seven values (offset k of each stride-sized group in `values`), clamped at the ends: a
    // bend is about six points, so two passes cancel the meanders and keep the course's large-scale line.
    private static double[] Mean(double[] values, int k, int n)
    {
        int stride = values.Length / n;
        double[] mean = new double[n];
        for (int i = 0; i < n; i++)
        {
            for (int j = i - 3; j <= i + 3; j++)
            {
                mean[i] += values[(Math.Clamp(j, 0, n - 1) * stride) + k] / 7;
            }
        }
        return mean;
    }

    private static double ValleyHalfWidth(double strength) => RiverHalfWidth(strength) + 1.1 + (0.25 * strength);

    // The ground carved by the rivers near (x, y): each valley floor spans its meander belt just above the river's
    // surface (keeping FloorRelief of the relief, easing off to at most FloodplainHeight, so floodplains are gently
    // textured yet low enough to flood and to grow riverside woods) and eases up to the ground beyond
    // (smoothstep to the valley's edge); the channel along the course itself is cut down to the surface, so a river is
    // the lowest line of its valley. Where valleys meet the lowest wins, which keeps the ground continuous.
    // Also returns the lowest river surface whose valley reaches the point (-1 if none) and the distance from the
    // nearest channel's water (PositiveInfinity beyond its banks).
    private (double Elevation, double Drain, double Bank) Carve(double x, double y, double ground, bool inWater, double lake = -1, double inLake = 0)
    {
        int bx = Bucket(x), by = Bucket(y);
        double e = double.MaxValue, drain = -1, bank = double.PositiveInfinity, water = double.MaxValue;
        if (bx < 0 || by < 0 || bx >= _bucketColumns || by >= _bucketRows || _buckets[(by * _bucketColumns) + bx] is not { } valleys)
        {
            return (ground, drain, bank);
        }
        // Valley sides stand up to three times as steep in places, here on one bank, there on the other, so a valley is
        // not a trench of one width dug across the country.
        double steepen = 0; // worked out for the first that reaches here, for most don't
        foreach (int id in valleys)
        {
            if (Reach(id, x, y, false) is (double side, double surface, _))
            {
                steepen = steepen > 0 ? steepen : 1 + (2 * Math.Clamp(0.4 + (1.2 * _noise.Fractal((x / 5) - 37.1, (y / 5) + 58.6, 4)), 0, 1));
                double relief = ground - surface;
                if (relief < 0 && inWater)
                {
                    (e, drain) = (Math.Min(e, ground), drain < 0 ? surface : Math.Min(drain, surface));
                    continue; // the bed of the sea or lake the river runs into
                }
                double floor = Math.Max(0, FloorRelief * relief); // a hollow below the river is filled to it, but for the outer third
                double rise = Ease(relief > 0 ? side * steepen : (3 * side) - 2);
                floor *= FloodplainHeight / (FloodplainHeight + floor);
                e = Math.Min(e, surface + floor + ((relief - floor) * rise));
                double level = surface - (ValleyDry * side * side);
                drain = drain < 0 ? level : Math.Min(drain, level); // water runs to the lowest river that drains here (HYD-010)
            }
        }
        e = drain < 0 ? ground : lake < 0 ? e : Contain(e, lake, inLake); // only the channel cuts through the shore that holds a lake
        if (_channels.TryGetValue((Cell(y) << 32) + Cell(x), out List<int>? channels))
        {
            double rough = 0; // likewise: the walls of its gorges have ribs and bays
            foreach (int id in channels)
            {
                if (Reach(id, x, y, true) is (double side, double surface, double beyond))
                {
                    rough = rough > 0 ? rough : 1 + (0.8 * _noise.Fractal((x / 0.05) - 11.3, (y / 0.05) + 6.8, 3));
                    double bed = inWater ? surface - EstuaryDepth : surface; // the sea or lake runs up the channel to its shore
                    e = Math.Min(e, bed + (Math.Max(0, ground - bed) * Ease(side * rough)));
                    if (id < _hollows)
                    {
                        (bank, water) = (Math.Min(bank, beyond), beyond > 0 ? water : Math.Min(water, surface));
                    }
                }
            }
        }
        return (e, water < double.MaxValue ? water : drain, bank); // in a river's water, that river drains it
    }

    // For a segment that reaches (x, y): how far up its side the point is (0 on its floor, 1 at its reach),
    // the surface level there, and the distance beyond its floor. A channel's reaches nothing upstream of its start, where the
    // one before ends: the pool below a fall would eat its lip.
    private (double Side, double Surface, double Beyond)? Reach(int id, double x, double y, bool channel)
    {
        int s = id * SegmentStride;
        if (x < _segments[s + 8] || y < _segments[s + 9] || x > _segments[s + 10] || y > _segments[s + 11])
        {
            return null;
        }
        double ax = _segments[s], ay = _segments[s + 1], dx = _segments[s + 2] - ax, dy = _segments[s + 3] - ay;
        double length2 = (dx * dx) + (dy * dy);
        double t = length2 > 0 ? (((x - ax) * dx) + ((y - ay) * dy)) / length2 : 0;
        if (channel && t < 0)
        {
            return null;
        }
        t = Math.Clamp(t, 0, 1);
        double ox = x - (ax + (t * dx)), oy = y - (ay + (t * dy));
        double floor = _segments[s + 4], reach = _segments[s + 5], distance2 = (ox * ox) + (oy * oy);
        if (distance2 >= reach * reach)
        {
            return null;
        }
        double beyond = Math.Max(0, Math.Sqrt(distance2) - floor);
        return (beyond / (reach - floor), _segments[s + 6] + (t * (_segments[s + 7] - _segments[s + 6])), beyond);
    }
}
