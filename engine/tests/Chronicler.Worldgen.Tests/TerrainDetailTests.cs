using Chronicler.Core;
using Chronicler.Geometry;

namespace Chronicler.Worldgen.Tests;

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
                        built.Add((tile.Silt[p], at.DistanceTo(delta.Apex) / delta.Radius));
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
