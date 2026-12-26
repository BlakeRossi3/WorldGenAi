using Chronicler.Core.Random;
using Chronicler.Geometry;

namespace Chronicler.Worldgen;

/// <summary>Elevation for <c>(TileSize + 2 Border)²</c> pixel centres (a border shared with the neighbouring tiles,
/// for shading) and water cover for the <c>TileSize²</c> pixels inside.</summary>
/// <param name="Elevation">Row-major, border included; same scale as the world's elevation.</param>
/// <param name="Depth">Water depth below the sea or lake surface (elevation units, 0 on land); same layout as
/// <paramref name="Elevation"/>.</param>
/// <param name="Cover">Row-major, interior pixels only.</param>
/// <param name="Rain">Annual rainfall, mm; interior pixels.</param>
/// <param name="Hand">Height above the nearest drainage (a river whose valley reaches the pixel, or a lake nearby),
/// metres, <see cref="double.PositiveInfinity"/> if none; interior pixels. The sea is left out: coastal plains are not
/// wet ground.</param>
/// <param name="Bank">Distance from a river's water, metres (0 in it, <see cref="double.PositiveInfinity"/> beyond
/// <see cref="BankReach"/>); interior pixels.</param>
/// <param name="Shadow">Share of the sun that hills and mountains hide, 0 to 1; interior pixels (RENDER-021).</param>
/// <param name="Sky">Share of the sky seen from the ground, 1 in the open; interior pixels (RENDER-022).</param>
/// <param name="Sand">How deep the land lies under blown sand, 0 to 1; interior pixels (WG-034).</param>
public sealed record TerrainTile(float[] Elevation, float[] Depth, Water[] Cover, float[] Rain, float[] Hand, float[] Bank, float[] Shadow, float[] Sky, float[] Sand)
{
    /// <summary>Pixels of <see cref="Elevation"/> beyond each edge of the tile.</summary>
    public const int Border = 8;

    /// <summary>Where interior pixel <paramref name="p"/> of a tile <paramref name="size"/> pixels wide lies in <see cref="Elevation"/>.</summary>
    public static int Inside(int p, int size = TerrainDetail.TileSize) => (((p / size) + Border) * (size + (2 * Border))) + (p % size) + Border;

    /// <summary>How far from a river <see cref="Bank"/> is measured, metres.</summary>
    public const double BankReach = 25;
}

/// <summary>
/// Terrain at any resolution (D-017). Elevation is a smooth function of position: the world mesh gives the shape
/// (sampled once onto a grid at half the cell spacing and read back with bicubic interpolation, so slopes have no
/// creases along mesh edges), fractal noise adds the detail the mesh is too coarse to hold, down to what a tile can
/// show, and rivers carve their valleys. Every zoom level samples the same function, so tiles join seamlessly and
/// zooming in only ever adds detail. Tiles form a pyramid: zoom <c>z</c> has <c>2^z</c> square tiles across the map
/// width.
/// </summary>
public sealed class TerrainDetail
{
    /// <summary>Tile width and height in pixels.</summary>
    public const int TileSize = 256;

    /// <summary>Deepest zoom: about 1 m per pixel on the default map.</summary>
    public const int MaxZoom = 13;

    /// <summary>Kilometres per map unit: the default 1600-unit map is a 2,000 km continent.</summary>
    public const double KilometresPerUnit = 1.25;

    /// <summary>Metres above sea level per unit of elevation above <see cref="Heightmap.SeaLevel"/>.</summary>
    public const double MetresPerElevation = 5000;

    private readonly SimplexNoise _noise;
    private readonly double _origin, _step;
    private readonly int _columns, _rows;
    private readonly float[] _coarse, _rain; // per grid node: elevation; rainfall (mm)
    private readonly float[] _lake, _inLake, _inSea, _ragged; // per grid node: lake surface within two nodes, or -1; share of the nodes around it in a lake, in the sea; how ragged its coast is, more so where ice broke it up
    private readonly uint _stripes; // hash key of the erosion's stripes
    private readonly double _reliefStep;
    private readonly int _reliefColumns, _reliefRows;
    private readonly float[] _relief; // hills and valleys (see DrainageRelief), on their own finer grid with the same two-node border
    private readonly float[] _brook; // per node of that grid: metres above the brook it drains to, at most NoBrook
    private readonly double[] _segments; // valley and channel segments: ax, ay, bx, by, floor half-width, reach, surface at a, b, box x0, y0, x1, y1
    private readonly List<int>[] _buckets; // valley segments whose reach overlaps each BucketSize square
    private readonly Dictionary<long, List<int>> _channels = []; // channel segments overlapping each ChannelCell square
    private readonly int _bucketColumns, _bucketRows;

    private const int SegmentStride = 12, ValleyStep = 6; // ValleyStep: course points between valley segments
    private const int ChannelPieces = 4; // channel pieces per step of a course
    private const int Lattice = 8; // pixels between the nodes of the smooth-detail lattice
    private const double CrestWidth = 0.12; // of a gully's wave: any sharper, and the lattice would draw a jagged ridge as a row of beads
    private const double FloorRelief = 0.45; // share of the relief kept on valley floors...
    private const double FloodplainHeight = 8 / MetresPerElevation; // ...easing off towards at most this above the river
    private const double ChannelBank = TerrainTile.BankReach / MetresPerUnit, ChannelCell = 0.1; // bank width; channel grid square (map units)
    private const double BucketSize = 1; // map units: a few meander bends
    private const double SurfaceDetail = 0.05; // finest detail (map units, ~60 m) a river's surface is kept beneath
    private const double MetresPerUnit = KilometresPerUnit * 1000;
    private const double Damping = 0.35; // how strongly slope damps the finer octaves of the noise
    private const int ErosionFrom = 5, ErosionTo = 7; // octaves of gullies, ~800 and ~400 m apart: wider valleys are the drainage relief's job
    private const double GullyDepth = 0.05; // depth of a gully on a steep slope, in spacings
    private const double EstuaryDepth = 7 / MetresPerElevation;
    private const double SunSlope = 0.5 * MetresPerUnit / MetresPerElevation; // fall of a shadow away from its hill, elevation per map unit: the sun 27° up
    private const int ShadowSteps = 16, ShadowScale = 8; // steps towards the sun at each scale; how much longer the next scale's are
    private const double DeltaHeight = 1.1; // metres above the sea
    private const double ValleyDry = 10 / MetresPerElevation; // how much deeper the water lies under a valley's edge than beside its river
    private const double DamHeight = 40 / MetresPerElevation; // how far the ground rises past the edge of a lake's basin
    private const int ReliefCells = 6, ReliefFiner = 4; // nodes of the coarse relief grid per mesh spacing (~2 km); of the fine one per coarse node (~500 m)
    private const double ReliefSlope = 0.18; // slope of a mountainside that gathers little water (36°), elevation per map unit
    private const double LowlandSlope = 0.28; // of low country's steepest hillsides, as a share of a mountain's
    private const double BrookArea = 2; // square map units (~3 km²) that must drain together for a brook to run all year
    private const float NoBrook = 5000;
    private const double TroughHeight = 500; // metres above its floor to which a glacier cut its valley's sides back
    private const double GatherArea = 0.9; // square map units (~1.4 km²) that must drain together to cut a valley
    private const double LevelGround = 0.004; // slope of the mesh's surface below which relief fades, elevation per map unit (~1°)
    private const double FjordTemperature = 11, FjordDepth = 2.5; // °C at sea level below which ice shaped the coast; how much deeper it dug
    private const int FjordSteps = 64; // relief grid nodes a fjord reaches inland (~30 km)
    private static readonly (double Spacing, double Height)[] Dunes = [(1.1, 120), (0.17, 13), (0.03, 1.5)]; // map units, metres
    private const double LowGround = 350 / MetresPerElevation;
    private const double ValleyWidening = 90, GorgeWall = 0.04; // map units of valley side per elevation unit it climbs, up to walls of ~200 m, higher ones being steeper

