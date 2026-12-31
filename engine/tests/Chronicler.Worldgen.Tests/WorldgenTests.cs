using System.Text;
using Chronicler.Core;
using Chronicler.Core.Random;
using Chronicler.Geometry;
using static Chronicler.Worldgen.Tests.Fixture;

namespace Chronicler.Worldgen.Tests;

/// <summary>A small 200×120 mesh and helpers shared by the tests below.</summary>
internal static class Fixture
{
    public static readonly DualMesh Mesh = DualMeshBuilder.Build(
        BoundaryPoints.Generate(200, 120, 5),
        PoissonDiscSampler.Sample(new Pcg32(1, 1), 200, 120, 5));

    public static int CellNear(double x, double y) =>
        Enumerable.Range(Mesh.BoundaryRegionCount, Mesh.SolidRegionCount - Mesh.BoundaryRegionCount)
            .MinBy(r => Mesh.RegionPosition(r).DistanceSquaredTo(new Vec2(x, y)));

    /// <summary>Sizes (in cells) of the connected land areas, largest first.</summary>
    public static IReadOnlyList<int> Landmasses(DualMesh mesh, float[] elevation) =>
        Geography.Compute(mesh, elevation, [.. elevation.Take(mesh.SolidRegionCount).Select(e => e > Heightmap.SeaLevel ? Water.Land : Water.Ocean)]).LandmassSizes;
}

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
            var neighbors = new List<int>();
            foreach (Volcano v in world.Volcanoes)
            {
                neighbors.Clear();
                world.Mesh.RegionsAroundRegion(v.Region, neighbors); // flat summits are tilted by drainage epsilons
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
        var neighbors = new List<int>();
        Mesh.RegionsAroundRegion(spike, neighbors);

        Heightmap.Smooth(Mesh, elevation, passes: 1);

        Assert.Equal(1f / (neighbors.Count + 1), elevation[spike], 5);
        Assert.All(neighbors, n => Assert.True(elevation[n] > 0));
        Assert.Equal(neighbors.Count + 1, elevation.Count(e => e > 0));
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
        var neighbors = new List<int>();
        while (queue.TryDequeue(out int r))
        {
            neighbors.Clear();
            Mesh.RegionsAroundRegion(r, neighbors);
            foreach (int n in neighbors.Where(n => n < Mesh.SolidRegionCount && elevation[n] == 0.5f && ridge.Add(n)))
            {
                queue.Enqueue(n);
            }
        }
        Assert.Contains(to, ridge);
    }
}

public class GeographyTests
{
    [Fact]
    public void Landmasses_are_labelled_largest_first_and_only_ocean_is_unlabelled()
    {
        float[] elevation = new float[Mesh.RegionCount];
        var rng = new Pcg32(8, 8);
        Heightmap.Hill(Mesh, elevation, rng, CellNear(50, 60), 0.6f, 0.75f);
        Heightmap.Hill(Mesh, elevation, rng, CellNear(160, 60), 0.6f, 0.65f);
        Hydrology water = Hydrology.Compute(Mesh, elevation);
        Geography g = Geography.Compute(Mesh, elevation, water.Cover);

        Assert.Equal(2, g.LandmassSizes.Count);
        Assert.True(g.LandmassSizes[0] > g.LandmassSizes[1]);
        Assert.Equal(0, g.Landmass[CellNear(50, 60)]);
        Assert.Equal(1, g.Landmass[CellNear(160, 60)]);
        Assert.All(Enumerable.Range(0, water.Cover.Length), r => Assert.Equal(water.Cover[r] == Water.Ocean, g.Landmass[r] < 0));
    }

    [Fact]
    public void Coast_distance_is_one_on_the_coast_and_changes_by_at_most_one_per_step()
    {
        GeneratedWorld world = WorldGenerator.Generate(new WorldSeed(42));
        int[] d = world.Land.CoastDistance;
        Water[] cover = world.Water.Cover;
        var neighbors = new List<int>();
        for (int r = 0; r < d.Length; r++)
        {
            neighbors.Clear();
            world.Mesh.RegionsAroundRegion(r, neighbors);
            neighbors.RemoveAll(n => n >= d.Length);
            bool ocean = cover[r] == Water.Ocean;
            Assert.Equal(neighbors.Any(n => (cover[n] == Water.Ocean) != ocean), d[r] == 1);
            Assert.All(neighbors.Where(n => (cover[n] == Water.Ocean) == ocean), n => Assert.InRange(d[n] - d[r], -1, 1));
        }
    }

    [Theory]
    [MemberData(nameof(ArchetypeTests.Archetypes), MemberType = typeof(ArchetypeTests))]
    public void Coast_cleanup_sinks_specks_and_barely_changes_the_land(string archetype)
    {
        foreach (uint seed in new uint[] { 1, 2, 3, 4 })
        {
            GeneratedWorld world = WorldGenerator.Generate(new WorldSeed(seed), WorldGenSettings.Default with { Archetype = archetype });
            float[] raw = TerrainTemplate.Get(archetype).Apply(world.Mesh, WorldRng.Derive(seed, "terrain"), 1600, 1000).Elevation;
            float[] clean = (float[])raw.Clone();
            Geography.CleanCoast(world.Mesh, clean);

            int Land(float[] e) => e.Count(h => h > Heightmap.SeaLevel);
            Assert.InRange(Math.Abs(Land(clean) - Land(raw)), 0, Land(raw) * 0.08);
            Assert.All(Landmasses(world.Mesh, clean), size => Assert.True(size >= Geography.MinIslandCells));
        }
    }

    [Theory]
    [InlineData(1u)]
    [InlineData(7u)]
    [InlineData(42u)]
    [InlineData(1337u)]
    public void Ranges_are_whole_mountain_areas_largest_first_and_peak_at_their_highest(uint seed)
    {
        GeneratedWorld world = WorldGenerator.Generate(new WorldSeed(seed));
        Landform[] form = world.Land.Landforms;
        IReadOnlyList<MountainRange> ranges = world.Land.Ranges;
        Assert.NotEmpty(ranges);
        Assert.Equal(ranges.OrderByDescending(r => r.Regions.Length), ranges);
        var neighbors = new List<int>();
        foreach (MountainRange range in ranges)
        {
            Assert.InRange(range.Regions.Length, Geography.MinRangeCells, int.MaxValue);
            Assert.Equal(range.Regions.Max(r => world.Elevation[r]), world.Elevation[range.Peak]);
            foreach (int r in range.Regions)
            {
                Assert.Equal(Landform.Mountains, form[r]);
                neighbors.Clear();
                world.Mesh.RegionsAroundRegion(r, neighbors);
                Assert.All(neighbors.Where(n => n < form.Length && form[n] == Landform.Mountains), n => Assert.True(Array.BinarySearch(range.Regions, n) >= 0));
            }
        }
    }
}

public class TerrainDetailTests
{
    private static readonly TerrainDetail Detail = new(WorldGenerator.Generate(new WorldSeed(42)));
    private const int N = TerrainDetail.TileSize + (2 * TerrainTile.Border);

    [Theory]
    [InlineData(9999999u)]
    [InlineData(271828182u)] // both have a river point past the relief grid (found by the QA-004 gallery)
    public void Builds_for_worlds_whose_rivers_run_off_the_map(uint seed) =>
        Assert.NotNull(new TerrainDetail(WorldGenerator.Generate(new WorldSeed(seed))).Tile(0, 0, 0));

