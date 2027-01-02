using Chronicler.Core;
using Chronicler.Geometry;

namespace Chronicler.Worldgen.Tests;

public class ClimateTests
{
    [Theory]
    [InlineData(1u)]
    [InlineData(42u)]
    public void Higher_is_colder_north_is_colder_and_the_snowline_is_where_it_freezes(uint seed)
    {
        GeneratedWorld world = WorldGenerator.Generate(new WorldSeed(seed));
        Climate climate = world.Climate;
        Assert.InRange(climate.South, 4, 55);
        Assert.True(climate.North - climate.South is > 11 and < 13);

        // Within a band of latitude, a region whose surface is clearly higher is colder.
        var regions = Enumerable.Range(world.Mesh.BoundaryRegionCount, world.CellCount)
            .OrderBy(r => world.Mesh.RegionPosition(r).Y).ToList();
        for (int i = 0; i + 1 < regions.Count; i++)
        {
            int a = regions[i], b = regions[i + 1];
            float rise = world.Water.Level[b] - world.Water.Level[a];
            if (Math.Abs(rise) > 0.01 && world.Water.Level[a] > Heightmap.SeaLevel && world.Water.Level[b] > Heightmap.SeaLevel)
            {
                Assert.Equal(rise > 0, world.Climate.Temperature[b] < world.Climate.Temperature[a]);
            }
        }

        Assert.True(climate.Snowline(0) < climate.Snowline(1));
        for (int r = world.Mesh.BoundaryRegionCount; r < world.Mesh.SolidRegionCount; r++)
        {
            double metres = Math.Max(0, world.Water.Level[r] - Heightmap.SeaLevel) * TerrainDetail.MetresPerElevation;
            double snowline = climate.Snowline(world.Mesh.RegionPosition(r).Y / world.Settings.Height);
            Assert.Equal(metres >= snowline, climate.Temperature[r] <= Climate.SnowTemperature + 1e-4);
        }
    }

    [Fact]
    public void Latitude_varies_between_worlds()
    {
        double[] souths = [.. Enumerable.Range(1, 8).Select(s => WorldGenerator.Generate(new WorldSeed((uint)s)).Climate.South)];
        Assert.True(souths.Max() - souths.Min() > 15);
    }
}

public class RainfallTests
{
    [Theory]
    [InlineData(1u)]
    [InlineData(1337u)]
    public void Mountains_are_wet_on_the_windward_side_and_dry_behind(uint seed)
    {
        GeneratedWorld world = WorldGenerator.Generate(new WorldSeed(seed));
        DualMesh mesh = world.Mesh;
        Climate climate = world.Climate;
        bool westerlies = (climate.North + climate.South) / 2 >= 30;
        Assert.Equal(westerlies, climate.Wind.X > 0);

        int[] land = [.. Enumerable.Range(mesh.BoundaryRegionCount, world.CellCount).Where(r => world.Water.Cover[r] == Water.Land)];
        int Near(double x, double y) => land.MinBy(r => mesh.RegionPosition(r).DistanceSquaredTo(new Vec2(x, y)));
        double windward = 0, leeward = 0;
        foreach (int r in land.Where(r => world.Elevation[r] >= Geography.MountainLevel))
        {
            Vec2 p = mesh.RegionPosition(r);
            windward += climate.Rainfall[Near(p.X - (40 * climate.Wind.X), p.Y - (40 * climate.Wind.Y))];
            leeward += climate.Rainfall[Near(p.X + (40 * climate.Wind.X), p.Y + (40 * climate.Wind.Y))];
        }
        Assert.True(windward > 1.3 * leeward, $"windward {windward:F0}, leeward {leeward:F0}");
    }

    [Fact]
    public void Worlds_in_the_belt_of_the_great_deserts_are_dry()
    {
        double[] Middles(double from, double to) => [.. Enumerable.Range(1, 24).Select(s => WorldGenerator.Generate(new WorldSeed((uint)s)))
            .Where(w => (w.Climate.North + w.Climate.South) / 2 is var middle && middle >= from && middle < to)
            .Select(w => (double)w.Climate.Rainfall.Where((_, r) => w.Water.Cover[r] == Water.Land).Order().ElementAt(w.Water.Cover.Count(c => c == Water.Land) / 2))];
        Assert.True(Middles(20, 32).Average() < 0.75 * Middles(38, 60).Average());
    }

