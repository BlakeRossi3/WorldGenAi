using Chronicler.Core.Random;
using Chronicler.Geometry;

namespace Chronicler.Worldgen;

/// <summary>Elevation for <c>(TileSize + 2)²</c> pixel centres (a one-pixel border shared with the neighbouring tiles,
/// for shading) and water cover for the <c>TileSize²</c> pixels inside.</summary>
/// <param name="Elevation">Row-major, border included; same scale as the world's elevation.</param>
/// <param name="Depth">Water depth below the sea or lake surface (elevation units, 0 on land); same layout as
/// <paramref name="Elevation"/>.</param>
/// <param name="Cover">Row-major, interior pixels only.</param>
public sealed record TerrainTile(float[] Elevation, float[] Depth, Water[] Cover);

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
    private readonly float[] _coarse, _lake; // per grid node: elevation; lake surface nearby, or -1
    private readonly bool[] _sea; // per grid node: next to the ocean
    private readonly double[] _segments; // valley segments: ax, ay, bx, by, floor and valley half-widths, level a, b, box x0, y0, x1, y1
    private readonly List<int>[] _buckets; // river segments whose valley reaches each BucketSize square
    private readonly int _bucketColumns, _bucketRows;

    private const int SegmentStride = 12;
    private const double BucketSize = 1; // map units: a few meander bends
    private const double SurfaceDetail = 0.05; // finest detail (map units, ~60 m) a river's surface is kept beneath
    private const double MetresPerUnit = KilometresPerUnit * 1000;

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
                _lake[n] = Math.Max(Math.Max(LakeLevel(h, a), LakeLevel(h, b)), LakeLevel(h, c));
                _sea[n] = h.Cover[a] == Water.Ocean || h.Cover[b] == Water.Ocean || h.Cover[c] == Water.Ocean;
            }
        }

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
            double[] cx = Mean(Mean(p, 0, n), 0, n), cy = Mean(Mean(p, 1, n), 0, n), belt = new double[n], surface = new double[n];
            for (int k = 0; k < n; k++)
            {
                for (int j = Math.Max(0, k - 12); j <= Math.Min(n - 1, k + 12); j++)
                {
                    belt[k] = Math.Max(belt[k], Math.Sqrt(Square(p[j * Rivers.Stride] - cx[k]) + Square(p[(j * Rivers.Stride) + 1] - cy[k])));
                }
            }

            // The water surface may not stand above the ground anywhere across its valley, nor rise downstream, nor sink
            // below the sea.
            for (int k = 0; k < n; k++)
            {
                int a = Math.Max(0, k - 1), b = Math.Min(n - 1, k + 1);
                double dx = cx[b] - cx[a], dy = cy[b] - cy[a], length = Math.Max(Math.Sqrt((dx * dx) + (dy * dy)), 1e-9);
                double reach = (belt[k] + ValleyHalfWidth(p[(k * Rivers.Stride) + 2])) / length;
                double level = Math.Min(p[(k * Rivers.Stride) + 3], k > 0 ? surface[k - 1] : double.MaxValue);
                for (int side = -2; side <= 2; side++)
                {
                    level = Math.Min(level, Ground(cx[k] - (dy * reach * side / 2), cy[k] + (dx * reach * side / 2), SurfaceDetail, out _));
                }
                surface[k] = Math.Max(level, Heightmap.SeaLevel);
            }
            for (int k = 0; k + 1 < n; k++)
            {
                int id = segments.Count / SegmentStride;
                double strength = Math.Max(p[(k * Rivers.Stride) + 2], p[((k + 1) * Rivers.Stride) + 2]);
                double floor = Math.Max(belt[k], belt[k + 1]) + RiverHalfWidth(strength), reach = floor + ValleyHalfWidth(strength);
                double left = Math.Min(cx[k], cx[k + 1]) - reach, right = Math.Max(cx[k], cx[k + 1]) + reach;
                double top = Math.Min(cy[k], cy[k + 1]) - reach, bottom = Math.Max(cy[k], cy[k + 1]) + reach;
                segments.AddRange([cx[k], cy[k], cx[k + 1], cy[k + 1], floor, reach, surface[k], surface[k + 1], left, top, right, bottom]);
                int x0 = Bucket(left), x1 = Bucket(right), y0 = Bucket(top), y1 = Bucket(bottom);
                for (int by = Math.Max(0, y0); by <= Math.Min(_bucketRows - 1, y1); by++)
                {
                    for (int bx = Math.Max(0, x0); bx <= Math.Min(_bucketColumns - 1, x1); bx++)
                    {
                        (_buckets[(by * _bucketColumns) + bx] ??= []).Add(id);
                    }
                }
            }
        }
        _segments = [.. segments];
    }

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
        for (int j = 0; j < N; j++)
        {
            for (int i = 0; i < N; i++)
            {
                double px = (x * size) + ((i - 0.5) * pixel), py = (y * size) + ((j - 0.5) * pixel);
                (float e, float d, Water w) = Sample(px, py, 2 * pixel);
                elevation[(j * N) + i] = e;
                depth[(j * N) + i] = d;
                if (i > 0 && j > 0 && i <= TileSize && j <= TileSize)
                {
                    cover[((j - 1) * TileSize) + i - 1] = w;
                }
            }
        }
        return new TerrainTile(elevation, depth, cover);
    }

    private double TileWidth(int z) => World.Settings.Width / (1 << z);

    private static int Bucket(double position) => (int)Math.Floor(position / BucketSize);


    // The world's shape at (x, y): Catmull-Rom over the 4×4 grid nodes around the point, smooth slopes that pass
    // through every node. `node` is the grid node at or before the point.
    private double Coarse(double x, double y, out int node)
    {
        double fx = (x - _origin) / _step, fy = (y - _origin) / _step;
        int i = Math.Clamp((int)Math.Floor(fx), 1, _columns - 3), j = Math.Clamp((int)Math.Floor(fy), 1, _rows - 3);
        double tx = fx - i, ty = fy - j, coarse = 0;
        for (int row = -1; row <= 2; row++)
        {
            int n = ((j + row) * _columns) + i;
            coarse += CatmullRom(ty, row) * ((CatmullRom(tx, -1) * _coarse[n - 1]) + (CatmullRom(tx, 0) * _coarse[n]) + (CatmullRom(tx, 1) * _coarse[n + 1]) + (CatmullRom(tx, 2) * _coarse[n + 2]));
        }
        node = (j * _columns) + i;
        return coarse;
    }

    // Elevation, water depth and cover at (x, y) with detail down to minWavelength.
    private (float Elevation, float Depth, Water Cover) Sample(double x, double y, double minWavelength)
    {
        double e = Carve(x, y, Ground(x, y, minWavelength, out int k));

        // Water follows the four surrounding grid nodes: under a lake's surface it is lake; at or below sea level next to the
        // ocean it is sea. Shores are therefore smooth contour lines, not cell edges.
        float lake = Math.Max(Math.Max(_lake[k], _lake[k + 1]), Math.Max(_lake[k + _columns], _lake[k + _columns + 1]));
        bool sea = _sea[k] || _sea[k + 1] || _sea[k + _columns] || _sea[k + _columns + 1];
        return e < lake ? ((float)e, (float)(lake - e), Water.Lake)
            : sea && e <= Heightmap.SeaLevel ? ((float)e, (float)(Heightmap.SeaLevel - e), Water.Ocean)
            : ((float)e, 0, Water.Land);
    }

    // The ground at (x, y) before rivers carve it, with detail down to minWavelength; `node` as for Coarse.
    private double Ground(double x, double y, double minWavelength, out int node)
    {
        double coarse = Coarse(x, y, out node);

        // Fractal detail below the mesh spacing, halving amplitude with wavelength. Relief grows with height, from
        // gentle coasts to rugged highlands, and mountain noise is ridged (1 - 2|n|) so it forms crests and valleys.
        // |n| is softened to √(n² + 0.05²): a crest is rounded below a fraction of its octave's wavelength, so broad
        // ridges don't show as razor-straight lines close up.
        double relief = 0.25 + (3 * Math.Clamp(coarse - Heightmap.SeaLevel, 0, 0.6));
        double ridged = Math.Clamp((coarse - Geography.HillLevel) / 0.3, 0, 1);
        double detail = 0, amplitude = 0.04, wavelength = 2 * World.Settings.Spacing;
        for (int octave = 0; wavelength >= minWavelength; octave++)
        {
            double n = _noise.Sample((x / wavelength) + (octave * 31.7), (y / wavelength) - (octave * 17.3));
            detail += amplitude * (n + (ridged * (1 - (2 * Math.Sqrt((n * n) + 0.0025)) - n)));
            amplitude *= 0.5;
            wavelength *= 0.5;
        }
        return coarse + (detail * relief);
    }

    // The ground carved by the rivers near (x, y): each valley is flat at the river's surface across its meander belt and
    // eases up to the ground beyond (smoothstep to the valley's edge), so a river is the lowest line of its valley. Where valleys meet the lowest wins, which keeps the ground continuous; no river raises it.
    private double Carve(double x, double y, double ground)
    {
        int bx = Bucket(x), by = Bucket(y);
        if (bx < 0 || by < 0 || bx >= _bucketColumns || by >= _bucketRows || _buckets[(by * _bucketColumns) + bx] is not { } nearby)
        {
            return ground;
        }
        double e = ground;
        foreach (int id in nearby)
        {
            int s = id * SegmentStride;
            if (x < _segments[s + 8] || y < _segments[s + 9] || x > _segments[s + 10] || y > _segments[s + 11])
            {
                continue;
            }
            double ax = _segments[s], ay = _segments[s + 1], dx = _segments[s + 2] - ax, dy = _segments[s + 3] - ay;
            double length2 = (dx * dx) + (dy * dy);
            double t = length2 > 0 ? Math.Clamp((((x - ax) * dx) + ((y - ay) * dy)) / length2, 0, 1) : 0;
            double ox = x - (ax + (t * dx)), oy = y - (ay + (t * dy));
            double floor = _segments[s + 4], reach = _segments[s + 5], distance2 = (ox * ox) + (oy * oy);
            if (distance2 >= reach * reach)
            {
                continue;
            }
            double u = Math.Clamp((Math.Sqrt(distance2) - floor) / (reach - floor), 0, 1);
            double surface = _segments[s + 6] + (t * (_segments[s + 7] - _segments[s + 6]));
            e = Math.Min(e, surface + ((ground - surface) * u * u * (3 - (2 * u))));
        }
        return e;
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
