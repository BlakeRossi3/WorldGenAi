namespace Chronicler.Worldgen;

// Hills, valleys and fjords as running water leaves them (WG-031 to WG-033): worked out once for the whole world.
public sealed partial class TerrainDetail
{
    private const double ReliefSlope = 0.18; // slope of a mountainside that gathers little water (36°), elevation per map unit
    private const double LowlandSlope = 0.28; // of low country's steepest hillsides, as a share of a mountain's
    private const double BrookArea = 2; // square map units (~3 km²) that must drain together for a brook to run all year
    private const float NoBrook = 5000;
    private const double TroughHeight = 500; // metres above its floor to which a glacier cut its valley's sides back
    private const double GatherArea = 0.9; // square map units (~1.4 km²) that must drain together to cut a valley
    private const double LevelGround = 0.004; // slope of the mesh's surface below which relief fades, elevation per map unit (~1°)
    private const int FjordSteps = 64; // relief grid nodes a fjord reaches inland (~30 km)

    // Glaciers dug the valleys of cold coasts deeper, below the sea, which has since run up them: deepens the relief
    // there and marks the grid nodes (in `sea`) that the sea now reaches.
    private void DrownFjords(float[] sea)
    {
        int[] steps = new int[_relief.Length]; // from the open sea, plus one; 0 where it has not come
        var queue = new Queue<int>();
        for (int n = _reliefColumns; n < _relief.Length - _reliefColumns; n++)
        {
            // Only the sea beside a valley matters.
            if (_relief[n - 1] < 0 || _relief[n + 1] < 0 || _relief[n - _reliefColumns] < 0 || _relief[n + _reliefColumns] < 0)
            {
                double x = ((n % _reliefColumns) - 2) * _reliefStep, y = ((n / _reliefColumns) - 2) * _reliefStep;
                if (Cold(y) > 0 && sea[Node(x, y)] > 0 && Smooth(_coarse, x, y).H < Heightmap.SeaLevel)
                {
                    steps[n] = 1;
                    queue.Enqueue(n);
                }
            }
        }
        while (queue.TryDequeue(out int n))
        {
            for (int k = 0; k < 8 && steps[n] <= FjordSteps; k++)
            {
                int i = (n % _reliefColumns) + Neighbours[2 * k], j = (n / _reliefColumns) + Neighbours[(2 * k) + 1], m = (j * _reliefColumns) + i;
                if (i < 0 || j < 0 || i >= _reliefColumns || j >= _reliefRows || steps[m] > 0)
                {
                    continue;
                }
                double x = (i - 2) * _reliefStep, y = (j - 2) * _reliefStep, deeper = _relief[m] * (1 + (FjordDepth * Cold(y)));
                if (_relief[m] < 0 && Smooth(_coarse, x, y).H + deeper < Heightmap.SeaLevel)
                {
                    (_relief[m], steps[m]) = ((float)deeper, steps[n] + 1);
                    queue.Enqueue(m);
                    for (int corner = 0; corner < 4; corner++) // the grid is coarser than a fjord is wide
                    {
                        sea[Node(x + (((corner & 1) - 0.5) * _step), y + (((corner >> 1) - 0.5) * _step))] = 1;
                    }
                }
            }
        }
    }

