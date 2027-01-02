using Chronicler.Geometry;

namespace Chronicler.Worldgen;

// Glaciers (WG-040): snow that outlasts the summers above the snowline turns to ice, which gathers in the valleys and creeps down
// them until it has all melted, far below the snowline where much of it comes together.
public sealed partial class TerrainDetail
{
    private const double IceReach = 1500; // metres below the snowline to which the longest glaciers come down
    private const double LeastIce = 5, LeastJoining = 9; // km² of ice a year (see Freeze) from which a valley has a glacier, and that leaves a stripe where it joins another

    private const double DeepestHollow = 150 / MetresPerElevation; // of the hollows that ice fills on its way; in a deeper one it ends

    private readonly float[] _ice; // per node of the relief grid: the level ice fills its valley to; where there is none, far below any side valley

    private readonly Dictionary<(int Column, int Row), List<(Vec2 From, Vec2 To, double Wide)>> _moraines = []; // stripes of rubble on the ice, by square of the map

    private double IceLevel(double x, double y) => Height(_ice, _reliefColumns, _reliefRows, _reliefStep, x, y, rounded: true);

    // Each node of the relief grid passes the ice that forms on it, less what melts there, down the way water would run. The
    // more comes through a valley and the gentler it is, the deeper the ice in it, which fills the valley to that level.
    private (float[] Level, int[] Below, float[] Flow, List<int> Upwards) Freeze()
    {
        float[] ground = new float[_relief.Length], gain = new float[_relief.Length], hollow = new float[_relief.Length], level = new float[_relief.Length];
        Array.Fill(ground, float.NaN); // out of the ice's reach
        for (int n = 0; n < ground.Length; n++)
        {
            double y = ((n / _reliefColumns) - 2) * _reliefStep;
            double line = Heightmap.SeaLevel + (World.Climate.Snowline(Math.Clamp(y / World.Settings.Height, 0, 1)) / MetresPerElevation);
            double h = Height(_coarse, ((n % _reliefColumns) - 2) * _reliefStep, y) + _relief[n];
            level[n] = (float)h - (1000 / (float)MetresPerElevation);
            if (_steep[n] > 0 && Inside(n, _reliefColumns, _reliefRows) && h > Math.Max(Heightmap.SeaLevel, line - (IceReach / MetresPerElevation)))
            {
                (ground[n], gain[n]) = ((float)h, (float)Math.Min(1, (h - line) * MetresPerElevation / 400)); // metres of ice a year
            }
        }

        // From the foot of this high country up each node learns the one below it. Ice does not lie level: it fills hollows to a gentle slope.
        float gentle = (float)(0.02 * _reliefStep * MetresPerUnit / MetresPerElevation);
        int[] below = new int[ground.Length];
        var upwards = new List<int>();
        var queue = new HeightQueue(1024);
        for (int n = 0; n < ground.Length; n++)
        {
            below[n] = -1;
            for (int k = 0; k < 8 && !float.IsNaN(ground[n]) && below[n] < 0; k++)
            {
                int m = n + Neighbours[2 * k] + (Neighbours[(2 * k) + 1] * _reliefColumns);
                below[n] = float.IsNaN(ground[m]) ? m : -1;
            }
            if (below[n] >= 0)
            {
                queue.Add(n, ground[n]);
            }
        }
        while (queue.TryTake(out int n))
        {
            upwards.Add(n);
            for (int k = 0; k < 8; k++)
            {
                int m = n + Neighbours[2 * k] + (Neighbours[(2 * k) + 1] * _reliefColumns);
                if (!float.IsNaN(ground[m]) && below[m] < 0)
                {
                    below[m] = n;
                    hollow[m] = Math.Max(0, ground[n] + gentle - ground[m]);
                    ground[m] += hollow[m];
                    queue.Add(m, ground[m]);
                }
            }
        }
        double area = Square(_reliefStep * KilometresPerUnit);
        float[] flow = new float[ground.Length];
        for (int k = upwards.Count - 1; k >= 0; k--)
        {
            int n = upwards[k];
            flow[n] = hollow[n] > DeepestHollow ? 0 : Math.Max(0, flow[n] + (float)(gain[n] * area));
            flow[below[n]] += flow[n];
        }
        var beside = new HashSet<int>(); // the ice and the ground next to it, where a lower level would pinch it
        foreach (int n in upwards.Where(n => flow[n] > LeastIce))
        {
            for (int k = 0; k < 8; k++)
            {
                int m = n + Neighbours[2 * k] + (Neighbours[(2 * k) + 1] * _reliefColumns);
                level[m] += beside.Add(m) ? 700 / (float)MetresPerElevation : 0;
            }
        }
        foreach (int n in upwards.Where(n => hollow[n] <= DeepestHollow))
        {
            float slope = Math.Max(0.02f, (ground[n] - (float.IsNaN(ground[below[n]]) ? ground[n] : ground[below[n]])) * (float)(MetresPerElevation / (_reliefStep * MetresPerUnit)));
            double deep = flow[n] < LeastIce ? 0 : 80 * Math.Sqrt(Math.Sqrt(flow[n] - LeastIce)) * Math.Min(1.6, Math.Sqrt(0.15 / slope));
            level[n] = Math.Max(level[n], Math.Max(level[below[n]], deep > 0 ? ground[n] + (float)(deep / MetresPerElevation) : 0));
        }
        return (level, below, flow, upwards);
    }