    /// <summary>Prepares detail for <paramref name="world"/>; the noise has its own <c>"detail"</c> stream.</summary>
    public TerrainDetail(GeneratedWorld world)
    {
        ArgumentNullException.ThrowIfNull(world);
        World = world;
        Pcg32 rng = WorldRng.Derive(world.Seed.Key, "detail");
        _noise = new SimplexNoise(rng);
        _stripes = rng.NextUInt();

        // The grid reaches two nodes past the map so bicubic reads never fall off it.
        _step = world.Settings.Spacing / 2;
        _origin = -2 * _step;
        _columns = (int)Math.Ceiling(world.Settings.Width / _step) + 5;
        _rows = (int)Math.Ceiling(world.Settings.Height / _step) + 5;
        _coarse = new float[_columns * _rows];
        _rain = new float[_columns * _rows];
        _ragged = new float[_columns * _rows];
        float[] lake = new float[_columns * _rows], sea = new float[_columns * _rows];
        DualMesh mesh = world.Mesh;
        Hydrology h = world.Water;
        int t = 0;
        for (int j = 0; j < _rows; j++)
        {
            for (int i = 0; i < _columns; i++)
            {
                int n = (j * _columns) + i;
                double x = _origin + (i * _step), y = _origin + (j * _step);
                int found = Locate(mesh, x, y, t);
                if (found < 0)
                {
                    (lake[n], sea[n]) = (-1, 1); // beyond the mesh, far outside the map: sea floor at 0
                    continue;
                }
                t = found;
                int a = mesh.BeginRegion(3 * t), b = mesh.BeginRegion((3 * t) + 1), c = mesh.BeginRegion((3 * t) + 2);
                Vec2 pa = mesh.RegionPosition(a), pb = mesh.RegionPosition(b), pc = mesh.RegionPosition(c);
                double d = ((pb.Y - pc.Y) * (pa.X - pc.X)) + ((pc.X - pb.X) * (pa.Y - pc.Y));
                double wa = (((pb.Y - pc.Y) * (x - pc.X)) + ((pc.X - pb.X) * (y - pc.Y))) / d;
                double wb = (((pc.Y - pa.Y) * (x - pc.X)) + ((pa.X - pc.X) * (y - pc.Y))) / d;
                _coarse[n] = (float)((wa * world.Elevation[a]) + (wb * world.Elevation[b]) + ((1 - wa - wb) * world.Elevation[c]));
                float[] rain = world.Climate.Rainfall;
                _rain[n] = (float)((wa * rain[a]) + (wb * rain[b]) + ((1 - wa - wb) * rain[c]));
                lake[n] = Math.Max(Math.Max(LakeLevel(h, a), LakeLevel(h, b)), LakeLevel(h, c));
                sea[n] = h.Cover[a] == Water.Ocean || h.Cover[b] == Water.Ocean || h.Cover[c] == Water.Ocean ? 1 : 0;
            }
        }
        _reliefStep = world.Settings.Spacing / ReliefCells / ReliefFiner;
        (_reliefColumns, _reliefRows) = GridSize(_reliefStep);
        static float Share(float sum, int count) => sum / count;
        (_relief, _brook) = DrainageRelief(Around(Around(Around(sea, 2, Share), 2, Share), 2, Share));

        DrownFjords(sea);
        _inSea = Around(sea, 1, Share);
        for (int n = 0; n < _ragged.Length; n++)
        {
            _ragged[n] = (float)((0.3 + (0.7 * Cold(_origin + (n / _columns * _step)))) * Math.Min(1, 4 * _inSea[n]));
        }
        _inLake = Around([.. lake.Select(level => level < 0 ? 0f : 1f)], 1, Share);
        _lake = Around(lake, 2, null);

        // River segments, bucketed by the squares their valley can reach.
        var segments = new List<double>();
        _bucketColumns = Bucket(world.Settings.Width) + 1;
        _bucketRows = Bucket(world.Settings.Height) + 1;
        _buckets = new List<int>[_bucketColumns * _bucketRows];
        foreach (River river in world.Rivers)
        {
            // The valley follows the course with its bends averaged out, and its flat floor spans the meander belt: as
            // far as the course strays from that line within two bends.
            double[] p = river.Points;
            int n = p.Length / Rivers.Stride;
            double[] cx = Mean(Mean(p, 0, n), 0, n), cy = Mean(Mean(p, 1, n), 0, n), belt = new double[n], surface = new double[n], wall = new double[n];
            for (int k = 0; k < n; k++)
            {
                for (int j = Math.Max(0, k - 12); j <= Math.Min(n - 1, k + 12); j++)
                {
                    belt[k] = Math.Max(belt[k], Math.Sqrt(Square(p[j * Rivers.Stride] - cx[k]) + Square(p[(j * Rivers.Stride) + 1] - cy[k])));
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
                    double g = Ground(cx[k] - (dy * reach * side / 4), cy[k] + (dx * reach * side / 4), SurfaceDetail);
                    (level, high) = (Math.Min(level, g), Math.Max(high, g));
                }
                surface[k] = Math.Max(level, Heightmap.SeaLevel);
                wall[k] = Math.Max(0, high - surface[k]);
            }
            // One valley segment a bend (the averaged course is smooth at that scale), its sides wider the higher they
            // rise (ValleyWidening), so deep valleys are not box canyons; and the channel along every step of the course
            // itself, with banks ChannelBank wide.
            for (int k = 0; k + 1 < n; k += ValleyStep)
            {
                int e = Math.Min(k + ValleyStep, n - 1);
                double strength = Math.Max(p[(k * Rivers.Stride) + 2], p[(e * Rivers.Stride) + 2]);
                double floor = Math.Max(belt[k], belt[e]) + RiverHalfWidth(strength);
                double high = Math.Max(wall[k], wall[e]);
                double sides = ValleyHalfWidth(strength) + (ValleyWidening * high / (1 + (high / GorgeWall)));
                AddSegment(segments, cx[k], cy[k], cx[e], cy[e], floor, floor + sides, surface[k], surface[e], channel: false);
            }
            // The channel follows a Catmull-Rom curve through the course points, ChannelPieces straight pieces a step, so
            // it has no corners close up (HYD-010).
            double px = p[0], py = p[1];
            for (int k = 0; k + 1 < n; k++)
            {
                double bank = RiverHalfWidth(Math.Max(p[(k * Rivers.Stride) + 2], p[((k + 1) * Rivers.Stride) + 2]));
                for (int piece = 1; piece <= ChannelPieces; piece++)
                {
                    double along = (double)piece / ChannelPieces, qx = 0, qy = 0;
                    for (int c = -1; c <= 2; c++)
                    {
                        int at = Math.Clamp(k + c, 0, n - 1) * Rivers.Stride;
                        (qx, qy) = (qx + (CatmullRom(along, c) * p[at]), qy + (CatmullRom(along, c) * p[at + 1]));
                    }
                    double from = surface[k] + ((along - (1.0 / ChannelPieces)) * (surface[k + 1] - surface[k])), to = surface[k] + (along * (surface[k + 1] - surface[k]));
                    AddSegment(segments, px, py, qx, qy, bank, bank + ChannelBank, from, to, channel: true);
                    (px, py) = (qx, qy);
                }
            }
        }
        _segments = [.. segments];
    }

