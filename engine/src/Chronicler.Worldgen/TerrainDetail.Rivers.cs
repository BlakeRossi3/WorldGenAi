namespace Chronicler.Worldgen;

// The valleys and channels that rivers carve.
public sealed partial class TerrainDetail
{
    private const double BucketSize = 1; // map units: a few meander bends
    private const double FloorRelief = 0.45; // share of the relief kept on valley floors...
    private const double FloodplainHeight = 8 / MetresPerElevation; // ...easing off towards at most this above the river
    private const double EstuaryDepth = 7 / MetresPerElevation;
    private const double ValleyDry = 10 / MetresPerElevation; // how much deeper the water lies under a valley's edge than beside its river

    // Adds a carving segment to the valley buckets or the channel cells its reach overlaps.
    private void AddSegment(List<double> segments, double ax, double ay, double bx, double by, double floor, double reach, double from, double to, bool channel)
    {
        int id = segments.Count / SegmentStride;
        double left = Math.Min(ax, bx) - reach, right = Math.Max(ax, bx) + reach, top = Math.Min(ay, by) - reach, bottom = Math.Max(ay, by) + reach;
        segments.AddRange([ax, ay, bx, by, floor, reach, from, to, left, top, right, bottom]);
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

    // River width grows with strength: 15 m at a source, at most 300 m (the web draws the same widths).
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
