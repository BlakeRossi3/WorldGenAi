using Chronicler.Geometry;

namespace Chronicler.Worldgen;

// The ground before any water: the world's shape with detail down to a metre.
public sealed partial class TerrainDetail
{
    private const double CrestWidth = 0.12; // of a gully's wave: any sharper, and the lattice would draw a jagged ridge as a row of beads
    private const double Damping = 0.35; // how strongly slope damps the finer octaves of the noise
    private const int ErosionFrom = 5, ErosionTo = 7; // octaves of gullies, ~800 and ~400 m apart: wider valleys are the drainage relief's job
    private const double GullyDepth = 0.05; // depth of a gully on a steep slope, in spacings
    private const double LowGround = 350 / MetresPerElevation;
    private static readonly (double Spacing, double Height)[] Dunes = [(1.1, 120), (0.17, 13), (0.03, 1.5)]; // map units, metres

    // What sort of country lies around (x, y), changing over kilometres: how far off its place the relief is read there, so that no
    // ridge or valley runs straight along the grid; how much it rolls; how jagged its mountains are before their height counts
    // (see Detail); how deep gullies cut its faces, some of which stay smooth; how ragged its coast is.
    private readonly record struct Country(double East, double South, double Rolling, double Jagged, double Fluted, double Ragged);

    private Country CountryAt(double x, double y) => new(
        0.25 * _noise.Sample((x / 2.7) + 91.3, (y / 2.7) - 14.2),
        0.25 * _noise.Sample((x / 2.7) - 38.6, (y / 2.7) + 72.5),
        Math.Clamp(0.45 + (1.1 * _noise.Sample((x / 90) + 11.7, (y / 90) - 64.2)), 0, 1),
        Jagged(x, y),
        Math.Clamp(0.6 + (2 * _noise.Sample((x / 3.1) + 8.8, (y / 3.1) - 3.7)), 0, 1.3),
        Smooth(_ragged, x, y).H);

    // The mesh's smooth surface with the mountains' drainage relief (see DrainageRelief), before any detail.
    private Relief Base(double x, double y, Country country)
    {
        Relief coarse = Smooth(_coarse, x, y);
        Relief drainage = Bicubic(_relief, _reliefColumns, _reliefRows, _reliefStep, x + country.East, y + country.South, _brook);
        return new Relief(coarse.H + drainage.H, coarse.X + drainage.X, coarse.Y + drainage.Y, Level(coarse), drainage.Brook);
    }

    // The ground at (x, y) before water, with detail down to minWavelength.
    private double Ground(double x, double y, double minWavelength)
    {
        Country country = CountryAt(x, y);
        Relief ground = Base(x, y, country);
        return ground.H + Detail(x, y, ground, country, default, 0, Octaves(minWavelength)).H + Desert(x, y, ground, Smooth(_rain, x, y).H, minWavelength).Rise;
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
    // more so where ice has been at them: in the cold and, which the caller adds, up high.
    private double Jagged(double x, double y) => 0.15 + (1.6 * _noise.Sample((x / 75) - 33.4, (y / 75) + 19.7)) + (0.2 * Cold(y));

    // Octaves [from, to) of detail over the smooth `ground`, added to the coarser octaves' `sum`; amplitude halves with
    // wavelength. Two kinds: noise, stronger with height and in rolling country (regions ~100 km across, on plains and
    // coasts alike), damped where the ground is already steep so long slopes stay clean (derivative fBm, WG-020); and erosion (WG-022),
    // after Clay John's and Rune Skovbo Johansen's erosion noise: stripes that run down the slope of everything
    // coarser, as deep as the slope is steep, each octave's own slope steering the next, so gullies branch, feed each
    // other and leave sharp ridges between them.
    private Relief Detail(double x, double y, Relief ground, Country country, Relief sum, int from, int to)
    {
        double high = Math.Clamp(ground.H - Heightmap.SeaLevel, 0, 0.6) * ground.Level;
        // Low country near sea level is gentle, or its hollows would lie under the sea.
        // Coasts are rough right to the shore, those that ice has broken up the most: skerries and inlets.
        double low = Math.Clamp(Math.Abs(ground.H - Heightmap.SeaLevel) / LowGround, 0.12 + (0.7 * country.Ragged), 1);
        double jagged = high > 0 ? Math.Clamp(country.Jagged + (0.7 * (ground.H - Heightmap.SeaLevel)), 0, 1) : 0;
        double amplitude = low * 0.04 / (1 << from), wavelength = 2 * World.Settings.Spacing / (1 << from);
        (double h, double sx, double sy, _, _) = sum;
        const double Rise = MetresPerElevation / MetresPerUnit; // metres per metre in an elevation unit per map unit
        for (int octave = from; octave < to; octave++)
        {
            double steep2 = Rise * Rise * (Square(ground.X + sx) + Square(ground.Y + sy));
            double rough = 0.25 + (1.2 * high) + (octave is >= 2 and < 8 ? country.Rolling * (1 - high) * (octave < 5 ? 1.8 : 0.8) : 0);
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
                double depth = GullyDepth * country.Fluted * (1 + (0.6 * jagged)) * wavelength / Rise * (1.2 * steep * (steep + 0.1) / (steep + 0.3)) / (1 + (0.5 * steep2));
                double push = -Tau * depth / wavelength * sin / slope;
                (h, sx, sy) = (h + (depth * (cos + (jagged * (edge - cos)))), sx - (push * dy), sy + (push * dx));
            }
            amplitude *= 0.5;
            wavelength *= 0.5;
        }
        return new Relief(h, sx, sy);
    }

