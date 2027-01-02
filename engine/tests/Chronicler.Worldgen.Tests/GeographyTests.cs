using Chronicler.Core;
using Chronicler.Core.Random;
using Chronicler.Geometry;
using static Chronicler.Worldgen.Tests.Fixture;

namespace Chronicler.Worldgen.Tests;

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
        for (int r = 0; r < d.Length; r++)
        {
            int[] neighbors = [.. world.Mesh.RegionsAround(r).Where(n => n < d.Length)];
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
        foreach (MountainRange range in ranges)
        {
            Assert.InRange(range.Regions.Length, Geography.MinRangeCells, int.MaxValue);
            Assert.Equal(range.Regions.Max(r => world.Elevation[r]), world.Elevation[range.Peak]);
            foreach (int r in range.Regions)
            {
                Assert.Equal(Landform.Mountains, form[r]);
                Assert.All(world.Mesh.RegionsAround(r).Where(n => n < form.Length && form[n] == Landform.Mountains), n => Assert.True(Array.BinarySearch(range.Regions, n) >= 0));
            }
        }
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
