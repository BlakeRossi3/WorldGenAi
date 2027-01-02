using System.Collections.Concurrent;
using Chronicler.Geometry;

namespace Chronicler.Worldgen;

// The ground before any water: the world's shape with detail down to a metre.
public sealed partial class TerrainDetail
{
    private const double Damping = 0.35; // how strongly slope damps the finer octaves of the noise
    private const double LowGround = 350 / MetresPerElevation;
    private static readonly (double Spacing, double Height)[] Dunes = [(1.1, 120), (0.17, 13), (0.03, 1.5)]; // map units, metres

    // What sort of country lies around (x, y), changing over kilometres: how much it rolls, and how ragged its coast is.
    private readonly record struct Country(double Rolling, double Ragged);

    private Country CountryAt(double x, double y) => new(
        Math.Clamp(0.45 + (1.1 * _noise.Sample((x / 90) + 11.7, (y / 90) - 64.2)), 0, 1),
        Height(_ragged, x, y));

    // The mesh's smooth surface with the mountains' drainage relief (see DrainageRelief) and the volcanoes, before any detail.
    private Relief Base(double x, double y, bool spurs = false)
    {
        Relief coarse = Smooth(_coarse, x, y);
        Relief drainage = Bicubic(_relief, _reliefColumns, _reliefRows, _reliefStep, x, y, _brook);
        if (spurs)
        {
            double step = _reliefStep / SpurFiner, u = x / (SpurBlock * _reliefStep), v = y / (SpurBlock * _reliefStep);
            double brook = 0, shares = 0;
            for (int row = (int)Math.Floor(v - SpurFade); row <= v + SpurFade; row++)
            {
                for (int column = (int)Math.Floor(u - SpurFade); column <= u + SpurFade; column++)
                {
                    if (Recall(_spurs, SpursKept, (Column: column, Row: row), at => Spurs(at.Column, at.Row)) is (float[] h, float[] above))
                    {
                        double weight = Within(u - column) * Within(v - row), start = (SpurMargin * SpurFiner) - 2;
                        Relief spur = Bicubic(h, SpurSide, SpurSide, step, (((u - column) * SpurBlock * SpurFiner) + start) * step, (((v - row) * SpurBlock * SpurFiner) + start) * step, above);
                        drainage = new Relief(drainage.H + (weight * spur.H), drainage.X + (weight * spur.X), drainage.Y + (weight * spur.Y), 0, drainage.Brook);
                        (brook, shares) = (brook + (weight * spur.Brook), shares + weight);
                    }
                }
            }
            drainage = drainage with { Brook = brook + ((1 - shares) * drainage.Brook) };
        }
        return Volcanic(x, y, new Relief(coarse.H + drainage.H, coarse.X + drainage.X, coarse.Y + drainage.Y, Level(coarse), drainage.Brook));
    }

    // What `make` gives for a key, kept until there are `most` of them.
    private static T Recall<TKey, T>(ConcurrentDictionary<TKey, Lazy<T>> kept, int most, TKey key, Func<TKey, T> make)
        where TKey : notnull
    {
        if (!kept.TryGetValue(key, out Lazy<T>? value))
        {
            if (kept.Count >= most) // counting takes long, so only now
            {
                kept.Clear();
            }
            value = kept.GetOrAdd(key, at => new Lazy<T>(() => make(at)));
        }
        return value.Value;
    }

    /// <summary>The highest ground within ~10 km of (<paramref name="x"/>, <paramref name="y"/>): where it lies, and metres above the sea.</summary>
    public (double X, double Y, double Metres) Summit(double x, double y)
    {
        double height = 0;
        foreach ((double reach, double step) in new[] { (8, 0.4), (2.4, 0.12), (0.12, 0.02) }) // ever closer, from the second look on with the spurs
        {
            (double cx, double cy, height) = (x, y, 0);
            for (double dy = -reach; dy <= reach; dy += step)
            {
                for (double dx = -reach; dx <= reach; dx += step)
                {
                    double h = Base(cx + dx, cy + dy, reach < 8).H;
                    (x, y, height) = h > height ? (cx + dx, cy + dy, h) : (x, y, height);
                }
            }
        }
        return (x, y, (height - Heightmap.SeaLevel) * MetresPerElevation);
    }