    // How far ice shaped the coast at map row y, 0 to 1, from the sea-level temperature there (WG-028).
    private double Cold(double y)
    {
        double down = Math.Clamp(y / World.Settings.Height, 0, 1);
        return Math.Clamp((FjordTemperature - World.Climate.AtSeaLevel(down)) / 4, 0, 1);
    }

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

    // The grid node nearest to (x, y).
    private int Node(double x, double y) =>
        (Math.Clamp((int)Math.Round(y / _step) + 2, 0, _rows - 1) * _columns) + Math.Clamp((int)Math.Round(x / _step) + 2, 0, _columns - 1);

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
            rise[n] = (float)(ReliefSlope * rough * (0.8 + (0.3 * Jagged(x, y, coarse.H))) * (above < 0 || !Inside(n, columns, rows) ? 0 : Math.Max(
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

    /// <summary>The world this detail refines.</summary>
    public GeneratedWorld World { get; }

    /// <summary>Number of tile rows at zoom <paramref name="z"/> (the map is wider than tall).</summary>
    public int Rows(int z) => (int)Math.Ceiling(World.Settings.Height / TileWidth(z));

    /// <summary>Generates tile (<paramref name="z"/>, <paramref name="x"/>, <paramref name="y"/>).</summary>
    public TerrainTile Tile(int z, int x, int y)
    {
        ArgumentOutOfRangeException.ThrowIfNegative(z);
        ArgumentOutOfRangeException.ThrowIfGreaterThan(z, MaxZoom);
        ArgumentOutOfRangeException.ThrowIfNegative(x);
        ArgumentOutOfRangeException.ThrowIfGreaterThanOrEqual(x, 1 << z);
        ArgumentOutOfRangeException.ThrowIfNegative(y);
        ArgumentOutOfRangeException.ThrowIfGreaterThanOrEqual(y, Rows(z));

        double size = TileWidth(z), pixel = size / TileSize;
        const int N = TileSize + (2 * TerrainTile.Border), End = TileSize + TerrainTile.Border;
        float[] elevation = new float[N * N], depth = new float[N * N];
        var cover = new Water[TileSize * TileSize];
        float[] rain = new float[TileSize * TileSize], hand = new float[TileSize * TileSize], bank = new float[TileSize * TileSize], sand = new float[TileSize * TileSize];

        // Octaves wider than 64 pixels vary slowly: they are summed on a lattice every Lattice pixels and read back
        // bicubically, so only the finest few are summed per pixel. Lattice nodes sit at whole multiples of Lattice in
        // the zoom's global pixel index, so neighbouring tiles read identical nodes.
        // The grid reaches ShadowSteps pixels further north and west, towards the sun, for the hills that shade this tile.
        int octaves = Octaves(2 * pixel), smooth = Octaves(64 * pixel);
        const int Nodes = ((End + ShadowSteps) / Lattice) + 4, Wide = End + ShadowSteps;
        int first = (((x * TileSize) - ShadowSteps) / Lattice) - 1, firstRow = (((y * TileSize) - ShadowSteps) / Lattice) - 1;
        double[] surface = new double[Wide * Wide];
        var low = new (Relief Detail, double Rain)[Nodes * Nodes];
        for (int j = 0; j < Nodes; j++)
        {
            for (int i = 0; i < Nodes; i++)
            {
                double nx = (((first + i) * Lattice) + 0.5) * pixel, ny = (((firstRow + j) * Lattice) + 0.5) * pixel;
                low[(j * Nodes) + i] = (Detail(nx, ny, Base(nx, ny), default, 0, smooth), Smooth(_rain, nx, ny).H);
            }
        }
        for (int j = -ShadowSteps; j < End; j++)
        {
            (int ny, double ty) = Cut((y * TileSize) + j, Lattice);
            ny -= firstRow;
            for (int i = -ShadowSteps; i < End; i++)
            {
                (int nx, double tx) = Cut((x * TileSize) + i, Lattice);
                nx -= first;
                double r = 0;
                Relief detail = default;
                for (int row = -1; row <= 2; row++)
                {
                    double wy = CatmullRom(ty, row);
                    for (int column = -1; column <= 2; column++)
                    {
                        double weight = wy * CatmullRom(tx, column);
                        ref readonly (Relief Detail, double Rain) node = ref low[((ny + row) * Nodes) + nx + column];
                        detail = new Relief(detail.H + (weight * node.Detail.H), detail.X + (weight * node.Detail.X), detail.Y + (weight * node.Detail.Y));
                        r += weight * node.Rain;
                    }
                }
                double px = (x * size) + ((i + 0.5) * pixel), py = (y * size) + ((j + 0.5) * pixel);
                Relief ground = Base(px, py);
                (double desert, double sandy) = Desert(px, py, ground, r, 2 * pixel);
                (float e, float d, Water w, double drain, double edge) = Sample(px, py, ground.H + Detail(px, py, ground, detail, smooth, octaves).H + desert);
                surface[((j + ShadowSteps) * Wide) + i + ShadowSteps] = e + d;
                if (i < -TerrainTile.Border || j < -TerrainTile.Border)
                {
                    continue;
                }
                int n = ((j + TerrainTile.Border) * N) + i + TerrainTile.Border;
                (elevation[n], depth[n]) = (e, d);
                if (i >= 0 && j >= 0 && i < TileSize && j < TileSize)
                {
                    int p = (j * TileSize) + i;
                    (cover[p], rain[p]) = (w, (float)Math.Max(0, r));
                    // Brooks are too narrow to draw, but keep the ground beside them wet, the less of it the drier the country; not
                    // the sand they run out over at the shore.
                    double brook = w == Water.Land && ground.Brook < 255 ? 1 + Math.Max(0, ground.Brook) + Math.Max(0, (500 - r) / 20) + Math.Max(0, 12 - ((e - Heightmap.SeaLevel) * MetresPerElevation)) : double.PositiveInfinity;
                    hand[p] = (float)Math.Min(brook, drain < 0 ? double.PositiveInfinity : Math.Max(0, e - drain) * MetresPerElevation);
                    bank[p] = (float)(edge * MetresPerUnit);
                    sand[p] = (float)sandy * Math.Clamp((hand[p] - 5) / 15, 0, 1);
                }
            }
        }
        (float[] shadow, float[] sky) = Daylight(surface, Wide, x, y, pixel);
        return new TerrainTile(elevation, depth, cover, rain, hand, bank, shadow, sky, sand);
    }

    // A position on the zoom's global pixel grid as the node before it, every `spacing` pixels, and how far on it is.
    private static (int Node, double Share) Cut(int position, int spacing)
    {
        int node = (int)Math.Floor((double)position / spacing);
        return (node, ((double)position / spacing) - node);
    }

    // How far each pixel of tile (x, y) lies in the shadow of the land to its north-west, where the sun is, and how much of the
    // sky it sees over the land around it. The line from the hills' tops falls with the sun; a pixel below it is dark. Up to
    // ShadowSteps pixels away the hills are the tile's own `surface`, further off a grid ShadowScale times coarser, and so on, each
    // on nodes and distances that don't depend on the tile, so shadows cross from tile to tile without a seam. Relief counts for
    // more the coarser the pixels, as the ground is drawn steeper then (exaggeration() in terrain.ts, at its two pixels to
    // one of these).
    private (float[] Shadow, float[] Sky) Daylight(double[] surface, int side, int x, int y, double pixel)
    {
        double steeper = Math.Clamp(Math.Sqrt(pixel * MetresPerUnit / 30), 1, 6), fall = SunSlope * Math.Sqrt(2) * pixel / steeper;
        double rise = steeper * MetresPerElevation / (pixel * MetresPerUnit); // of a pixel's step per unit of elevation
        double[] line = new double[TileSize * TileSize], sky = new double[line.Length];
        static int Own(int p, int side) => (((p / TileSize) + ShadowSteps) * side) + (p % TileSize) + ShadowSteps; // the pixel in `surface`
        for (int p = 0; p < line.Length; p++)
        {
            int n = Own(p, side);
            for (int step = 1; step <= ShadowSteps; step++)
            {
                line[p] = Math.Max(line[p], surface[n - (step * (side + 1))] - (step * fall));
            }
            sky[p] = Open(surface, side, n, rise, [1, 2, 3, 5, 8]);
        }
        const int Nearest = ShadowSteps / ShadowScale; // where the finer scale ends
        for (int spacing = ShadowScale; Nearest * spacing * fall < 1 - Heightmap.SeaLevel; spacing *= ShadowScale)
        {
            int receivers = (TileSize / spacing) + 2, columns = receivers + (2 * ShadowSteps), octaves = Octaves(2 * spacing * pixel);
            (int first, int firstRow) = (Cut(x * TileSize, spacing).Node, Cut(y * TileSize, spacing).Node);
            double[] hills = new double[columns * columns], lines = new double[receivers * receivers], open = new double[lines.Length];
            for (int n = 0; n < hills.Length; n++)
            {
                double px = (((first - ShadowSteps + (n % columns)) * spacing) + 0.5) * pixel;
                double py = (((firstRow - ShadowSteps + (n / columns)) * spacing) + 0.5) * pixel;
                Relief ground = Base(px, py);
                (float e, float d, _, _, _) = Sample(px, py, ground.H + Detail(px, py, ground, default, 0, octaves).H);
                hills[n] = e + d;
            }
            for (int n = 0; n < lines.Length; n++)
            {
                int at = (((n / receivers) + ShadowSteps) * columns) + (n % receivers) + ShadowSteps;
                for (int step = Nearest; step <= ShadowSteps; step++)
                {
                    lines[n] = Math.Max(lines[n], hills[at - (step * (columns + 1))] - (step * spacing * fall));
                }
                open[n] = Open(hills, columns, at, rise / spacing, [2, 3, 4, 6, 8, 12, 16]);
            }
            for (int p = 0; p < line.Length; p++)
            {
                (int i, double tx) = Cut((x * TileSize) + (p % TileSize), spacing);
                (int j, double ty) = Cut((y * TileSize) + (p / TileSize), spacing);
                int n = ((j - firstRow) * receivers) + i - first;
                double Between(double[] grid) =>
                    ((1 - ty) * (((1 - tx) * grid[n]) + (tx * grid[n + 1]))) + (ty * (((1 - tx) * grid[n + receivers]) + (tx * grid[n + receivers + 1])));
                line[p] = Math.Max(line[p], Between(lines));
                sky[p] *= Between(open);
            }
        }
        // The shadow's edge is soft over about three pixels.
        return ([.. line.Select((level, p) => (float)Math.Clamp(((level - surface[Own(p, side)]) / (2 * fall)) + 0.5, 0, 1))], [.. sky.Select(share => (float)share)]);
    }

    // Share of the sky seen from node `at` of a grid over the land up to so many `steps` away in eight directions; `rise` is
    // the slope of a unit of elevation over one step.
    private static double Open(double[] ground, int columns, int at, double rise, ReadOnlySpan<int> steps)
    {
        double hidden = 0;
        for (int k = 0; k < 8; k++)
        {
            int way = Neighbours[2 * k] + (Neighbours[(2 * k) + 1] * columns);
            double top = 0;
            foreach (int step in steps)
            {
                top = Math.Max(top, (ground[at + (step * way)] - ground[at]) / step);
            }
            top *= rise * (k < 4 ? 1 : 0.7071);
            hidden += top / Math.Sqrt(1 + (top * top));
        }
        return 1 - (hidden / 8);
    }


    private double TileWidth(int z) => World.Settings.Width / (1 << z);

    private static int Bucket(double position) => (int)Math.Floor(position / BucketSize);


    // A height with its slope, in elevation per map unit east and south; of the ground, also how level its country is (see Level)
    // and how high it stands above its brook, metres.
    private readonly record struct Relief(double H, double X, double Y, double Level = 0, double Brook = 0);

    // Each node's value over the nodes within `radius`: `mean` of their sum and count, or without it their maximum.
    private float[] Around(float[] grid, int radius, Func<float, int, float>? mean)
    {
        float[] result = new float[grid.Length];
        for (int n = 0; n < grid.Length; n++)
        {
            (float sum, float max, int count) = (0, float.MinValue, 0);
            for (int j = Math.Max(0, (n / _columns) - radius); j <= Math.Min(_rows - 1, (n / _columns) + radius); j++)
            {
                for (int i = Math.Max(0, (n % _columns) - radius); i <= Math.Min(_columns - 1, (n % _columns) + radius); i++)
                {
                    float v = grid[(j * _columns) + i];
                    (sum, max, count) = (sum + v, Math.Max(max, v), count + 1);
                }
            }
            result[n] = mean is null ? max : mean(sum, count);
        }
        return result;
    }

    // A grid field (the world's shape, its rainfall) at (x, y).
    private Relief Smooth(float[] grid, double x, double y) => Bicubic(grid, _columns, _rows, _step, x, y);

    // The mesh's smooth surface with the mountains' drainage relief (see DrainageRelief), before any detail.
    private Relief Base(double x, double y)
    {
        // Read a little off its place, so that no ridge or valley runs straight along the grid.
        double wx = x + (0.25 * _noise.Sample((x / 2.7) + 91.3, (y / 2.7) - 14.2)), wy = y + (0.25 * _noise.Sample((x / 2.7) - 38.6, (y / 2.7) + 72.5));
        Relief coarse = Smooth(_coarse, x, y), drainage = Bicubic(_relief, _reliefColumns, _reliefRows, _reliefStep, wx, wy);
        return new Relief(coarse.H + drainage.H, coarse.X + drainage.X, coarse.Y + drainage.Y, Level(coarse), Bicubic(_brook, _reliefColumns, _reliefRows, _reliefStep, wx, wy).H);
    }

    // Catmull-Rom read of a grid of `step` spacing that starts two nodes before the map's corner, over the 4×4 nodes
    // around the point: smooth slopes that pass through every node. Past the grid's edge (tiles reach beyond the map) the
    // field holds its edge value instead of shooting off.
    private static Relief Bicubic(float[] grid, int columns, int rows, double step, double x, double y)
    {
        double fx = (x / step) + 2, fy = (y / step) + 2;
        int i = Math.Clamp((int)Math.Floor(fx), 1, columns - 3), j = Math.Clamp((int)Math.Floor(fy), 1, rows - 3);
        double tx = Math.Clamp(fx - i, 0, 1), ty = Math.Clamp(fy - j, 0, 1), h = 0, dx = 0, dy = 0;
        double a = CatmullRom(tx, -1), b = CatmullRom(tx, 0), c = CatmullRom(tx, 1), d = CatmullRom(tx, 2);
        double da = CatmullRomSlope(tx, -1), db = CatmullRomSlope(tx, 0), dc = CatmullRomSlope(tx, 1), dd = CatmullRomSlope(tx, 2);
        for (int row = -1; row <= 2; row++)
        {
            int n = ((j + row) * columns) + i;
            double line = (a * grid[n - 1]) + (b * grid[n]) + (c * grid[n + 1]) + (d * grid[n + 2]), weight = CatmullRom(ty, row);
            h += weight * line;
            dx += weight * ((da * grid[n - 1]) + (db * grid[n]) + (dc * grid[n + 1]) + (dd * grid[n + 2]));
            dy += CatmullRomSlope(ty, row) * line;
        }
        return new Relief(h, dx / step, dy / step);
    }

    // One row of the relief grid, `y` down the map and its columns moved by `shift`, read from a coarser grid as Bicubic does.
    private void ReadRow(float[] grid, int columns, int rows, double step, double shift, double y, float[] row)
    {
        double fy = (y / step) + 2;
        int j = Math.Clamp((int)Math.Floor(fy), 1, rows - 3);
        double ty = Math.Clamp(fy - j, 0, 1), a = CatmullRom(ty, -1), b = CatmullRom(ty, 0), c = CatmullRom(ty, 1), d = CatmullRom(ty, 2);
        double[] line = new double[columns];
        for (int i = 0; i < columns; i++)
        {
            int n = (j * columns) + i;
            line[i] = (a * grid[n - columns]) + (b * grid[n]) + (c * grid[n + columns]) + (d * grid[n + (2 * columns)]);
        }
        for (int k = 0; k < row.Length; k++)
        {
            double fx = ((((k - 2) * _reliefStep) + shift) / step) + 2;
            int i = Math.Clamp((int)Math.Floor(fx), 1, columns - 3);
            double t = Math.Clamp(fx - i, 0, 1);
            double p = line[i - 1], q = line[i], r = line[i + 1], s = line[i + 2];
            row[k] = (float)(q + (0.5 * t * (r - p + (t * ((2 * p) - (5 * q) + (4 * r) - s + (t * ((3 * (q - r)) + s - p)))))));
        }
    }

    // Elevation, depth and cover at (x, y) given the ground there before any water, with the surface of the
    // drainage there (a lake nearby, else the lowest river whose valley reaches the point; -1 if none) and the distance from
    // a river's water (map units).
    private (float Elevation, float Depth, Water Cover, double Drain, double Bank) Sample(double x, double y, double ground)
    {
        // Under a lake's surface near its cells is lake; at or below sea level near the ocean is sea. Shores are therefore
        // smooth contour lines, not cell edges.
        double lake = _lake[Node(x, y)];
        double inLake = lake < 0 ? 0 : Basin(_inLake, x, y), inSea = Basin(_inSea, x, y);
        ground = lake < 0 ? ground : Contain(ground, lake, inLake);
        ground = Contain(ground, Heightmap.SeaLevel, inSea);
        (double silt, bool marsh) = Fan(x, y, inSea > 0.5);
        (marsh, ground) = (marsh && silt > ground, Math.Max(ground, silt));
        (double e, double drain, double bank) = Carve(x, y, ground, inLake > 0.5 || inSea > 0.5);
        // The tide keeps a delta's marsh wet; no river drains the open sea, though its valley runs on into it.
        drain = marsh && drain < 0 ? Heightmap.SeaLevel : !marsh && inSea > 0.5 && ground <= Heightmap.SeaLevel ? -1 : drain;
        drain = inLake > 0.5 || e >= lake ? Math.Max(drain, lake) : drain; // land below a lake, past its dam, does not drain to it
        return e < lake && inLake > 0.5 ? ((float)e, (float)(lake - e), Water.Lake, drain, bank)
            : inSea > 0.5 && (e < Heightmap.SeaLevel || ground <= Heightmap.SeaLevel) ? ((float)e, (float)(Heightmap.SeaLevel - e), Water.Ocean, drain, bank)
            : ((float)e, 0, Water.Land, drain, bank);
    }

    // The land and shoals of a river's delta at (x, y), or nothing: low ground along each arm, wide enough near the apex to
    // meet its neighbours', in separate lobes towards the tips, falling off under the sea beyond. Behind its beaches it is
    // marsh, with lagoons where the sea still is.
    private (double Height, bool Marsh) Fan(double x, double y, bool inSea)
    {
        foreach (Delta delta in World.Deltas)
        {
            if (Square(x - delta.Apex.X) + Square(y - delta.Apex.Y) > Square(1.7 * delta.Radius))
            {
                continue;
            }
            double within = double.MinValue; // 1 on an arm, 0 at the edge of its land
            foreach ((Vec2 from, Vec2 to) in delta.Arms)
            {
                double dx = to.X - from.X, dy = to.Y - from.Y;
                double t = Math.Clamp((((x - from.X) * dx) + ((y - from.Y) * dy)) / (Square(dx) + Square(dy)), 0, 1);
                var on = new Vec2(from.X + (t * dx), from.Y + (t * dy));
                double along = Math.Sqrt(on.DistanceSquaredTo(delta.Apex)) / delta.Radius;
                double width = delta.Radius * Math.Min(0.05 + (0.3 * along), 0.33 - (0.2 * along));
                within = Math.Max(within, 1 - (Math.Sqrt(on.DistanceSquaredTo(new Vec2(x, y))) / width));
            }
            if (within > -2)
            {
                within += 0.5 * _noise.Fractal((x / 6) + 13.9, (y / 6) - 44.3, 4);
                double hollow = inSea ? 12 * Math.Max(0, _noise.Fractal((x / 4) - 27.5, (y / 4) + 8.1, 4) - 0.2) : 0, past = -within;
                double metres = within > 0 ? (DeltaHeight * Math.Min(1, 6 * within)) - (hollow * Math.Clamp(6 * (within - 0.1), 0, 1))
                    : -past * (12 + (40 * past) + (100 * past * past * past)); // shoals, ever steeper
                return (Heightmap.SeaLevel + (metres / MetresPerElevation), within > 0.12);
            }
        }
        return (double.MinValue, false);
    }

    // How far (x, y) lies inside a body of water's basin, 0.5 on its edge, the edge ragged.
    private double Basin(float[] inside, double x, double y)
    {
        double share = Smooth(inside, x, y).H;
        return share is < 0.01 or > 0.99 ? share : share + (0.12 * _noise.Fractal((x / 5) + 71.9, (y / 5) - 23.4, 4));
    }

    // Ground beyond the edge of a basin that lies below its water stands as a low rise instead (a dam the water would
    // otherwise run over), falling off again further out. Without it shores there would be the grid's squares.
    private static double Contain(double ground, double level, double inside)
    {
        double rise = level + (DamHeight * (0.5 - inside));
        return inside >= 0.5 || ground >= rise ? ground : ground + ((rise - ground) * Ease(inside / 0.25));
    }

    // The ground at (x, y) before water, with detail down to minWavelength.
    private double Ground(double x, double y, double minWavelength)
    {
        Relief ground = Base(x, y);
        return ground.H + Detail(x, y, ground, default, 0, Octaves(minWavelength)).H + Desert(x, y, ground, Smooth(_rain, x, y).H, minWavelength).Rise;
    }

    // What a desert adds to the ground (WG-034), and how sandy it is there: on its gentle country, away from the shore, wind has
    // heaped dunes in some regions, and in others hard beds of rock stand as mesas over the plain the rest has worn down to.
    private (double Rise, double Sand) Desert(double x, double y, Relief ground, double rain, double minWavelength)
    {
        double metres = (ground.H - Heightmap.SeaLevel) * MetresPerElevation;
        if (rain > 600 || metres < 10)
        {
            return (0, 0);
        }
        double celsius = World.Climate.AtSeaLevel(Math.Clamp(y / World.Settings.Height, 0, 1)) - (0.0065 * metres);
        double arid = Math.Clamp(4 * (0.95 - (rain / Biomes.DryLimit(celsius))), 0, 1);
        double gentle = 1 - Ease((Math.Sqrt(Square(ground.X) + Square(ground.Y)) - 0.01) / 0.03);
        double here = arid * gentle * Math.Min(1, (metres - 10) / 40);
        if (here == 0)
        {
            return (0, 0);
        }
        double region = _noise.Sample((x / 45) + 27.4, (y / 45) - 3.8), rise = 0, sand = here * Ease((region + 0.1) / 0.2);
        if (sand > 0)
        {
            foreach ((double spacing, double height) in Dunes)
            {
                rise += spacing > 2 * minWavelength ? sand * height * Dune(x / spacing, y / spacing) : 0;
            }
        }
        double beds = region < -0.1 ? _noise.Fractal((x / 9) - 71.2, (y / 9) + 33.6, 7) - (0.4 * (1 - (here * Ease((-0.1 - region) / 0.2)))) : 0;
        return ((rise + Mesa(beds - 0.1, 130) + Mesa(beds - 0.32, 90)) / MetresPerElevation, sand);

        // Rock that stands `height` metres where `inside` is positive, over a wall and the slope of what fell from it.
        static double Mesa(double inside, double height) =>
            height * ((0.35 * Square(Math.Clamp(1 + (inside / 0.06), 0, 1))) + (0.65 * Ease(inside / 0.012)));
    }

    // Dunes one apart, 0 to 1 high: long crests across the wind that bend and fork, rising gently from windward and falling
    // off steeply in the lee.
    private double Dune(double x, double y)
    {
        Vec2 wind = World.Climate.Wind;
        double along = (x * wind.X) + (y * wind.Y) + (0.75 * _noise.Sample((x / 3.4) + 5.1, (y / 3.4) + 7.7)) + (0.1 * _noise.Sample(x - 9.4, y + 2.2));
        double phase = along - Math.Floor(along), lee = 0.7;
        double profile = phase < lee ? Ease(phase / lee) : Square((1 - phase) / (1 - lee));
        return profile * Math.Clamp(0.65 + (0.6 * _noise.Sample((x / 5.3) - 15.3, (y / 5.3) + 41.9)), 0.3, 1);
    }

    // How jagged the mountains at (x, y) are, 0 (old and worn round) to 1 (horns and knife edges), in regions of ~100 km,
    // more so where ice has been at them: up high and in the cold.
    private double Jagged(double x, double y, double height) =>
        Math.Clamp(0.15 + (1.6 * _noise.Sample((x / 75) - 33.4, (y / 75) + 19.7)) + (0.7 * (height - Heightmap.SeaLevel)) + (0.2 * Cold(y)), 0, 1);

    // Octaves [from, to) of detail over the smooth `ground`, added to the coarser octaves' `sum`; amplitude halves with
    // wavelength. Two kinds: noise, stronger with height and in rolling country (regions ~100 km across, on plains and
    // coasts alike), damped where the ground is already steep so long slopes stay clean (derivative fBm, WG-020); and erosion (WG-022),
    // after Clay John's and Rune Skovbo Johansen's erosion noise: stripes that run down the slope of everything
    // coarser, as deep as the slope is steep, each octave's own slope steering the next, so gullies branch, feed each
    // other and leave sharp ridges between them.
    private Relief Detail(double x, double y, Relief ground, Relief sum, int from, int to)
    {
        double high = Math.Clamp(ground.H - Heightmap.SeaLevel, 0, 0.6) * ground.Level;
        double rolling = Math.Clamp(0.45 + (1.1 * _noise.Sample((x / 90) + 11.7, (y / 90) - 64.2)), 0, 1);
        // Low country near sea level is gentle, or its hollows would lie under the sea.
        // Coasts are rough right to the shore, those that ice has broken up the most: skerries and inlets.
        double low = Math.Clamp(Math.Abs(ground.H - Heightmap.SeaLevel) / LowGround, 0.12 + (0.7 * Smooth(_ragged, x, y).H), 1);
        double jagged = high > 0 ? Jagged(x, y, ground.H) : 0;
        double fluted = Math.Clamp(0.6 + (2 * _noise.Sample((x / 3.1) + 8.8, (y / 3.1) - 3.7)), 0, 1.3); // some faces are, others stay smooth
        double amplitude = low * 0.04 / (1 << from), wavelength = 2 * World.Settings.Spacing / (1 << from);
        (double h, double sx, double sy, _, _) = sum;
        const double Rise = MetresPerElevation / MetresPerUnit; // metres per metre in an elevation unit per map unit
        for (int octave = from; octave < to; octave++)
        {
            double steep2 = Rise * Rise * (Square(ground.X + sx) + Square(ground.Y + sy));
            double rough = 0.25 + (1.2 * high) + (octave is >= 2 and < 8 ? rolling * (1 - high) * (octave < 5 ? 1.8 : 0.8) : 0);
            (double n, double gx, double gy) = _noise.SampleWithGradient((x / wavelength) + (octave * 31.7), (y / wavelength) - (octave * 17.3));
            double strength = amplitude * rough / (1 + (Damping * 20 * steep2));
            (h, sx, sy) = (h + (strength * n), sx + (strength * gx / wavelength), sy + (strength * gy / wavelength));
            double dx = ground.X + sx, dy = ground.Y + sy, slope = Math.Sqrt((dx * dx) + (dy * dy)), steep = Rise * slope;
            if (octave is >= ErosionFrom and < ErosionTo && slope > 1e-9)
            {
                (double cos, double sin) = Stripes(x / wavelength, y / wavelength, -dy / slope, dx / slope, octave);
                // Worn ridges are as round as their valleys; jagged ones come to an edge over valleys that ice scooped out. The
                // slope that steers finer gullies stays the round one's: at an edge it would flip, and the two sides not meet.
                double half = Math.Sqrt((Math.Max(0, 1 - cos) / 2) + (CrestWidth * CrestWidth)), edge = 1.29 - (2 * half);
                double depth = GullyDepth * fluted * (1 + (0.6 * jagged)) * wavelength / Rise * (1.2 * steep * (steep + 0.1) / (steep + 0.3)) / (1 + (0.5 * steep2));
                double push = -Tau * depth / wavelength * sin / slope;
                (h, sx, sy) = (h + (depth * (cos + (jagged * (edge - cos)))), sx - (push * dy), sy + (push * dx));
            }
            amplitude *= 0.5;
            wavelength *= 0.5;
        }
        return new Relief(h, sx, sy);
    }

    private const double Tau = 6.283185307179586;

    // Stripes one unit apart that vary along the unit vector (ax, ay): the cosine and sine of their phase. Every corner of
    // a unit lattice sets stripes through its own jittered pivot; blending the corners' waves, not their phases, joins
    // them smoothly even as the direction turns, and dividing by the blend's length keeps the crests sharp and even.
    private (double Cos, double Sin) Stripes(double x, double y, double ax, double ay, int octave)
    {
        // The lattice is turned a little further each octave, so octaves' corners don't line up.
        (double u, double v) = (octave & 1) == 0 ? ((0.8 * x) - (0.6 * y), (0.6 * x) + (0.8 * y)) : ((0.8 * x) + (0.6 * y), (0.8 * y) - (0.6 * x));
        (double au, double av) = (octave & 1) == 0 ? ((0.8 * ax) - (0.6 * ay), (0.6 * ax) + (0.8 * ay)) : ((0.8 * ax) + (0.6 * ay), (0.8 * ay) - (0.6 * ax));
        double fu = Math.Floor(u), fv = Math.Floor(v), tu = u - fu, tv = v - fv, cos = 0, sin = 0;
        double wu = Ease(tu), wv = Ease(tv);
        for (int corner = 0; corner < 4; corner++)
        {
            int i = corner & 1, j = corner >> 1;
            uint hash = unchecked((((uint)((int)fu + i) * 0x27d4eb2du) ^ ((uint)((int)fv + j) * 0x165667b1u) ^ ((uint)octave * 0x9e3779b1u) ^ _stripes) * 0x85ebca6bu);
            hash = unchecked((hash ^ (hash >> 15)) * 0xc2b2ae35u);
            double pu = tu - i + ((hash & 0xffff) / 65536.0) - 0.5, pv = tv - j + ((hash >> 16) / 65536.0) - 0.5;
            double phase = (pu * au) + (pv * av), weight = (i == 0 ? 1 - wu : wu) * (j == 0 ? 1 - wv : wv);
            cos += weight * Sine(phase + 0.25);
            sin += weight * Sine(phase);
        }
        double length = Math.Sqrt((cos * cos) + (sin * sin)), even = 1 / (0.35 + (0.65 * length));
        return (cos * even, sin * even);
    }

    // sin(2πt) by two parabolas, within 0.1%: exact arithmetic only (D-012).
    private static double Sine(double t)
    {
        double u = (2 * (t - Math.Floor(t))) - 1, p = -4 * u * (1 - Math.Abs(u));
        return p * (0.775 + (0.225 * Math.Abs(p)));
    }

    // Number of octaves no shorter than minWavelength.
    private int Octaves(double minWavelength)
    {
        int count = 0;
        for (double wavelength = 2 * World.Settings.Spacing; wavelength >= minWavelength; wavelength *= 0.5)
        {
            count++;
        }
        return count;
    }

    // The ground carved by the rivers near (x, y): each valley floor spans its meander belt just above the river's
    // surface (keeping FloorRelief of the relief, easing off to at most FloodplainHeight, so floodplains are gently
    // textured yet low enough to flood and to grow riverside woods) and eases up to the ground beyond
    // (smoothstep to the valley's edge); the channel along the course itself is cut down to the surface, so a river is
    // the lowest line of its valley. Where valleys meet the lowest wins, which keeps the ground continuous.
    // Also returns the lowest river surface whose valley reaches the point (-1 if none) and the distance from the
    // nearest channel's water (PositiveInfinity beyond its banks).
    private (double Elevation, double Drain, double Bank) Carve(double x, double y, double ground, bool inWater)
    {
        int bx = Bucket(x), by = Bucket(y);
        double e = double.MaxValue, drain = -1, bank = double.PositiveInfinity, water = double.MaxValue;
        if (bx < 0 || by < 0 || bx >= _bucketColumns || by >= _bucketRows || _buckets[(by * _bucketColumns) + bx] is not { } valleys)
        {
            return (ground, drain, bank);
        }
        // Valley sides stand up to three times as steep in places, here on one bank, there on the other, so a valley is
        // not a trench of one width dug across the country.
        double steepen = 1 + (2 * Math.Clamp(0.4 + (1.2 * _noise.Fractal((x / 5) - 37.1, (y / 5) + 58.6, 4)), 0, 1));
        foreach (int id in valleys)
        {
            if (Reach(id, x, y) is (double side, double surface, _))
            {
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
        e = drain < 0 ? ground : e;
        if (_channels.TryGetValue((Cell(y) << 32) + Cell(x), out List<int>? channels))
        {
            foreach (int id in channels)
            {
                if (Reach(id, x, y) is (double side, double surface, double beyond))
                {
                    double bed = inWater ? surface - EstuaryDepth : surface; // the sea or lake runs up the channel to its shore
                    e = Math.Min(e, bed + (Math.Max(0, ground - bed) * Ease(side)));
                    bank = Math.Min(bank, beyond);
                    water = beyond > 0 ? water : Math.Min(water, surface);
                }
            }
        }
        return (e, water < double.MaxValue ? water : drain, bank); // in a river's water, that river drains it
    }

    // For a segment that reaches (x, y): how far up its side the point is (0 on its floor, 1 at its reach),
    // the surface level there, and the distance beyond its floor.
    private (double Side, double Surface, double Beyond)? Reach(int id, double x, double y)
    {
        int s = id * SegmentStride;
        if (x < _segments[s + 8] || y < _segments[s + 9] || x > _segments[s + 10] || y > _segments[s + 11])
        {
            return null;
        }
        double ax = _segments[s], ay = _segments[s + 1], dx = _segments[s + 2] - ax, dy = _segments[s + 3] - ay;
        double length2 = (dx * dx) + (dy * dy);
        double t = length2 > 0 ? Math.Clamp((((x - ax) * dx) + ((y - ay) * dy)) / length2, 0, 1) : 0;
        double ox = x - (ax + (t * dx)), oy = y - (ay + (t * dy));
        double floor = _segments[s + 4], reach = _segments[s + 5], distance2 = (ox * ox) + (oy * oy);
        if (distance2 >= reach * reach)
        {
            return null;
        }
        double beyond = Math.Max(0, Math.Sqrt(distance2) - floor);
        return (beyond / (reach - floor), _segments[s + 6] + (t * (_segments[s + 7] - _segments[s + 6])), beyond);
    }

    // Smoothstep over [0, 1].
    private static double Ease(double t)
    {
        double u = Math.Clamp(t, 0, 1);
        return u * u * (3 - (2 * u));
    }

    // River width grows with strength: 15 m at a source, at most 300 m (the web draws the same widths).
    private static double RiverHalfWidth(double strength) => Math.Min(300, 15 * strength) / 2 / MetresPerUnit;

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

    private static double Square(double v) => v * v;

    private static double ValleyHalfWidth(double strength) => RiverHalfWidth(strength) + 1.1 + (0.25 * strength);

    // Catmull-Rom weight of the node at offset k (−1..2) for a point a fraction t past node 0.
    private static double CatmullRom(double t, int k) => k switch
    {
        -1 => 0.5 * t * (-1 + (t * (2 - t))),
        0 => 1 + (t * t * ((1.5 * t) - 2.5)),
        1 => 0.5 * t * (1 + (t * (4 - (3 * t)))),
        _ => 0.5 * t * t * (t - 1),
    };

    // d/dt of CatmullRom(t, k).
    private static double CatmullRomSlope(double t, int k) => k switch
    {
        -1 => 0.5 * (-1 + (t * (4 - (3 * t)))),
        0 => t * ((4.5 * t) - 5),
        1 => 0.5 * (1 + (t * (8 - (9 * t)))),
        _ => 0.5 * t * ((3 * t) - 2),
    };

    private static float LakeLevel(Hydrology h, int r) => h.Cover[r] == Water.Lake ? h.Level[r] : -1;

    // Visibility walk: step across any edge that has the point on its far side, until the point is inside.
    private static int Locate(DualMesh mesh, double x, double y, int t)
    {
        for (int steps = 0; steps < 100_000; steps++)
        {
            int next = -1;
            for (int k = 0; k < 3 && next < 0; k++)
            {
                int s = (3 * t) + k;
                Vec2 a = mesh.RegionPosition(mesh.BeginRegion(s)), b = mesh.RegionPosition(mesh.EndRegion(s));
                Vec2 c = mesh.RegionPosition(mesh.EndRegion(DualMesh.NextSide(s)));
                double side = ((b.X - a.X) * (y - a.Y)) - ((b.Y - a.Y) * (x - a.X));
                double inner = ((b.X - a.X) * (c.Y - a.Y)) - ((b.Y - a.Y) * (c.X - a.X));
                if (side * inner < 0)
                {
                    next = mesh.Opposite(s);
                }
            }
            if (next < 0)
            {
                return t;
            }
            t = DualMesh.InnerTriangle(next);
            if (mesh.IsGhostTriangle(t))
            {
                return -1;
            }
        }
        return -1;
    }
}
