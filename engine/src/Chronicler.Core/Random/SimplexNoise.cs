namespace Chronicler.Core.Random;

/// <summary>
/// Seeded 2D simplex noise (Stefan Gustavson's formulation) with fractal (fBm) layering.
/// Uses only exactly-rounded arithmetic and a gradient table (no trig), so it is identical on every platform (D-012).
/// </summary>
public sealed class SimplexNoise
{
    private static readonly double F2 = 0.5 * (Math.Sqrt(3.0) - 1.0);
    private static readonly double G2 = (3.0 - Math.Sqrt(3.0)) / 6.0;
    private static readonly (double X, double Y)[] Gradients = [(1, 1), (-1, 1), (1, -1), (-1, -1), (1, 0), (-1, 0), (0, 1), (0, -1)];
    private readonly byte[] _perm = new byte[512];

    /// <summary>Creates noise whose permutation table is shuffled by <paramref name="rng"/>.</summary>
    public SimplexNoise(Pcg32 rng)
    {
        ArgumentNullException.ThrowIfNull(rng);
        byte[] p = [.. Enumerable.Range(0, 256).Select(i => (byte)i)];
        rng.Shuffle(p.AsSpan());
        for (int i = 0; i < 512; i++)
        {
            _perm[i] = p[i & 255];
        }
    }

    /// <summary>Noise at a point, in [-1, 1]; features are about one unit across.</summary>
    public double Sample(double x, double y)
    {
        double skew = (x + y) * F2;
        int i = (int)Math.Floor(x + skew);
        int j = (int)Math.Floor(y + skew);
        double unskew = (i + j) * G2;
        double x0 = x - (i - unskew), y0 = y - (j - unskew);
        (int i1, int j1) = x0 > y0 ? (1, 0) : (0, 1);
        int ii = i & 255, jj = j & 255;
        double n = Corner(x0, y0, _perm[ii + _perm[jj]])
            + Corner(x0 - i1 + G2, y0 - j1 + G2, _perm[ii + i1 + _perm[jj + j1]])
            + Corner(x0 - 1 + (2 * G2), y0 - 1 + (2 * G2), _perm[ii + 1 + _perm[jj + 1]]);
        return Math.Clamp(70.0 * n, -1.0, 1.0);
    }

    /// <summary>Sum of <paramref name="octaves"/> layers, each at double frequency and half amplitude; in [-1, 1].</summary>
    public double Fractal(double x, double y, int octaves)
    {
        double sum = 0, amplitude = 1, total = 0, frequency = 1;
        for (int o = 0; o < octaves; o++)
        {
            sum += amplitude * Sample(x * frequency, y * frequency);
            total += amplitude;
            amplitude *= 0.5;
            frequency *= 2;
        }
        return sum / total;
    }

    private static double Corner(double x, double y, int hash)
    {
        double t = 0.5 - (x * x) - (y * y);
        if (t < 0)
        {
            return 0;
        }
        (double gx, double gy) = Gradients[hash & 7];
        t *= t;
        return t * t * ((gx * x) + (gy * y));
    }
}