    // Hills and valleys (WG-031, WG-032): what water leaves of the land once uplift and wear balance (stream power: slope ∝ 1 / √area).
    // Water is routed over the mesh's smooth surface, and the land rebuilt upwards from its rivers and the range's foot,
    // by a slope that is steep and even until enough water has gathered to cut a valley, and eases as it gathers more. So
    // mountainsides are clean faces that meet in ridges, over valleys that branch (see Wear). A coarse grid lays out the
    // great valleys, then one ReliefFiner times as fine the spurs between them, with cliffs where the rock is hard. The relief
    // is this surface's departure from its own mean over ~25 km, so it never moves a range's mean height. Low country has gentle
    // slopes, here rolling, there nearly flat, that stay above the sea; but on cold coasts (`coastal` near the sea) glaciers dug
    // the valleys (see DrownFjords). Also returns how high the land stands above its brooks, metres.
    private (float[] Relief, float[] Brook) DrainageRelief(float[] coastal)
    {
        double step = _reliefStep * ReliefFiner;
        (int columns, int rows) = GridSize(step);
        float[] rise = new float[columns * rows], h = new float[columns * rows], mean = new float[columns * rows];
        for (int n = 0; n < h.Length; n++)
        {
            double x = ((n % columns) - 2) * step, y = ((n / columns) - 2) * step;
            Relief coarse = Smooth(_coarse, x, y);
            double rough = 1 + (0.6 * _noise.Sample((x / 5) + 5.5, (y / 5) - 81.2)); // bends the valleys off the grid
            double above = coarse.H - Heightmap.SeaLevel;
            double hills = LowlandSlope * (0.1 + Ease(0.31 + (0.9 * _noise.Sample((x / 60) + 3.3, (y / 60) + 9.1)))) * Math.Min(1, above / 0.02);
            rise[n] = (float)(ReliefSlope * rough * (0.8 + (0.3 * Math.Clamp(Jagged(x, y) + (0.7 * above), 0, 1))) * (above < 0 || !Inside(n, columns, rows) ? 0 : Math.Max(
                (Math.Clamp((above - 0.1) / 0.5, 0, 1) * Level(coarse)) - 0.03, Math.Max(hills, 0.3 * Iced(x, y)))));
            h[n] = (float)(coarse.H + (0.02 * _noise.Sample((x / (4 * step)) - 47.3, (y / (4 * step)) + 12.9)));
        }
        Wear(h, rise, columns, rows, step, 4);

        float[] fine = new float[_reliefColumns * _reliefRows], steep = new float[fine.Length], smooth = new float[_reliefColumns], slope = new float[_reliefColumns];
        int[] nodes = new int[h.Length];
        for (int n = 0; n < fine.Length; n++)
        {
            double x = ((n % _reliefColumns) - 2) * _reliefStep, y = ((n / _reliefColumns) - 2) * _reliefStep;
            if (n % _reliefColumns == 0)
            {
                ReadRow(h, columns, rows, step, 0, y, smooth);
                ReadRow(rise, columns, rows, step, 0, y, slope);
            }
            int at = Holder(n);
            fine[n] = h[at];
            if (Inside(n, _reliefColumns, _reliefRows) && rise[at] + rise[at + 1] + rise[at + columns] + rise[at + columns + 1] > 0)
            {
                double face = Math.Max(0, slope[n % _reliefColumns]), high = Math.Min(1, (4 * face / ReliefSlope) - 1.4); // mountains have cliffs, not low country
                double cliff = high > 0 ? high * Math.Clamp((4 * _noise.Fractal((x / 4) + 61.3, (y / 4) - 7.9, 3)) - 0.8, 0, 1) : 0;
                steep[n] = (float)(face * (1 + (1.1 * cliff)));
                fine[n] = (float)(smooth[n % _reliefColumns] + (0.004 * _noise.Sample((x / 1.7) - 47.3, (y / 1.7) + 12.9)));
            }
        }
        foreach (int n in Courses(_reliefColumns, _reliefRows, _reliefStep))
        {
            fine[n] = Math.Min(fine[n], (float)Smooth(_coarse, ((n % _reliefColumns) - 2) * _reliefStep, ((n / _reliefColumns) - 2) * _reliefStep).H);
        }
        float[] brook = Wear(fine, steep, _reliefColumns, _reliefRows, _reliefStep, 1);
        for (int n = 0; n < fine.Length; n++)
        {
            // Where glaciers were, valleys are troughs: a broad floor between walls cut back steep (WG-033).
            double celsius = brook[n] < TroughHeight ? World.Climate.AtSeaLevel(Math.Clamp(((n / _reliefColumns) - 2) * _reliefStep / World.Settings.Height, 0, 1)) - (0.0065 * (fine[n] - Heightmap.SeaLevel) * MetresPerElevation) : 10;
            if (celsius < 6)
            {
                float cut = (float)(brook[n] * Math.Min(1, (6 - celsius) / 3) * (1 - Ease(0.2 + (0.8 * brook[n] / TroughHeight))));
                (fine[n], brook[n]) = (fine[n] - (cut / (float)MetresPerElevation), brook[n] - cut);
            }
        }
        for (int n = 0; n < fine.Length; n++)
        {
            int at = Holder(n);
            (mean[at], nodes[at]) = (mean[at] + fine[n], nodes[at] + 1);
        }
        for (int n = 0; n < mean.Length; n++)
        {
            mean[n] = nodes[n] > 0 ? mean[n] / nodes[n] : h[n];
        }
        mean = Blur(Blur(mean, columns, rows, ReliefCells), columns, rows, ReliefCells);
        float[] relief = new float[fine.Length];
        double half = (step - _reliefStep) / 2; // squares of the coarse grid were averaged, so their means stand half a square on
        for (int n = 0; n < fine.Length; n++)
        {
            if (n % _reliefColumns == 0)
            {
                ReadRow(mean, columns, rows, step, -half, (((n / _reliefColumns) - 2) * _reliefStep) - half, smooth);
            }
            if (steep[n] == 0)
            {
                continue;
            }
            // Crests stand a little higher than the grid has them, which reading between its nodes would round off.
            double crest = Math.Max(0, fine[n] - (0.25 * (fine[n - 1] + fine[n + 1] + fine[n - _reliefColumns] + fine[n + _reliefColumns])));
            double begun = Math.Min(1, steep[n] / (0.02 * ReliefSlope)), departs = fine[n] + (0.25 * crest) - smooth[n % _reliefColumns]; // it eases in from the shore
            if (departs < 0)
            {
                double x = ((n % _reliefColumns) - 2) * _reliefStep, y = ((n / _reliefColumns) - 2) * _reliefStep;
                double least = -0.6 * (Smooth(_coarse, x, y).H - Heightmap.SeaLevel) / (1 + (FjordDepth * Cold(y)));
                departs = departs >= least ? departs : least + ((departs - least) * Math.Min(1, 3 * Iced(x, y))); // where no ice was
            }
            relief[n] = (float)(departs * begun);
        }
        foreach (int n in Courses(_reliefColumns, _reliefRows, _reliefStep))
        {
            // A river carves its own valley, but the lowest reaches of one that ice dug drown with it.
            double x = ((n % _reliefColumns) - 2) * _reliefStep, y = ((n / _reliefColumns) - 2) * _reliefStep;
            bool drowns = Cold(y) is > 0 and double cold && Smooth(_coarse, x, y).H + (relief[n] * (1 + (FjordDepth * cold))) < Heightmap.SeaLevel;
            relief[n] = drowns ? relief[n] : Math.Max(relief[n], 0);
        }
        return (relief, brook);

        // How far glaciers dug the valleys at (x, y) down below the sea, 0 to 1.
        double Iced(double x, double y) => Cold(y) is > 0 and double cold ? cold * Math.Clamp(5 * Smooth(coastal, x, y).H, 0, 1) : 0;

        // The coarse node whose square, reaching on from it, holds fine node n.
        int Holder(int n) =>
            (((n / _reliefColumns) + (2 * ReliefFiner) - 2) / ReliefFiner * columns) + (((n % _reliefColumns) + (2 * ReliefFiner) - 2) / ReliefFiner);
    }