    [Fact]
    public void LowPlainsAwayFromTheSeaAreWetGroundNotBeach()
    {
        const int Z = 8, Size = TerrainDetail.TileSize;
        var detail = new TerrainDetail(WorldGenerator.Generate(new WorldSeed(3)));
        double size = detail.World.Settings.Width / (1 << Z);
        int far = (int)(1000 / (size / Size * 1250)), plains = 0;
        foreach (Delta delta in detail.World.Deltas)
        {
            TerrainTile tile = detail.Tile(Z, (int)(delta.Apex.X / size), (int)(delta.Apex.Y / size));
            for (int p = 0; p < tile.Cover.Length; p += 31)
            {
                (int x, int y) = (p % Size, p / Size);
                float metres = (tile.Elevation[TerrainTile.Inside(p)] - Heightmap.SeaLevel) * (float)TerrainDetail.MetresPerElevation;
                if (tile.Cover[p] != Water.Land || metres > 6 || tile.Rain[p] < 500 || Math.Min(Math.Min(x, y), Size - 1 - Math.Max(x, y)) < far
                    || Enumerable.Range(0, 4 * far * far).Any(n => tile.Cover[((y - far + (n / (2 * far))) * Size) + x - far + (n % (2 * far))] == Water.Ocean))
                {
                    continue;
                }
                plains++;
                Assert.True(tile.Hand[p] <= 4, $"beach at {metres} m with no sea within a kilometre, at ({x}, {y})");
            }
        }
        Assert.True(plains > 20, $"{plains} pixels of plain");
        Assert.NotNull(detail.Tile(13, (int)(32 * detail.World.Deltas[0].Apex.X / size), (int)(32 * detail.World.Deltas[0].Apex.Y / size)));
    }

    [Fact]
    public void Hills_cast_the_shadows_of_the_spurs_they_are_cut_into()
    {
        // A valley floor 200 m below the smooth hills the spurs are cut from.
        TerrainTile tile = new TerrainDetail(WorldGenerator.Generate(new WorldSeed(5))).Tile(12, 1087, 338);
        Assert.True(tile.Shadow.Count(s => s > 0.9) < 0.05 * tile.Shadow.Length);
    }

    [Fact]
    public void Brooks_run_downhill_in_beds_cut_to_their_water()
    {
        const int Z = 11;
        double wide = Detail.World.Settings.Width / (1 << Z);
        (int points, int level) = (0, 0);
        foreach (Vec2 at in new[] { new Vec2(544.7, 471.1), new Vec2(634.3, 484.1), new Vec2(815.5, 322.4), new Vec2(801.7, 570.1) })
        {
            TerrainTile tile = Detail.Tile(Z, (int)(at.X / wide), (int)(at.Y / wide));
            foreach (float[] run in tile.Brooks)
            {
                for (int k = 0; k < run.Length; k += TerrainDetail.BrookStride)
                {
                    Assert.True(k == 0 || run[k + 3] <= run[k + 3 - TerrainDetail.BrookStride], "a brook runs uphill");
                    Assert.True(k == 0 || run[k + 4] > run[k + 4 - TerrainDetail.BrookStride], "a brook turns back");
                    if (run[k + 2] > 0)
                    {
                        points++;
                        double x = ((int)(at.X / wide) + run[k]) * wide, y = ((int)(at.Y / wide) + run[k + 1]) * wide;
                        level += Math.Abs(Detail.SiteAt(x, y, close: true).Metres - run[k + 3]) < 0.2 ? 1 : 0; // but where one drops into another
                    }
                }
            }
        }
        Assert.True(level > 200 && level > 0.95 * points, $"{level} of {points} points of brook lie in their bed");
    }

    [Fact]
    public void Neighbouring_tiles_share_their_border()
    {
        TerrainTile left = Detail.Tile(5, 12, 9), right = Detail.Tile(5, 13, 9);
        foreach ((float[] a, float[] b) in new[] { (left.Elevation, right.Elevation), (left.Depth, right.Depth) })
        {
            for (int j = 0; j < N; j++)
            {
                // The left tile's last columns are the right tile's border, and the other way round.
                for (int i = 0; i < 2 * TerrainTile.Border; i++)
                {
                    Assert.Equal(a[(j * N) + TerrainDetail.TileSize + i], b[(j * N) + i], 4);
                }
            }
        }
    }

    [Theory]
    [InlineData(3u)]
    [InlineData(17u)] // its river has to turn aside
    [InlineData(12u)]
    public void Big_rivers_build_deltas_of_new_land_that_their_arms_cross_to_the_sea(uint seed)
    {
        var detail = new TerrainDetail(WorldGenerator.Generate(new WorldSeed(seed)));
        GeneratedWorld world = detail.World;
        Assert.NotEmpty(world.Deltas);
        Water CoverAt(double x, double y)
        {
            const int Z = 8;
            double pixel = world.Settings.Width / (1 << Z) / TerrainDetail.TileSize;
            int px = (int)(x / pixel), py = (int)(y / pixel);
            const int Size = TerrainDetail.TileSize;
            return detail.Tile(Z, px / Size, py / Size).Cover[(py % Size * Size) + (px % Size)];
        }
        var built = new List<(float Silt, double Away)>();
        foreach (Delta delta in world.Deltas.Take(2))
        {
            Assert.Contains(world.Rivers, r => r.Points.Chunk(Rivers.Stride).Any(p => p[0] == delta.Apex.X && p[1] == delta.Apex.Y));
            // The first arm is the river itself, straight to the sea region it ran into before it built land there.
            Vec2 sea = delta.Arms[0].To;
            Assert.Equal(sea, delta.Arms[1].From); // it runs on through the land it builds
            var spots = Enumerable.Range(0, 36).Select(k => new Vec2(sea.X + (k % 6) - 2.5, sea.Y + (k / 6) - 2.5));
            Assert.InRange(spots.Count(p => CoverAt(p.X, p.Y) == Water.Land), 18, 36);
            Assert.All(delta.Arms.Skip(2).Where((_, i) => i % 2 == 0), tip => Assert.Contains(world.Rivers, r => Math.Abs(r.Points[^4] - tip.To.X) < 0.01 && Math.Abs(r.Points[^3] - tip.To.Y) < 0.01));
            // The land it built, and no other, tells how far the delta had come by then: the farther out, the later.
            const int Coarse = 4, Side = TerrainDetail.TileSize;
            double size = world.Settings.Width / (1 << Coarse);
            (int left, int top) = ((int)((delta.Apex.X / size) - 0.5), (int)((delta.Apex.Y / size) - 0.5));
            foreach ((int column, int row) in new[] { (left, top), (left + 1, top), (left, top + 1), (left + 1, top + 1) })
            {
                TerrainTile tile = detail.Tile(Coarse, column, row);
                for (int p = 0; p < Side * Side; p++)
                {
                    var at = new Vec2((column + ((p % Side) / (double)Side)) * size, (row + (p / Side / (double)Side)) * size);
                    if (tile.Silt[p] > 0 && tile.Cover[p] == Water.Land && at.DistanceSquaredTo(delta.Apex) < 2.8 * delta.Radius * delta.Radius)
                    {
                        built.Add((tile.Silt[p], Math.Sqrt(at.DistanceSquaredTo(delta.Apex)) / delta.Radius));
                    }
                }
            }
        }
        Assert.All(built, b => Assert.InRange(b.Silt, 0, 1));
        Assert.True(built.Where(b => b.Away > 0.7).Average(b => b.Silt) > built.Where(b => b.Away < 0.5).Average(b => b.Silt) + 0.2);
    }

