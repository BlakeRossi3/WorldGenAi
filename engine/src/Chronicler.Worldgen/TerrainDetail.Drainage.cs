using System.Runtime.Intrinsics;
using Chronicler.Geometry;

namespace Chronicler.Worldgen;

// Hills, valleys and fjords as running water leaves them (WG-031 to WG-033): worked out once for the whole world.
public sealed partial class TerrainDetail
{
    private const double ReliefSlope = 0.18; // slope of a mountainside that gathers little water (36°), elevation per map unit
    private const double LowlandSlope = 0.28; // of low country's steepest hillsides, as a share of a mountain's
    private const double BrookArea = 2; // square map units (~3 km²) that must drain together for a brook to run all year
    private const float NoBrook = 5000;
    private const double TroughHeight = 500; // metres above its floor to which a glacier cut its valley's sides back
    private const double Flat = 0.01 * ReliefSlope; // slope that counts as none
    private const double GatherArea = 0.9; // square map units (~1.4 km²) that must drain together to cut a valley
    private const double SpurArea = 0.09; // the same between the spurs (~0.14 km²)
    private const int SpurFiner = 5, SpurBlock = 52, SpurMargin = 5, SpurSide = ((SpurBlock + (2 * SpurMargin)) * SpurFiner) + 1; // relief grid nodes to a block of spurs, and around it
    private const double SpurFade = 3.0 / SpurBlock; // how far a block fades into the next, in blocks
    private const int SpursKept = 300; // blocks kept in memory (~0.8 MB each)
    private const double LevelGround = 0.004; // slope of the mesh's surface below which relief fades, elevation per map unit (~1°)
    private const float Settled = float.NegativeInfinity; // no way up to a node is lower
    private const int FjordSteps = 48; // relief grid nodes a fjord reaches inland (~30 km)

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

