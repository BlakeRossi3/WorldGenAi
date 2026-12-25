using Chronicler.Core.Random;
using Chronicler.Geometry;

namespace Chronicler.Worldgen;

/// <summary>
/// Large landforms from drifting plates (WG-026). The map is cut into plates, each with its own drift. Where two close,
/// one rides over the other: a mountain belt rises a little inland of the edge if that is land, an arc of islands if it
/// is sea, with a trench on the side that goes under; where two lands meet, both crumple. Where plates part, a rift opens.
/// </summary>
public static class Tectonics
{
    private const int Reach = 9; // regions from a plate edge that it still shapes
    private const double Bend = 170, BendScale = 330; // how far, and over what distance, plate edges wander (map units)

    /// <summary>
    /// Shapes <paramref name="elevation"/> by <paramref name="count"/> plates; plates closing head-on raise the land by
    /// <paramref name="height"/>. Returns the regions above melting plate, where volcanoes grow.
    /// </summary>
    public static List<int> Plates(DualMesh mesh, float[] elevation, Pcg32 rng, double width, double height, int count, float uplift)
    {
        var noise = new SimplexNoise(rng);
        var centres = new Vec2[count];
        var drift = new Vec2[count];
        for (int p = 0; p < count; p++)
        {
            centres[p] = new Vec2(rng.NextDouble(0, width), rng.NextDouble(0, height));
            double x, y, length;
            do
            {
                (x, y) = (rng.NextDouble(-1, 1), rng.NextDouble(-1, 1));
                length = Math.Sqrt((x * x) + (y * y));
            }
            while (length is < 0.1 or > 1);
            drift[p] = new Vec2(x / length, y / length);
        }

        int solid = mesh.SolidRegionCount;
        int[] plate = new int[solid], distance = new int[solid], other = new int[solid];
        for (int r = 0; r < solid; r++)
        {
            Vec2 at = mesh.RegionPosition(r);
            var bent = new Vec2(at.X + (Bend * noise.Fractal(at.X / BendScale, at.Y / BendScale, 3)),
                at.Y + (Bend * noise.Fractal((at.X / BendScale) + 53.1, (at.Y / BendScale) - 19.6, 3)));
            plate[r] = Enumerable.Range(0, count).MinBy(p => centres[p].DistanceSquaredTo(bent));
            distance[r] = int.MaxValue;
        }

        // Each region within Reach of a plate edge learns how far it is and which plate lies across it.
        var queue = new Queue<int>();
        for (int s = 0; s < mesh.SolidSideCount; s++)
        {
            int a = mesh.BeginRegion(s), b = mesh.EndRegion(s);
            if (a < solid && b < solid && plate[a] != plate[b] && distance[a] != 0)
            {
                (distance[a], other[a]) = (0, plate[b]);
                queue.Enqueue(a);
            }
        }
        var neighbors = new List<int>(8);
        while (queue.TryDequeue(out int r))
        {
            neighbors.Clear();
            mesh.RegionsAroundRegion(r, neighbors);
            foreach (int n in neighbors)
            {
                if (n < solid && plate[n] == plate[r] && distance[n] == int.MaxValue && distance[r] < Reach)
                {
                    (distance[n], other[n]) = (distance[r] + 1, other[r]);
                    queue.Enqueue(n);
                }
            }
        }

        var melting = new List<int>();
        float[] change = new float[solid];
        for (int r = mesh.BoundaryRegionCount; r < solid; r++)
        {
            if (distance[r] == int.MaxValue)
            {
                continue;
            }
            // How fast the plates close along the line between their centres, from -1 (parting) to 1; the belt it raises
            // is higher in some stretches than others.
            (int p, int q) = (plate[r], other[r]);
            double dx = centres[q].X - centres[p].X, dy = centres[q].Y - centres[p].Y, apart = Math.Sqrt((dx * dx) + (dy * dy));
            double closing = (((drift[p].X - drift[q].X) * dx) + ((drift[p].Y - drift[q].Y) * dy)) / (2 * apart);
            Vec2 at = mesh.RegionPosition(r);
            double uneven = noise.Fractal((at.X / 130) + 7.7, (at.Y / 130) + 31.4, 2);
            double strength = closing * (0.8 + (0.5 * uneven));
            bool land = elevation[r] > Heightmap.SeaLevel;
            // The plate that rides over is the one whose land reaches the edge; between two alike, the first.
            bool over = land || p < q;
            change[r] = (float)(uplift * (strength < 0 ? 0.5 * strength * Bump(distance[r], 0, 3)
                : !over ? -0.4 * strength * Bump(distance[r], 0, 3)
                : land ? strength * Bump(distance[r], 2, 6)
                : strength * Bump(distance[r], 2, 2.5) * Math.Clamp(0.5 + (2.2 * noise.Sample(at.X / 42, at.Y / 42)), 0, 1.2)));
            if (over && closing > 0.2 && distance[r] is >= 1 and <= 4)
            {
                melting.Add(r);
            }
        }
        for (int r = mesh.BoundaryRegionCount; r < solid; r++)
        {
            elevation[r] = Math.Clamp(elevation[r] + change[r], 0f, 1f);
        }
        return melting;
    }

    // A smooth hump: 1 at `centre`, 0 from `half` away.
    private static double Bump(double x, double centre, double half)
    {
        double t = Math.Max(0, 1 - Math.Abs((x - centre) / half));
        return t * t * (3 - (2 * t));
    }
}