    [Theory]
    [InlineData(5)] // hills shade this tile from tiles far off here...
    [InlineData(8)] // ...and from three scales of steps here
    public void Hills_hide_the_sun_and_sky_without_seams_between_tiles(int z)
    {
        var detail = new TerrainDetail(WorldGenerator.Generate(new WorldSeed(3)));
        double size = detail.World.Settings.Width / (1 << z);
        const int Size = TerrainDetail.TileSize, Tiles = 3;
        Vec2 peak = detail.World.Mesh.RegionPosition(Enumerable.Range(0, detail.World.Water.Cover.Length).MaxBy(r => detail.World.Elevation[r]));
        (int left, int top) = ((int)(peak.X / size) - 1, (int)(peak.Y / size) - 1);
        TerrainTile[] tiles = [.. Enumerable.Range(0, Tiles * Tiles).Select(t => detail.Tile(z, left + (t % Tiles), top + (t / Tiles)))];
        foreach ((Func<TerrainTile, float[]> plane, float least, float most) in new (Func<TerrainTile, float[]>, float, float)[] { (t => t.Shadow, 0.03f, 0.5f), (t => t.Sky, 0.5f, 0.95f) })
        {
            float[] all = new float[Size * Tiles * Size * Tiles];
            for (int p = 0; p < all.Length; p++)
            {
                (int i, int j) = (p % (Size * Tiles), p / (Size * Tiles));
                all[p] = plane(tiles[(j / Size * Tiles) + (i / Size)])[(j % Size * Size) + (i % Size)];
            }
            Assert.InRange(all.Average(), least, most);
            // The step from column to column and row to row is no larger where tiles meet.
            double Step(int line) => Enumerable.Range(0, Size * Tiles).Average(k =>
                Math.Abs(all[(k * Size * Tiles) + line] - all[(k * Size * Tiles) + line - 1]) + Math.Abs(all[(line * Size * Tiles) + k] - all[((line - 1) * Size * Tiles) + k]));
            double worst = Enumerable.Range(1, (Size * Tiles) - 1).Where(line => line % Size != 0).Max(Step);
            Assert.All([Size, 2 * Size], line => Assert.InRange(Step(line), 0, worst));
        }
    }

    [Fact]
    public void Tiles_agree_with_the_world_map_away_from_coasts_and_show_lakes()
    {
        GeneratedWorld world = WorldGenerator.Generate(new WorldSeed(3)); // a continent with lakes
        var detail = new TerrainDetail(world);
        const int Z = 2;
        double pixel = world.Settings.Width / (1 << Z) / TerrainDetail.TileSize;
        var tiles = new Dictionary<(int, int), TerrainTile>();
        TerrainTile TileAt(int x, int y) => tiles.TryGetValue((x, y), out TerrainTile? t) ? t : tiles[(x, y)] = detail.Tile(Z, x, y);

        int checkedCells = 0, agree = 0;
        for (int r = world.Mesh.BoundaryRegionCount; r < world.Mesh.SolidRegionCount; r++)
        {
            if (world.Water.Cover[r] == Water.Lake || world.Land.CoastDistance[r] < 3)
            {
                continue;
            }
            Vec2 p = world.Mesh.RegionPosition(r);
            int px = (int)(p.X / pixel), py = (int)(p.Y / pixel);
            Water w = TileAt(px / TerrainDetail.TileSize, py / TerrainDetail.TileSize).Cover[((py % TerrainDetail.TileSize) * TerrainDetail.TileSize) + (px % TerrainDetail.TileSize)];
            checkedCells++;
            agree += w == world.Water.Cover[r] ? 1 : 0;
        }
        Assert.True(agree >= checkedCells * 0.99, $"{agree} of {checkedCells} cells agree");
        Assert.Contains(world.Water.Cover, c => c == Water.Lake);
        Assert.Contains(tiles.Values, t => t.Cover.Contains(Water.Lake));

        // Depth is measured from the sea or lake surface: positive under lakes, zero on land.
        foreach (TerrainTile t in tiles.Values)
        {
            for (int p = 0; p < t.Cover.Length; p++)
            {
                float depth = t.Depth[TerrainTile.Inside(p)];
                Assert.True(t.Cover[p] == Water.Land ? depth == 0 : t.Cover[p] == Water.Ocean ? depth >= 0 : depth > 0);
            }
        }
    }

    [Fact]
    public void Rivers_flow_in_beds_cut_to_their_surface()
    {
        // At zoom 10 a pixel is ~7.6 m, so the pixel under a course point is inside even a 15 m source stream.
        const int Z = 10;
        double size = Detail.World.Settings.Width / (1 << Z), pixel = size / TerrainDetail.TileSize;
        foreach (River river in Detail.World.Rivers.Take(40))
        {
            int k = (river.Points.Length / Rivers.Stride / 2) * Rivers.Stride;
            double x = river.Points[k], y = river.Points[k + 1];
            int tx = (int)(x / size), ty = (int)(y / size);
            int p = ((int)((y - (ty * size)) / pixel) * TerrainDetail.TileSize) + (int)((x - (tx * size)) / pixel);
            TerrainTile tile = Detail.Tile(Z, tx, ty);
            float bed = tile.Elevation[TerrainTile.Inside(p)];
            Assert.True(bed <= (float)river.Points[k + 3], $"bed {bed} above the surface {river.Points[k + 3]} at ({x}, {y})");

            // The river is the drainage there: in its water, at most a metre above it. Only a bay that reaches up its
            // course has none: no river drains the open sea.
            Assert.Equal(0, tile.Bank[p]);
            Assert.True(tile.Hand[p] <= 1 || (tile.Cover[p] == Water.Ocean && float.IsPositiveInfinity(tile.Hand[p])), $"{tile.Hand[p]} m at ({x}, {y})");
        }
    }

    [Fact]
    public void Rain_follows_the_climate_and_banks_end_at_their_reach()
    {
        GeneratedWorld world = Detail.World;
        const int Z = 3;
        double pixel = world.Settings.Width / (1 << Z) / TerrainDetail.TileSize;
        var errors = new List<double>();
        for (int r = world.Mesh.BoundaryRegionCount; r < world.Mesh.SolidRegionCount; r += 7)
        {
            Vec2 site = world.Mesh.RegionPosition(r);
            int px = (int)(site.X / pixel), py = (int)(site.Y / pixel);
            if (py / TerrainDetail.TileSize != 1 || px / TerrainDetail.TileSize > 2)
            {
                continue;
            }
            TerrainTile tile = Detail.Tile(Z, px / TerrainDetail.TileSize, 1);
            int p = ((py % TerrainDetail.TileSize) * TerrainDetail.TileSize) + (px % TerrainDetail.TileSize);
            errors.Add(Math.Abs(tile.Rain[p] - world.Climate.Rainfall[r]) / Math.Max(100, world.Climate.Rainfall[r]));
            Assert.True(tile.Bank[p] <= TerrainTile.BankReach || double.IsPositiveInfinity(tile.Bank[p]));
        }
        errors.Sort();
        Assert.True(errors.Count > 100 && errors[errors.Count / 2] < 0.1, $"median rain error {errors[errors.Count / 2]:P0}");
    }
}

public class MountainReliefTests
{
    [Theory]
    [InlineData(1)]
    [InlineData(7)]
    [InlineData(42)]
    [InlineData(1337)]
    public void Mountains_have_at_least_800_m_of_local_relief(uint seed)
    {
        // Local relief: the highest minus the lowest ground within 2.5 km of a point, at 122 m pixels (zoom 6), around
        // up to 40 mountain cells spread through the list. The median must reach 800 m (WG-020: ranges, not domes).
        var detail = new TerrainDetail(WorldGenerator.Generate(new WorldSeed(seed)));
        GeneratedWorld world = detail.World;
        const int Z = 6, N = TerrainDetail.TileSize + (2 * TerrainTile.Border), Reach = 20;
        double size = world.Settings.Width / (1 << Z), pixel = size / TerrainDetail.TileSize;
        int[] mountains = [.. Enumerable.Range(0, world.Mesh.SolidRegionCount).Where(r => world.Land.Landforms[r] == Landform.Mountains)];
        var reliefs = new List<double>();
        for (int k = 0; k < mountains.Length; k += Math.Max(1, mountains.Length / 40))
        {
            Vec2 p = world.Mesh.RegionPosition(mountains[k]);
            int tx = (int)(p.X / size), ty = (int)(p.Y / size);
            TerrainTile tile = detail.Tile(Z, tx, ty);
            int ci = (int)((p.X - (tx * size)) / pixel) + TerrainTile.Border, cj = (int)((p.Y - (ty * size)) / pixel) + TerrainTile.Border;
            double high = double.MinValue, low = double.MaxValue;
            for (int j = Math.Max(0, cj - Reach); j <= Math.Min(N - 1, cj + Reach); j++)
            {
                for (int i = Math.Max(0, ci - Reach); i <= Math.Min(N - 1, ci + Reach); i++)
                {
                    high = Math.Max(high, tile.Elevation[(j * N) + i]);
                    low = Math.Min(low, tile.Elevation[(j * N) + i]);
                }
            }
            reliefs.Add((high - low) * TerrainDetail.MetresPerElevation);
        }
        reliefs.Sort();
        double median = reliefs[reliefs.Count / 2];
        Assert.True(median >= 800, $"median local relief {median:F0} m over {reliefs.Count} mountain cells");
    }