    /// <summary>What the ground is like at (<paramref name="x"/>, <paramref name="y"/>); <paramref name="close"/> up, with every
    /// spur and hollow of its hills and its brooks, which takes far longer over a wide country.</summary>
    public Site SiteAt(double x, double y, bool close = false)
    {
        Country country = CountryAt(x, y);
        Relief ground = Base(x, y, close), detail = Detail(x, y, ground, country, default, 0, Octaves(close ? 0.02 : 0.2));
        (float e, float depth, Water cover, double drain, double bank, _) = Sample(x, y, ground.H + detail.H);
        const double Fall = MetresPerElevation / MetresPerUnit, Metre = 1 / MetresPerElevation;
        bool dry = cover == Water.Land && bank > 0 && IceLevel(x, y) < Math.Max(e, ground.H);
        if (close && cover == Water.Land && Beside(x, y, e) is ( >= 0 and double bed, >= 0 and double level, double beyond))
        {
            (e, drain, bank) = ((float)bed, drain < 0 ? level : Math.Min(drain, level), Math.Min(bank, beyond));
        }
        double steeper = dry && _inSea[Node(x, y)] > 0 ? Fall * Math.Max(1, (Sample(x, y, ground.H + detail.H + Metre).Elevation - e) / Metre) : Fall; // on a sea cliff
        double brook = Math.Max(0, drain < 0 ? ground.Brook : Math.Min(ground.Brook, (e - drain) * MetresPerElevation));
        return new Site(dry, (e + depth - Heightmap.SeaLevel) * MetresPerElevation, (ground.X + detail.X) * steeper, (ground.Y + detail.Y) * steeper,
            brook, bank * MetresPerUnit, Height(_rain, x, y), Worn(x, y));
    }

    // Whether spurs and hollows (see Spurs) shape the ground close up.
    private bool Worn(double x, double y)
    {
        int i = Math.Clamp((int)Math.Floor(x / _reliefStep) + 2, 1, _reliefColumns - 3), j = Math.Clamp((int)Math.Floor(y / _reliefStep) + 2, 1, _reliefRows - 3);
        for (int k = 0; k < 16; k++)
        {
            if (_steep[((j - 1 + (k / 4)) * _reliefColumns) + i - 1 + (k % 4)] > 0)
            {
                return true;
            }
        }
        return false;
    }

    // The share a block of spurs has at t of its width: neighbours fade into each other.
    private static double Within(double t) => Ease((Math.Min(t, 1 - t) + SpurFade) / (2 * SpurFade));

