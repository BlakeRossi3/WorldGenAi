namespace Chronicler.Core.Random;

/// <summary>
/// Seeded 2D simplex noise (Stefan Gustavson's formulation) with fractal (fBm) layering.
/// Uses only exactly-rounded arithmetic and a gradient table (no trig), so it is identical on every platform (D-012).
/// </summary>
public sealed class SimplexNoise
{
    private const double F2 = 0.3660254037844386, G2 = 0.21132486540518713; // (√3 − 1) / 2 and (3 − √3) / 6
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
    public double Sample(double x, double y) => SampleWithGradient(x, y).N;

    private static ReadOnlySpan<double> GradientX => [1, -1, 1, -1, 1, -1, 0, 0];
    private static ReadOnlySpan<double> GradientY => [1, 1, -1, -1, 0, 0, 1, -1];

    /// <summary>Noise at a point, as <see cref="Sample"/>, and its gradient (per unit of x and y, before clamping).</summary>
    public (double N, double Dx, double Dy) SampleWithGradient(double x, double y)
    {
        double skew = (x + y) * F2;
        int i = (int)Math.Floor(x + skew);
        int j = (int)Math.Floor(y + skew);
        double unskew = (i + j) * G2;
        double x0 = x - (i - unskew), y0 = y - (j - unskew);
        (int i1, int j1) = x0 > y0 ? (1, 0) : (0, 1);
        int ii = i & 255, jj = j & 255;
        (double n0, double dx0, double dy0) = Corner(x0, y0, _perm[ii + _perm[jj]]);
        (double n1, double dx1, double dy1) = Corner(x0 - i1 + G2, y0 - j1 + G2, _perm[ii + i1 + _perm[jj + j1]]);
        (double n2, double dx2, double dy2) = Corner(x0 - 1 + (2 * G2), y0 - 1 + (2 * G2), _perm[ii + 1 + _perm[jj + 1]]);
        return (Math.Clamp(70.0 * (n0 + n1 + n2), -1.0, 1.0), 70.0 * (dx0 + dx1 + dx2), 70.0 * (dy0 + dy1 + dy2));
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

    // A corner's kernel t⁴ (g · d), t = 0.5 − |d|², and its gradient t⁴ g − 8 t³ (g · d) d.
    private static (double N, double Dx, double Dy) Corner(double x, double y, int hash)
    {
        double t = 0.5 - (x * x) - (y * y);
        if (t < 0)
        {
            return (0, 0, 0);
        }
        (double gx, double gy) = (GradientX[hash & 7], GradientY[hash & 7]);
        double dot = (gx * x) + (gy * y), t2 = t * t, t4 = t2 * t2, slope = 8 * t2 * t * dot;
        return (t4 * dot, (t4 * gx) - (slope * x), (t4 * gy) - (slope * y));
    }
}