    [Theory]
    [InlineData(3)]
    [InlineData(21)]
    [InlineData(1337)]
    public void Mountains_have_cliffs_and_differ_from_place_to_place(uint seed)
    {
        // At 7.6 m pixels (zoom 10), around up to 40 mountain cells: the share of the ground steeper than 50° (WG-030). Some
        // of it is cliff in every world, but nowhere near all: the craggiest tenth of places have far more than the calmest half.
        var detail = new TerrainDetail(WorldGenerator.Generate(new WorldSeed(seed)));
        GeneratedWorld world = detail.World;
        const int Z = 10, N = TerrainDetail.TileSize + (2 * TerrainTile.Border);
        double size = world.Settings.Width / (1 << Z), across = 2 * size / TerrainDetail.TileSize * TerrainDetail.KilometresPerUnit * 1000;
        int[] mountains = [.. Enumerable.Range(0, world.Mesh.SolidRegionCount).Where(r => world.Land.Landforms[r] == Landform.Mountains)];
        var shares = new List<double>();
        for (int k = 0; k < mountains.Length; k += Math.Max(1, mountains.Length / 40))
        {
            Vec2 p = world.Mesh.RegionPosition(mountains[k]);
            float[] e = detail.Tile(Z, (int)(p.X / size), (int)(p.Y / size)).Elevation;
            int cliffs = 0;
            for (int n = N + 1; n < e.Length - N - 1; n += n % N == N - 2 ? 3 : 1)
            {
                double dx = e[n + 1] - e[n - 1], dy = e[n + N] - e[n - N];
                cliffs += Math.Sqrt((dx * dx) + (dy * dy)) * TerrainDetail.MetresPerElevation > 1.19 * across ? 1 : 0;
            }
            shares.Add((double)cliffs / e.Length);
        }
        shares.Sort();
        double mean = shares.Average(), calm = shares[shares.Count / 2], craggy = shares[shares.Count * 9 / 10];
        Assert.True(mean is > 0.04 and < 0.15 && craggy - calm > 0.1, $"cliffs: {mean:P1} of the ground, {calm:P1} to {craggy:P1} by place");
    }

    [Fact]
    public void Summits_stand_above_the_ground_around_them()
    {
        var detail = new TerrainDetail(WorldGenerator.Generate(new WorldSeed(21)));
        const int Z = 11, Side = TerrainDetail.TileSize + (2 * TerrainTile.Border);
        double size = detail.World.Settings.Width / (1 << Z), pixel = size / TerrainDetail.TileSize;
        foreach (MountainRange range in detail.World.Land.Ranges)
        {
            Vec2 site = detail.World.Mesh.RegionPosition(range.Peak);
            (double x, double y, double metres) = detail.Summit(site.X, site.Y);
            (int column, int row) = ((int)(x / size), (int)(y / size));
            float[] e = detail.Tile(Z, column, row).Elevation;
            int at = (((int)((y - (row * size)) / pixel) + TerrainTile.Border) * Side) + (int)((x - (column * size)) / pixel) + TerrainTile.Border;
            Assert.InRange((e[at] - Heightmap.SeaLevel) * TerrainDetail.MetresPerElevation, metres - 80, metres + 80); // give or take crags
            Assert.True((e.Max() - Heightmap.SeaLevel) * TerrainDetail.MetresPerElevation < metres + 80);
        }
    }

    // Metres above the sea at a point of the map, from the tiles of zoom 11 (4 m a pixel).
    private static Func<double, double, double> Heights(TerrainDetail detail)
    {
        const int Z = 11, Side = TerrainDetail.TileSize + (2 * TerrainTile.Border);
        double size = detail.World.Settings.Width / (1 << Z);
        var tiles = new Dictionary<(int Column, int Row), TerrainTile>();
        return (x, y) =>
        {
            (int column, int row) = ((int)(x / size), (int)(y / size));
            (int i, int j) = ((int)((x - (column * size)) / size * TerrainDetail.TileSize), (int)((y - (row * size)) / size * TerrainDetail.TileSize));
            if (!tiles.TryGetValue((column, row), out TerrainTile? tile))
            {
                tiles[(column, row)] = tile = detail.Tile(Z, column, row);
            }
            float e = tile.Elevation[((j + TerrainTile.Border) * Side) + i + TerrainTile.Border];
            return (e - Heightmap.SeaLevel) * TerrainDetail.MetresPerElevation;
        };
    }

    [Fact]
    public void Volcanoes_are_steep_cones_with_a_crater()
    {
        // The middle of the crater lies well below the rim all around, and the flanks fall away from it on most sides.
        int seen = 0;
        foreach (uint seed in new uint[] { 1, 3, 12 })
        {
            var detail = new TerrainDetail(WorldGenerator.Generate(new WorldSeed(seed)));
            Func<double, double, double> Metres = Heights(detail);
            foreach ((double x, double y, double metres) in detail.Volcanoes)
            {
                (int east, int south)[] ways = [(1, 0), (0, 1), (-1, 0), (0, -1)];
                double floor = Metres(x, y);
                double rim = ways.Min(way => Enumerable.Range(25, 20).Max(off => Metres(x + (way.east * off / 100.0), y + (way.south * off / 100.0)))); // 310 to 550 m out
                double foot = ways.Average(way => Metres(x + (way.east * 2), y + (way.south * 2))); // 2.5 km out
                Assert.True(rim - floor > 100 && metres - foot > 400, $"seed {seed}: floor {floor:F0}, lowest rim {rim:F0}, top {metres:F0}, foot {foot:F0} m");
                seen++;
            }
        }
        Assert.Equal(5, seen);
    }

    [Fact]
    public void Lava_runs_down_the_flanks_and_never_uphill()
    {
        foreach (uint seed in new uint[] { 1, 3 })
        {
            var detail = new TerrainDetail(WorldGenerator.Generate(new WorldSeed(seed)));
            (double x, double y, _) = detail.Volcanoes.First();
            List<List<Vec2>> flows = detail.LavaFlows(0);
            Func<double, double, double> metres = Heights(detail);
            Assert.InRange(flows.Count, 2, 6);
            foreach (List<Vec2> flow in flows)
            {
                Assert.True(flow[0].DistanceSquaredTo(new Vec2(x, y)) < flow[^1].DistanceSquaredTo(new Vec2(x, y)));
                double[] heights = [.. flow.Select(at => metres(at.X, at.Y))];
                Assert.All(heights.Zip(heights.Skip(10)), pair => Assert.True(pair.Second < pair.First, $"{pair}")); // 400 m on: the course knows nothing of small bumps
            }
        }
    }

    [Theory]
    [InlineData(3, 8, 4)] // glaciers
    [InlineData(7, 10, 4)] // high mountains without: ice that filled their side valleys showed only close up
    public void Close_up_there_is_as_much_ice_as_from_afar(uint seed, int column, int row)
    {
        var detail = new TerrainDetail(WorldGenerator.Generate(new WorldSeed(seed)));
        double Share(int finer)
        {
            int side = 1 << finer, iced = 0;
            for (int n = 0; n < side * side; n++)
            {
                iced += detail.Tile(4 + finer, (column * side) + (n % side), (row * side) + (n / side)).Ice.Count(metres => metres > 0);
            }
            return iced / (double)(side * side * TerrainDetail.TileSize * TerrainDetail.TileSize);
        }
        Assert.Equal(Share(0), Share(2), 0.02);
    }

