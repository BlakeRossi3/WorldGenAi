using Chronicler.Core.Random;
using Chronicler.Geometry;

namespace Chronicler.Worldgen;

/// <summary>Elevation for <c>(TileSize + 2)²</c> pixel centres (a one-pixel border shared with the neighbouring tiles,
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
public sealed record TerrainTile(float[] Elevation, float[] Depth, Water[] Cover, float[] Rain, float[] Hand, float[] Bank)
{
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
    private readonly float[] _coarse, _lake, _rain; // per grid node: elevation; lake surface nearby, or -1; rainfall (mm)
    private readonly bool[] _sea; // per grid node: next to the ocean
    private readonly double _reliefStep;
    private readonly int _reliefColumns, _reliefRows;
    private readonly float[] _relief; // mountain relief (see Relief), on its own finer grid with the same two-node border
    private readonly double[] _segments; // valley and channel segments: ax, ay, bx, by, floor half-width, reach, surface at a, b, box x0, y0, x1, y1
    private readonly List<int>[] _buckets; // valley segments whose reach overlaps each BucketSize square
    private readonly Dictionary<long, List<int>> _channels = []; // channel segments overlapping each ChannelCell square
    private readonly int _bucketColumns, _bucketRows;

    private const int SegmentStride = 12, ValleyStep = 6; // ValleyStep: course points between valley segments
    private const int ChannelPieces = 4; // channel pieces per step of a course
    private const int Lattice = 8; // pixels between the nodes of the smooth-detail lattice
    private const double FloorRelief = 0.45; // share of the relief kept on valley floors...
    private const double FloodplainHeight = 8 / MetresPerElevation; // ...easing off towards at most this above the river
    private const double ChannelBank = TerrainTile.BankReach / MetresPerUnit, ChannelCell = 0.1; // bank width; channel grid square (map units)
    private const double BucketSize = 1; // map units: a few meander bends
    private const double SurfaceDetail = 0.05; // finest detail (map units, ~60 m) a river's surface is kept beneath
    private const double MetresPerUnit = KilometresPerUnit * 1000;
    private const double Erosion = 0.35; // how strongly the slope built up by coarser octaves damps finer ones
    private const double MountainRelief = 5; // extra relief for the ridged octaves in the mountains
    private const int RidgedFrom = 3; // the first ridged octave (~3 km): wider ones are the drainage relief's job
    private const int GullyFrom = 4, GullyTo = 8; // gully octaves: ~1.5 km down to ~190 m
    private const double GullyDepth = 1.5, GullySlope = 0.06; // gully amplitude (of the octave's); relief slope of full gullies

    // Gully orientations at 0°, 60° and 120°: cos and sin of the doubled angle, then the downhill direction (cos, sin).
    private static readonly double[] Gully = [1, 0, 1, 0, -0.5, 0.8660254037844386, 0.5, 0.8660254037844386, -0.5, -0.8660254037844386, -0.5, 0.8660254037844386];
    private const int ReliefCells = 6; // relief grid nodes per mesh spacing (~2 km)
    private const double ReliefSlope = 0.2; // relief slope where one node drains alone (0.8: 39°), elevation per map unit
    private const double ValleyWidening = 12; // map units of valley side per elevation unit it climbs: ~18° on average

