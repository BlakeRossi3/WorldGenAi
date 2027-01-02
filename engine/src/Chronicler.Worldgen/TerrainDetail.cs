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
        ReadMesh(lake, sea);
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
        (_bucketColumns, _bucketRows) = (Bucket(world.Settings.Width) + 1, Bucket(world.Settings.Height) + 1);
        _buckets = new List<int>[_bucketColumns * _bucketRows];
        var segments = new List<double>();
        ILookup<int, Oxbow> loops = world.Oxbows.ToLookup(loop => loop.River);
        double[][] rivers = [.. world.Rivers.Select((river, r) => Valley(segments, river.Points, loops[r]))];
        _segments = [.. segments];
        foreach ((River river, double[] surface) in world.Rivers.Zip(rivers))
        {
            Lower(surface, river.Points);
        }
        double[][] cut = [.. world.Oxbows.Select(loop => Surface(loop, rivers[loop.River]))];
        RiverSurfaces = [.. rivers, .. cut];
        foreach ((River river, double[] surface) in world.Rivers.Zip(rivers))
        {
            Channel(segments, river.Points, surface);
        }
        // Those that have silted up are left as hollows, which hold no water, the shallower the older: last, to be told from the rest.
        foreach ((Oxbow loop, double[] surface) in world.Oxbows.Zip(cut).Where(old => old.First.Silted >= Oxbows.Years))
        {
            Channel(segments, loop.Points, surface);
        }
        _hollows = segments.Count / SegmentStride;
        foreach ((Oxbow loop, double[] surface) in world.Oxbows.Zip(cut).Where(old => old.First.Silted < Oxbows.Years))
        {
            Channel(segments, loop.Points, surface);
        }
        _segments = [.. segments];
    }

    // Reads the elevation, rainfall, lakes and sea of the mesh at each node of the grid.
    private void ReadMesh(float[] lake, float[] sea)
    {
        DualMesh mesh = World.Mesh;
        Hydrology h = World.Water;
        float[] rain = World.Climate.Rainfall;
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
                _coarse[n] = (float)((wa * World.Elevation[a]) + (wb * World.Elevation[b]) + ((1 - wa - wb) * World.Elevation[c]));
                _rain[n] = (float)((wa * rain[a]) + (wb * rain[b]) + ((1 - wa - wb) * rain[c]));
                lake[n] = Math.Max(Math.Max(LakeLevel(h, a), LakeLevel(h, b)), LakeLevel(h, c));
                sea[n] = h.Cover[a] == Water.Ocean || h.Cover[b] == Water.Ocean || h.Cover[c] == Water.Ocean ? 1 : 0;
            }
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
