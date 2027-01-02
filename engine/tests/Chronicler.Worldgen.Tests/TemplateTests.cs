using System.Text;
using Chronicler.Core;
using Chronicler.Core.Random;
using Chronicler.Geometry;
using static Chronicler.Worldgen.Tests.Fixture;

namespace Chronicler.Worldgen.Tests;

public class TemplateTests
{
    [Fact]
    public void Built_in_templates_load()
    {
        Assert.Equal(["archipelago", "great-continent", "great-isles", "highland-heart", "inland-sea", "island-arc", "narrow-land", "shattered-coast", "twin-kingdoms"], TerrainTemplate.All.Select(t => t.Archetype));
    }

    [Theory]
    [InlineData("""{ "archetype": "x", "steps": [{ "op": "mask", "strength": [0, 1] }, { "op": "hill", "count": [1, 1], "x": [0, 1], "y": [0, 1], "height": [0.5, 0.5], "decay": [0.9, 1.5] }] }""", "t.json: step 2 (hill): \"decay\" must be [min, max]")]
    [InlineData("""{ "archetype": "x", "steps": [{ "op": "smooth", "passes": [1, 1], "hieght": [1, 1] }] }""", "t.json: step 1 (smooth): unknown parameter \"hieght\"")]
    [InlineData("""{ "archetype": "x", "steps": [{ "op": "geyser" }] }""", "t.json: step 1: \"op\" must be one of")]
    [InlineData("""{ "archetype": "x", "steps": [{ "op": "mask", "strength": [0.9, 0.1] }] }""", "t.json: step 1 (mask): \"strength\" must be")]
    [InlineData("""{ "steps": [] }""", "t.json: needs \"archetype\"")]
    public void Invalid_templates_are_rejected_with_the_step_and_parameter(string json, string message)
    {
        var e = Assert.Throws<FormatException>(() => TerrainTemplate.Parse(Encoding.UTF8.GetBytes(json), "t.json"));
        Assert.StartsWith(message, e.Message, StringComparison.Ordinal);
    }
}

public class ArchetypeTests
{
    public static TheoryData<string> Archetypes => [.. TerrainTemplate.All.Select(t => t.Archetype)];

    [Fact]
    public void Generation_is_deterministic()
    {
        Assert.Equal(WorldGenerator.Generate(new WorldSeed(42)).Elevation, WorldGenerator.Generate(new WorldSeed(42)).Elevation);
    }

    [Fact]
    public void Naming_the_seed_s_own_archetype_changes_nothing()
    {
        GeneratedWorld chosen = WorldGenerator.Generate(new WorldSeed(5));
        GeneratedWorld named = WorldGenerator.Generate(new WorldSeed(5), WorldGenSettings.Default with { Archetype = chosen.Archetype });
        Assert.Equal(chosen.Elevation, named.Elevation);
    }

    [Theory]
    [InlineData("great-continent", 0.28, 0.55)]
    [InlineData("twin-kingdoms", 0.25, 0.5)]
    [InlineData("archipelago", 0.15, 0.45)]
    [InlineData("great-isles", 0.15, 0.36)]
    [InlineData("highland-heart", 0.35, 0.58)]
    [InlineData("inland-sea", 0.28, 0.5)]
    [InlineData("island-arc", 0.15, 0.32)]
    [InlineData("narrow-land", 0.17, 0.35)]
    [InlineData("shattered-coast", 0.15, 0.32)]
    public void Each_archetype_keeps_its_land_share(string archetype, double min, double max)
    {
        foreach (uint seed in new uint[] { 1, 2, 3, 4 })
        {
            GeneratedWorld world = WorldGenerator.Generate(new WorldSeed(seed), WorldGenSettings.Default with { Archetype = archetype });
            Assert.InRange(world.Water.Cover.Count(c => c == Water.Land) / (double)world.CellCount, min, max);
        }
    }

