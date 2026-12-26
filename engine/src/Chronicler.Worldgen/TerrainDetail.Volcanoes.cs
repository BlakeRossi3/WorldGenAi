namespace Chronicler.Worldgen;

// Volcanoes (WG-038): a steep cone, hollow at the top, stands on the worn mountain that the world's shape has there.
public sealed partial class TerrainDetail
{
    private const double CraterRadius = 420, CraterDepth = 240, ConeReach = 6500, ConeCurve = 2800; // metres; the flank flattens over ConeCurve

    private readonly (double X, double Y, double Metres, double Steep)[] _cones = [];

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

    // `ground` with the volcanoes on it.
    private Relief Volcanic(double x, double y, Relief ground)
    {
        foreach (var cone in _cones)
        {
            double share = Shape(0, 0).Share;
            if (share > 0)
            {
                const double Step = 0.01;
                double h = Shape(0, 0).H;
                ground = ground with { H = h, X = (Shape(Step, 0).H - h) / Step, Y = (Shape(0, Step).H - h) / Step, Brook = ground.Brook + (share * (240 - ground.Brook)) };
            }

            (double H, double Share) Shape(double dx, double dy)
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
                    + (Ease((r - rim) / 2500) * ((110 * Ribs(1.9)) + (50 * Ribs(4.7)))) - (CraterDepth * (1 - Ease(((r / rim) - 0.4) / 0.6)));
                return (before + (share * (Heightmap.SeaLevel + (height / MetresPerElevation) - before)), share);
            }
        }
        return ground;
    }
}
