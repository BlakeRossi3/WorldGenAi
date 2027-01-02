using Chronicler.Core.Random;
using Chronicler.Geometry;

namespace Chronicler.Worldgen;

/// <summary>
/// Terrain at any resolution (D-017). Elevation is a smooth function of position: the world mesh gives the shape
/// (sampled once onto a grid at half the cell spacing and read back with bicubic interpolation, so slopes have no
/// creases along mesh edges), fractal noise adds the detail the mesh is too coarse to hold, down to what a tile can
/// show, and rivers carve their valleys. Every zoom level samples the same function, so tiles join seamlessly and
/// zooming in only ever adds detail. Tiles form a pyramid: zoom <c>z</c> has <c>2^z</c> square tiles across the map
/// width.
/// </summary>
public sealed partial class TerrainDetail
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
    private readonly Delta[] _deltas; // the world's, which every look at the ground goes through
    private readonly double _origin, _step;
    private readonly int _columns, _rows;
    private readonly float[] _coarse, _rain; // per grid node: elevation; rainfall (mm)
    private readonly float[] _lake, _inLake, _inSea, _ragged; // per grid node: lake surface within two nodes, or -1; share of the nodes around it in a lake, in the sea; how ragged its coast is, more so where ice broke it up
    private readonly uint _scatter; // hash key of where the relief grids' nodes lie
    private readonly double _reliefStep;
    private readonly int _reliefColumns, _reliefRows;
    private readonly float[] _relief; // hills and valleys (see DrainageRelief), on their own finer grid with the same two-node border
    private readonly float[] _brook; // per node of that grid: metres above the brook it drains to, at most NoBrook
    private readonly float[] _steep; // per node of that grid: how steep its faces are, elevation per map unit
    private readonly Kept<(int Column, int Row), (float[] H, float[] Brook)?> _spurs; // blocks of finer relief
    private readonly double[] _segments; // valley and channel segments: ax, ay, bx, by, floor half-width, reach, surface at a, b, box x0, y0, x1, y1
    private readonly int _hollows; // the first segment of a loop that has silted up
    private readonly List<int>[] _buckets; // valley segments whose reach overlaps each BucketSize square
    private readonly Dictionary<long, List<int>> _channels = []; // channel segments overlapping each ChannelCell square
    private readonly int _bucketColumns, _bucketRows;

    private const int SegmentStride = 12, ValleyStep = 6; // ValleyStep: course points between valley segments
    private const double LeastFall = 6 / MetresPerElevation; // drop over a step of its course from which a river falls
    private const double ChannelBank = TerrainTile.BankReach / MetresPerUnit, ChannelCell = 0.1; // bank width; channel grid square (map units)
    private const double SurfaceDetail = 0.05; // finest detail (map units, ~60 m) a river's surface is kept beneath
    internal const double MetresPerUnit = KilometresPerUnit * 1000;
    private const int ReliefCells = 6, ReliefFiner = 3; // nodes of the coarse relief grid per mesh spacing (~2 km); of the fine one per coarse node (~700 m)
    private const double FjordTemperature = 11, FjordDepth = 2.5; // °C at sea level below which ice shaped the coast; how much deeper it dug
    private const double ValleyWidening = 90, GorgeWall = 0.04; // map units of valley side per elevation unit it climbs, up to walls of ~200 m, higher ones being steeper

    /// <summary>Prepares detail for <paramref name="world"/>; the noise has its own <c>"detail"</c> stream.</summary>
    public TerrainDetail(GeneratedWorld world)
    {
        ArgumentNullException.ThrowIfNull(world);
        (World, _deltas) = (world, [.. world.Deltas]);
        Pcg32 rng = WorldRng.Derive(world.Seed.Key, "detail");
        _noise = new SimplexNoise(rng);
        _scatter = rng.NextUInt();
        _spurs = new(SpursKept, at => Spurs(at.Column, at.Row));
        _brooks = new(BrooksKept, stream => Follow(_streams[stream]));
        _blocks = new(BlocksKept, at => [.. BrooksWithin(at.Column * BrookBlock, at.Row * BrookBlock, BrookBlock, BrookReach, 0).SelectMany(run => run.Zip(run.Skip(1)))]);
        _pools = new(PoolsKept, at => Pools(at.Column, at.Row));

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
        (_relief, _brook, _steep) = DrainageRelief(Around(Around(Around(sea, 2, Share), 2, Share), 2, Share));
        _cones = [.. world.Volcanoes.Select(v => world.Mesh.RegionPosition(v.Region)).Select(at => Cone(at.X, at.Y))];

        DrownFjords(sea);
        (_ice, int[] below, float[] flow, List<int> upwards) = Freeze();
        Moraines(below, flow, upwards);
        _inSea = Around(sea, 1, Share);
        for (int n = 0; n < _ragged.Length; n++)
        {
            _ragged[n] = (float)((0.3 + (0.7 * Cold(_origin + (n / _columns * _step)))) * Math.Min(1, 4 * _inSea[n]));
        }
        _inLake = Around([.. lake.Select(level => level < 0 ? 0f : 1f)], 1, Share);
        _lake = Around(lake, 2, null);

        // River segments, bucketed by the squares their valley can reach.
        var segments = new List<double>();
        var surfaces = new List<double[]>();
        _bucketColumns = Bucket(world.Settings.Width) + 1;
        _bucketRows = Bucket(world.Settings.Height) + 1;
        _buckets = new List<int>[_bucketColumns * _bucketRows];
        ILookup<int, Oxbow> loops = world.Oxbows.ToLookup(loop => loop.River);
        for (int r = 0; r < world.Rivers.Count; r++)
        {
            // The valley follows the course with its bends averaged out, and its flat floor spans the meander belt: as
            // far as the course strays from that line within two bends.
            double[] p = world.Rivers[r].Points;
            int n = p.Length / Rivers.Stride;
            double[] cx = Mean(Mean(p, 0, n), 0, n), cy = Mean(Mean(p, 1, n), 0, n), belt = new double[n], surface = new double[n], wall = new double[n];
            for (int k = 0; k < n; k++)
            {
                for (int j = Math.Max(0, k - 12); j <= Math.Min(n - 1, k + 12); j++)
                {
                    belt[k] = Math.Max(belt[k], Math.Sqrt(Square(p[j * Rivers.Stride] - cx[k]) + Square(p[(j * Rivers.Stride) + 1] - cy[k])));
                }
            }
            foreach (Oxbow loop in loops[r])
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
            surfaces.Add(surface);
        }
        _segments = [.. segments];
        RiverSurfaces = surfaces;
        foreach ((River river, double[] surface) in world.Rivers.Zip(surfaces))
        {
            // Where a river runs down steeply, its valley further down has cut into the slope above. There the channel comes
            // down to that ground, in falls that have eaten their way back into it.
            double[] p = river.Points;
            for (int k = 0; k < surface.Length; k++)
            {
                double x = p[k * Rivers.Stride], y = p[(k * Rivers.Stride) + 1];
                double left = Math.Max(Carve(x, y, GroundOrLake(x, y), false).Elevation, p[^1]);
                surface[k] = Math.Min(surface[k], Math.Min(left, k > 0 ? surface[k - 1] : double.MaxValue));
            }
        }
        foreach (Oxbow loop in world.Oxbows)
        {
            (double from, double to) = (surfaces[loop.River][loop.From], surfaces[loop.River][loop.From + Oxbows.Neck]);
            int last = (loop.Points.Length / Rivers.Stride) - 1;
            // The older a hollow, the more of it has filled up, but for its ends, which meet the river.
            double full = loop.Silted < Oxbows.Years ? 0.2 + (0.7 * Math.Min(1, (Oxbows.Years - loop.Silted) / 5000.0)) : 0;
            surfaces.Add([.. Enumerable.Range(0, last + 1).Select(k =>
            {
                (double level, double x, double y) = (from + ((to - from) * k / last), loop.Points[k * Rivers.Stride], loop.Points[(k * Rivers.Stride) + 1]);
                return k == 0 || k == last ? level : level + (full * Math.Max(0, Carve(x, y, GroundOrLake(x, y), false).Elevation - level));
            })]);
        }
        foreach ((River river, double[] surface) in world.Rivers.Zip(surfaces))
        {
            Channel(river.Points, surface);
        }
        // Those that have silted up are left as hollows, which hold no water, the shallower the older: last, to be told from the rest.
        (Oxbow Loop, double[] Surface)[] cut = [.. world.Oxbows.Zip(surfaces.Skip(world.Rivers.Count))];
        foreach ((Oxbow loop, double[] surface) in cut.Where(old => old.Loop.Silted >= Oxbows.Years))
        {
            Channel(loop.Points, surface);
        }
        _hollows = segments.Count / SegmentStride;
        foreach ((Oxbow loop, double[] surface) in cut.Where(old => old.Loop.Silted < Oxbows.Years))
        {
            Channel(loop.Points, surface);
        }
        _segments = [.. segments];

        void Channel(double[] p, double[] surface)
        {
            // The channel follows a Catmull-Rom curve through the course points, in four straight pieces a step, so it has no
            // corners close up (HYD-010); the first is short, and a fall comes down in it.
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

        double GroundOrLake(double x, double y)
        {
            (double ground, double lake, double inside) = (Ground(x, y, SurfaceDetail), _lake[Node(x, y)], Height(_inLake, x, y));
            return lake < 0 ? ground : inside > 0.5 ? Math.Max(ground, lake) : Contain(ground, lake, inside);
        }
    }

    // How far ice shaped the coast at map row y, 0 to 1, from the sea-level temperature there (WG-028).
    private double Cold(double y)
    {
        double down = Math.Clamp(y / World.Settings.Height, 0, 1);
        return Math.Clamp((FjordTemperature - World.Climate.AtSeaLevel(down)) / 4, 0, 1);
    }

    // The grid node nearest to (x, y).
    private int Node(double x, double y) =>
        (Math.Clamp((int)Math.Round(y / _step) + 2, 0, _rows - 1) * _columns) + Math.Clamp((int)Math.Round(x / _step) + 2, 0, _columns - 1);

    /// <summary>The elevation of each river's water at each point of its course, then that of each loop it cut off. Drops of over 6 m from one to the next are falls, just below the upper.</summary>
    public IReadOnlyList<double[]> RiverSurfaces { get; }

    /// <summary>The world this detail refines.</summary>
    public GeneratedWorld World { get; }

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

    // Smoothstep over [0, 1].
    private static double Ease(double t)
    {
        double u = Math.Clamp(t, 0, 1);
        return u * u * (3 - (2 * u));
    }

    private static double Square(double v) => v * v;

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