    [Theory]
    [MemberData(nameof(ArchetypeTests.Archetypes), MemberType = typeof(ArchetypeTests))]
    public void Every_world_has_mountains_and_volcanoes_are_peaks(string archetype)
    {
        foreach (uint seed in new uint[] { 1, 2, 3, 4 })
        {
            GeneratedWorld world = WorldGenerator.Generate(new WorldSeed(seed), WorldGenSettings.Default with { Archetype = archetype });
            Landform[] form = world.Land.Landforms;
            Assert.Contains(Landform.Mountains, form);
            Assert.All(Enumerable.Range(0, form.Length), r => Assert.Equal(world.Water.Cover[r] != Water.Land, form[r] == Landform.Water));
            foreach (Volcano v in world.Volcanoes)
            {
                int[] neighbors = world.Mesh.RegionsAround(v.Region); // flat summits are tilted by drainage epsilons
                Assert.Equal(Water.Land, world.Water.Cover[v.Region]);
                Assert.All(neighbors, n => Assert.True(world.Elevation[n] <= world.Elevation[v.Region] + 0.001f, $"seed {seed}: volcano {v.Region} is not a peak"));
            }
            if (archetype == "archipelago")
            {
                Assert.InRange(world.Volcanoes.Count, 1, 3);
            }
        }
    }

    [Fact]
    public void Archipelagos_mix_large_middling_and_small_islands()
    {
        foreach (uint seed in new uint[] { 1, 2, 3, 4 })
        {
            GeneratedWorld world = WorldGenerator.Generate(new WorldSeed(seed), WorldGenSettings.Default with { Archetype = "archipelago" });
            IReadOnlyList<int> sizes = world.Land.LandmassSizes;
            Assert.True(sizes[0] > 400 && sizes.Skip(1).Count(n => n >= 40) >= 2 && sizes.Count(n => n < 40) >= 8, $"seed {seed}: {string.Join(", ", sizes)}");
        }
    }

    [Fact]
    public void An_inland_sea_has_land_most_of_the_way_round()
    {
        foreach (uint seed in new uint[] { 1, 2, 3, 4 })
        {
            GeneratedWorld world = WorldGenerator.Generate(new WorldSeed(seed), WorldGenSettings.Default with { Archetype = "inland-sea" });
            DualMesh mesh = world.Mesh;
            var middle = new Vec2(world.Settings.Width / 2, world.Settings.Height / 2);
            Vec2[] land = [.. Enumerable.Range(0, world.Water.Cover.Length).Where(r => world.Water.Cover[r] == Water.Land).Select(mesh.RegionPosition)];
            Vec2 sea = Enumerable.Range(mesh.BoundaryRegionCount, world.CellCount).Where(r => world.Water.Cover[r] == Water.Ocean)
                .Select(mesh.RegionPosition).MinBy(p => p.DistanceSquaredTo(middle));
            Assert.True(sea.DistanceSquaredTo(middle) < 200 * 200, $"seed {seed}: no sea in the middle");
            int sides = land.Select(p => ((p.X > sea.X), (p.Y > sea.Y), Math.Abs(p.X - sea.X) > Math.Abs(p.Y - sea.Y))).GroupBy(d => d).Count(g => g.Count() > 100);
            Assert.True(sides >= 6, $"seed {seed}: land on {sides} of 8 sides");
        }
    }

    [Fact]
    public void Twin_kingdoms_are_two_large_realms()
    {
        foreach (uint seed in new uint[] { 1, 2, 3, 4 })
        {
            GeneratedWorld world = WorldGenerator.Generate(new WorldSeed(seed), WorldGenSettings.Default with { Archetype = "twin-kingdoms" });
            IReadOnlyList<int> sizes = world.Land.LandmassSizes;
            Assert.True(sizes[1] > sizes.Sum() / 4, $"seed {seed}: landmasses {string.Join(", ", sizes.Take(3))}");
        }
    }
}

public class PrimitiveTests
{
    [Fact]
    public void Hill_peaks_at_start_and_falls_off_with_distance()
    {
        float[] elevation = new float[Mesh.RegionCount];
        int start = CellNear(100, 60);
        Heightmap.Hill(Mesh, elevation, new Pcg32(5, 5), start, height: 0.8f, decay: 0.9f);

        Assert.Equal(0.8f, elevation[start]);
        Assert.Equal(elevation.Max(), elevation[start]);
        Vec2 c = Mesh.RegionPosition(start);
        double Mean(double from, double to) => Enumerable.Range(0, Mesh.SolidRegionCount)
            .Where(r => Mesh.RegionPosition(r).DistanceSquaredTo(c) is var d && d >= from * from && d < to * to)
            .Average(r => elevation[r]);
        Assert.True(Mean(0, 15) > Mean(15, 30) && Mean(15, 30) > Mean(30, 45));
    }

