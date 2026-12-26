using Chronicler.Geometry;

namespace Chronicler.Worldgen;

/// <summary>What covers a region's ground (D-021).</summary>
public enum Biome : byte
{
    /// <summary>Ocean or lake.</summary>
    Water,
    /// <summary>Permanent snow and glaciers, above the snowline.</summary>
    Ice,
    /// <summary>Cold treeless lowland.</summary>
    Tundra,
    /// <summary>Mountain meadow and scree above the treeline.</summary>
    Alpine,
    /// <summary>Cold conifer forest (taiga).</summary>
    BorealForest,
    /// <summary>Deciduous and mixed forest.</summary>
    TemperateForest,
    /// <summary>Very wet temperate forest.</summary>
    TemperateRainforest,
    /// <summary>Temperate grass and scrub, too dry for forest.</summary>
    Grassland,
    /// <summary>Too dry for grass, hot or cold.</summary>
    Desert,
    /// <summary>Warm grass with scattered trees.</summary>
    Savanna,
    /// <summary>Warm seasonal forest.</summary>
    TropicalForest,
    /// <summary>Warm and very wet forest.</summary>
    Rainforest,
    /// <summary>Waterlogged lowland by rivers and lakes.</summary>
    Marsh,
}

/// <summary>What a biome offers its people and its armies (D-015): yields from 0 (none) to 5 (rich); movement is a
/// multiple of plains travel time; defense and concealment from 0 (none) to 3 (strong).</summary>
public sealed record BiomeTraits(int Food, int Timber, int Game, int Stone, int Ore, int Fish, double Movement, int Defense, int Concealment);

/// <summary>Classifies biomes from climate and terrain.</summary>
public static class Biomes
{
    /// <summary>Traits per <see cref="Biome"/>, indexed by its value.</summary>
    public static IReadOnlyList<BiomeTraits> Traits { get; } =
    [
        //  food timber game stone ore fish  move  def  hide
        new(0, 0, 0, 0, 0, 4, 1.0, 0, 0), // water (fish: coasts and lakes)
        new(0, 0, 0, 2, 1, 0, 4.0, 2, 0), // ice
        new(1, 0, 2, 2, 1, 1, 1.5, 0, 0), // tundra
        new(1, 0, 2, 4, 3, 0, 3.0, 3, 1), // alpine
        new(1, 4, 3, 1, 1, 1, 1.8, 1, 2), // boreal forest
        new(2, 5, 4, 1, 1, 1, 1.6, 1, 3), // temperate forest
        new(1, 5, 3, 1, 1, 2, 2.2, 2, 3), // temperate rainforest
        new(5, 1, 3, 1, 0, 0, 1.0, 0, 0), // grassland
        new(0, 0, 1, 2, 1, 0, 1.8, 0, 0), // desert
        new(3, 1, 5, 1, 0, 0, 1.2, 0, 1), // savanna
        new(3, 4, 4, 1, 1, 1, 1.8, 1, 3), // tropical forest
        new(2, 5, 3, 0, 1, 2, 2.5, 2, 3), // rainforest
        new(2, 0, 3, 0, 0, 4, 2.5, 2, 2), // marsh
    ];

    // Marsh is flat land at most this high (metres) on a river or beside a lake.
    private const double MarshHeight = 80;

    /// <summary>Annual rainfall (mm) below which land is desert, at a mean temperature (°C).</summary>
    internal static double DryLimit(double celsius) => 250 + (12 * Math.Max(0, celsius));

    /// <summary>A biome per mesh region: Whittaker-style from mean temperature and rainfall (drier thresholds where
    /// warmth evaporates more), with ice above the snowline, alpine on cold mountains and marsh on wet lowland.</summary>
    public static Biome[] Classify(DualMesh mesh, float[] elevation, Hydrology water, Geography land, Climate climate)
    {
        int count = water.Cover.Length;
        var biome = new Biome[count];
        var neighbors = new List<int>(8);
        for (int r = 0; r < count; r++)
        {
            double t = climate.Temperature[r], rain = climate.Rainfall[r], warm = Math.Max(0, t);
            double metres = (elevation[r] - Heightmap.SeaLevel) * TerrainDetail.MetresPerElevation;
            neighbors.Clear();
            mesh.RegionsAroundRegion(r, neighbors);
            bool wet = water.Flux[r] >= Hydrology.RiverFlux || neighbors.Exists(n => n < count && water.Cover[n] == Water.Lake);
            biome[r] = water.Cover[r] != Water.Land ? Biome.Water
                : t <= Climate.SnowTemperature ? Biome.Ice
                : land.Landforms[r] == Landform.Mountains && t < 3 ? Biome.Alpine
                : t < -2 ? Biome.Tundra
                : land.Landforms[r] == Landform.Plains && metres < MarshHeight && wet && rain >= 600 ? Biome.Marsh
                : rain < DryLimit(t) ? Biome.Desert
                : rain < 500 + (25 * warm) ? (t < 18 ? Biome.Grassland : Biome.Savanna)
                : t < 3 ? Biome.BorealForest
                : t < 18 ? (rain >= 1700 ? Biome.TemperateRainforest : Biome.TemperateForest)
                : rain >= 1700 ? Biome.Rainforest : Biome.TropicalForest;
        }
        return biome;
    }
}