    [Fact]
    public void Ice_does_not_fill_a_wide_hollow_to_its_brim()
    {
        TerrainTile plain = new TerrainDetail(WorldGenerator.Generate(new WorldSeed(123456), WorldGenSettings.Default with { Archetype = "highland-heart" })).Tile(5, 15, 10); // cold tablelands
        Assert.InRange(plain.Ice.Count(metres => metres > 0) / (double)plain.Ice.Length, 0, 0.1); // it was 0.8
    }

    [Fact]
    public void Glaciers_fill_valleys_from_the_snow_down_to_where_they_melt()
    {
        var detail = new TerrainDetail(WorldGenerator.Generate(new WorldSeed(3)));
        const int Z = 6;
        double size = detail.World.Settings.Width / (1 << Z), pixel = size / TerrainDetail.TileSize;
        int iced = 0, lowest = int.MaxValue, stripes = 0;
        for (int x = 50; x <= 52; x++)
        {
            for (int y = 22; y <= 26; y++)
            {
                TerrainTile tile = detail.Tile(Z, x, y);
                for (int p = 0; p < tile.Ice.Length; p++)
                {
                    if (tile.Ice[p] <= 0)
                    {
                        continue;
                    }
                    double down = ((y * size) + ((p / TerrainDetail.TileSize) * pixel)) / detail.World.Settings.Height;
                    double metres = (tile.Elevation[TerrainTile.Inside(p)] - Heightmap.SeaLevel) * TerrainDetail.MetresPerElevation;
                    Assert.Equal(Water.Land, tile.Cover[p]); // nothing but ice lies there
                    Assert.True(double.IsPositiveInfinity(tile.Bank[p]) && metres > 0);
                    lowest = Math.Min(lowest, (int)(metres - detail.World.Climate.Snowline(down)));
                    stripes += tile.Sand[p] > 0.5 && metres < detail.World.Climate.Snowline(down) ? 1 : 0;
                    iced++;
                }
            }
        }
        Assert.InRange(iced / (15.0 * TerrainDetail.TileSize * TerrainDetail.TileSize), 0.05, 0.4);
        Assert.InRange(lowest, -1700, -700); // its tongues reach far below the snowline
        Assert.InRange(stripes / (double)iced, 0.005, 0.15);
    }

    [Fact]
    public void Spurs_and_side_valleys_run_down_the_mountains()
    {
        // At 30 m pixels (zoom 8), around mountain cells of three worlds: the ground's curvature across the slope (spurs with
        // valleys between them) outweighs its curvature down the slope, in the median (WG-035). Curvature is the second
        // difference over 8 pixels; the slope's direction comes from the tile's elevation 60 pixels either side.
        // One world's median strays by 0.05 either way, so they are taken together.
        const int Z = 8, N = TerrainDetail.TileSize + (2 * TerrainTile.Border), C = N / 2, S = 8;
        var ratios = new List<double>();
        foreach (uint seed in new uint[] { 7, 21, 42 })
        {
            var detail = new TerrainDetail(WorldGenerator.Generate(new WorldSeed(seed)));
            GeneratedWorld world = detail.World;
            double size = world.Settings.Width / (1 << Z);
            int[] mountains = [.. Enumerable.Range(0, world.Mesh.SolidRegionCount).Where(r => world.Land.Landforms[r] == Landform.Mountains)];
            for (int k = 0; k < mountains.Length; k += Math.Max(1, mountains.Length / 60))
            {
                Vec2 p = world.Mesh.RegionPosition(mountains[k]);
                float[] e = detail.Tile(Z, (int)(p.X / size), (int)(p.Y / size)).Elevation;
                double E(double i, double j) => e[((int)Math.Round(j) * N) + (int)Math.Round(i)];
                double dx = E(C + 60, C) - E(C - 60, C), dy = E(C, C + 60) - E(C, C - 60), length = Math.Sqrt((dx * dx) + (dy * dy));
                (dx, dy) = (dx / length, dy / length);
                double across = 0, along = 0;
                for (int j = C - 50; j <= C + 50; j += 2)
                {
                    for (int i = C - 50; i <= C + 50; i += 2)
                    {
                        along += Math.Abs(E(i + (S * dx), j + (S * dy)) - (2 * E(i, j)) + E(i - (S * dx), j - (S * dy)));
                        across += Math.Abs(E(i - (S * dy), j + (S * dx)) - (2 * E(i, j)) + E(i + (S * dy), j - (S * dx)));
                    }
                }
                ratios.Add(across / along);
            }
        }
        ratios.Sort();
        double median = ratios[ratios.Count / 2];
        Assert.True(median >= 1.15, $"median across / along curvature {median:F2} over {ratios.Count} mountain cells");
    }
}

public class WatersTests
{
    [Fact]
    public void The_sea_parts_where_it_narrows_into_seas_bays_and_straits()
    {
        // A band of land across the map, with a strait through it, widest in the middle, and a round bay in its southern coast.
        const double Size = 1000;
        DualMesh mesh = DualMeshBuilder.Build(BoundaryPoints.Generate(Size, Size, 14), PoissonDiscSampler.Sample(new Pcg32(1, 1), Size, Size, 14));
        static bool Dry(Vec2 p) => p.Y is > 400 and < 700 && Math.Abs(p.X - 250) > 70 - (0.35 * Math.Abs(p.Y - 550))
            && ((p.X - 700) * (p.X - 700)) + ((p.Y - 580) * (p.Y - 580)) > 90 * 90 && (p.Y < 580 || Math.Abs(p.X - 700) > 30);
        Water[] cover = [.. Enumerable.Range(0, mesh.SolidRegionCount).Select(r => !mesh.IsBoundaryRegion(r) && Dry(mesh.RegionPosition(r)) ? Water.Land : Water.Ocean)];
        int[] landmass = [.. cover.Select((c, r) => c == Water.Ocean ? -1 : mesh.RegionPosition(r).X < 250 ? 1 : 0)];
        WaterBody[] waters = [.. Waters.Find(mesh, cover, landmass)];
        Assert.Equal([WaterKind.Sea, WaterKind.Sea, WaterKind.Bay, WaterKind.Strait], waters.Select(w => w.Kind));
        Assert.All(waters[2].Heart, r => Assert.InRange(mesh.RegionPosition(r).X, 600, 800));
    }
}

public class PoolTests
{
    [Fact]
    public void Water_drawn_as_open_sea_reaches_the_open_sea()
    {
        // Around a delta of seed 5 (62 km wide, 60 m pixels): sea that does not reach the edge of the view is a lake, or a
        // lagoon of the delta, which drains (WG-036). Pools behind a bar or a mouth
        // narrower than the traced grid (375 m) slip through, 24 km² of them beside its second delta.
        var detail = new TerrainDetail(WorldGenerator.Generate(new WorldSeed(5)));
        const int Z = 7, Tiles = 4, Side = Tiles * TerrainDetail.TileSize;
        double size = detail.World.Settings.Width / (1 << Z);
        Vec2 apex = detail.World.Deltas[0].Apex;
        (int left, int top) = ((int)(apex.X / size) - (Tiles / 2), (int)(apex.Y / size) - (Tiles / 2));
        bool[] sea = new bool[Side * Side], open = new bool[sea.Length];
        for (int tile = 0; tile < Tiles * Tiles; tile++)
        {
            TerrainTile t = detail.Tile(Z, left + (tile % Tiles), top + (tile / Tiles));
            for (int p = 0; p < t.Cover.Length; p++)
            {
                int n = (((tile / Tiles * TerrainDetail.TileSize) + (p / TerrainDetail.TileSize)) * Side) + (tile % Tiles * TerrainDetail.TileSize) + (p % TerrainDetail.TileSize);
                (sea[n], open[n]) = (t.Cover[p] == Water.Ocean, t.Hand[p] > 50);
            }
        }
        var reached = new Stack<int>(Enumerable.Range(0, sea.Length).Where(n => sea[n] && (n < Side || n >= sea.Length - Side || n % Side is 0 or Side - 1)));
        Assert.NotEmpty(reached);
        while (reached.TryPop(out int n))
        {
            if (sea[n])
            {
                (sea[n], open[n]) = (false, false);
                foreach (int m in new[] { n - 1, n + 1, n - Side, n + Side })
                {
                    if (m >= 0 && m < sea.Length && (m % Side == n % Side || m / Side == n / Side))
                    {
                        reached.Push(m);
                    }
                }
            }
        }
        int pools = open.Where((drawn, n) => drawn && sea[n]).Count();
        Assert.True(pools < 100, $"{pools} pixels of open sea that land shuts off"); // 35,277 without IsPool
    }
}

