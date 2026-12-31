using Chronicler.Core.Random;
using Chronicler.Geometry;

namespace Chronicler.Worldgen;

/// <summary>
/// Mean annual temperature and rainfall (D-020). Temperature is set by latitude at sea level and cooled with height; the
/// map lies in the northern hemisphere, north up, its centre at a latitude drawn per world. Rain comes from the sea on
/// the prevailing wind: air takes up moisture over the ocean, drops a little over every stretch of land, and sheds what
/// it can no longer hold where it climbs into colder air, so windward slopes are wet and the land behind them dry.
/// </summary>
/// <param name="North">Latitude of the map's top edge, degrees north.</param>
/// <param name="South">Latitude of the map's bottom edge, degrees north.</param>
/// <param name="Wind">Unit vector the prevailing wind blows towards, in map coordinates (+y is south).</param>
/// <param name="Temperature">Mean annual temperature at the surface (water or ground) per mesh region, °C.</param>
/// <param name="Rainfall">Mean annual rainfall per mesh region, mm.</param>
public sealed record Climate(double North, double South, Vec2 Wind, float[] Temperature, float[] Rainfall)
{
    /// <summary>Cooling with height, °C per kilometre (the standard atmosphere's lapse rate).</summary>
    public const double Lapse = 6.5;

    /// <summary>Mean annual temperature at the permanent snowline, °C.</summary>
    public const double SnowTemperature = -6;

    private const double KilometresPerDegree = 111.2;
    private const double Drizzle = 0.05; // share of the air's moisture that rains on each region it crosses
    private const double Uplift = 0.3; // share of the moisture above what the air can hold that rains out per region
    private const double Recycle = 0.65; // share of the rain on land that evaporates back into the air
    private const double LakeUptake = 0.3; // share of the air's spare capacity a lake fills
    private const double MillimetresPerUnit = 30000; // rain in mm per unit of moisture
    private const double DryBelt = 26, DryReach = 15; // latitude where air sinks and dries, and how far it does (degrees)

    /// <summary>Draws the map's latitude (from <paramref name="latitude"/>) and how much rain its seas give (both from
    /// <paramref name="latitude"/>) and wind (from <paramref name="wind"/>), then
    /// computes each region's temperature and rainfall.</summary>
    public static Climate Compute(DualMesh mesh, Hydrology water, double height, Pcg32 latitude, Pcg32 wind)
    {
        double span = height * TerrainDetail.KilometresPerUnit / KilometresPerDegree;
        double centre = latitude.NextDouble(10, 55);
        int count = mesh.SolidRegionCount;
        var climate = new Climate(centre + (span / 2), centre - (span / 2), Prevailing(centre, wind), new float[count], new float[count]);
        for (int r = 0; r < count; r++)
        {
            double metres = Math.Max(0, water.Level[r] - Heightmap.SeaLevel) * TerrainDetail.MetresPerElevation;
            climate.Temperature[r] = (float)(climate.AtSeaLevel(mesh.RegionPosition(r).Y / height) - (Lapse * metres / 1000));
        }
        climate.Rain(mesh, water.Cover, height, latitude.NextDouble(0.75, 1.4)); // cold currents past its shores, or warm ones
        return climate;
    }

    // Trade winds below 30° blow from the east-north-east, westerlies above it from the west-south-west; each world
    // turns its wind by up to ~25° either way.
    private static Vec2 Prevailing(double latitude, Pcg32 rng)
    {
        double x = latitude < 30 ? -1 : 1, y = latitude < 30 ? 0.35 : -0.35, turn = rng.NextDouble(-0.45, 0.45);
        (x, y) = (x - (turn * y), y + (turn * x));
        double length = Math.Sqrt((x * x) + (y * y));
        return new Vec2(x / length, y / length);
    }

    // Carries moisture downwind, region by region from the windward edge: each region's air is the mean of its upwind
    // neighbours'. Less of it falls where the world's air sinks, in the belt of the great deserts.
    private void Rain(DualMesh mesh, Water[] cover, double height, double wetness)
    {
        int count = Temperature.Length;
        double[] along = [.. Enumerable.Range(0, count).Select(r => (mesh.RegionPosition(r).X * Wind.X) + (mesh.RegionPosition(r).Y * Wind.Y))];
        double[] humidity = new double[count];
        var neighbors = new List<int>(8);
        foreach (int r in Enumerable.Range(0, count).OrderBy(r => along[r]).ThenBy(r => r))
        {
            neighbors.Clear();
            mesh.RegionsAroundRegion(r, neighbors);
            double capacity = Capacity(Temperature[r]), sum = 0;
            int upwind = 0;
            foreach (int n in neighbors)
            {
                if (n < count && along[n] < along[r])
                {
                    sum += humidity[n];
                    upwind++;
                }
            }
            double h = upwind > 0 ? sum / upwind : capacity, rain;
            if (cover[r] == Water.Ocean)
            {
                h = capacity;
                rain = h * Drizzle;
            }
            else
            {
                h += cover[r] == Water.Lake ? Math.Max(0, capacity - h) * LakeUptake : 0;
                rain = (h * Drizzle) + (Math.Max(0, h - capacity) * Uplift);
                h -= rain * (1 - Recycle);
            }
            humidity[r] = h;
            double off = Math.Min(1, Math.Abs(North + ((South - North) * mesh.RegionPosition(r).Y / height) - DryBelt) / DryReach);
            Rainfall[r] = (float)(rain * MillimetresPerUnit * wetness * (0.55 + (0.6 * off * off * (3 - (2 * off)))));
        }
    }

    // Moisture air can hold, relative to warm tropical air (1): it grows with temperature.
    private static double Capacity(double temperature) => Math.Clamp(0.3 + (temperature / 35), 0.15, 1.1);

    /// <summary>Height of the permanent snowline, metres, at a fraction <paramref name="down"/> of the way from the
    /// map's top edge (0) to its bottom (1). Linear in <paramref name="down"/>, so the edges' values describe it.</summary>
    public double Snowline(double down) => (AtSeaLevel(down) - SnowTemperature) / Lapse * 1000;

    /// <summary>Mean annual temperature at sea level, °C, at a fraction <paramref name="down"/> of the way from the map's top
    /// edge (0) to its bottom (1).</summary>
    /// <remarks>A quadratic fit of the Earth's annual zonal mean (27 °C at the equator, 12 °C at 45°,
    /// 1 °C at 60°), taken at both edges and blended linearly between them (a map spans about 11°).</remarks>
    public double AtSeaLevel(double down)
    {
        double north = 27 - (0.0072 * North * North), south = 27 - (0.0072 * South * South);
        return north + ((south - north) * down);
    }
}
