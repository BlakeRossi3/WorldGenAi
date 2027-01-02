using Chronicler.Geometry;

namespace Chronicler.Worldgen;

// Volcanoes (WG-038): a steep cone, hollow at the top, stands on the worn mountain that the world's shape has there.
public sealed partial class TerrainDetail
{
    private const double CraterRadius = 420, CraterDepth = 240, ConeReach = 6500, ConeCurve = 2800; // metres; the flank flattens over ConeCurve

    private readonly (double X, double Y, double Metres, double Steep)[] _cones = []; // none yet while the ground they stand on is measured

    /// <summary>Where the volcanoes of the world stand, in its order: the middle of the crater, and its rim's height in metres above the sea.</summary>
    public IEnumerable<(double X, double Y, double Metres)> Volcanoes => _cones.Select(c => (c.X, c.Y, c.Metres));

    // The cone on the summit nearest to (x, y), as steep as brings its foot down to the country around it.
    private (double X, double Y, double Metres, double Steep) Cone(double x, double y)
    {
        (x, y, double metres) = Summit(x, y);
        const double Foot = 3500, Out = Foot / MetresPerUnit;
        double around = 0;
        foreach ((int east, int south) in new[] { (1, 0), (0, 1), (-1, 0), (0, -1) })
        {
            around += (Base(x + (east * Out), y + (south * Out)).H - Heightmap.SeaLevel) * MetresPerElevation / 4;
        }
        return (x, y, metres, Math.Clamp((metres - around) / Flank(Foot), 0.5, 0.75));
    }

    // How far a flank with slope 1 at the top has come down `r` metres out.
    private static double Flank(double r) => r * ConeCurve / (r + ConeCurve);

    /// <summary>
    /// Where lava has run down the flanks of volcano <paramref name="index"/>, the longest first: courses of points (map units)
    /// 40 m apart, each from below the rim down the steepest way, along the gullies and over ice, to the sea, level
    /// ground or 5 km out.
    /// </summary>
    public List<List<Vec2>> LavaFlows(int index)
    {
        const double Step = 40 / MetresPerUnit, Out = 5000 / MetresPerUnit, Apart = 1500 / MetresPerUnit;
        var middle = new Vec2(_cones[index].X, _cones[index].Y);
        var courses = new List<List<Vec2>>();
        for (int side = 0; side < 49; side++)
        {
            (double wayX, double wayY) = ((side % 7) - 3, (side / 7) - 3);
            if (Math.Max(Math.Abs(wayX), Math.Abs(wayY)) < 3)
            {
                continue; // the 24 ways on the edge of a square
            }
            double length = Math.Sqrt(Square(wayX) + Square(wayY)), start = 1.5 * CraterRadius / MetresPerUnit, last = double.MaxValue;
            (wayX, wayY) = (wayX / length, wayY / length);
            var at = new Vec2(middle.X + (start * wayX), middle.Y + (start * wayY));
            var course = new List<Vec2>();
            while (at.DistanceSquaredTo(middle) < Square(Out) && Surface(at.X, at.Y) is var h && h > Heightmap.SeaLevel && h < last)
            {
                course.Add(at);
                (double fallX, double fallY) = (h - Surface(at.X + Step, at.Y), h - Surface(at.X, at.Y + Step));
                double slope = Math.Sqrt(Square(fallX) + Square(fallY)) + 1e-9;
                (wayX, wayY) = ((0.6 * wayX) + (0.4 * fallX / slope), (0.6 * wayY) + (0.4 * fallY / slope)); // it has some momentum
                length = Math.Sqrt(Square(wayX) + Square(wayY)) + 1e-9;
                (wayX, wayY, last) = (wayX / length, wayY / length, h);
                at = new Vec2(at.X + (Step * wayX), at.Y + (Step * wayY));
            }
            courses.Add(course);
        }
        var kept = new List<List<Vec2>>();
        foreach (List<Vec2> course in courses.Where(c => c.Count > 10).OrderByDescending(c => c.Count))
        {
            if (kept.Count < 6 && kept.TrueForAll(k => k[^1].DistanceSquaredTo(course[^1]) > Square(Apart)))
            {
                kept.Add(course);
            }
        }
        return kept;

        double Surface(double x, double y) => Math.Max(Base(x, y, true).H, IceLevel(x, y));
    }

    // `ground` with the volcanoes on it.
    private Relief Volcanic(double x, double y, Relief ground)
    {
        foreach (var cone in _cones)
        {
            double share = Shape(0, 0).Share;
            if (share > 0)
            {
                // Its slope is told without the gullies: they are too narrow for the grid that the detail damped by it is worked out on.
                const double Step = 0.01;
                double h = Shape(0, 0, 0).H;
                ground = ground with { H = Shape(0, 0).H, X = (Shape(Step, 0, 0).H - h) / Step, Y = (Shape(0, Step, 0).H - h) / Step, Brook = ground.Brook + (share * (240 - ground.Brook)) };
            }

            (double H, double Share) Shape(double dx, double dy, double gullies = 1)
            {
                double east = (x + dx - cone.X) * MetresPerUnit, south = (y + dy - cone.Y) * MetresPerUnit, r = Math.Sqrt((east * east) + (south * south));
                double before = ground.H + (dx * ground.X) + (dy * ground.Y), share = 1 - Ease((r - 1000) / (ConeReach - 1000));
                if (share == 0)
                {
                    return (before, 0);
                }
                // Gullies run down the flanks, bending a little: noise by direction, not by distance.
                double bend = 0.12 * _noise.Sample(east / 2200, south / 2200), far = Math.Max(r, 1);
                (east, south) = ((east - (bend * south)) / far, (south + (bend * east)) / far);
                double Ribs(double count) => Math.Sqrt(Square(_noise.Sample((count * east) + cone.X, (count * south) + cone.Y)) + 0.02) - 0.35;
                double rim = CraterRadius * (1 + (0.2 * _noise.Sample((1.3 * east) - cone.X, (1.3 * south) + cone.Y)));
                double height = cone.Metres + (70 * Ease((2 * r / rim) - 1) * _noise.Sample((1.1 * east) + cone.Y, (1.1 * south) - cone.X)) - (cone.Steep * (Flank(Math.Max(r, rim)) - Flank(rim)))
                    + (gullies * Ease((r - rim) / 2500) * ((110 * Ribs(1.9)) + (50 * Ribs(4.7)))) - (CraterDepth * (1 - Ease(((r / rim) - 0.4) / 0.6)));
                return (before + (share * (Heightmap.SeaLevel + (height / MetresPerElevation) - before)), share);
            }
        }
        return ground;
    }
}
