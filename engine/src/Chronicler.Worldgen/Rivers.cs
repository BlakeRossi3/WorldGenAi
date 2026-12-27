using Chronicler.Core.Random;
using Chronicler.Geometry;

namespace Chronicler.Worldgen;

/// <summary>
/// A river's course as a polyline of <see cref="Rivers.Stride"/> values per point: x, y, strength
/// (√(flux / <see cref="Hydrology.RiverFlux"/>): 1 where a river begins, less over its first few kilometres, growing downstream) and the water surface height,
/// which never rises downstream. Positions are rounded to 0.001 and strength to 0.01, so the exported course is exactly
/// the carved one.
/// </summary>
/// <param name="Points">Flat point values, source first.</param>
public sealed record River(double[] Points);

/// <summary>Traces river courses from the drainage network. The single source for drawing and carving rivers.</summary>
public static class Rivers
{
    /// <summary>Values per point in <see cref="River.Points"/>.</summary>
    public const int Stride = 4;

    /// <summary>Width in metres of a river of this strength: 15 at strength 1, 2.5 at a source, and big rivers far wider than small ones.</summary>
    public static double Width(double strength) => Math.Min(400, 15 * strength * Math.Sqrt(strength));

    // Bends: about twelve river widths from one to the next of the same side, never under MinWavelength map units
    // (875 m: finer bends would cost more points than they show), swinging up to Swing wavelengths to either side.
    // Seven points a wavelength keep the export small; the renderer curves through them.
    private const double Head = 4; // map units over which a source grows from a brook to a river
    private const double Wavelength = 12, MinWavelength = 0.7, Swing = 0.22, PointsPerWavelength = 7;

    /// <summary>
    /// One course per source (a river region no other drains into, which may be where a lake spills over), the greatest river first: where two meet, the one with
    /// more water runs on and the other ends there. It follows <see cref="Hydrology.Downstream"/> to the middle of the sea
    /// or lake region it runs into (its water stands level from halfway there, so it meets the shore wherever the detail
    /// draws it), or onto the river it joins. Courses are smooth curves through the cells that meander, with bends of
    /// irregular size from <paramref name="rng"/>.
    /// </summary>
    public static List<River> Trace(DualMesh mesh, Hydrology water, Pcg32 rng)
    {
        ArgumentNullException.ThrowIfNull(mesh);
        ArgumentNullException.ThrowIfNull(water);
        int count = mesh.SolidRegionCount;
        var noise = new SimplexNoise(rng);
        bool IsRiver(int r) => water.Cover[r] == Water.Land && water.Flux[r] >= Hydrology.RiverFlux && water.Downstream[r] >= 0;
        double Strength(int r) => Math.Sqrt(water.Flux[r] / Hydrology.RiverFlux);
        int[] main = new int[count]; // the river region upstream of each that brings it the most water, or -1
        Array.Fill(main, -1);
        for (int r = 0; r < count; r++)
        {
            if (IsRiver(r) && water.Downstream[r] is int d && (main[d] < 0 || water.Flux[r] > water.Flux[main[d]]))
            {
                main[d] = r;
            }
        }
        int[] lake = new int[count]; // the lake region that spills into each, or -1
        Array.Fill(lake, -1);
        foreach (int r in Enumerable.Range(0, count).Where(r => water.Cover[r] == Water.Lake && water.Downstream[r] >= 0))
        {
            lake[water.Downstream[r]] = r;
        }
        // How much water a source's river has where it ends, in a larger one or the sea.
        float Greatest(int r)
        {
            while (water.Cover[water.Downstream[r]] == Water.Land && main[water.Downstream[r]] == r)
            {
                r = water.Downstream[r];
            }
            return water.Flux[r];
        }

        // Where each traced region's course passes, so a tributary ends on the meandering river it joins.
        var passes = new Vec2?[count];
        var rivers = new List<River>();
        var path = new List<double>();
        var regions = new List<int>();
        foreach (int source in Enumerable.Range(0, count).Where(r => IsRiver(r) && main[r] < 0).OrderByDescending(Greatest))
        {
            path.Clear();
            regions.Clear();
            int spring = lake[source];
            if (spring >= 0)
            {
                Vec2 p = mesh.RegionPosition(source), q = mesh.RegionPosition(spring);
                path.AddRange([q.X, q.Y, Strength(source), water.Level[spring], (p.X + q.X) / 2, (p.Y + q.Y) / 2, Strength(source), water.Level[spring]]);
                regions.AddRange([-1, -1]);
            }
            for (int r = source; ; r = water.Downstream[r])
            {
                Vec2 p = passes[r] ?? mesh.RegionPosition(r);
                path.AddRange([p.X, p.Y, Strength(r), water.Level[r]]);
                regions.Add(r);
                if (passes[r] is not null || !IsRiver(r))
                {
                    regions[^1] = -1; // joined: the course there is already drawn
                    break;
                }
                int d = water.Downstream[r];
                if (water.Cover[d] != Water.Land)
                {
                    Vec2 q = mesh.RegionPosition(d);
                    path.AddRange([(p.X + q.X) / 2, (p.Y + q.Y) / 2, Strength(r), water.Level[d], q.X, q.Y, Strength(r), water.Level[d]]);
                    regions.AddRange([-1, -1]);
                    break;
                }
            }
            if (path.Count >= 2 * Stride)
            {
                rivers.Add(new River(Meander(path, regions, noise, rivers.Count, passes, spring < 0)));
            }
        }
        return rivers;
    }