    // Whether node n has neighbours all round.
    private static bool Inside(int n, int columns, int rows) => n % columns > 0 && n % columns < columns - 1 && n >= columns && n < (rows - 1) * columns;

    // The nodes of a grid along the rivers' courses.
    private IEnumerable<int> Courses(int columns, int rows, double step)
    {
        foreach (River river in World.Rivers)
        {
            double[] p = river.Points;
            for (int k = 0; k + Rivers.Stride < p.Length; k += Rivers.Stride)
            {
                double dx = p[k + Rivers.Stride] - p[k], dy = p[k + Rivers.Stride + 1] - p[k + 1];
                int pieces = 1 + (int)(Math.Max(Math.Abs(dx), Math.Abs(dy)) / step);
                for (int piece = 0; piece <= pieces; piece++)
                {
                    // Clamped: a river can end a little past the grid where it runs off the map edge.
                    int i = (int)Math.Round(((p[k] + (dx * piece / pieces)) / step) + 2), j = (int)Math.Round(((p[k + 1] + (dy * piece / pieces)) / step) + 2);
                    yield return (Math.Clamp(j, 0, rows - 1) * columns) + Math.Clamp(i, 0, columns - 1);
                }
            }
        }
    }

    // Wears the surface `h` down where it may `rise` at all (elevation per map unit, on faces that gather little water): each
    // pass routes the water over it, then builds it anew from the rivers and the ranges' foot, whose heights stay. Returns how
    // high each node stands above the brook or river it drains to, metres, at most NoBrook.
    private float[] Wear(float[] h, float[] rise, int columns, int rows, double step, int passes)
    {
        var spots = new Spot[h.Length]; // what a visit needs, side by side in memory
        for (int n = 0; n < h.Length; n++)
        {
            spots[n] = new Spot { H = h[n], Up = (float)(rise[n] * step), Still = rise[n] == 0 };
        }
        foreach (int n in Courses(columns, rows, step))
        {
            (spots[n].Still, spots[n].Brook) = (true, true);
        }
        var feet = new List<int>(); // the still nodes beside others
        int moving = 0;
        for (int n = 0; n < h.Length; n++)
        {
            if (!spots[n].Still)
            {
                moving++;
                for (int k = 0; k < 8; k++)
                {
                    ref Spot beside = ref spots[n + Neighbours[2 * k] + (Neighbours[(2 * k) + 1] * columns)];
                    if (beside.Still && !beside.Reached)
                    {
                        beside.Reached = true;
                        feet.Add(n + Neighbours[2 * k] + (Neighbours[(2 * k) + 1] * columns));
                    }
                }
            }
        }
        int[] order = new int[moving + feet.Count];
        int[] sides = [1, -1, columns, -columns];
        var queue = new HeightQueue(order.Length);
        for (int pass = 0; pass <= passes; pass++)
        {
            // Nodes are settled lowest first, starting from the still ones, so water always finds a way out of the range. The
            // first time the land is taken as it is, its hollows filled to the brim; after that it is rebuilt.
            for (int n = 0; n < spots.Length; n++)
            {
                ref Spot spot = ref spots[n];
                (spot.Settled, spot.Reached) = (spot.Still, spot.Still);
                spot.H = spot.Still || pass == 0 ? spot.H : float.MaxValue;
            }
            foreach (int n in feet)
            {
                spots[n].Settled = false;
                queue.Add(n, spots[n].H);
            }
            int settled = 0;
            while (queue.TryTake(out int n))
            {
                ref Spot spot = ref spots[n];
                if (spot.Settled)
                {
                    continue;
                }
                spot.Settled = true;
                order[settled++] = n;
                foreach (int side in sides)
                {
                    int m = n + side;
                    if (m < 0 || m >= spots.Length || spots[m].Reached)
                    {
                        continue;
                    }
                    ref Spot next = ref spots[m];
                    float up = pass == 0 ? Math.Max(next.H, spot.H + 1e-6f) : Lean(m, next.Up);
                    if (pass == 0 || up < next.H)
                    {
                        (next.H, next.Reached) = (up, pass == 0); // filled land is reached from its lowest side first
                        queue.Add(m, up);
                    }
                }
                // Once the land is built, each node learns the level of the brook it drains to.
                if (pass == passes && !spot.Still)
                {
                    ref Spot across = ref spots[spots[n - 1].H < spots[n + 1].H ? n - 1 : n + 1], along = ref spots[spots[n - columns].H < spots[n + columns].H ? n - columns : n + columns];
                    spot.Water = spot.Brook ? spot.H : across.H < along.H ? across.Water : along.Water;
                    spot.Reached = true;
                }
            }
            // Water runs down the steepest way; the area it drains is summed from the top down.
            for (int k = settled - 1; k >= 0 && pass < passes; k--)
            {
                int n = order[k], lowest = n;
                ref Spot spot = ref spots[n];
                spot.Water += 1;
                if (spot.Still)
                {
                    continue;
                }
                double steepest = 0;
                for (int d = 0; d < 8; d++)
                {
                    int m = n + Neighbours[2 * d] + (Neighbours[(2 * d) + 1] * columns);
                    double fall = (spot.H - spots[m].H) * (d < 4 ? 1 : 0.7071);
                    (steepest, lowest) = fall > steepest ? (fall, m) : (steepest, lowest);
                }
                spots[lowest].Water += lowest == n ? 0 : spot.Water;
            }
            for (int n = 0; n < spots.Length && pass < passes; n++)
            {
                ref Spot spot = ref spots[n];
                if (!spot.Still)
                {
                    double area = spot.Water * step * step;
                    (spot.Up, spot.Brook) = ((float)(rise[n] * step / Math.Sqrt(Math.Max(1, area / GatherArea))), area > BrookArea);
                }
                spot.Water = pass < passes - 1 ? 0 : spot.Brook ? spot.H : -1;
            }
        }
        float[] brook = new float[h.Length];
        for (int n = 0; n < h.Length; n++)
        {
            h[n] = spots[n].H;
            brook[n] = spots[n].Water < 0 ? NoBrook : (float)Math.Min(NoBrook, (h[n] - spots[n].Water) * MetresPerElevation);
        }
        return brook;

        // The height at which a face that climbs `up` a step, leaning on the lowest settled neighbours, passes m.
        float Lean(int m, double up)
        {
            double a = Math.Min(Level(m - 1), Level(m + 1)), b = Math.Min(Level(m - columns), Level(m + columns));
            return (float)(Math.Abs(a - b) >= up ? Math.Min(a, b) + up : (a + b + Math.Sqrt((2 * up * up) - Square(a - b))) / 2);
        }
        float Level(int n) => spots[n].Settled ? spots[n].H : float.MaxValue;
    }

