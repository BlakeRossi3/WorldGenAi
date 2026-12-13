using Chronicler.Core.Random;
using Chronicler.Geometry;

namespace Chronicler.Worldgen;

/// <summary>
/// Mean annual temperature (D-020): set by latitude at sea level and cooled with height. The map lies in the northern
/// hemisphere, north up, its centre at a latitude drawn per world.
/// </summary>
/// <param name="North">Latitude of the map's top edge, degrees north.</param>
/// <param name="South">Latitude of the map's bottom edge, degrees north.</param>
/// <param name="Temperature">Mean annual temperature at the surface (water or ground) per mesh region, °C.</param>
public sealed record Climate(double North, double South, float[] Temperature)
{
    /// <summary>Cooling with height, °C per kilometre (the standard atmosphere's lapse rate).</summary>
    public const double Lapse = 6.5;

    /// <summary>Mean annual temperature at the permanent snowline, °C.</summary>
    public const double SnowTemperature = -6;

    private const double KilometresPerDegree = 111.2;

    /// <summary>Draws the map's latitude and computes each region's temperature.</summary>
    public static Climate Compute(DualMesh mesh, Hydrology water, double height, Pcg32 rng)
    {
        double span = height * TerrainDetail.KilometresPerUnit / KilometresPerDegree;
        double centre = rng.NextDouble(10, 55);
        var climate = new Climate(centre + (span / 2), centre - (span / 2), new float[mesh.SolidRegionCount]);
        for (int r = 0; r < mesh.SolidRegionCount; r++)
        {
            double metres = Math.Max(0, water.Level[r] - Heightmap.SeaLevel) * TerrainDetail.MetresPerElevation;
            climate.Temperature[r] = (float)(climate.AtSeaLevel(mesh.RegionPosition(r).Y / height) - (Lapse * metres / 1000));
        }
        return climate;
    }

    /// <summary>Height of the permanent snowline, metres, at a fraction <paramref name="down"/> of the way from the
    /// map's top edge (0) to its bottom (1). Linear in <paramref name="down"/>, so the edges' values describe it.</summary>
    public double Snowline(double down) => (AtSeaLevel(down) - SnowTemperature) / Lapse * 1000;

    // Sea-level temperature: a quadratic fit of the Earth's annual zonal mean (27 °C at the equator, 12 °C at 45°,
    // 1 °C at 60°), taken at both edges and blended linearly between them (a map spans about 11°).
    private double AtSeaLevel(double down)
    {
        double north = 27 - (0.0072 * North * North), south = 27 - (0.0072 * South * South);
        return north + ((south - north) * down);
    }
}