    // Walks the Catmull-Rom curve through the path and swings it to either side along its normal, a smooth periodic
    // wave whose phase advances one per wavelength; size and spacing of the bends wander with the noise, and the
    // bends fade in from the source and out towards the end, which stays on the shore or the river joined. Strength
    // and level are linear along each step, so the level never rises; one that starts as a `brook` grows from it. Records where each region's point lands.
    internal static double[] Meander(List<double> path, List<int> regions, SimplexNoise noise, int river, Vec2?[] passes, bool brook)
    {
        int n = path.Count / Stride;
        double At(int i, int k) => path[(Math.Clamp(i, 0, n - 1) * Stride) + k];
        double WavelengthAt(double strength) => Math.Max(MinWavelength, Wavelength * Width(strength) / 1250);

        // The curve's samples (position, tangent, strength, level, distance along it), a dozen per wavelength.
        var samples = new List<(double X, double Y, double Tx, double Ty, double Strength, double Level, double S)>();
        double s = 0;
        for (int i = 0; i < n - 1; i++)
        {
            double chord = Math.Sqrt(Square(At(i + 1, 0) - At(i, 0)) + Square(At(i + 1, 1) - At(i, 1)));
            int steps = Math.Max(1, (int)Math.Ceiling(chord * PointsPerWavelength / WavelengthAt(At(i, 2))));
            for (int step = 0; step < steps || (i == n - 2 && step == steps); step++)
            {
                double t = (double)step / steps;
                (double x, double dx) = CatmullRom(At(i - 1, 0), At(i, 0), At(i + 1, 0), At(i + 2, 0), t);
                (double y, double dy) = CatmullRom(At(i - 1, 1), At(i, 1), At(i + 1, 1), At(i + 2, 1), t);
                double speed = Math.Max(Math.Sqrt((dx * dx) + (dy * dy)), 1e-9);
                if (samples.Count > 0)
                {
                    s += Math.Sqrt(Square(x - samples[^1].X) + Square(y - samples[^1].Y));
                }
                samples.Add((x, y, dx / speed, dy / speed, At(i, 2) + ((At(i + 1, 2) - At(i, 2)) * t), At(i, 3) + ((At(i + 1, 3) - At(i, 3)) * t), s));
            }
        }

        double[] output = new double[samples.Count * Stride];
        double phase = 0, length = s;
        int node = 0;
        for (int k = 0; k < samples.Count; k++)
        {
            var (x, y, tx, ty, strength, level, at) = samples[k];
            double wavelength = WavelengthAt(strength);
            if (k > 0)
            {
                phase += (at - samples[k - 1].S) / wavelength * Math.Clamp(1 + (0.9 * noise.Sample((phase / 2) + 100, river * 17.1)), 0.5, 1.6);
            }
            // Bends come in runs: tight loops, lazy swings and nearly straight reaches. A third harmonic rounds the loops
            // and leans them downstream, and the whole belt wanders over several bends.
            double size = Math.Clamp(0.7 + (1.6 * noise.Sample(phase / 3, river * 17.1)), 0.1, 1.4);
            double lean = 0.25 * noise.Sample((phase / 4) + 50, river * 17.1);
            double fade = SmoothStep(at / wavelength) * SmoothStep((length - at) / wavelength);
            double bend = Wave(phase) + (0.05 * Wave(3 * phase)) + (lean * Wave((3 * phase) + 0.25));
            double wander = 1.2 * noise.Sample(phase / 5, (river * 17.1) + 300);
            double offset = Swing * wavelength * fade * ((size * bend) + wander);
            // Drawn on along the course at every bend, back between them: round loops on steep limbs, not a zigzag.
            double drawn = -0.05 * wavelength * fade * size * Wave(2 * phase);
            double px = Math.Round(x - (ty * offset) + (tx * drawn), 3, MidpointRounding.ToEven), py = Math.Round(y + (tx * offset) + (ty * drawn), 3, MidpointRounding.ToEven);
            (output[k * Stride], output[(k * Stride) + 1], output[(k * Stride) + 2], output[(k * Stride) + 3]) = (px, py, Math.Round(strength * (brook ? 0.3 + (0.7 * SmoothStep(at / Head)) : 1), 2, MidpointRounding.ToEven), level);
            if (node < n && x == At(node, 0) && y == At(node, 1))
            {
                if (regions[node] >= 0)
                {
                    passes[regions[node]] = new Vec2(px, py);
                }
                node++;
            }
        }
        return output;
    }

    // Value and derivative of the Catmull-Rom segment from p1 to p2 at t.
    private static (double Value, double Slope) CatmullRom(double p0, double p1, double p2, double p3, double t)
    {
        double a = (2 * p0) - (5 * p1) + (4 * p2) - p3, b = (3 * p1) - p0 - (3 * p2) + p3;
        return (0.5 * ((2 * p1) + ((p2 - p0) * t) + (a * t * t) + (b * t * t * t)), 0.5 * ((p2 - p0) + (2 * a * t) + (3 * b * t * t)));
    }

    // A sine-like wave of period 1 from parabolic halves (exact, unlike Sin): 0 at whole and half periods, ±1 between.
    private static double Wave(double phase)
    {
        double x = 2 * (phase - Math.Floor(phase)), half = x < 1 ? x : x - 1;
        return (x < 1 ? 4 : -4) * half * (1 - half);
    }

    private static double SmoothStep(double x)
    {
        x = Math.Clamp(x, 0, 1);
        return x * x * (3 - (2 * x));
    }

    private static double Square(double v) => v * v;
}