public class RiverValleyTests
{
    [Fact]
    public void A_river_that_drops_steeply_falls_over_a_lip()
    {
        // At the three highest falls of a world, water drops at least two fifths of the way within some 11 m.
        var detail = new TerrainDetail(WorldGenerator.Generate(new WorldSeed(6)));
        double size = detail.World.Settings.Width / (1 << TerrainDetail.MaxZoom);
        int side = TerrainDetail.TileSize + (2 * TerrainTile.Border);
        var falls = detail.World.Rivers.SelectMany((river, r) => Enumerable.Range(0, detail.RiverSurfaces[r].Length - 1).Select(k =>
            (Metres: (detail.RiverSurfaces[r][k] - detail.RiverSurfaces[r][k + 1]) * TerrainDetail.MetresPerElevation, X: river.Points[k * Rivers.Stride], Y: river.Points[(k * Rivers.Stride) + 1])));
        foreach ((double metres, double x, double y) in falls.OrderByDescending(fall => fall.Metres).Take(3))
        {
            TerrainTile tile = detail.Tile(TerrainDetail.MaxZoom, (int)(x / size), (int)(y / size));
            double steepest = Enumerable.Range(0, tile.Bank.Length).Where(p => tile.Bank[p] == 0).Select(p => TerrainTile.Inside(p))
                .Max(n => new[] { 8, -8, 8 * side, -8 * side }.Max(step => tile.Elevation[n] - tile.Elevation[n + step])) * TerrainDetail.MetresPerElevation;
            Assert.True(metres > 20 && steepest > 0.4 * metres, $"{steepest:F0} of {metres:F0} m at {x:F2},{y:F2}");
        }
    }

    [Theory]
    [InlineData(1)]
    [InlineData(42)]
    public void Rivers_are_the_lowest_line_of_their_valleys(uint seed)
    {
        // Across each course, the valley walls 375 m to either side stand above the river's bed two bends downstream (the
        // lowest the meander belt there can be; within 2.5 m, as floodplains are flat), unless they are the sea, lake or
        // coastal flats the river runs into. Near its end a river meets the lower water it joins, so that is left out.
        // One point in a hundred may lie lower: beside a spring no valley is cut yet, and lowland rivers run some metres above
        // the basins next to them (409 of 411 points held in world 42, taken twice as close).
        var detail = new TerrainDetail(WorldGenerator.Generate(new WorldSeed(seed)));
        const int Z = 10;
        double size = detail.World.Settings.Width / (1 << Z), pixel = size / TerrainDetail.TileSize, offset = 0.3;
        var tiles = new Dictionary<(int, int), TerrainTile>();
        (float Elevation, Water Cover) At(double x, double y)
        {
            int tx = (int)(x / size), ty = (int)(y / size);
            int p = ((int)((y - (ty * size)) / pixel) * TerrainDetail.TileSize) + (int)((x - (tx * size)) / pixel);
            if (!tiles.TryGetValue((tx, ty), out TerrainTile? tile))
            {
                tiles[(tx, ty)] = tile = detail.Tile(Z, tx, ty);
            }
            return (tile.Elevation[TerrainTile.Inside(p)], tile.Cover[p]);
        }
        int checkedPoints = 0, lowest = 0;
        foreach (River river in detail.World.Rivers)
        {
            double[] p = river.Points;
            for (int k = Rivers.Stride; k + (12 * Rivers.Stride) < p.Length; k += 240 * Rivers.Stride)
            {
                double dx = p[k + Rivers.Stride] - p[k - Rivers.Stride], dy = p[k + Rivers.Stride + 1] - p[k - Rivers.Stride + 1];
                double length = Math.Sqrt((dx * dx) + (dy * dy));
                if (Math.Abs(p[k] - p[^4]) + Math.Abs(p[k + 1] - p[^3]) < 0.8)
                {
                    continue;
                }
                (double nx, double ny) = (-dy / length * offset, dx / length * offset);
                float bed = At(p[k + (12 * Rivers.Stride)], p[k + (12 * Rivers.Stride) + 1]).Elevation;
                bool Above((float Elevation, Water Cover) side) => side.Cover != Water.Land || side.Elevation <= Heightmap.SeaLevel || side.Elevation >= bed - 0.0005;
                checkedPoints++;
                lowest += Above(At(p[k] + nx, p[k + 1] + ny)) && Above(At(p[k] - nx, p[k + 1] - ny)) ? 1 : 0;
            }
        }
        Assert.True(lowest >= 0.99 * checkedPoints, $"{lowest} of {checkedPoints} points");
    }

    [Theory]
    [InlineData(21)]
    [InlineData(1337)]
    public void Brooks_run_through_low_country_and_keep_little_of_it_wet(uint seed)
    {
        // At 61 m pixels (zoom 7), around up to 30 cells of rainy low country: 2 to 30% of the land lies within 6 m of its
        // brook or river, and on the whole it is lower than the land around (WG-032).
        var detail = new TerrainDetail(WorldGenerator.Generate(new WorldSeed(seed)));
        GeneratedWorld world = detail.World;
        const int Z = 7;
        double size = world.Settings.Width / (1 << Z);
        int[] plains = [.. Enumerable.Range(0, world.Mesh.SolidRegionCount).Where(r => world.Land.Landforms[r] == Landform.Plains && world.Climate.Rainfall[r] > 500)];
        int land = 0, wet = 0;
        double all = 0, low = 0;
        for (int k = 0; k < plains.Length; k += Math.Max(1, plains.Length / 30))
        {
            Vec2 at = world.Mesh.RegionPosition(plains[k]);
            TerrainTile tile = detail.Tile(Z, (int)(at.X / size), (int)(at.Y / size));
            for (int p = 0; p < tile.Cover.Length; p++)
            {
                double metres = (tile.Elevation[TerrainTile.Inside(p)] - Heightmap.SeaLevel) * TerrainDetail.MetresPerElevation;
                bool near = tile.Hand[p] < 6;
                (land, all) = tile.Cover[p] == Water.Land ? (land + 1, all + metres) : (land, all);
                (wet, low) = tile.Cover[p] == Water.Land && near ? (wet + 1, low + metres) : (wet, low);
            }
        }
        Assert.InRange((double)wet / land, 0.02, 0.3);
        Assert.True(low / wet < all / land, $"wet land at {low / wet:F0} m, all at {all / land:F0} m");
    }