    /// <summary>Prepares detail for <paramref name="world"/>; the noise has its own <c>"detail"</c> stream.</summary>
    public TerrainDetail(GeneratedWorld world)
    {
        ArgumentNullException.ThrowIfNull(world);
        World = world;
        _noise = new SimplexNoise(WorldRng.Derive(world.Seed.Key, "detail"));

        // The grid reaches two nodes past the map so bicubic reads never fall off it.
        _step = world.Settings.Spacing / 2;
        _origin = -2 * _step;
        _columns = (int)Math.Ceiling(world.Settings.Width / _step) + 5;
        _rows = (int)Math.Ceiling(world.Settings.Height / _step) + 5;
        _coarse = new float[_columns * _rows];
        _lake = new float[_columns * _rows];
        _rain = new float[_columns * _rows];
        _sea = new bool[_columns * _rows];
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
                    (_lake[n], _sea[n]) = (-1, true); // beyond the mesh, far outside the map: sea floor at 0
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
                _lake[n] = Math.Max(Math.Max(LakeLevel(h, a), LakeLevel(h, b)), LakeLevel(h, c));
                _sea[n] = h.Cover[a] == Water.Ocean || h.Cover[b] == Water.Ocean || h.Cover[c] == Water.Ocean;
            }
        }

        _reliefStep = world.Settings.Spacing / ReliefCells;
        _reliefColumns = (int)Math.Ceiling(world.Settings.Width / _reliefStep) + 5;
        _reliefRows = (int)Math.Ceiling(world.Settings.Height / _reliefStep) + 5;
        _relief = Relief();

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

            // The water surface may not stand above the ground anywhere across its valley, nor rise downstream, nor sink
            // below the sea. `wall` is how far the ground across the valley stands above it.
            for (int k = 0; k < n; k++)
            {
                int a = Math.Max(0, k - 1), b = Math.Min(n - 1, k + 1);
                double dx = cx[b] - cx[a], dy = cy[b] - cy[a], length = Math.Max(Math.Sqrt((dx * dx) + (dy * dy)), 1e-9);
                double reach = (belt[k] + ValleyHalfWidth(p[(k * Rivers.Stride) + 2])) / length;
                double level = Math.Min(p[(k * Rivers.Stride) + 3], k > 0 ? surface[k - 1] : double.MaxValue), high = 0;
                for (int side = -2; side <= 2; side++)
                {
                    double g = Ground(cx[k] - (dy * reach * side / 2), cy[k] + (dx * reach * side / 2), SurfaceDetail, out _);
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
                double sides = ValleyHalfWidth(strength) + (ValleyWidening * Math.Max(wall[k], wall[e]));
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

    // Mountain relief (WG-020): ridges and valleys that branch the way water drains a range. Over a grid ReliefCells to
    // the mesh spacing, water runs downhill from every node across the mesh's smooth surface (a little noise keeps it
    // from running straight down its facets), and each node then stands above the node it drains to by a slope that
    // eases as more ground drains through it (steady-state stream power: slope ∝ 1 / √area). Rerouted a few times,
    // that is steep near divides, and valleys that flatten as they gather water and lead down to the rivers. The relief is this surface's departure
    // from its own blur, so it never moves a range's mean height; it fades out below the hills.
    private float[] Relief()
    {
        int columns = _reliefColumns, rows = _reliefRows, count = columns * rows;
        double step = _reliefStep, origin = -2 * step;
        double[] h = new double[count], grade = new double[count], area = new double[count];
        int[] receiver = new int[count], order = new int[count];
        bool[] outlet = new bool[count]; // on a river's course: the rivers drain the range, so its valleys lead to them
        foreach (River river in World.Rivers)
        {
            for (int k = 0; k < river.Points.Length; k += Rivers.Stride)
            {
                // Clamped: a river can end a little past the grid where it runs off the map edge.
                int i = Math.Clamp((int)Math.Round((river.Points[k] / step) + 2), 0, columns - 1);
                int j = Math.Clamp((int)Math.Round((river.Points[k + 1] / step) + 2), 0, rows - 1);
                outlet[(j * columns) + i] = true;
            }
        }
        for (int j = 0; j < rows; j++)
        {
            for (int i = 0; i < columns; i++)
            {
                int n = (j * columns) + i;
                double x = origin + (i * step), y = origin + (j * step), coarse = Smooth(_coarse, x, y, out _);
                double rough = 1 + (0.6 * _noise.Sample((x / (3 * step)) + 5.5, (y / (3 * step)) - 81.2)); // bends the channels off the grid
                grade[n] = ReliefSlope * step * rough * Math.Clamp((coarse - Heightmap.SeaLevel - 0.1) / 0.5, 0, 1);
                h[n] = coarse + (0.02 * _noise.Sample((x / (4 * step)) - 47.3, (y / (4 * step)) + 12.9));
            }
        }
        // Each pass floods the surface from its outlets, lowest first (a priority flood), so every node drains out of the
        // range, over the lowest pass of any hollow: the node that reaches it first is where its water goes. Flood
        // order is downstream first, so the area drained is summed backwards and the heights rebuilt forwards.
        var flood = new PriorityQueue<int, (double, int)>();
        bool[] reached = new bool[count];
        for (int pass = 0; pass < 4; pass++)
        {
            Array.Clear(reached);
            for (int n = 0; n < count; n++)
            {
                int i = n % columns, j = n / columns;
                if (grade[n] == 0 || outlet[n] || i == 0 || j == 0 || i == columns - 1 || j == rows - 1)
                {
                    (receiver[n], reached[n]) = (n, true);
                    flood.Enqueue(n, (h[n], n));
                }
            }
            int popped = 0;
            while (flood.TryDequeue(out int n, out (double Level, int) top))
            {
                order[popped++] = n;
                area[n] = 1;
                int i = n % columns, j = n / columns;
                for (int k = 0; k < 8; k++)
                {
                    int ni = i + Neighbours[2 * k], nj = j + Neighbours[(2 * k) + 1];
                    int m = (nj * columns) + ni;
                    if (ni >= 0 && nj >= 0 && ni < columns && nj < rows && !reached[m])
                    {
                        (receiver[m], reached[m]) = (n, true);
                        flood.Enqueue(m, (Math.Max(h[m], top.Level), m));
                    }
                }
            }
            for (int k = popped - 1; k >= 0; k--)
            {
                int n = order[k];
                if (receiver[n] != n)
                {
                    area[receiver[n]] += area[n];
                }
            }
            for (int k = 0; k < popped; k++)
            {
                int n = order[k], r = receiver[n];
                if (r != n)
                {
                    bool diagonal = (r - n) % columns != 0 && Math.Abs(r - n) != 1;
                    h[n] = h[r] + (grade[n] * (diagonal ? Math.Sqrt(2) : 1) / Math.Sqrt(area[n]));
                }
            }
        }
        double[] blurred = Blur(Blur(h, columns, rows, ReliefCells), columns, rows, ReliefCells), sharp = Blur(h, columns, rows, 1);
        float[] relief = new float[count];
        for (int n = 0; n < count; n++)
        {
            relief[n] = grade[n] == 0 ? 0 : (float)(sharp[n] - blurred[n]); // a node's blur softens the grid's steps
        }
        for (int n = columns + 1; n < count - columns - 1; n++)
        {
            for (int k = 0; k < 8 && outlet[n]; k++)
            {
                int m = n + Neighbours[2 * k] + (Neighbours[(2 * k) + 1] * columns);
                (relief[n], relief[m]) = (Math.Max(relief[n], 0), Math.Max(relief[m], 0)); // a river carves its own valley
            }
        }
        return relief;
    }

    // Neighbour offsets (column, row): the four sides, then the four corners.
    private static readonly int[] Neighbours = [1, 0, -1, 0, 0, 1, 0, -1, 1, 1, -1, 1, 1, -1, -1, -1];

    // Box blur of `radius` nodes, rows then columns (edges clamped).
    private static double[] Blur(double[] grid, int columns, int rows, int radius)
    {
        double[] across = new double[grid.Length], result = new double[grid.Length];
        for (int n = 0; n < grid.Length; n++)
        {
            int i = n % columns, j = n / columns;
            double sum = 0;
            for (int d = -radius; d <= radius; d++)
            {
                sum += grid[(j * columns) + Math.Clamp(i + d, 0, columns - 1)];
            }
            across[n] = sum / ((2 * radius) + 1);
        }
        for (int n = 0; n < grid.Length; n++)
        {
            int i = n % columns, j = n / columns;
            double sum = 0;
            for (int d = -radius; d <= radius; d++)
            {
                sum += across[(Math.Clamp(j + d, 0, rows - 1) * columns) + i];
            }
            result[n] = sum / ((2 * radius) + 1);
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
        const int N = TileSize + 2;
        float[] elevation = new float[N * N], depth = new float[N * N];
        var cover = new Water[TileSize * TileSize];
        float[] rain = new float[TileSize * TileSize], hand = new float[TileSize * TileSize], bank = new float[TileSize * TileSize];

        // Octaves wider than 64 pixels vary slowly: they are summed on a lattice every Lattice pixels and read back
        // bicubically, so only the finest few are summed per pixel. Lattice nodes sit at whole multiples of Lattice in
        // the zoom's global pixel index, so neighbouring tiles read identical nodes.
        int octaves = Octaves(2 * pixel), smooth = Octaves(64 * pixel);
        const int Nodes = (TileSize / Lattice) + 4;
        int first = (x * TileSize / Lattice) - 1, firstRow = (y * TileSize / Lattice) - 1;
        double[] lowA = new double[Nodes * Nodes], lowB = new double[Nodes * Nodes], lowDx = new double[Nodes * Nodes], lowDy = new double[Nodes * Nodes];
        double[] lowRain = new double[Nodes * Nodes];
        for (int j = 0; j < Nodes; j++)
        {
            for (int i = 0; i < Nodes; i++)
            {
                double nx = (((first + i) * Lattice) - 0.5) * pixel, ny = (((firstRow + j) * Lattice) - 0.5) * pixel;
                double dx = 0, dy = 0;
                (lowA[(j * Nodes) + i], lowB[(j * Nodes) + i]) = Detail(nx, ny, 0, smooth, ref dx, ref dy);
                (lowDx[(j * Nodes) + i], lowDy[(j * Nodes) + i]) = (dx, dy);
                lowRain[(j * Nodes) + i] = Smooth(_rain, nx, ny, out _);
            }
        }
        for (int j = 0; j < N; j++)
        {
            int gy = (y * TileSize) + j, ny = (gy / Lattice) - firstRow;
            double ty = (double)(gy % Lattice) / Lattice;
            for (int i = 0; i < N; i++)
            {
                int gx = (x * TileSize) + i, nx = (gx / Lattice) - first;
                double tx = (double)(gx % Lattice) / Lattice, a = 0, b = 0, r = 0, slopeX = 0, slopeY = 0;
                for (int row = -1; row <= 2; row++)
                {
                    double wy = CatmullRom(ty, row);
                    for (int column = -1; column <= 2; column++)
                    {
                        int n = ((ny + row) * Nodes) + nx + column;
                        double weight = wy * CatmullRom(tx, column);
                        a += weight * lowA[n];
                        b += weight * lowB[n];
                        r += weight * lowRain[n];
                        slopeX += weight * lowDx[n];
                        slopeY += weight * lowDy[n];
                    }
                }
                double px = (x * size) + ((i - 0.5) * pixel), py = (y * size) + ((j - 0.5) * pixel);
                (double fineA, double fineB) = Detail(px, py, smooth, octaves, ref slopeX, ref slopeY);
                (float e, float d, Water w, double drain, double edge) = Sample(px, py, a + fineA, b + fineB);
                elevation[(j * N) + i] = e;
                depth[(j * N) + i] = d;
                if (i > 0 && j > 0 && i <= TileSize && j <= TileSize)
                {
                    int p = ((j - 1) * TileSize) + i - 1;
                    (cover[p], rain[p]) = (w, (float)Math.Max(0, r));
                    hand[p] = drain < 0 ? float.PositiveInfinity : (float)(Math.Max(0, e - drain) * MetresPerElevation);
                    bank[p] = (float)(edge * MetresPerUnit);
                }
            }
        }
        return new TerrainTile(elevation, depth, cover, rain, hand, bank);
    }

    private double TileWidth(int z) => World.Settings.Width / (1 << z);

    private static int Bucket(double position) => (int)Math.Floor(position / BucketSize);


    // A grid field (the world's shape, its rainfall) at (x, y): Catmull-Rom over the 4×4 grid nodes around the point,
    // smooth slopes that pass through every node. `node` is the grid node at or before the point. Past the grid's edge
    // (tiles reach beyond the map) the field holds its edge value instead of shooting off.
    private double Smooth(float[] grid, double x, double y, out int node) => Bicubic(grid, _columns, _rows, _step, x, y, out node);

    // The drainage relief's gradient at (x, y), per map unit: the derivative of its Catmull-Rom read.
    private (double X, double Y) ReliefGradient(double x, double y)
    {
        double fx = (x / _reliefStep) + 2, fy = (y / _reliefStep) + 2;
        int i = Math.Clamp((int)Math.Floor(fx), 1, _reliefColumns - 3), j = Math.Clamp((int)Math.Floor(fy), 1, _reliefRows - 3);
        double tx = Math.Clamp(fx - i, 0, 1), ty = Math.Clamp(fy - j, 0, 1), gx = 0, gy = 0;
        for (int row = -1; row <= 2; row++)
        {
            for (int column = -1; column <= 2; column++)
            {
                double h = _relief[((j + row) * _reliefColumns) + i + column];
                gx += CatmullRomSlope(tx, column) * CatmullRom(ty, row) * h;
                gy += CatmullRom(tx, column) * CatmullRomSlope(ty, row) * h;
            }
        }
        return (gx / _reliefStep, gy / _reliefStep);
    }

    // Catmull-Rom read of a grid of `step` spacing that starts two nodes before the map's corner.
    private static double Bicubic(float[] grid, int columns, int rows, double step, double x, double y, out int node)
    {
        double fx = (x / step) + 2, fy = (y / step) + 2;
        int i = Math.Clamp((int)Math.Floor(fx), 1, columns - 3), j = Math.Clamp((int)Math.Floor(fy), 1, rows - 3);
        double tx = Math.Clamp(fx - i, 0, 1), ty = Math.Clamp(fy - j, 0, 1), coarse = 0; // beyond the grid: its edge, not an extrapolation
        for (int row = -1; row <= 2; row++)
        {
            int n = ((j + row) * columns) + i;
            coarse += CatmullRom(ty, row) * ((CatmullRom(tx, -1) * grid[n - 1]) + (CatmullRom(tx, 0) * grid[n]) + (CatmullRom(tx, 1) * grid[n + 1]) + (CatmullRom(tx, 2) * grid[n + 2]));
        }
        node = (j * columns) + i;
        return coarse;
    }

    // Elevation, depth and cover at (x, y), given the detail sums (see Detail) at that point, with the surface of the
    // drainage there (a lake nearby, else the lowest river whose valley reaches the point; -1 if none) and the distance from
    // a river's water (map units).
    private (float Elevation, float Depth, Water Cover, double Drain, double Bank) Sample(double x, double y, double detailA, double detailB)
    {
        (double e, double drain, double bank) = Carve(x, y, Ground(x, y, detailA, detailB, out int k));

        // Water follows the four surrounding grid nodes: under a lake's surface it is lake; at or below sea level next to the
        // ocean it is sea. Shores are therefore smooth contour lines, not cell edges.
        float lake = Math.Max(Math.Max(_lake[k], _lake[k + 1]), Math.Max(_lake[k + _columns], _lake[k + _columns + 1]));
        bool sea = _sea[k] || _sea[k + 1] || _sea[k + _columns] || _sea[k + _columns + 1];
        drain = Math.Max(drain, lake);
        return e < lake ? ((float)e, (float)(lake - e), Water.Lake, drain, bank)
            : sea && e <= Heightmap.SeaLevel ? ((float)e, (float)(Heightmap.SeaLevel - e), Water.Ocean, drain, bank)
            : ((float)e, 0, Water.Land, drain, bank);
    }

    // The ground at (x, y) before rivers carve it, with detail down to minWavelength; `node` as for Coarse.
    private double Ground(double x, double y, double minWavelength, out int node)
    {
        double dx = 0, dy = 0;
        (double a, double b) = Detail(x, y, 0, Octaves(minWavelength), ref dx, ref dy);
        return Ground(x, y, a, b, out node);
    }

    // The mesh's smooth surface, the mountains' drainage relief (see Relief), and fractal detail below them, halving
    // amplitude with wavelength. Detail grows with height, from gentle coasts to rugged highlands, and the mountains'
    // finer octaves are ridged (1 - 2|n|), with more again, for crags: the detail is a + ridged · b (see Detail).
    private double Ground(double x, double y, double a, double b, out int node)
    {
        double coarse = Smooth(_coarse, x, y, out node);
        double ridged = Math.Clamp((coarse - Geography.HillLevel) / 0.3, 0, 1);
        double relief = 0.25 + (3 * Math.Clamp(coarse - Heightmap.SeaLevel, 0, 0.6));
        double drainage = Bicubic(_relief, _reliefColumns, _reliefRows, _reliefStep, x, y, out _);
        return coarse + drainage + (a * relief) + (ridged * b * (relief + MountainRelief));
    }

    // Octaves [from, to) of the detail noise at (x, y): the plain sum a, and b, what ridging adds to it. |n| is softened to
    // √(n² + 0.05²): a crest is rounded below a fraction of its octave's wavelength, so broad ridges don't show as
    // razor-straight lines close up. Each octave is damped by the slope the octaves before it built up (dx, dy: their
    // summed noise gradient, carried in and out), as erosion would: long slopes stay smooth while crests and valleys
    // keep their detail and branch (derivative fBm, WG-020). Every octave adds as much slope as the last, so the sum
    // of their gradients stands for the slope.
    private (double A, double B) Detail(double x, double y, int from, int to, ref double dx, ref double dy)
    {
        double a = 0, b = 0, amplitude = 0.04 / (1 << from), wavelength = 2 * World.Settings.Spacing / (1 << from);
        Span<double> lean = stackalloc double[3]; // how far each gully orientation lies along the slope, 0 to 1
        if (from < GullyTo && to > GullyFrom)
        {
            // Downhill on the drainage relief, as a doubled angle (a gully runs either way along its line).
            (double sx, double sy) = ReliefGradient(x, y);
            double steep = (sx * sx) + (sy * sy), fade = Math.Clamp(Math.Sqrt(steep) / GullySlope, 0, 1), total = 0;
            for (int k = 0; k < 3 && steep > 0; k++)
            {
                double along = Math.Max(0, (((sx * sx) - (sy * sy)) * Gully[4 * k] + (2 * sx * sy * Gully[(4 * k) + 1])) / steep);
                (lean[k], total) = (along * along, total + (along * along));
            }
            for (int k = 0; k < 3 && total > 0; k++)
            {
                lean[k] *= fade / total;
            }
        }
        for (int octave = from; octave < to; octave++)
        {
            (double n, double gx, double gy) = _noise.SampleWithGradient((x / wavelength) + (octave * 31.7), (y / wavelength) - (octave * 17.3));
            double damp = amplitude / (1 + (Erosion * ((dx * dx) + (dy * dy))));
            a += damp * n;
            b += octave < RidgedFrom ? 0 : damp * (1 - (2 * Math.Sqrt((n * n) + 0.0025)) - n);
            for (int k = 0; k < 3 && octave >= GullyFrom && octave < GullyTo; k++)
            {
                if (lean[k] > 0)
                {
                    // Noise stretched 2x down the slope: |n| is V-shaped where n crosses zero, a groove.
                    double cx = Gully[(4 * k) + 2], cy = Gully[(4 * k) + 3], u = ((x * -cy) + (y * cx)) / wavelength, v = ((x * cx) + (y * cy)) / (2 * wavelength);
                    double g = _noise.Sample(u + (octave * 13.1) + (k * 57.7), v - (octave * 7.9));
                    b += amplitude * GullyDepth * lean[k] * ((2 * Math.Sqrt((g * g) + 0.0004)) - 0.7);
                }
            }
            (dx, dy) = (dx + gx, dy + gy);
            amplitude *= 0.5;
            wavelength *= 0.5;
        }
        return (a, b);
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
    // the lowest line of its valley. Where valleys meet the lowest wins, which keeps the ground continuous; no river raises it.
    // Also returns the lowest river surface whose valley reaches the point (-1 if none) and the distance from the
    // nearest channel's water (PositiveInfinity beyond its banks).
    private (double Elevation, double Drain, double Bank) Carve(double x, double y, double ground)
    {
        int bx = Bucket(x), by = Bucket(y);
        double e = ground, drain = -1, bank = double.PositiveInfinity, water = double.MaxValue;
        if (bx < 0 || by < 0 || bx >= _bucketColumns || by >= _bucketRows || _buckets[(by * _bucketColumns) + bx] is not { } valleys)
        {
            return (e, drain, bank);
        }
        foreach (int id in valleys)
        {
            if (Reach(id, x, y) is (double rise, double surface, _))
            {
                double relief = ground - surface, floor = FloorRelief * relief;
                floor *= FloodplainHeight / (FloodplainHeight + Math.Abs(floor));
                e = Math.Min(e, surface + floor + ((relief - floor) * rise));
                drain = drain < 0 ? surface : Math.Min(drain, surface); // water runs to the lowest river that drains here (HYD-010)
            }
        }
        if (_channels.TryGetValue((Cell(y) << 32) + Cell(x), out List<int>? channels))
        {
            foreach (int id in channels)
            {
                if (Reach(id, x, y) is (double rise, double surface, double beyond))
                {
                    e = Math.Min(e, surface + ((ground - surface) * rise));
                    bank = Math.Min(bank, beyond);
                    water = beyond > 0 ? water : Math.Min(water, surface);
                }
            }
        }
        return (e, water < double.MaxValue ? water : drain, bank); // in a river's water, that river drains it
    }

    // For a segment that reaches (x, y): how far up its side the point is (0 on its floor, smoothstep to 1 at its
    // reach), the surface level there, and the distance beyond its floor.
    private (double Rise, double Surface, double Beyond)? Reach(int id, double x, double y)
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
        double beyond = Math.Max(0, Math.Sqrt(distance2) - floor), u = Math.Min(1, beyond / (reach - floor));
        return (u * u * (3 - (2 * u)), _segments[s + 6] + (t * (_segments[s + 7] - _segments[s + 6])), beyond);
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

    private static double ValleyHalfWidth(double strength) => RiverHalfWidth(strength) + 0.3 + (0.15 * strength);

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
