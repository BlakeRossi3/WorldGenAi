using Chronicler.Geometry;

namespace Chronicler.Worldgen;

// Tiles, their waters and their daylight.
public sealed partial class TerrainDetail
{
    private const int Lattice = 8; // pixels between the nodes of the smooth-detail lattice
    private const double SunSlope = 0.5 * MetresPerUnit / MetresPerElevation; // fall of a shadow away from its hill, elevation per map unit: the sun 27° up
    private const int ShadowSteps = 16, ShadowScale = 8; // steps towards the sun at each scale; how much longer the next scale's are
    private const double DamHeight = 40 / MetresPerElevation; // how far the ground rises past the edge of a lake's basin
    private const int BrooksFrom = 8; // zoom, ~30 m to a pixel
    private const double DeltaHeight = 1.1; // metres above the sea

    /// <summary>Number of tile rows at zoom <paramref name="z"/> (the map is wider than tall).</summary>
    public int Rows(int z) => (int)Math.Ceiling(World.Settings.Height / TileWidth(z));

    /// <summary>How wide a pixel of a tile at zoom <paramref name="z"/> is, metres.</summary>
    public double PixelMetres(int z) => TileWidth(z) / TileSize * MetresPerUnit;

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
        float[] rain = new float[TileSize * TileSize], hand = new float[TileSize * TileSize], bank = new float[TileSize * TileSize], sand = new float[TileSize * TileSize], silt = new float[TileSize * TileSize], ice = new float[TileSize * TileSize];