    [Fact]
    public void Some_shores_are_cliffs_and_most_are_low()
    {
        var heights = new List<double>(); // of the ground 60 m or less from a shore
        foreach (uint seed in new uint[] { 3, 7, 12, 42 })
        {
            GeneratedWorld world = WorldGenerator.Generate(new WorldSeed(seed));
            var detail = new TerrainDetail(world);
            foreach (int r in Enumerable.Range(0, world.Mesh.SolidRegionCount).Where(r => r % 3 == 0 && world.Water.Cover[r] == Water.Land))
            {
                (Vec2 land, Vec2 sea) = (world.Mesh.RegionPosition(r), new Vec2(world.Mesh.RegionPosition(r).X + 5, world.Mesh.RegionPosition(r).Y));
                if (!detail.SiteAt(land.X, land.Y).Dry || detail.SiteAt(sea.X, sea.Y) is not { Dry: false, Metres: 0 })
                {
                    continue;
                }
                for (int k = 0; k < 16; k++)
                {
                    var middle = new Vec2((land.X + sea.X) / 2, land.Y);
                    (land, sea) = detail.SiteAt(middle.X, middle.Y).Dry ? (middle, sea) : (land, middle);
                }
                heights.Add(Enumerable.Range(1, 6).Max(k => detail.SiteAt(land.X - (0.008 * k), land.Y) is { Dry: true } site ? site.Metres : 0));
            }
        }
        (double cliffs, double low) = (heights.Count(h => h > 40) / (double)heights.Count, heights.Count(h => h < 20) / (double)heights.Count);
        Assert.True(cliffs is > 0.04 and < 0.35 && low is > 0.5 and < 0.95, $"{cliffs:P0} of {heights.Count} shores are cliffs, {low:P0} low");
    }

    [Theory]
    [InlineData(3)]
    [InlineData(21)]
    public void Deserts_have_dunes_steep_in_the_lee_and_rock_walls(uint seed)
    {
        // At 15 m pixels (zoom 9), around 60 cells of desert plain: a tenth to three quarters of them sandy, dunes falling
        // more steeply than they rise along the wind, and up to 5% of the rest standing in walls (WG-034).
        var detail = new TerrainDetail(WorldGenerator.Generate(new WorldSeed(seed)));
        GeneratedWorld world = detail.World;
        const int Z = 9, Side = TerrainDetail.TileSize + (2 * TerrainTile.Border);
        double size = world.Settings.Width / (1 << Z), run = 2 * size / TerrainDetail.TileSize * TerrainDetail.KilometresPerUnit * 1000;
        int[] deserts = [.. Enumerable.Range(0, world.Mesh.SolidRegionCount).Where(r => world.Biomes[r] == Biome.Desert && world.Land.Landforms[r] == Landform.Plains)];
        int land = 0, sandy = 0, rises = 0, falls = 0, walls = 0;
        for (int k = 0; k < deserts.Length; k += Math.Max(1, deserts.Length / 60))
        {
            Vec2 at = world.Mesh.RegionPosition(deserts[k]);
            TerrainTile tile = detail.Tile(Z, (int)(at.X / size), (int)(at.Y / size));
            for (int p = 0; p < tile.Cover.Length; p++)
            {
                if (tile.Cover[p] != Water.Land)
                {
                    continue;
                }
                int n = TerrainTile.Inside(p);
                double east = (tile.Elevation[n + 1] - tile.Elevation[n - 1]) * TerrainDetail.MetresPerElevation / run;
                double south = (tile.Elevation[n + Side] - tile.Elevation[n - Side]) * TerrainDetail.MetresPerElevation / run;
                double along = (east * world.Climate.Wind.X) + (south * world.Climate.Wind.Y);
                bool sand = tile.Sand[p] > 0.5;
                land++;
                sandy += sand ? 1 : 0;
                (rises, falls) = (rises + (sand && along > 0.35 ? 1 : 0), falls + (sand && along < -0.35 ? 1 : 0));
                walls += !sand && (east * east) + (south * south) > 1 ? 1 : 0;
            }
        }
        Assert.InRange((double)sandy / land, 0.1, 0.75);
        Assert.True(falls > 3 * rises, $"{falls} steep falls, {rises} steep rises");
        Assert.InRange((double)walls / land, 0.0005, 0.05);
    }

    [Theory]
    [InlineData(1)]
    [InlineData(42)]
    public void Ground_level_with_a_river_lies_beside_its_water(uint seed)
    {
        // Around every twelfth point of the eight longest courses, 40 pixels either way at 30 m pixels (zoom 8): under
        // 2% of the land lies within 1 m of a river's surface yet over 150 m from its water (HYD-010: where valleys met,
        // the higher tributary's surface made discs of 'river level' ground that drew as fen; that was over half). Deltas are
        // left out: they are marsh.
        var detail = new TerrainDetail(WorldGenerator.Generate(new WorldSeed(seed)));
        const int Z = 8, Reach = 40;
        double size = detail.World.Settings.Width / (1 << Z), pixel = size / TerrainDetail.TileSize;
        var tiles = new Dictionary<(int, int), TerrainTile>();
        int land = 0, stray = 0, silt = 0;
        foreach (River river in detail.World.Rivers.OrderByDescending(r => r.Points.Length).Take(8))
        {
            for (int k = 0; k < river.Points.Length; k += 12 * Rivers.Stride)
            {
                for (int j = -Reach; j <= Reach; j += 2)
                {
                    for (int i = -Reach; i <= Reach; i += 2)
                    {
                        double x = river.Points[k] + (i * pixel), y = river.Points[k + 1] + (j * pixel);
                        int tx = (int)(x / size), ty = (int)(y / size);
                        if (x < 0 || y < 0 || tx >= 1 << Z || ty >= detail.Rows(Z)
                            || detail.World.Deltas.Any(d => d.Apex.DistanceSquaredTo(new Vec2(x, y)) < 2 * d.Radius * d.Radius))
                        {
                            continue;
                        }
                        if (!tiles.TryGetValue((tx, ty), out TerrainTile? tile))
                        {
                            tiles[(tx, ty)] = tile = detail.Tile(Z, tx, ty);
                        }
                        int p = ((int)((y - (ty * size)) / pixel) * TerrainDetail.TileSize) + (int)((x - (tx * size)) / pixel);
                        land += tile.Cover[p] == Water.Land ? 1 : 0;
                        stray += tile.Cover[p] == Water.Land && tile.Hand[p] < 1 && tile.Bank[p] > 150 ? 1 : 0;
                        silt += tile.Cover[p] == Water.Ocean && tile.Hand[p] < 1 && tile.Bank[p] > 150 ? 1 : 0;
                    }
                }
            }
        }
        Assert.True(stray < 0.02 * land, $"{stray} of {land} land pixels are at river level over 150 m from the water");
        Assert.True(silt == 0, $"{silt} pixels of open sea are drawn as a river's silt");
    }
}

public class RiverTests
{
    [Fact]
    public void The_first_course_is_the_greatest_river_from_its_farthest_great_source()
    {
        GeneratedWorld world = WorldGenerator.Generate(new WorldSeed(21));
        Hydrology water = world.Water;
        int[] land = [.. Enumerable.Range(0, water.Cover.Length).Where(r => water.Cover[r] == Water.Land && water.Flux[r] >= Hydrology.RiverFlux)];
        ILookup<int, int> above = land.ToLookup(r => water.Downstream[r]);
        int at = land.MaxBy(r => water.Flux[r]);
        while (above[at].Any())
        {
            at = above[at].MaxBy(r => water.Flux[r]);
        }
        Vec2 source = world.Mesh.RegionPosition(at);
        Assert.Equal((source.X, source.Y), (world.Rivers[0].Points[0], world.Rivers[0].Points[1]), (a, b) => Math.Abs(a.Item1 - b.Item1) + Math.Abs(a.Item2 - b.Item2) < 0.01);
    }