    [Fact]
    public void All_the_rain_on_land_reaches_the_sea_through_the_rivers()
    {
        GeneratedWorld world = WorldGenerator.Generate(new WorldSeed(42));
        Hydrology water = world.Water;
        int[] inland = [.. Enumerable.Range(0, water.Cover.Length).Where(r => water.Cover[r] != Water.Ocean)];
        double fallen = inland.Sum(r => (double)world.Climate.Rainfall[r]) / Hydrology.ReferenceRain;
        double mouths = inland.Where(r => water.Cover[water.Downstream[r]] == Water.Ocean).Sum(r => (double)water.Flux[r]);
        Assert.Equal(fallen, mouths, fallen * 1e-4);
        Assert.All(inland, r => Assert.True(world.Climate.Rainfall[r] > 0));
    }
}

public class BiomeTests
{
    [Theory]
    [InlineData(1u)]
    [InlineData(42u)]
    public void Biomes_follow_climate(uint seed)
    {
        GeneratedWorld world = WorldGenerator.Generate(new WorldSeed(seed));
        Climate c = world.Climate;
        var cells = Enumerable.Range(world.Mesh.BoundaryRegionCount, world.CellCount).ToList();
        Assert.All(cells, r => Assert.Equal(world.Water.Cover[r] != Water.Land, world.Biomes[r] == Biome.Water));
        Assert.All(cells.Where(r => world.Biomes[r] is Biome.Savanna or Biome.TropicalForest or Biome.Rainforest), r => Assert.True(c.Temperature[r] >= 18));
        Assert.All(cells.Where(r => world.Biomes[r] is Biome.Ice), r => Assert.True(c.Temperature[r] <= Climate.SnowTemperature));
        Assert.All(cells.Where(r => world.Biomes[r] is Biome.Alpine), r => Assert.Equal(Landform.Mountains, world.Land.Landforms[r]));

        // Deserts are the driest land and forests the wettest; a world has at least four kinds of land.
        double Rain(params Biome[] kinds) => cells.Where(r => kinds.Contains(world.Biomes[r])).Select(r => (double)c.Rainfall[r]).DefaultIfEmpty().Average();
        Assert.True(Rain(Biome.Desert) < Rain(Biome.Grassland, Biome.Savanna));
        Assert.True(Rain(Biome.Grassland, Biome.Savanna) < Rain(Biome.TemperateForest, Biome.TropicalForest));
        Assert.True(cells.Select(r => world.Biomes[r]).Distinct().Count() >= 5);
        Assert.Equal(Enum.GetValues<Biome>().Length, Biomes.Traits.Count);
    }
}

public class ReefTests
{
    [Fact]
    public void Reefs_grow_in_warm_shallow_sea_near_land_and_never_in_cold_seas()
    {
        GeneratedWorld warm = WorldGenerator.Generate(new WorldSeed(42));
        Assert.True(warm.Reefs.Length > 20);
        Assert.All(warm.Reefs, r =>
        {
            Assert.Equal(Water.Ocean, warm.Water.Cover[r]);
            Assert.InRange(warm.Land.CoastDistance[r], 1, Geography.ReefReach);
            Assert.InRange((Heightmap.SeaLevel - warm.Elevation[r]) * TerrainDetail.MetresPerElevation, 0, Geography.ReefDepth);
            Assert.True(warm.Climate.Temperature[r] >= Geography.ReefTemperature);
        });

        // The same coasts in colder water grow none, and nor does a cold world.
        float[] chilled = [.. warm.Climate.Temperature.Select(t => t - 10)];
        Assert.Empty(warm.Land.Reefs(warm.Mesh, warm.Elevation, warm.Water.Cover, chilled));
        Assert.Empty(WorldGenerator.Generate(new WorldSeed(1)).Reefs);
    }
}