    // A node of the grid that Wear works on: its height, how far a face there climbs a step, and the nodes it drains or, in
    // the end, the level of its brook.
    private struct Spot
    {
        public float H, Up, Water;
        public bool Still, Settled, Reached, Brook;
    }

    // A queue of grid nodes, lowest first to within 1 m or so: far quicker than a sorted one.
    private sealed class HeightQueue(int capacity)
    {
        private const int Steps = 4000; // per unit of elevation, from one below 0
        private readonly int[] _first = [.. Enumerable.Repeat(-1, 6 * Steps)];
        private (int Node, int Next)[] _entries = new (int, int)[capacity];
        private int _count, _level;

        public void Add(int node, float height)
        {
            if (_count == _entries.Length)
            {
                Array.Resize(ref _entries, 2 * _count);
            }
            int level = Math.Clamp((int)((height + 1) * Steps), 0, _first.Length - 1);
            (_entries[_count], _first[level], _level) = ((node, _first[level]), _count, Math.Min(_level, level));
            _count++;
        }

        public bool TryTake(out int node)
        {
            while (_level < _first.Length && _first[_level] < 0)
            {
                _level++;
            }
            if (_level == _first.Length)
            {
                (node, _level, _count) = (-1, 0, 0);
                return false;
            }
            (node, _first[_level]) = _entries[_first[_level]];
            return true;
        }
    }