    // The ground at (x, y) before water, with detail down to minWavelength.
    private double Ground(double x, double y, double minWavelength)
    {
        Country country = CountryAt(x, y);
        Relief ground = Base(x, y);
        return ground.H + Detail(x, y, ground, country, default, 0, Octaves(minWavelength)).H + Desert(x, y, ground, Height(_rain, x, y), minWavelength).Rise;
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

    // Octaves [from, to) of noise over the smooth `ground`, added to the coarser octaves' `sum`; amplitude halves with
    // wavelength. Stronger in rolling country (regions ~100 km across, on plains and coasts alike) and, among the finest
    // octaves, with height; damped where the ground is already steep, so long slopes stay clean (derivative fBm, WG-020).
    private Relief Detail(double x, double y, Relief ground, Country country, Relief sum, int from, int to)
    {
        double high = Math.Clamp(ground.H - Heightmap.SeaLevel, 0, 0.6) * ground.Level;
        // Low country near sea level is gentle, or its hollows would lie under the sea.
        // Coasts are rough right to the shore, those that ice has broken up the most: skerries and inlets.
        double low = Math.Clamp(Math.Abs(ground.H - Heightmap.SeaLevel) / LowGround, 0.12 + (0.7 * country.Ragged), 1);
        double amplitude = low * 0.04 / (1 << from), wavelength = 2 * World.Settings.Spacing / (1 << from);
        (double h, double sx, double sy, _, _) = sum;
        const double Rise = MetresPerElevation / MetresPerUnit; // metres per metre in an elevation unit per map unit
        // Ribs, ledges and pinnacles: on the steepest faces, and along the crests of high mountains, but for
        // those of rolling country, which are round.
        double crest = 0.8 * Ease((ground.Brook - 250) / 350) * Ease((high - 0.25) / 0.2) * Ease(1.6 - (1.8 * country.Rolling));
        double crags = 14 * Math.Max(crest, Ease(1.6 * ((Rise * Rise * (Square(ground.X) + Square(ground.Y))) - 0.3)));
        for (int octave = from; octave < to; octave++)
        {
            double steep2 = Rise * Rise * (Square(ground.X + sx) + Square(ground.Y + sy));
            double rough = 0.25 + (octave < 7 ? 0 : 1.2 * high) + (octave is >= 2 and < 8 ? country.Rolling * (1 - high) * (octave < 5 ? 1.8 : 0.8) : 0);
            (double n, double gx, double gy) = _noise.SampleWithGradient((x / wavelength) + (octave * 31.7), (y / wavelength) - (octave * 17.3));
            double strength = amplitude * rough / (1 + (Damping * 20 * steep2));
            if (octave >= 6 && crags > 0)
            {
                strength = n > 0 ? strength - (crags * amplitude) : strength + (crags * amplitude); // sharp where the noise crosses 0
            }
            (h, sx, sy) = (h + (strength * n), sx + (strength * gx / wavelength), sy + (strength * gy / wavelength));
            amplitude *= 0.5;
            wavelength *= 0.5;
        }
        return new Relief(h, sx, sy);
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

    // A grid field (the world's shape, its rainfall) at (x, y), and without its slopes.
    private Relief Smooth(float[] grid, double x, double y) => Bicubic(grid, _columns, _rows, _step, x, y);

    private double Height(float[] grid, double x, double y) => Height(grid, _columns, _rows, _step, x, y);

    // Catmull-Rom read of a grid of `step` spacing that starts two nodes before the map's corner, over the 4×4 nodes
    // around the point: smooth slopes that pass through every node. Past the grid's edge (tiles reach beyond the map) the
    // field holds its edge value instead of shooting off. `brook` is a second grid on the same nodes, read for its height
    // alone; with one, both are `rounded` (see Weights).
    private static Relief Bicubic(float[] grid, int columns, int rows, double step, double x, double y, float[]? brook = null)
    {
        (int corner, double tx, double ty) = NodesAround(columns, rows, step, x, y);
        (double a, double b, double c, double d) = Weights(tx, brook is not null);
        (double da, double db, double dc, double dd) = Slopes(tx, brook is not null);
        var down = Weights(ty, brook is not null);
        var steeper = Slopes(ty, brook is not null);
        ReadOnlySpan<double> weights = [down.A, down.B, down.C, down.D], slopes = [steeper.A, steeper.B, steeper.C, steeper.D];
        double h = 0, dx = 0, dy = 0, above = 0;
        for (int row = 0; row < 4; row++, corner += columns)
        {
            ReadOnlySpan<float> at = grid.AsSpan(corner, 4);
            double line = (a * at[0]) + (b * at[1]) + (c * at[2]) + (d * at[3]), weight = weights[row];
            h += weight * line;
            dx += weight * ((da * at[0]) + (db * at[1]) + (dc * at[2]) + (dd * at[3]));
            dy += slopes[row] * line;
            if (brook is not null)
            {
                at = brook.AsSpan(corner, 4);
                above += weight * ((a * at[0]) + (b * at[1]) + (c * at[2]) + (d * at[3]));
            }
        }
        return new Relief(h, dx / step, dy / step, 0, above);
    }

    // The height alone that Bicubic reads, for most ask for no more.
    private static double Height(float[] grid, int columns, int rows, double step, double x, double y, bool rounded = false)
    {
        (int corner, double tx, double ty) = NodesAround(columns, rows, step, x, y);
        (double a, double b, double c, double d) = Weights(tx, rounded);
        var down = Weights(ty, rounded);
        ReadOnlySpan<double> weights = [down.A, down.B, down.C, down.D];
        double h = 0;
        for (int row = 0; row < 4; row++, corner += columns)
        {
            ReadOnlySpan<float> at = grid.AsSpan(corner, 4);
            h += weights[row] * ((a * at[0]) + (b * at[1]) + (c * at[2]) + (d * at[3]));
        }
        return h;
    }

    // The first of the 4×4 nodes around (x, y), and how far past the second of them it lies, east and south.
    private static (int Corner, double East, double South) NodesAround(int columns, int rows, double step, double x, double y)
    {
        double fx = (x / step) + 2, fy = (y / step) + 2;
        int i = Math.Clamp((int)Math.Floor(fx), 1, columns - 3), j = Math.Clamp((int)Math.Floor(fy), 1, rows - 3);
        return (((j - 1) * columns) + i - 1, Math.Clamp(fx - i, 0, 1), Math.Clamp(fy - j, 0, 1));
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

    // Catmull-Rom weight of the node at offset k (−1..2) for a point a fraction t past node 0.
    private static double CatmullRom(double t, int k) => k switch
    {
        -1 => 0.5 * t * (-1 + (t * (2 - t))),
        0 => 1 + (t * t * ((1.5 * t) - 2.5)),
        1 => 0.5 * t * (1 + (t * (4 - (3 * t)))),
        _ => 0.5 * t * t * (t - 1),
    };

    // Weights of four nodes in a row for a point a fraction t past the second, and how they change with t: Catmull-Rom, which
    // passes through the nodes, or a cubic B-spline, which rounds them off and bends without a break, so the grid never shows.
    private static (double A, double B, double C, double D) Weights(double t, bool rounded)
    {
        double u = 1 - t;
        return rounded
            ? (u * u * u / 6, ((((3 * t) - 6) * t * t) + 4) / 6, ((((3 * u) - 6) * u * u) + 4) / 6, t * t * t / 6)
            : (CatmullRom(t, -1), CatmullRom(t, 0), CatmullRom(t, 1), CatmullRom(t, 2));
    }

    private static (double A, double B, double C, double D) Slopes(double t, bool rounded)
    {
        double u = 1 - t;
        return rounded
            ? (-0.5 * u * u, ((1.5 * t) - 2) * t, -((1.5 * u) - 2) * u, 0.5 * t * t)
            : (0.5 * (-1 + (t * (4 - (3 * t)))), t * ((4.5 * t) - 5), 0.5 * (1 + (t * (8 - (9 * t)))), 0.5 * t * ((3 * t) - 2));
    }

    // A height with its slope, in elevation per map unit east and south; of the ground, also how level its country is (see Level)
    // and how high it stands above its brook, metres.
    private readonly record struct Relief(double H, double X, double Y, double Level = 0, double Brook = 0);
}