    [Fact]
    public void Hill_leaves_boundary_untouched_and_clamps_to_one()
    {
        float[] elevation = new float[Mesh.RegionCount];
        for (int i = 0; i < 3; i++)
        {
            Heightmap.Hill(Mesh, elevation, new Pcg32(9, 9), CellNear(100, 60), height: 0.7f, decay: 0.98f);
        }
        Assert.All(elevation, e => Assert.InRange(e, 0f, 1f));
        Assert.All(Enumerable.Range(0, Mesh.BoundaryRegionCount), r => Assert.Equal(0f, elevation[r]));
    }

    [Fact]
    public void Plateau_has_a_flat_top_at_its_height()
    {
        float[] elevation = new float[Mesh.RegionCount];
        int start = CellNear(100, 60);
        Heightmap.Plateau(Mesh, elevation, new Pcg32(7, 7), start, height: 0.5f, decay: 0.9f);
        Assert.Equal(0.5f, elevation[start]);
        Assert.Equal(0.5f, elevation.Max());
        Assert.True(elevation.Count(e => e == 0.5f) > 30, "a broad flat top");
    }

    [Fact]
    public void Trough_cut_coast_to_coast_splits_a_landmass()
    {
        float[] elevation = new float[Mesh.RegionCount];
        Array.Fill(elevation, 0.5f, Mesh.BoundaryRegionCount, Mesh.SolidRegionCount - Mesh.BoundaryRegionCount);
        Assert.Single(Landmasses(Mesh, elevation));
        Heightmap.Trough(Mesh, elevation, new Pcg32(6, 6), CellNear(100, 0), CellNear(100, 120), depth: 0.9f, decay: 0.5f);
        Assert.Equal(2, Landmasses(Mesh, elevation).Count(size => size > 100));
    }

    [Fact]
    public void Pit_lowers_around_its_center()
    {
        float[] elevation = Enumerable.Repeat(0.5f, Mesh.RegionCount).ToArray();
        int center = CellNear(100, 60);
        Heightmap.Pit(Mesh, elevation, new Pcg32(2, 2), center, depth: 0.3f, decay: 0.8f);
        Assert.Equal(0.2f, elevation[center], 5);
        Assert.Equal(elevation.Min(), elevation[center]);
    }

    [Fact]
    public void Mask_keeps_the_center_and_fades_the_edges()
    {
        float[] elevation = Enumerable.Repeat(0.5f, Mesh.RegionCount).ToArray();
        Heightmap.Mask(Mesh, elevation, 200, 120, strength: 1);
        Assert.InRange(elevation[CellNear(100, 60)], 0.48f, 0.5f);
        Assert.True(elevation[CellNear(3, 60)] < 0.2f);
        Assert.True(elevation[CellNear(100, 2)] < 0.2f);
    }

    [Fact]
    public void Flood_leaves_the_asked_share_of_land()
    {
        float[] elevation = new float[Mesh.RegionCount];
        Heightmap.Hill(Mesh, elevation, new Pcg32(4, 4), CellNear(100, 60), height: 0.8f, decay: 0.95f);
        Heightmap.Flood(Mesh, elevation, land: 0.3f);
        Assert.Equal(0.3, elevation.Count(e => e > Heightmap.SeaLevel) / (double)(Mesh.SolidRegionCount - Mesh.BoundaryRegionCount), 2);
    }

    [Fact]
    public void Plates_raise_and_lower_land_near_their_edges_only()
    {
        float[] elevation = new float[Mesh.RegionCount];
        Array.Fill(elevation, 0.3f, Mesh.BoundaryRegionCount, Mesh.SolidRegionCount - Mesh.BoundaryRegionCount);
        List<int> melting = Tectonics.Plates(Mesh, elevation, new Pcg32(3, 3), 200, 120, count: 2, uplift: 0.4f);
        Assert.Contains(elevation, e => Math.Abs(e - 0.3f) > 0.05f);
        Assert.Contains(elevation, e => e == 0.3f);
        Assert.All(melting, r => Assert.True(elevation[r] >= 0.3f)); // volcanoes grow where plates close, never in a rift
    }