    // Columns and rows of a relief grid, which like the mesh's reaches two nodes past the map.
    private (int Columns, int Rows) GridSize(double step) =>
        ((int)Math.Ceiling(World.Settings.Width / step) + 5, (int)Math.Ceiling(World.Settings.Height / step) + 5);

    // Share of its mountain relief that ground this steep has, so tablelands stay level.
    private static double Level(Relief ground) => Math.Clamp(Math.Sqrt(Square(ground.X) + Square(ground.Y)) / LevelGround, 0.15, 1);

    // Neighbour offsets (column, row): the four sides, then the four corners.
    private static readonly int[] Neighbours = [1, 0, -1, 0, 0, 1, 0, -1, 1, 1, -1, 1, 1, -1, -1, -1];

    // Box blur of `radius` nodes, rows then columns (edges clamped).
    private static float[] Blur(float[] grid, int columns, int rows, int radius)
    {
        float[] across = new float[grid.Length], result = new float[grid.Length];
        for (int n = 0; n < grid.Length; n++)
        {
            int i = n % columns, j = n / columns;
            double sum = 0;
            for (int d = -radius; d <= radius; d++)
            {
                sum += grid[(j * columns) + Math.Clamp(i + d, 0, columns - 1)];
            }
            across[n] = (float)(sum / ((2 * radius) + 1));
        }
        for (int n = 0; n < grid.Length; n++)
        {
            int i = n % columns, j = n / columns;
            double sum = 0;
            for (int d = -radius; d <= radius; d++)
            {
                sum += across[(Math.Clamp(j + d, 0, rows - 1) * columns) + i];
            }
            result[n] = (float)(sum / ((2 * radius) + 1));
        }
        return result;
    }
}