        // The ice ran on over the sea's bed: valleys end there little by little, over ~4 km, worked out from one corner and then the other.
        for (int k = 0; k < 2 * _relief.Length; k++)
        {
            (int n, int back) = k < _relief.Length ? (k, 1) : ((2 * _relief.Length) - 1 - k, -1);
            if (_steep[n] == 0 && Inside(n, _reliefColumns, _reliefRows))
            {
                float beside = Math.Min(_relief[n - back], _relief[n - (back * _reliefColumns)]);
                float across = Math.Min(_relief[n - (back * (_reliefColumns + 1))], _relief[n - (back * (_reliefColumns - 1))]);
                _relief[n] = Math.Min(_relief[n], Math.Min(0.84f * beside, 0.78f * across));
            }
        }
    }

    // Hills and valleys (WG-031, WG-032): what water leaves of the land once uplift and wear balance (stream power: slope ∝ 1 / √area).
    // Water is routed over the mesh's smooth surface, and the land rebuilt upwards from its rivers and the range's foot,
    // by a slope that is steep and even until enough water has gathered to cut a valley, and eases as it gathers more. So
    // mountainsides are clean faces that meet in ridges, over valleys that branch (see Wear). A coarse grid lays out the
    // great valleys, then one ReliefFiner times as fine their side valleys; close up, Spurs goes on from there. The relief
    // is this surface's departure from its own mean over ~25 km, so it never moves a range's mean height. Low country has gentle
    // slopes, here rolling, there nearly flat, that stay above the sea; but on cold coasts (`coastal` near the sea) glaciers dug
    // the valleys (see DrownFjords). Also returns how high the land stands above its brooks, metres.
    private (float[] Relief, float[] Brook, float[] Steep) DrainageRelief(float[] coastal)
    {
        double step = _reliefStep * ReliefFiner;
        (int columns, int rows) = GridSize(step);
        float[] rise = new float[columns * rows], h = new float[columns * rows], mean = new float[columns * rows];
        for (int n = 0; n < h.Length; n++)
        {
            double x = ((n % columns) - 2) * step, y = ((n / columns) - 2) * step;
            Relief coarse = Smooth(_coarse, x, y);
            double rough = 1 + (0.25 * _noise.Sample((x / 9) + 5.5, (y / 9) - 81.2)); // bends the valleys off the grid
            double above = coarse.H - Heightmap.SeaLevel;
            // Old mountains are worn gentle; ice and height keep others steep.
            double steepness = 0.15 + (1.6 * _noise.Sample((x / 75) - 33.4, (y / 75) + 19.7)) + (0.2 * Cold(y)) + (0.7 * above);
            double filled = Math.Clamp(Smooth(_rain, x, y).H / 500, 0.2, 1); // sand and dust fill a desert's valleys
            double hills = filled * LowlandSlope * (0.1 + Ease(0.12 + (0.9 * _noise.Sample((x / 60) + 3.3, (y / 60) + 9.1)))) * Math.Min(1, above / 0.02);
            rise[n] = (float)(ReliefSlope * rough * (0.8 + (0.3 * Math.Clamp(steepness, 0, 1))) * (above < 0 || !Inside(n, columns, rows) ? 0 : Math.Max(
                (Math.Clamp((above - 0.1) / 0.5, 0, 1) * Level(coarse)) - 0.03, Math.Max(hills, 0.3 * Iced(x, y)))));
            h[n] = (float)(coarse.H + (0.012 * _noise.Fractal((x / 14) - 47.3, (y / 14) + 12.9, 4)));
        }
        Wear(h, rise, columns, rows, step, 10, GatherArea, Courses(columns, rows, step).Select(at => at.Node), out _);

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
                steep[n] = (float)Math.Max(Flat, slope[n % _reliefColumns]);
                fine[n] = (float)(smooth[n % _reliefColumns] + (0.0015 * _noise.Sample((x / 1.7) - 47.3, (y / 1.7) + 12.9)));
            }
        }
        var courses = new Dictionary<int, Vec2>();
        foreach ((int n, Vec2 at) in Courses(_reliefColumns, _reliefRows, _reliefStep))
        {
            courses.TryAdd(n, at);
            fine[n] = Math.Min(fine[n], (float)Smooth(_coarse, ((n % _reliefColumns) - 2) * _reliefStep, ((n / _reliefColumns) - 2) * _reliefStep).H);
        }
        float[] brook = Wear(fine, steep, _reliefColumns, _reliefRows, _reliefStep, 2, GatherArea, courses.Keys, out Flow water);
        Gather(water, _reliefColumns, _reliefStep, courses);
        Troughs(fine, brook, _reliefColumns, _reliefStep, -2);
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
            double begun = Begun(steep[n]), departs = fine[n] + (0.25 * crest) - smooth[n % _reliefColumns]; // it eases in from the shore
            if (departs < 0)
            {
                double x = ((n % _reliefColumns) - 2) * _reliefStep, y = ((n / _reliefColumns) - 2) * _reliefStep;
                double least = -0.6 * (Smooth(_coarse, x, y).H - Heightmap.SeaLevel) / (1 + (FjordDepth * Cold(y)));
                departs = departs >= least ? departs : least + ((departs - least) * Math.Min(1, 3 * Iced(x, y))); // where no ice was
            }
            relief[n] = (float)(departs * begun);
        }
        foreach (int n in courses.Keys)
        {
            // A river carves its own valley, but the lowest reaches of one that ice dug drown with it.
            double x = ((n % _reliefColumns) - 2) * _reliefStep, y = ((n / _reliefColumns) - 2) * _reliefStep;
            bool drowns = Cold(y) is > 0 and double cold && Smooth(_coarse, x, y).H + (relief[n] * (1 + (FjordDepth * cold))) < Heightmap.SeaLevel;
            relief[n] = drowns ? relief[n] : Math.Max(relief[n], 0);
        }
        return (relief, brook, steep);

        // How far glaciers dug the valleys at (x, y) down below the sea, 0 to 1.
        double Iced(double x, double y) => Cold(y) is > 0 and double cold ? cold * Math.Clamp(5 * Smooth(coastal, x, y).H, 0, 1) : 0;

        // The coarse node whose square, reaching on from it, holds fine node n.
        int Holder(int n) =>
            (((n / _reliefColumns) + (2 * ReliefFiner) - 2) / ReliefFiner * columns) + (((n % _reliefColumns) + (2 * ReliefFiner) - 2) / ReliefFiner);
    }

    // Where glaciers were, valleys are troughs: a broad floor between walls cut back steep (WG-033). The grid's first row lies
    // `top` steps down the map.
    private void Troughs(float[] h, float[] brook, int columns, double step, int top)
    {
        for (int n = 0; n < h.Length; n++)
        {
            double celsius = brook[n] < TroughHeight ? World.Climate.AtSeaLevel(Math.Clamp(((n / columns) + top) * step / World.Settings.Height, 0, 1)) - (0.0065 * (h[n] - Heightmap.SeaLevel) * MetresPerElevation) : 10;
            if (celsius < 6)
            {
                float cut = (float)(brook[n] * Math.Min(1, (6 - celsius) / 3) * (1 - Ease(0.2 + (0.8 * brook[n] / TroughHeight))));
                (h[n], brook[n]) = (h[n] - (cut / (float)MetresPerElevation), brook[n] - cut);
            }
        }
    }

    // The spurs and side valleys between the relief's valleys, for the square block of its grid at (column, row) and a margin around
    // it: Wear once more, SpurFiner times as fine, with cliffs where the rock is hard. As a departure from the relief, which it
    // follows over a few kilometres, and the height above its brooks; null where the land is flat.
    private (float[] H, float[] Brook)? Spurs(int column, int row)
    {
        double step = _reliefStep / SpurFiner;
        (int left, int top) = (((column * SpurBlock) - SpurMargin) * SpurFiner, ((row * SpurBlock) - SpurMargin) * SpurFiner);
        float[] before = new float[SpurSide * SpurSide], valley = new float[before.Length], h = new float[before.Length], rise = new float[before.Length];
        bool any = false;
        for (int n = 0; n < h.Length; n++)
        {
            (int i, int j) = (left + (n % SpurSide), top + (n / SpurSide));
            double x = i * step, y = j * step;
            Relief valleys = Bicubic(_relief, _reliefColumns, _reliefRows, _reliefStep, x, y, _brook);
            (before[n], valley[n]) = ((float)(Smooth(_coarse, x, y).H + valleys.H), (float)valleys.Brook);
            h[n] = before[n] + (float)(0.0003 * _noise.Sample((x / 0.4) - 47.3, (y / 0.4) + 12.9));
            int at = (Math.Clamp(((j + 2) / SpurFiner) + 2, 0, _reliefRows - 1) * _reliefColumns) + Math.Clamp(((i + 2) / SpurFiner) + 2, 0, _reliefColumns - 1);
            double face = Inside(n, SpurSide, SpurSide) ? _steep[at] : 0, high = Math.Min(1, (4 * face / ReliefSlope) - 1.4); // mountains have cliffs, not low country
            double cliff = high > 0 ? high * Math.Clamp((4 * _noise.Fractal((x / 4) + 61.3, (y / 4) - 7.9, 3)) - 0.8, 0, 1) : 0;
            rise[n] = (float)(face * (1.35 + (1.4 * cliff)));
            any |= face > 0;
        }
        if (!any)
        {
            return null;
        }
        float[] brook = Wear(h, rise, SpurSide, SpurSide, step, 8, SpurArea, [], out _, (top * 40000) + left, 40000 - SpurSide);
        Troughs(h, brook, SpurSide, step, top);
        for (int n = 0; n < h.Length; n++)
        {
            h[n] -= before[n];
        }
        float[] mean = Blur(Blur(h, SpurSide, SpurSide, 12), SpurSide, SpurSide, 12);
        float[] worn = Blur([.. rise.Select(r => r > 0 ? 1f : 0)], SpurSide, SpurSide, SpurFiner); // share of the ground around that wears
        for (int n = 0; n < h.Length; n++)
        {
            h[n] = (h[n] - mean[n]) * Math.Max(0, (2 * worn[n]) - 1); // 0 at the edge of the sea or flat ground
            h[n] = Math.Min(h[n], Math.Max(0, valley[n] + 10) / (float)MetresPerElevation); // no spur runs right across a great valley, whose water comes from beyond the block
            float land = Math.Max(0, before[n] - (float)Heightmap.SeaLevel);
            h[n] = h[n] < 0 ? h[n] * land / (land - h[n]) : h[n]; // no hollow of low country reaches down to the sea
        }
        return (h, brook);
    }

    // Relief eases in from ground that is flat, as the sea's bed is, or there would be a step.
    private static double Begun(double steep) => Math.Clamp(((steep / Flat) - 1.4) / 2, 0, 1);

    // Whether node n has neighbours all round.
    private static bool Inside(int n, int columns, int rows) => n % columns > 0 && n % columns < columns - 1 && n >= columns && n < (rows - 1) * columns;

    // The nodes of a grid along the rivers' courses, and where on it.
    private IEnumerable<(int Node, Vec2 At)> Courses(int columns, int rows, double step)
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
                    var at = new Vec2(p[k] + (dx * piece / pieces), p[k + 1] + (dy * piece / pieces));
                    int i = (int)Math.Round((at.X / step) + 2), j = (int)Math.Round((at.Y / step) + 2);
                    yield return ((Math.Clamp(j, 0, rows - 1) * columns) + Math.Clamp(i, 0, columns - 1), at);
                }
            }
        }
    }

    // Wears the surface `h` down where it may `rise` at all (elevation per map unit, on faces that gather little water): each
    // pass routes the water over it, then builds it anew from the rivers and the ranges' foot, whose heights stay. Returns how
    // high each node stands above the brook or river it drains to, metres, at most NoBrook. The nodes lie scattered, each off
    // its place in the grid, so no valley or ridge follows the grid's lines; the heights returned are read at the places.
    private float[] Wear(float[] h, float[] rise, int columns, int rows, double step, int passes, double gather, IEnumerable<int> brooks, out Flow flow, int first = 0, int stride = 0)
    {
        // Of each node: its height; how many it drains or, in the end, the level of its brook; whether its height stays; whether
        // a brook runs there; the direction water came from to it; how many that drain to it have still to be counted.
        float[] height = new float[h.Length], water = new float[h.Length];
        bool[] stands = new bool[h.Length], runs = new bool[h.Length];
        byte[] down = new byte[h.Length], joining = new byte[h.Length];
        // And what a visit to one beside it needs, which reads them a row at a time: here node n stands at n + around, so that no
        // row is missing beside the first and the last. The height it had; how far a face there climbs a step; how far it lies
        // off its place, steps; the lowest way up to it found in this pass, or Settled.
        int around = columns + 1, length = h.Length + (2 * around) + 1;
        float[] land = new float[length], up = new float[length], east = new float[length], south = new float[length], lowest = new float[length];
        h.CopyTo(land, around);
        Array.Fill(lowest, Settled);
        for (int n = 0; n < h.Length; n++)
        {
            uint hash = unchecked(((uint)(first + n + (n / columns * stride)) * 0x9e3779b1u) ^ _scatter);
            hash = unchecked((hash ^ (hash >> 15)) * 0x85ebca6bu);
            bool still = rise[n] == 0;
            (height[n], stands[n]) = (h[n], still);
            (up[n + around], east[n + around], south[n + around]) = ((float)(rise[n] * step), still ? 0 : Scatter(hash >> 8), still ? 0 : Scatter(hash >> 20));
        }
        foreach (int n in brooks)
        {
            (stands[n], runs[n], east[n + around], south[n + around]) = (true, true, 0, 0);
        }
        flow = new Flow(stands, down, east, south);
        Span<int> beside = stackalloc int[8]; // from a node to each of its neighbours
        for (int k = 0; k < 8; k++)
        {
            beside[k] = Neighbours[2 * k] + (Neighbours[(2 * k) + 1] * columns);
        }
        var feet = new List<int>(); // the still nodes beside others
        int[] moving = new int[h.Length];
        int many = 0;
        for (int n = 0; n < h.Length; n++)
        {
            if (!stands[n])
            {
                moving[many++] = n;
                foreach (int by in beside)
                {
                    int m = n + by;
                    if (stands[m] && lowest[m + around] == Settled)
                    {
                        lowest[m + around] = 0;
                        feet.Add(m);
                    }
                }
            }
        }
        ReadOnlySpan<int> movers = moving.AsSpan(0, many);
        var queue = new HeightQueue(many + feet.Count);
        Span<float> ways = stackalloc float[12]; // up to the nodes around one, in rows of three and one to spare
        ReadOnlySpan<int> places = [6, 4, 9, 1, 10, 8, 2, 0]; // where each neighbour is in them
        for (int pass = 0; pass <= passes; pass++)
        {
            // Nodes are settled lowest first, starting from the still ones, so water always finds a way out of the range. The
            // first time the land is taken as it is, its hollows filled to the brim; after that it is rebuilt.
            foreach (int n in movers)
            {
                lowest[n + around] = float.MaxValue;
            }
            foreach (int n in feet)
            {
                lowest[n + around] = height[n];
                queue.Add(n, height[n]);
            }
            while (queue.TryTake(out int n))
            {
                float from = lowest[n + around];
                if (from == Settled)
                {
                    continue;
                }
                (height[n], lowest[n + around]) = (from, Settled);
                uint lower = 0;
                for (int row = 0; row < 3; row++)
                {
                    int m = n + (row * columns); // where the row starts
                    Vector128<float> dx = Vector128.Create(-1f, 0, 1, 0) + (Vector128.LoadUnsafe(ref east[m]) - Vector128.Create(east[n + around]));
                    Vector128<float> dy = Vector128.Create(row - 1f) + (Vector128.LoadUnsafe(ref south[m]) - Vector128.Create(south[n + around]));
                    Vector128<float> way = pass == 0
                        ? Vector128.Max(Vector128.LoadUnsafe(ref land[m]), Vector128.Create(from + 1e-6f))
                        : Vector128.Create(from) + (Vector128.LoadUnsafe(ref up[m]) * Vector128.Sqrt((dx * dx) + (dy * dy)));
                    way.CopyTo(ways[(4 * row)..]);
                    lower |= Vector128.LessThan(way, Vector128.LoadUnsafe(ref lowest[m])).ExtractMostSignificantBits() << (4 * row);
                }
                for (int k = 0; k < 8 && lower != 0; k++)
                {
                    if ((lower >> places[k] & 1) != 0)
                    {
                        int m = n + beside[k];
                        (lowest[m + around], down[m]) = (ways[places[k]], (byte)k);
                        queue.Add(m, ways[places[k]]);
                    }
                }
                // Once the land is built, each node learns the level of the brook it drains to.
                if (pass == passes && !stands[n])
                {
                    water[n] = runs[n] ? height[n] : water[n - beside[down[n]]];
                }
            }
            if (pass == passes)
            {
                break;
            }
            // The area each node drains is summed along the water's way, from every top down to where streams still to come join it.
            foreach (int n in movers)
            {
                float steepest = 0;
                for (int d = 0; d < 8 && pass == 0; d++)
                {
                    int m = n - beside[d];
                    float dx = Neighbours[2 * d] + (east[n + around] - east[m + around]), dy = Neighbours[(2 * d) + 1] + (south[n + around] - south[m + around]);
                    float fall = (height[n] - height[m]) / MathF.Sqrt((dx * dx) + (dy * dy));
                    (steepest, down[n]) = fall > steepest ? (fall, (byte)d) : (steepest, down[n]);
                }
                joining[n - beside[down[n]]]++;
            }
            foreach (int top in movers)
            {
                for (int n = top; !stands[n] && joining[n] == 0;)
                {
                    int below = n - beside[down[n]];
                    water[below] += water[n] + 1;
                    joining[below]--;
                    joining[n] = 255; // done
                    n = below;
                }
            }
            foreach (int n in movers)
            {
                double area = (water[n] + 1) * step * step, full = rise[n] * step;
                (joining[n], water[n], runs[n]) = (0, 0, area > BrookArea);
                up[n + around] = (float)(area <= gather ? full : full / Math.Sqrt(area / gather));
            }
            for (int n = 0; n < h.Length && pass == passes - 1; n++)
            {
                water[n] = runs[n] ? height[n] : -1;
            }
        }
        float[] brook = new float[h.Length];
        for (int n = 0; n < h.Length; n++)
        {
            brook[n] = water[n] < 0 ? NoBrook : (float)Math.Min(NoBrook, (height[n] - water[n]) * MetresPerElevation);
            if (stands[n])
            {
                h[n] = height[n];
                continue;
            }
            double sum = 0, weights = 0;
            for (int k = 0; k < 9; k++)
            {
                (int i, int j) = ((k % 3) - 1, (k / 3) - 1);
                int m = n + i + (j * columns);
                double weight = Square(Math.Max(0, 1 - (0.45 * (Square(i + east[m + around]) + Square(j + south[m + around])))));
                (sum, weights) = (sum + (weight * height[m]), weights + weight);
            }
            h[n] = (float)(sum / weights);
        }
        return brook;

        static float Scatter(uint hash) => (sbyte)(((hash & 0xff) * 200 / 255) - 100) / 256f; // up to 0.39 of a step either way
    }

    // Where the water runs over a grid that Wear worked on: which nodes it did not move, the direction water came from to each,
    // and how far each lies off its place, steps (node n at n + columns + 1).
    private sealed record Flow(bool[] Still, byte[] Down, float[] East, float[] South)
    {
        // The node that node n drains to.
        public int Below(int n, int columns) => n - Neighbours[2 * Down[n]] - (Neighbours[(2 * Down[n]) + 1] * columns);
    }

    // A queue of grid nodes, lowest first to within 1 m or so: far quicker than a sorted one.
    private sealed class HeightQueue(int capacity)
    {
        private const int Steps = 20000; // per unit of elevation, from one below 0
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
    private static ReadOnlySpan<int> Neighbours => [1, 0, -1, 0, 0, 1, 0, -1, 1, 1, -1, 1, 1, -1, -1, -1];

    // Box blur of `radius` nodes, rows then columns (edges clamped): each goes in as a row and comes out as a column.
    private static float[] Blur(float[] grid, int columns, int rows, int radius, bool half = false)
    {
        float[] result = new float[grid.Length];
        for (int j = 0; j < rows; j++)
        {
            double sum = 0;
            for (int i = -radius; i < columns + radius; i++)
            {
                sum += grid[(j * columns) + Math.Clamp(i, 0, columns - 1)];
                if (i >= radius)
                {
                    result[((i - radius) * rows) + j] = (float)(sum / ((2 * radius) + 1));
                    sum -= grid[(j * columns) + Math.Max(0, i - (2 * radius))];
                }
            }
        }
        return half ? result : Blur(result, rows, columns, radius, true);
    }
}