    [Fact]
    public void Courses_start_at_a_source_and_their_surface_never_rises()
    {
        foreach (uint seed in new uint[] { 1, 7, 42, 1337 })
        {
            IReadOnlyList<River> rivers = WorldGenerator.Generate(new WorldSeed(seed)).Rivers;
            Assert.NotEmpty(rivers);
            foreach (River river in rivers)
            {
                double[] p = river.Points;
                Assert.Equal(0, p.Length % Rivers.Stride);
                Assert.True(p.Length >= 2 * Rivers.Stride);
                Assert.True(p[2] < 1 || p[3] == p[Rivers.Stride + 3], "a river grows from a brook, or starts on the level of a lake");
                for (int k = Rivers.Stride; k < p.Length; k += Rivers.Stride)
                {
                    Assert.True(p[k + 3] <= p[k - 1], $"seed {seed}: surface rises from {p[k - 1]} to {p[k + 3]}");
                }
            }
        }
    }
}

public class MeanderTests
{
    [Fact]
    public void A_river_leaves_a_lake_level_with_it()
    {
        GeneratedWorld world = WorldGenerator.Generate(new WorldSeed(3));
        IReadOnlyList<double[]> surfaces = new TerrainDetail(world).RiverSurfaces;
        int river = Enumerable.Range(0, surfaces.Count).First(r => world.Rivers[r].Points[2] > 1);
        double lake = world.Rivers[river].Points[3];
        Assert.True(lake > Heightmap.SeaLevel + 0.01);
        Assert.All(surfaces[river].Take(24), surface => Assert.Equal(lake, surface, 1e-3));
    }

    [Theory]
    [InlineData(1)]
    [InlineData(42)]
    public void Rivers_reach_the_water_they_run_into(uint seed)
    {
        GeneratedWorld world = WorldGenerator.Generate(new WorldSeed(seed));
        var detail = new TerrainDetail(world);
        var ends = world.Rivers.Select(r => (X: r.Points[^4], Y: r.Points[^3])).ToList();
        foreach ((double x, double y) in ends)
        {
            bool joins = world.Rivers.Any(r => Enumerable.Range(0, (r.Points.Length / Rivers.Stride) - 1)
                .Any(k => r.Points[k * Rivers.Stride] == x && r.Points[(k * Rivers.Stride) + 1] == y));
            double size = world.Settings.Width / 2048; // pixels of 4 m: the narrowest channel is 15 m wide
            int px = (int)(x / size * TerrainDetail.TileSize) % TerrainDetail.TileSize, py = (int)(y / size * TerrainDetail.TileSize) % TerrainDetail.TileSize;
            Assert.True(joins || detail.Tile(11, (int)(x / size), (int)(y / size)).Cover[(py * TerrainDetail.TileSize) + px] != Water.Land, $"seed {seed}: a river ends on dry land at ({x}, {y})");
        }
    }

    [Theory]
    [InlineData(3)]
    [InlineData(1337)] // island rivers (seeds 1, 42) reach the sea alone, with no confluence to check
    public void Courses_wind_withoffcrossing_themselves_and_tributaries_end_on_the_river_they_join(uint seed)
    {
        IReadOnlyList<River> rivers = WorldGenerator.Generate(new WorldSeed(seed)).Rivers;
        int joined = 0;
        foreach (River river in rivers)
        {
            double[] p = river.Points;
            int n = p.Length / Rivers.Stride;
            double X(int i) => p[i * Rivers.Stride];
            double Y(int i) => p[(i * Rivers.Stride) + 1];

            // Over each two bends (a dozen points) a long course runs, on the whole, a tenth longer than straight.
            double Distance(int a, int b) => Math.Sqrt(((X(b) - X(a)) * (X(b) - X(a))) + ((Y(b) - Y(a)) * (Y(b) - Y(a))));
            double along = 0, straight = 0;
            for (int i = 0; n > 36 && i + 12 < n; i += 12)
            {
                straight += Distance(i, i + 12);
                for (int j = i; j < i + 12; j++)
                {
                    along += Distance(j, j + 1);
                }
            }
            Assert.True(n <= 36 || along > 1.1 * straight, $"seed {seed}: a long course barely winds");

            for (int i = 0; i + 1 < n; i++)
            {
                for (int j = i + 2; j + 1 < n; j++)
                {
                    Assert.False(Cross(X(i), Y(i), X(i + 1), Y(i + 1), X(j), Y(j), X(j + 1), Y(j + 1)), $"seed {seed}: a course crosses itself");
                }
            }

            // The end is either exactly on another course or clear of every other course (on a shore).
            double ex = X(n - 1), ey = Y(n - 1), nearest = double.MaxValue;
            bool on = false;
            foreach (River other in rivers)
            {
                for (int k = 0; other != river && k < other.Points.Length; k += Rivers.Stride)
                {
                    double d = Math.Abs(other.Points[k] - ex) + Math.Abs(other.Points[k + 1] - ey);
                    on |= d == 0;
                    nearest = Math.Min(nearest, d);
                }
            }
            joined += on ? 1 : 0;
            Assert.True(on || nearest > 0.05, $"seed {seed}: a course ends {nearest} short of another");
        }
        Assert.True(joined > 0);
    }

    private static bool Cross(double ax, double ay, double bx, double by, double cx, double cy, double dx, double dy)
    {
        double Side(double px, double py, double qx, double qy, double rx, double ry) => ((qx - px) * (ry - py)) - ((qy - py) * (rx - px));
        return Side(ax, ay, bx, by, cx, cy) * Side(ax, ay, bx, by, dx, dy) < 0 && Side(cx, cy, dx, dy, ax, ay) * Side(cx, cy, dx, dy, bx, by) < 0;
    }
}

public class HydrologyTests
{
    private static readonly GeneratedWorld World = WorldGenerator.Generate(new WorldSeed(42));

    [Fact]
    public void Every_land_or_lake_cell_drains_to_the_ocean_withoffcycles()
    {
        Hydrology h = World.Water;
        for (int r = 0; r < h.Cover.Length; r++)
        {
            int steps = 0;
            for (int c = r; h.Cover[c] != Water.Ocean; c = h.Downstream[c])
            {
                Assert.True(++steps < h.Cover.Length, $"cycle from {r}");
            }
        }
    }

    [Theory]
    [InlineData(1u)]
    [InlineData(7u)]
    [InlineData(42u)]
    [InlineData(1337u)]
    public void Water_always_flows_downhill(uint seed)
    {
        GeneratedWorld world = WorldGenerator.Generate(new WorldSeed(seed));
        Hydrology h = world.Water;
        for (int r = 0; r < h.Cover.Length; r++)
        {
            if (h.Cover[r] == Water.Land)
            {
                Assert.True(world.Elevation[h.Downstream[r]] < world.Elevation[r], $"seed {seed}: region {r} drains uphill");
            }
        }
    }

    [Fact]
    public void Flux_grows_downstream_and_rivers_exist()
    {
        Hydrology h = World.Water;
        for (int r = 0; r < h.Cover.Length; r++)
        {
            if (h.Cover[r] != Water.Ocean)
            {
                Assert.True(h.Flux[h.Downstream[r]] > h.Flux[r] || h.Cover[h.Downstream[r]] == Water.Ocean);
            }
        }
        Assert.True(Enumerable.Range(0, h.Cover.Length).Count(r => h.Cover[r] == Water.Land && h.Flux[r] >= Hydrology.RiverFlux) > 50);
    }

    [Fact]
    public void Inland_basin_becomes_a_lake()
    {
        float[] elevation = new float[Mesh.RegionCount];
        int center = CellNear(100, 60);
        Array.Fill(elevation, 0.5f, Mesh.BoundaryRegionCount, Mesh.SolidRegionCount - Mesh.BoundaryRegionCount);
        Heightmap.Pit(Mesh, elevation, new Pcg32(4, 4), center, 0.4f, 0.6f); // steep and narrow: a closed basin

        Hydrology h = Hydrology.Compute(Mesh, elevation);
        Assert.Equal(Water.Lake, h.Cover[center]);
        Assert.True(h.Cover.Count(c => c == Water.Lake) >= 6, "lakes below the minimum size are dropped");
        Assert.Contains(Water.Land, h.Cover);
        Assert.Contains(Water.Ocean, h.Cover);
    }
}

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