    private const double Tau = 6.283185307179586;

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

    // A grid field (the world's shape, its rainfall) at (x, y).
    private Relief Smooth(float[] grid, double x, double y) => Bicubic(grid, _columns, _rows, _step, x, y);

    // Catmull-Rom read of a grid of `step` spacing that starts two nodes before the map's corner, over the 4×4 nodes
    // around the point: smooth slopes that pass through every node. Past the grid's edge (tiles reach beyond the map) the
    // field holds its edge value instead of shooting off. `brook` is a second grid on the same nodes, read for its height alone.
    private static Relief Bicubic(float[] grid, int columns, int rows, double step, double x, double y, float[]? brook = null)
    {
        double fx = (x / step) + 2, fy = (y / step) + 2;
        int i = Math.Clamp((int)Math.Floor(fx), 1, columns - 3), j = Math.Clamp((int)Math.Floor(fy), 1, rows - 3);
        double tx = Math.Clamp(fx - i, 0, 1), ty = Math.Clamp(fy - j, 0, 1), h = 0, dx = 0, dy = 0, above = 0;
        double a = CatmullRom(tx, -1), b = CatmullRom(tx, 0), c = CatmullRom(tx, 1), d = CatmullRom(tx, 2);
        double da = CatmullRomSlope(tx, -1), db = CatmullRomSlope(tx, 0), dc = CatmullRomSlope(tx, 1), dd = CatmullRomSlope(tx, 2);
        for (int row = -1; row <= 2; row++)
        {
            int n = ((j + row) * columns) + i;
            double line = (a * grid[n - 1]) + (b * grid[n]) + (c * grid[n + 1]) + (d * grid[n + 2]), weight = CatmullRom(ty, row);
            h += weight * line;
            dx += weight * ((da * grid[n - 1]) + (db * grid[n]) + (dc * grid[n + 1]) + (dd * grid[n + 2]));
            dy += CatmullRomSlope(ty, row) * line;
            above += brook is null ? 0 : weight * ((a * brook[n - 1]) + (b * brook[n]) + (c * brook[n + 1]) + (d * brook[n + 2]));
        }
        return new Relief(h, dx / step, dy / step, 0, above);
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

    // d/dt of CatmullRom(t, k).
    private static double CatmullRomSlope(double t, int k) => k switch
    {
        -1 => 0.5 * (-1 + (t * (4 - (3 * t)))),
        0 => t * ((4.5 * t) - 5),
        1 => 0.5 * (1 + (t * (8 - (9 * t)))),
        _ => 0.5 * t * ((3 * t) - 2),
    };

    // A height with its slope, in elevation per map unit east and south; of the ground, also how level its country is (see Level)
    // and how high it stands above its brook, metres.
    private readonly record struct Relief(double H, double X, double Y, double Level = 0, double Brook = 0);
}