    [Fact]
    public void Erosion_keeps_the_coast_and_lets_every_region_drain_to_the_sea()
    {
        float[] elevation = new float[Mesh.RegionCount];
        Heightmap.Hill(Mesh, elevation, new Pcg32(4, 4), CellNear(100, 60), height: 0.8f, decay: 0.93f);
        Heightmap.Pit(Mesh, elevation, new Pcg32(5, 5), CellNear(110, 60), depth: 0.4f, decay: 0.7f);
        bool[] sea = Hydrology.Sea(Mesh, elevation);
        Erosion.Wash(Mesh, elevation, passes: 12, summit: 0.5f);
        Assert.Equal(sea, Hydrology.Sea(Mesh, elevation));

        // Big rivers run on gentler slopes than the streams that feed them.
        Hydrology water = Hydrology.Compute(Mesh, elevation);
        Assert.DoesNotContain(Water.Lake, water.Cover);
        double Slope(Func<float, bool> flux) => Enumerable.Range(0, water.Cover.Length)
            .Where(r => water.Cover[r] == Water.Land && water.Cover[water.Downstream[r]] == Water.Land && flux(water.Flux[r]))
            .Average(r => elevation[r] - elevation[water.Downstream[r]]);
        Assert.True(Slope(f => f > 10) < Slope(f => f < 2) / 2);
    }

    [Fact]
    public void Smooth_spreads_a_spike_over_its_neighbors()
    {
        float[] elevation = new float[Mesh.RegionCount];
        int spike = CellNear(100, 60);
        elevation[spike] = 1;
        int[] neighbors = Mesh.RegionsAround(spike);

        Heightmap.Smooth(Mesh, elevation, passes: 1);

        Assert.Equal(1f / (neighbors.Length + 1), elevation[spike], 5);
        Assert.All(neighbors, n => Assert.True(elevation[n] > 0));
        Assert.Equal(neighbors.Length + 1, elevation.Count(e => e > 0));
    }

    [Fact]
    public void Range_raises_a_connected_ridge_between_its_ends()
    {
        float[] elevation = new float[Mesh.RegionCount];
        int from = CellNear(30, 60), to = CellNear(170, 60);
        Heightmap.Range(Mesh, elevation, new Pcg32(3, 3), from, to, height: 0.5f, decay: 0.7f);
        Assert.Equal(0.5f, elevation[from]);
        Assert.Equal(0.5f, elevation[to]);
        // The ridge cells (exactly at full height) form one connected path from end to end.
        var ridge = new HashSet<int> { from };
        var queue = new Queue<int>([from]);
        while (queue.TryDequeue(out int r))
        {
            foreach (int n in Mesh.RegionsAround(r).Where(n => n < Mesh.SolidRegionCount && elevation[n] == 0.5f && ridge.Add(n)))
            {
                queue.Enqueue(n);
            }
        }
        Assert.Contains(to, ridge);
    }
}

public class TerrainMetricsTests
{
    private static readonly GeneratedWorld World = WorldGenerator.Generate(new WorldSeed(42));

    private static TerrainMetrics Covered(Water water)
    {
        Water[] cover = [.. World.Water.Cover.Select((_, r) => World.Mesh.IsBoundaryRegion(r) ? Water.Ocean : water)];
        return TerrainMetrics.Measure(World.Mesh, cover, Geography.Compute(World.Mesh, World.Elevation, cover).LandmassSizes);
    }

    [Fact]
    public void Measures_the_extremes_exactly()
    {
        Assert.Equal(new TerrainMetrics(0, 0, 0, 0, 0, 0), Covered(Water.Ocean));
        TerrainMetrics land = Covered(Water.Land);
        Assert.Equal((1.0, 1, 1.0, 0, 1.0, 0.0), (land.LandRatio, land.Landmasses, land.LargestShare, land.Slivers, land.EdgeContact, land.CoastComplexity));
    }

    [Theory]
    [InlineData(1u)]
    [InlineData(42u)]
    [InlineData(1337u)]
    public void Worlds_pass_the_terrain_gate_and_reroll_the_same_way(uint seed)
    {
        GeneratedWorld world = WorldGenerator.Generate(new WorldSeed(seed)), again = WorldGenerator.Generate(new WorldSeed(seed));
        TerrainMetrics m = TerrainMetrics.Measure(world.Mesh, world.Water.Cover, world.Land.LandmassSizes);
        Assert.Equal(m, world.TerrainRolls[^1]);
        Assert.Empty(m.Failures(world.Archetype));
        Assert.True(m.CoastComplexity > 2 * Math.Sqrt(Math.PI), $"{m}"); // no coast is smoother than a disc
        Assert.Equal(world.TerrainAttempts, again.TerrainAttempts);
        Assert.Equal(world.Elevation, again.Elevation);
        Assert.All(world.TerrainRolls.SkipLast(1), roll => Assert.NotEmpty(roll.Failures(world.Archetype)));
    }
}
