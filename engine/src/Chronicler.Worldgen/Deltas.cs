using Chronicler.Core.Random;
using Chronicler.Geometry;

namespace Chronicler.Worldgen;

/// <summary>A fan of silt a river has built out into the sea (WG-029).</summary>
/// <param name="Apex">Where the river first splits, a little inland.</param>
/// <param name="Radius">How far its arms reach from there, map units.</param>
/// <param name="Arms">The arms' courses without their bends, two points each: the land the river built lies along them.</param>
public sealed record Delta(Vec2 Apex, double Radius, IReadOnlyList<(Vec2 From, Vec2 To)> Arms);

/// <summary>Builds deltas where big rivers meet shallow seas that ice has not dug out.</summary>
public static class Deltas
{
    private const double Strength = 2.2, WarmEnough = 9; // the smallest river that builds one; °C at its mouth
    private const double Shallow = 200 / TerrainDetail.MetresPerElevation, Deep = 400 / TerrainDetail.MetresPerElevation; // sea it can fill at its mouth, and at the arms' ends
    private const double Longest = 36;

    /// <summary>Finds the deltas, largest river first, and adds their arms to <paramref name="rivers"/>.</summary>
    public static IReadOnlyList<Delta> Build(DualMesh mesh, float[] elevation, Hydrology water, Climate climate, List<River> rivers, Pcg32 rng)
    {
        ArgumentNullException.ThrowIfNull(mesh);
        ArgumentNullException.ThrowIfNull(water);
        ArgumentNullException.ThrowIfNull(climate);
        ArgumentNullException.ThrowIfNull(rivers);
        var noise = new SimplexNoise(rng);
        var deltas = new List<Delta>();
        var around = new List<int>();
        int Nearest(int r, Vec2 p)
        {
            while (true)
            {
                mesh.RegionsAroundRegion(r, around);
                int closer = around.Where(n => n < mesh.SolidRegionCount).MinBy(n => Distance(mesh.RegionPosition(n), p));
                if (Distance(mesh.RegionPosition(closer), p) >= Distance(mesh.RegionPosition(r), p))
                {
                    return r;
                }
                r = closer;
            }
        }
        bool InSea(int from, Vec2 p) => Nearest(from, p) is int r && water.Cover[r] == Water.Ocean && elevation[r] > Heightmap.SeaLevel - Deep;

        foreach (int r in Enumerable.Range(0, mesh.SolidRegionCount).Where(r => water.Cover[r] == Water.Land && water.Downstream[r] >= 0
            && water.Cover[water.Downstream[r]] == Water.Ocean && elevation[water.Downstream[r]] > Heightmap.SeaLevel - Shallow
            && water.Flux[r] >= Strength * Strength * Hydrology.RiverFlux && climate.Temperature[r] >= WarmEnough).OrderByDescending(r => water.Flux[r]).ThenBy(r => r))
        {
            int sea = water.Downstream[r];
            Vec2 end = mesh.RegionPosition(sea);
            double strength = Math.Sqrt(water.Flux[r] / Hydrology.RiverFlux);
            // The course that ends in that region with this one's strength: others may end there too.
            River? main = rivers.FirstOrDefault(river => new Vec2(river.Points[^4], river.Points[^3]) is var p && Distance(p, end) < 0.01 && Math.Abs(river.Points[^2] - strength) < 0.01);
            double radius = Math.Min(Longest, 8 * strength);
            if (main is null || deltas.Any(d => Distance(d.Apex, end) < d.Radius + radius))
            {
                continue;
            }
            // The apex: the last point of the course about half a region inland of the shore.
            Vec2 PointOf(double[] course, int k) => new(course[k * Rivers.Stride], course[(k * Rivers.Stride) + 1]);
            int split = (main.Points.Length / Rivers.Stride) - 1;
            double inland = Distance(mesh.RegionPosition(r), end);
            while (split > 0 && Distance(PointOf(main.Points, split), end) < inland)
            {
                split--;
            }
            Vec2 apex = PointOf(main.Points, split);
            (double X, double Y) ahead = ((end.X - apex.X) / Distance(end, apex), (end.Y - apex.Y) / Distance(end, apex));
            var arms = new List<(Vec2 From, Vec2 To)> { (apex, end) };

            // An arm from a point of its parent to the rim, `turn` off the river's own way (the tangent of half the angle, so
            // no trigonometry: D-012), if there is shallow sea to build into; a shorter one if not.
            double[]? Arm(Vec2 from, double turn, double reach, double share)
            {
                double cos = (1 - (turn * turn)) / (1 + (turn * turn)), sin = 2 * turn / (1 + (turn * turn));
                foreach (double length in new[] { reach, 0.75 * reach })
                {
                    var tip = new Vec2(apex.X + (length * ((ahead.X * cos) - (ahead.Y * sin))), apex.Y + (length * ((ahead.Y * cos) + (ahead.X * sin))));
                    double run = Distance(from, tip), sway = 0.09 * ((2 * rng.NextDouble()) - 1);
                    if (run < 3 || !InSea(sea, tip))
                    {
                        continue;
                    }
                    var middle = new Vec2(((from.X + tip.X) / 2) - (sway * (tip.Y - from.Y)), ((from.Y + tip.Y) / 2) + (sway * (tip.X - from.X)));
                    List<double> path = [.. new[] { from, middle, tip }.SelectMany(p => new[] { p.X, p.Y, share * strength, Heightmap.SeaLevel })];
                    double[] course = Rivers.Meander(path, [-1, -1, -1], noise, rivers.Count, [], brook: false);
                    rivers.Add(new River(course));
                    arms.AddRange([(from, middle), (middle, tip)]);
                    return course;
                }
                return null;
            }

            // The river itself runs on to the rim, straight or a little aside; else its new land would shut it in.
            if ((Arm(end, 0, radius * 1.05, 0.9) ?? Arm(end, 0.15, radius, 0.9) ?? Arm(end, -0.15, radius, 0.9)) is null)
            {
                continue;
            }
            int each = strength < 3 ? 1 : strength < 4 ? 2 : 3;
            foreach (int side in new[] { -1, 1 })
            {
                // Each arm leaves the one before it, so the river forks and forks again.
                Vec2 from = PointOf(main.Points, split + (((main.Points.Length / Rivers.Stride) - 1 - split) * (side < 0 ? 1 : 3) / 12));
                for (int k = 1; k <= each; k++)
                {
                    double turn = side * ((each == 1 ? 0.3 : 0.16 + (0.34 * (k - 1) / (each - 1))) + (0.05 * rng.NextDouble()));
                    if (Arm(from, turn, radius * (0.85 + (0.2 * rng.NextDouble()) - (0.07 * k)), 0.7 - (0.12 * k)) is not { } course)
                    {
                        break;
                    }
                    from = PointOf(course, course.Length / Rivers.Stride * (3 + k) / 12);
                }
            }
            deltas.Add(new Delta(apex, radius, arms));
        }
        return deltas;
    }

    private static double Distance(Vec2 a, Vec2 b) => Math.Sqrt(a.DistanceSquaredTo(b));
}