    // The rubble on the edges of two glaciers that meet runs on between them as a stripe down the middle of the ice, as far to
    // each side as the flow on that side needs. Adds the stripes to _moraines, by the squares of the map they cross.
    private void Moraines(int[] below, float[] flow, List<int> upwards)
    {
        const int Smoother = 4;
        foreach (int start in upwards)
        {
            for (int k = 0; k < 8 && flow[start] > LeastJoining; k++)
            {
                int side = start + Neighbours[2 * k] + (Neighbours[(2 * k) + 1] * _reliefColumns);
                if (below[side] != start || flow[side] < LeastJoining || flow[side] > flow[start] / 2)
                {
                    continue; // only where a lesser glacier joins a greater one
                }
                var path = new List<int>();
                for (int n = start; n >= 0 && flow[n] > LeastIce && below[n] >= 0; n = below[n])
                {
                    path.Add(n);
                }
                double left = OnLeft(side, start) ? flow[side] : flow[start] - flow[side], share = left / flow[start];
                var line = new Vec2[path.Count];
                for (int p = 0; p < path.Count; p++)
                {
                    for (int d = 0; d < 8 && p > 0; d++)
                    {
                        int joining = path[p] + Neighbours[2 * d] + (Neighbours[(2 * d) + 1] * _reliefColumns);
                        if (below[joining] == path[p] && joining != path[p - 1])
                        {
                            share = ((share * (flow[path[p]] - flow[joining])) + (OnLeft(joining, path[p]) ? flow[joining] : 0)) / flow[path[p]];
                        }
                    }
                    Vec2 at = Even(p, Node), ahead = Even(p + 1, Node), behind = Even(p - 1, Node);
                    double wayX = ahead.X - behind.X, wayY = ahead.Y - behind.Y, length = Math.Sqrt(Square(wayX) + Square(wayY)) + 1e-9;
                    (wayX, wayY) = (wayX / length, wayY / length);
                    double toLeft = Width(at, wayY, -wayX), toRight = Width(at, -wayY, wayX), off = toLeft - (share * (toLeft + toRight));
                    line[p] = new Vec2(at.X + (off * wayY), at.Y - (off * wayX));
                }
                for (int p = 1; p < path.Count; p++)
                {
                    Vec2 from = Even(p - 1, k => line[k]), on = Even(p, k => line[k]);
                    double wide = Math.Min(130, 30 + (10 * p * _reliefStep)) / MetresPerUnit;
                    for (int row = (int)Math.Floor(Math.Min(from.Y, on.Y) - wide); row <= Math.Max(from.Y, on.Y) + wide; row++)
                    {
                        for (int column = (int)Math.Floor(Math.Min(from.X, on.X) - wide); column <= Math.Max(from.X, on.X) + wide; column++)
                        {
                            if (!_moraines.TryGetValue((column, row), out List<(Vec2, Vec2, double)>? here))
                            {
                                _moraines[(column, row)] = here = [];
                            }
                            here.Add((from, on, wide));
                        }
                    }
                }

                Vec2 Node(int p) => new(((path[p] % _reliefColumns) - 2) * _reliefStep, ((path[p] / _reliefColumns) - 2) * _reliefStep);

                // The mean of the points up to Smoother before and after p, for the path runs from node to node.
                Vec2 Even(int p, Func<int, Vec2> points)
                {
                    (double x, double y) = (0, 0);
                    for (int d = -Smoother; d <= Smoother; d++)
                    {
                        Vec2 point = points(Math.Clamp(p + d, 0, path.Count - 1));
                        (x, y) = (x + point.X, y + point.Y);
                    }
                    return new Vec2(x / ((2 * Smoother) + 1), y / ((2 * Smoother) + 1));
                }
            }
        }

        // Whether ice from node `from` comes in on the left of the way on from node `to`.
        bool OnLeft(int from, int to)
        {
            int next = below[to];
            double wayX = (next % _reliefColumns) - (to % _reliefColumns), wayY = (next / _reliefColumns) - (to / _reliefColumns);
            return ((((from % _reliefColumns) - (to % _reliefColumns)) * wayY) - (((from / _reliefColumns) - (to / _reliefColumns)) * wayX)) > 0;
        }

        // How far the ice reaches from `at`.
        double Width(Vec2 at, double wayX, double wayY)
        {
            const double Step = 0.1;
            double r = 0;
            while (r < 3 && Base(at.X + ((r + Step) * wayX), at.Y + ((r + Step) * wayY)).H < IceLevel(at.X + ((r + Step) * wayX), at.Y + ((r + Step) * wayY)))
            {
                r += Step;
            }
            return r;
        }
    }

    // How much rubble lies on the ice at (x, y), 0 to 1, seen no finer than `pixel`.
    private double Rubble(double x, double y, double pixel)
    {
        double most = 0;
        foreach ((Vec2 a, Vec2 b, double wide) in _moraines.GetValueOrDefault(((int)Math.Floor(x), (int)Math.Floor(y)), []))
        {
            double dx = b.X - a.X, dy = b.Y - a.Y, t = Math.Clamp((((x - a.X) * dx) + ((y - a.Y) * dy)) / (Square(dx) + Square(dy) + 1e-12), 0, 1);
            double seen = Math.Max(wide, 0.8 * pixel);
            most = Math.Max(most, wide / seen * Ease(1.5 * (1 - (Math.Sqrt(Square(x - a.X - (t * dx)) + Square(y - a.Y - (t * dy))) / seen))));
        }
        return most;
    }
}
