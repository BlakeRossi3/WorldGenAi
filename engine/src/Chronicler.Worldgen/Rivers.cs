using Chronicler.Geometry;

namespace Chronicler.Worldgen;

/// <summary>
/// A river's course as a smooth polyline of <see cref="Rivers.Stride"/> values per point: x, y, strength
/// (√(flux / <see cref="Hydrology.RiverFlux"/>): 1 at a source, growing downstream) and the water surface height,
/// which never rises downstream. Positions are rounded to 0.01 so the exported course is exactly the carved one.
/// </summary>
/// <param name="Points">Flat point values, source first.</param>
public sealed record River(double[] Points);

/// <summary>Traces river courses from the drainage network. The single source for drawing and carving rivers.</summary>
public static class Rivers
{
    /// <summary>Values per point in <see cref="River.Points"/>.</summary>
    public const int Stride = 4;

    // Catmull-Rom points per cell-to-cell step.
    private const int Steps = 8;

    /// <summary>
    /// One course per source (a river region nothing drains into), following <see cref="Hydrology.Downstream"/> to
    /// the shore of the sea or a lake (halfway to the water region), or to the river it joins.
    /// </summary>
    public static IReadOnlyList<River> Trace(DualMesh mesh, Hydrology water)
    {
        ArgumentNullException.ThrowIfNull(mesh);
        ArgumentNullException.ThrowIfNull(water);
        int count = mesh.SolidRegionCount;
        bool IsRiver(int r) => water.Cover[r] == Water.Land && water.Flux[r] >= Hydrology.RiverFlux && water.Downstream[r] >= 0;
        double Strength(int r) => Math.Sqrt((double)water.Flux[r] / Hydrology.RiverFlux);
        bool[] fed = new bool[count], traced = new bool[count];
        for (int r = 0; r < count; r++)
        {
            if (IsRiver(r))
            {
                fed[water.Downstream[r]] = true;
            }
        }

        var rivers = new List<River>();
        var path = new List<double>();
        for (int source = 0; source < count; source++)
        {
            if (!IsRiver(source) || fed[source])
            {
                continue;
            }
            path.Clear();
            for (int r = source; ; r = water.Downstream[r])
            {
                Vec2 p = mesh.RegionPosition(r);
                path.AddRange([p.X, p.Y, Strength(r), water.Level[r]]);
                if (traced[r] || !IsRiver(r))
                {
                    break;
                }
                traced[r] = true;
                int d = water.Downstream[r];
                if (water.Cover[d] != Water.Land)
                {
                    Vec2 q = mesh.RegionPosition(d);
                    path.AddRange([(p.X + q.X) / 2, (p.Y + q.Y) / 2, Strength(r), water.Level[d]]);
                    break;
                }
            }
            if (path.Count >= 2 * Stride)
            {
                rivers.Add(new River(Smooth(path)));
            }
        }
        return rivers;
    }

    // Catmull-Rom through every point for position and strength; linear for the level, so it never rises.
    private static double[] Smooth(List<double> path)
    {
        int n = path.Count / Stride;
        double At(int i, int k) => path[(Math.Clamp(i, 0, n - 1) * Stride) + k];
        double[] output = new double[(((n - 1) * Steps) + 1) * Stride];
        int o = 0;
        for (int i = 0; i < n - 1; i++)
        {
            for (int step = 0; step < Steps; step++)
            {
                double t = (double)step / Steps;
                for (int k = 0; k < 3; k++)
                {
                    double p0 = At(i - 1, k), p1 = At(i, k), p2 = At(i + 1, k), p3 = At(i + 2, k);
                    double v = 0.5 * ((2 * p1) + ((p2 - p0) * t) + (((2 * p0) - (5 * p1) + (4 * p2) - p3) * t * t) + (((3 * p1) - p0 - (3 * p2) + p3) * t * t * t));
                    output[o++] = Math.Round(v, 2, MidpointRounding.ToEven);
                }
                output[o++] = At(i, 3) + ((At(i + 1, 3) - At(i, 3)) * t);
            }
        }
        for (int k = 0; k < Stride; k++)
        {
            output[o++] = k < 3 ? Math.Round(At(n - 1, k), 2, MidpointRounding.ToEven) : At(n - 1, k);
        }
        return output;
    }
}