        // Octaves wider than 64 pixels vary slowly, as do the country's traits: they are worked out on a lattice every Lattice
        // pixels and read back bicubically, so only the finest few octaves are summed per pixel. Lattice nodes sit at whole
        // multiples of Lattice in the zoom's global pixel index, so neighbouring tiles read identical nodes.
        // The grid reaches ShadowSteps pixels further north and west, towards the sun, for the hills that shade this tile.
        // Close up the hills themselves vary as slowly, and come off the lattice too.
        double spur = _reliefStep / SpurFiner;
        bool spurs = Spurred(pixel), near = Lattice * pixel < 0.4 * spur;
        int octaves = Octaves(2 * pixel), smooth = Octaves(64 * pixel);
        const int Nodes = ((End + ShadowSteps) / Lattice) + 4, Wide = End + ShadowSteps, Values = 12;
        int first = (((x * TileSize) - ShadowSteps) / Lattice) - 1, firstRow = (((y * TileSize) - ShadowSteps) / Lattice) - 1;
        Func<int, int, double>? salt = null; // only tiles with low country need it
        bool iced = Lattice * pixel > _reliefStep; // whether there may be glaciers about
        bool brooks = pixel < 0.5 * BrookReach;
        double[] surface = new double[Wide * Wide], low = new double[Nodes * Nodes * Values], line = new double[Nodes * Values];
        for (int n = 0; n < Nodes * Nodes; n++)
        {
            double nx = (((first + (n % Nodes)) * Lattice) + 0.5) * pixel, ny = (((firstRow + (n / Nodes)) * Lattice) + 0.5) * pixel;
            Country country = CountryAt(nx, ny);
            Relief ground = Base(nx, ny, spurs), sum = Detail(nx, ny, ground, country, default, 0, smooth);
            new ReadOnlySpan<double>([sum.H, sum.X, sum.Y, Smooth(_rain, nx, ny).H, country.Rolling, country.Ragged,
                ground.H, ground.X, ground.Y, ground.Level, ground.Brook, IceLevel(nx, ny)])
                .CopyTo(low.AsSpan(n * Values));
            iced |= low[(n * Values) + 11] > ground.H - (150 / MetresPerElevation);
        }
        Span<double> v = stackalloc double[Values];
        for (int j = -ShadowSteps; j < End; j++)
        {
            (int row, double ty) = Cut((y * TileSize) + j, Lattice);
            Blend(low, (row - firstRow - 1) * Nodes * Values, Nodes * Values, ty, line);
            for (int i = -ShadowSteps; i < End; i++)
            {
                (int column, double tx) = Cut((x * TileSize) + i, Lattice);
                Blend(line, (column - first - 1) * Values, Values, tx, v);
                (var detail, double r, var country) = (new Relief(v[0], v[1], v[2]), v[3], new Country(v[4], v[5]));
                double px = (x * size) + ((i + 0.5) * pixel), py = (y * size) + ((j + 0.5) * pixel);
                Relief ground = near ? new Relief(v[6], v[7], v[8], v[9], v[10]) : Base(px, py, spurs);
                (double desert, double sandy) = Desert(px, py, ground, r, 2 * pixel);
                (float e, float d, Water w, double drain, double edge, float born) = Sample(px, py, ground.H + Detail(px, py, ground, country, detail, smooth, octaves).H + desert);
                (w, drain) = IsPool(px, py, w, drain, pixel) ? (Water.Lake, Heightmap.SeaLevel) : (w, drain);
                double level = iced ? near ? v[11] : IceLevel(px, py) : -1, above = level - Math.Max(e + d, ground.H);
                if (above > 0)
                {
                    (e, d, w, drain, edge) = ((float)level, 0, Water.Land, -1, double.PositiveInfinity);
                }
                (double bed, double brook, double beyond) = brooks && w == Water.Land && above <= 0 ? Beside(px, py, e) : (e, -1, 0);
                e = (float)bed;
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
                    (cover[p], rain[p], ice[p], silt[p]) = (w, (float)Math.Max(0, r), (float)(above * MetresPerElevation), born);
                    // Brooks keep the ground beside them wet, the less of it the drier the country; not
                    // the sand they run out over at the shore. So does the sea the low plains behind the shore.
                    double metres = (e - Heightmap.SeaLevel) * MetresPerElevation, wet = double.PositiveInfinity;
                    if (w == Water.Land && above <= 0)
                    {
                        wet = ground.Brook < 255 ? 1 + Math.Max(0, ground.Brook) + Math.Max(0, 12 - metres) : wet;
                        wet = metres < 30 ? Math.Min(wet, 2.4 + (3 * Math.Max(0, metres - 7)) + (50 * Math.Max(0, (salt ??= Salt(x, y, pixel))(i, j) - 0.2))) : wet;
                        wet += Math.Max(0, (500 - r) / 20);
                        wet = brook < 0 ? wet : Math.Min(wet, ((e - brook) * MetresPerElevation) + (beyond * MetresPerUnit / 6));
                        edge = brook < 0 ? edge : Math.Min(edge, 2 * beyond); // its shingle is narrower than a river's
                    }
                    hand[p] = (float)Math.Min(wet, drain < 0 ? double.PositiveInfinity : Math.Max(0, e - drain) * MetresPerElevation);
                    bank[p] = (float)(edge * MetresPerUnit);
                    sand[p] = above > 0 ? (float)Rubble(px, py, pixel) : (float)sandy * Math.Clamp((hand[p] - 5) / 15, 0, 1);
                }
            }
        }
        (float[] shadow, float[] sky) = Daylight(surface, Wide, x, y, pixel);
        float[][] courses = z < BrooksFrom ? [] : [.. BrooksWithin(x * size, y * size, size, 2 * pixel, 0.1 * pixel).Select(run => run.SelectMany(at => new[]
        {
            (float)((at.X / size) - x), (float)((at.Y / size) - y), (float)(2 * at.Half * MetresPerUnit),
            (float)((at.Level - Heightmap.SeaLevel) * MetresPerElevation), (float)at.Along
        }).ToArray())];
        return new TerrainTile(elevation, depth, cover, rain, hand, bank, shadow, sky, sand, ice, silt, courses);
    }

    // Whether nodes so far apart show the spurs of the hills.
    private bool Spurred(double apart) => apart < 1.2 * _reliefStep / SpurFiner;

    // The share of open sea in the country some 400 m around a pixel of tile (x, y), from a grid 250 m wide (four pixels on wide
    // views). A river's mouth counts for little.
    private Func<int, int, double> Salt(int x, int y, double pixel)
    {
        int spacing = Math.Max(4, (int)Math.Round(250 / (pixel * MetresPerUnit))), side = (TileSize / spacing) + 5, octaves = Octaves(2 * spacing * pixel);
        (int first, int firstRow) = (Cut(x * TileSize, spacing).Node - 1, Cut(y * TileSize, spacing).Node - 1);
        bool[] sea = new bool[side * side];
        for (int n = 0; n < sea.Length; n++)
        {
            double px = (((first + (n % side)) * spacing) + 0.5) * pixel, py = (((firstRow + (n / side)) * spacing) + 0.5) * pixel;
            Country country = CountryAt(px, py);
            Relief ground = Base(px, py);
            (_, _, Water cover, double drain, _, _) = Sample(px, py, ground.H + Detail(px, py, ground, country, default, 0, octaves).H);
            sea[n] = cover == Water.Ocean && !IsPool(px, py, cover, drain, pixel);
        }
        double Near(int column, int row)
        {
            double share = 0;
            for (int k = 0; k < 9; k++)
            {
                share += sea[((row - 1 + (k / 3)) * side) + column - 1 + (k % 3)] ? (k % 2 == 1 ? 2 : k == 4 ? 4 : 1) / 16.0 : 0;
            }
            return share;
        }
        return (i, j) =>
        {
            (int column, double tx) = Cut((x * TileSize) + i, spacing);
            (int row, double ty) = Cut((y * TileSize) + j, spacing);
            (column, row) = (column - first, row - firstRow);
            return ((1 - ty) * (((1 - tx) * Near(column, row)) + (tx * Near(column + 1, row))))
                + (ty * (((1 - tx) * Near(column, row + 1)) + (tx * Near(column + 1, row + 1))));
        };
    }

    // Rows of `values` a `stride` apart, from `at` on, read between the second and the third (Catmull-Rom).
    private static void Blend(double[] rows, int at, int stride, double t, Span<double> values)
    {
        double a = CatmullRom(t, -1), b = CatmullRom(t, 0), c = CatmullRom(t, 1), d = CatmullRom(t, 2);
        for (int k = 0; k < values.Length; k++)
        {
            int n = at + k;
            values[k] = (a * rows[n]) + (b * rows[n + stride]) + (c * rows[n + (2 * stride)]) + (d * rows[n + (3 * stride)]);
        }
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
        double steeper = Math.Clamp(Math.Sqrt(pixel * MetresPerUnit / 50), 1, 6), fall = SunSlope * Math.Sqrt(2) * pixel / steeper;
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
            bool spurs = Spurred(spacing * pixel);
            double[] hills = new double[columns * columns], lines = new double[receivers * receivers], open = new double[lines.Length];
            for (int n = 0; n < hills.Length; n++)
            {
                double px = (((first - ShadowSteps + (n % columns)) * spacing) + 0.5) * pixel;
                double py = (((firstRow - ShadowSteps + (n / columns)) * spacing) + 0.5) * pixel;
                Country country = CountryAt(px, py);
                Relief ground = Base(px, py, spurs);
                (float e, float d, _, _, _, _) = Sample(px, py, ground.H + Detail(px, py, ground, country, default, 0, octaves).H);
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

    // Elevation, depth and cover at (x, y) given the ground there before any water, with the surface of the
    // drainage there (a lake nearby, else the lowest river whose valley reaches the point; -1 if none) and the distance from
    // a river's water (map units), and where a delta has filled the sea, how far it had to grow for that.
    private (float Elevation, float Depth, Water Cover, double Drain, double Bank, float Silt) Sample(double x, double y, double ground)
    {
        // Under a lake's surface near its cells is lake; at or below sea level near the ocean is sea. Shores are therefore
        // smooth contour lines, not cell edges.
        double lake = _lake[Node(x, y)];
        double inLake = lake < 0 ? 0 : Basin(_inLake, x, y), inSea = Basin(_inSea, x, y);
        ground = lake < 0 ? ground : Contain(ground, lake, inLake);
        ground = Contain(ground, Heightmap.SeaLevel, inSea);
        (double silt, bool marsh, float born) = Fan(x, y, inSea > 0.5);
        ground = lake < 0 && silt == double.MinValue ? Cliff(x, y, ground, inSea) : ground;
        born = inSea > 0.5 && ground <= Heightmap.SeaLevel && silt > ground ? born : 0;
        (marsh, ground) = (marsh && silt > ground, Math.Max(ground, silt));
        (double e, double drain, double bank) = Carve(x, y, ground, inLake > 0.5 || inSea > 0.5, lake, inLake);
        // The tide keeps a delta's marsh wet; no river drains the open sea, though its valley runs on into it.
        drain = marsh ? Math.Max(drain, Math.Max(Heightmap.SeaLevel, e - (2.4 / MetresPerElevation))) : !marsh && inSea > 0.5 && ground <= Heightmap.SeaLevel ? -1 : drain;
        drain = inLake > 0.5 || e >= lake ? Math.Max(drain, lake) : drain; // land below a lake, past its dam, does not drain to it
        return e < lake && inLake > 0.5 ? ((float)e, (float)(lake - e), Water.Lake, drain, bank, 0)
            : inSea > 0.5 && (e < Heightmap.SeaLevel || ground <= Heightmap.SeaLevel) ? ((float)e, (float)(Heightmap.SeaLevel - e), Water.Ocean, drain, bank, born)
            : ((float)e, 0, Water.Land, drain, bank, born);
    }

    // Sea cliffs (WG-043): on bold stretches of coast the sea has cut the land back to a wall. Within a metre or few above the sea
    // the ground climbs to the cliff's height, which fades out over the hills behind, and drops off below the sea likewise. Bays
    // in between keep their beaches, and rocks off the shore stand as stacks.
    private double Cliff(double x, double y, double ground, double inSea)
    {
        double metres = (ground - Heightmap.SeaLevel) * MetresPerElevation;
        if (inSea is < 0.05 or > 0.99 || metres is < -60 or > 700)
        {
            return ground;
        }
        Relief land = Smooth(_coarse, x, y);
        double slope = Math.Sqrt((land.X * land.X) + (land.Y * land.Y)) * MetresPerElevation / MetresPerUnit;
        double bold = (0.9 * _noise.Sample((x / 14) + 63.1, (y / 14) - 20.7)) + (0.7 * _noise.Sample((x / 2.6) - 18.3, (y / 2.6) + 54.9)) + Math.Min(0.5, 4 * slope);
        double height = 150 * Ease(bold - 0.15) * Ease((inSea - 0.05) / 0.3) * (1 + (0.4 * _noise.Fractal((x / 0.35) + 9.7, (y / 0.35) + 31.3, 3)));
        double foot = Math.Max(0.5, height * Math.Max(slope, 0.03) / 2.5);
        if (height < 1)
        {
            return ground;
        }
        double bite = 90 * Math.Max(slope, 0.03) * _noise.Fractal((x / 0.3) - 41.2, (y / 0.3) + 66.7, 4) * Ease(height / 40) * Ease((60 - Math.Abs(metres)) / 40); // small coves, and buttresses between
        metres += bite;
        double rise = metres > 0 ? height * Ease(metres / foot) * (1 - Ease((metres - foot) / (2.5 * height))) : -Math.Min(25, height / 3) * Ease(-metres / foot) * (1 - Ease((-metres - foot) / 60));
        if (metres is < 0 and > -50 && _noise.Sample((x / 1.7) + 8.8, (y / 1.7) - 91.6) is > 0.1 and double off) // rocks off some headlands
        {
            double peak = Math.Max(0, _noise.Sample((x / 0.32) - 77.3, (y / 0.32) + 14.9) - 0.68) / 0.3;
            rise += (40 + height) * peak * (1 + (0.35 * _noise.Fractal((x / 0.08) + 3.1, (y / 0.08) - 6.2, 3))) * Ease((off - 0.1) / 0.1) * Ease((metres + 50) / 20) * Ease(-metres / 5);
        }
        return ground + ((bite + rise) / MetresPerElevation);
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

    // The land and shoals of a river's delta at (x, y), or nothing: low ground along each arm, wide enough near the apex to
    // meet its neighbours', in separate lobes towards the tips, falling off under the sea beyond. Behind its beaches it is
    // marsh, with lagoons where the sea still is.
    private (double Height, bool Marsh, float Born) Fan(double x, double y, bool inSea)
    {
        foreach (Delta delta in World.Deltas)
        {
            if (Square(x - delta.Apex.X) + Square(y - delta.Apex.Y) > Square(1.7 * delta.Radius))
            {
                continue;
            }
            (double within, double born) = (double.MinValue, 1); // 1 on an arm, 0 at the edge of its land; the share of its reach the delta had when it came here, first along the arms
            foreach ((Vec2 from, Vec2 to) in delta.Arms)
            {
                double dx = to.X - from.X, dy = to.Y - from.Y;
                double t = Math.Clamp((((x - from.X) * dx) + ((y - from.Y) * dy)) / (Square(dx) + Square(dy)), 0, 1);
                var on = new Vec2(from.X + (t * dx), from.Y + (t * dy));
                double along = Math.Sqrt(on.DistanceSquaredTo(delta.Apex)) / delta.Radius;
                double width = delta.Radius * Math.Min(0.05 + (0.3 * along), 0.33 - (0.2 * along));
                double here = 1 - (Math.Sqrt(on.DistanceSquaredTo(new Vec2(x, y))) / width);
                (within, born) = (Math.Max(within, here), Math.Min(born, (along + (0.3 * Square(1 - here))) / 1.2));
            }
            if (within > -2)
            {
                double ragged = _noise.Fractal((x / 6) + 13.9, (y / 6) - 44.3, 4);
                (within, born) = (within + (0.5 * ragged), Math.Clamp(born - (0.12 * ragged), 0.01, 1));
                double hollow = inSea ? 12 * Math.Max(0, _noise.Fractal((x / 4) - 27.5, (y / 4) + 8.1, 4) - 0.2) : 0, past = -within;
                double metres = within > 0 ? (DeltaHeight * Math.Min(1, 6 * within)) - (hollow * Math.Clamp(6 * (within - 0.1), 0, 1))
                    : -past * (12 + (40 * past) + (100 * past * past * past)); // shoals, ever steeper
                return (Heightmap.SeaLevel + (metres / MetresPerElevation), within > 0.12, (float)born);
            }
        }
        return (double.MinValue, false, 0);
    }
}
