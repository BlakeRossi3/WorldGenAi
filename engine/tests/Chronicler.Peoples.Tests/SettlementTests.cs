using System.Text.Json;
using Chronicler.Core;
using Chronicler.Geometry;
using Chronicler.Worldgen;

namespace Chronicler.Peoples.Tests;

public class SettlementTests
{
    private const double Unit = TerrainDetail.KilometresPerUnit * 1000;
    private static readonly TerrainDetail Detail = new(WorldGenerator.Generate(new WorldSeed(42), WorldGenSettings.Default with { Archetype = "archipelago" })); // coasts, rivers and room for many towns
    private static readonly Settlements People = new(Detail, []);

    private static Vec2 Middle(int cell) => Detail.World.Mesh.RegionPosition(Detail.World.RegionOfCell(cell));

    private static int CellAt(Vec2 at) => Enumerable.Range(0, Detail.World.CellCount).MinBy(c => Middle(c).DistanceSquaredTo(at));

    private static Vec2 Towards(Vec2 from, Vec2 to)
    {
        double far = from.DistanceTo(to);
        return new Vec2((to.X - from.X) / far, (to.Y - from.Y) / far);
    }

    [Fact]
    public void Towns_stand_on_level_dry_ground_apart_from_each_other()
    {
        Assert.True(People.Towns.Count > 10);
        Assert.Equal(SettlementKind.Capital, People.Towns[0].Kind);
        Assert.Equal(People.Towns.Count, People.Towns.Select(t => t.Name).Distinct().Count());
        Assert.Single(People.Towns, t => t.Kind == SettlementKind.Capital);
        foreach (Settlement town in People.Towns)
        {
            Site site = Detail.SiteAt(town.At.X, town.At.Y);
            Assert.True(site.Dry && site.Slope < 0.2, $"{town}: {site}");
            Assert.All(People.Towns, other => Assert.True(other == town || other.At.DistanceSquaredTo(town.At) > 30 * 30));
        }
    }

    [Fact]
    public void Towns_stand_at_the_centres_of_history_as_large_as_their_people_made_them()
    {
        Centre[] centres = [.. People.Towns.Where((_, i) => i % 3 == 0).Select((town, i) => new Centre(CellAt(town.At), 4000 * (i + 1), false))];
        var people = new Settlements(Detail, centres);
        foreach (Centre centre in centres)
        {
            Settlement town = people.Towns.MinBy(t => t.At.DistanceSquaredTo(Middle(centre.Cell)))!;
            Assert.Equal(centre.Cell, CellAt(town.At));
            Assert.Equal(Math.Min(750, 230 * Math.Sqrt(Math.Max(1, centre.People / 5000))), town.Radius, 6);
        }
        Assert.Equal(centres[^1].Cell, CellAt(people.Towns[0].At));
        Assert.True(people.Towns.Count > centres.Length);
    }

    [Fact]
    public void Harbours_on_one_bay_are_one_town()
    {
        // As many as there can be: one in every cell by the sea.
        int border = Detail.World.Mesh.BoundaryRegionCount;
        Centre[] centres = [.. Enumerable.Range(border, Detail.World.Biomes.Length - border).Where(r => Detail.World.Land.CoastDistance[r] == 1).Take(80).Select(r => new Centre(r - border, 6000, true))];
        var people = new Settlements(Detail, centres);
        Assert.All(people.Towns, town => Assert.All(people.Towns, other => Assert.True(other == town || other.At.DistanceSquaredTo(town.At) > 9, $"{town} and {other}")));
        Assert.NotEmpty(people.Roads);
    }

    [Fact]
    public void Port_cities_come_down_to_the_water_but_stand_on_land()
    {
        int border = Detail.World.Mesh.BoundaryRegionCount;
        Centre[] centres = [.. Enumerable.Range(border, Detail.World.Biomes.Length - border).Where(r => Detail.World.Land.CoastDistance[r] == 1).Where((_, k) => k % 20 == 0).Take(12).Select(r => new Centre(r - border, 20000, true))];
        Settlement[] ports = [.. new Settlements(Detail, centres).Towns.Where(town => town.Kind != SettlementKind.Town)];
        Assert.InRange(ports.Length, 6, 12);
        int DryAt(Settlement port, double share) => Enumerable.Range(0, 24).Select(k => (Way: Settlement.Turned(k / 2.0), Far: share * port.Radius / Unit))
            .Count(at => Detail.SiteAt(port.At.X + (at.Far * at.Way.X), port.At.Y + (at.Far * at.Way.Y), true).Dry);
        Assert.All(ports, port => Assert.True(DryAt(port, 0) == 24 && DryAt(port, 0.4) > 12, $"{port}"));
        Assert.True(ports.Count(port => DryAt(port, 1.1) < 24) > ports.Length / 2);
    }

    [Fact]
    public void A_world_settled_from_what_another_server_found_is_the_same()
    {
        var web = new JsonSerializerOptions(JsonSerializerDefaults.Web); // as servers send it
        var told = new Settlements(Detail, JsonSerializer.Deserialize<Land>(JsonSerializer.Serialize(new Land(People.Towns, People.Roads), web), web)!);
        Assert.All(People.Towns.Zip(told.Towns), pair => Assert.True(pair.First == pair.Second with { Outline = pair.First.Outline } && pair.First.Outline.SequenceEqual(pair.Second.Outline)));
        Assert.Equal(People.Towns.Count, told.Towns.Count);
        Assert.Equal(People.Roads.Count, told.Roads.Count);
        Assert.All(People.Roads.Zip(told.Roads), pair => Assert.True(pair.First.Width == pair.Second.Width && pair.First.Points.SequenceEqual(pair.Second.Points)));
    }

    [Fact]
    public void No_town_lies_in_the_sea_close_up()
    {
        Assert.All(People.Towns.Take(150), town => Assert.True(Detail.SiteAt(town.At.X, town.At.Y, close: true).Dry, $"{town}"));
    }

    [Fact]
    public void Roads_join_the_towns_and_keep_out_of_the_sea()
    {
        int joined = People.Towns.Count(town => People.Roads.Any(road => new[] { road.Points[0], road.Points[^1] }.Any(end => end.DistanceSquaredTo(town.At) < 1)));
        // Some have an island to themselves.
        Assert.True(joined > 0.6 * People.Towns.Count, $"{joined} of {People.Towns.Count} towns have a road");
        List<Vec2> points = [.. People.Roads.SelectMany(road => road.Points.Zip(road.Points.Skip(1))).SelectMany(step => Enumerable.Range(1, 4).Select(k => new Vec2(step.First.X + (k * (step.Second.X - step.First.X) / 4), step.First.Y + (k * (step.Second.Y - step.First.Y) / 4))))];
        int drowned = points.Count(at => Detail.SiteAt(at.X, at.Y) is { Dry: false, Bank: > 0 });
        Assert.True(drowned < 0.0005 * points.Count, $"{drowned} of {points.Count} places on roads lie in the sea or a lake");
    }

    [Fact]
    public void Towns_lie_along_their_roads_and_a_few_were_laid_out()
    {
        Settlement[] grown = [.. People.Towns.Where(town => town.Laid is null)];
        Assert.InRange(People.Towns.Count - grown.Length, 0.1 * People.Towns.Count, 0.4 * People.Towns.Count);
        // Whatever its shape, a town covers the ground its size says.
        Assert.All(People.Towns, town => Assert.InRange(town.Outline.Average(far => far * far) / (town.Radius * town.Radius), 0.8, 1.35));
        double[] byRoads = [.. grown.SelectMany(town => People.Roads.SelectMany(road => new[] { road.Points[0], road.Points[^1] })
            .Where(end => end.DistanceSquaredTo(town.At) * Unit * Unit < 4 * town.Radius * town.Radius)
            .Select(gate => gate.DistanceTo(town.At) * Unit / town.Radius))];
        Assert.True(byRoads.Average() > 1.1, $"gates are {byRoads.Average():F2} of a town's radius out");
        double[] shapes = [.. grown.Select(town => town.Outline.Max() / town.Outline.Min())];
        Assert.True(shapes.Order().ElementAt(shapes.Length / 2) > 1.4, "towns are round");
    }

    [Fact]
    public void Houses_stand_apart_on_dry_ground_around_their_town()
    {
        foreach (Settlement town in People.Towns.Take(2).Append(People.Towns[^1]))
        {
            List<Building> houses = [.. People.PlanOf(town).Buildings.Where(b => b.Kind == BuildingKind.House)];
            Assert.True(houses.Count > 100, $"{town.Name} has {houses.Count} houses");
            for (int i = 0; i < houses.Count; i++)
            {
                Building house = houses[i];
                Assert.True(Detail.SiteAt(house.At.X, house.At.Y, true).Dry);
                double apart = Math.Min(house.Width, house.Depth) * 0.95 / Unit;
                Assert.DoesNotContain(houses.Skip(i + 1), other => other.At.DistanceSquaredTo(house.At) < apart * apart * Math.Min(1, Math.Pow(other.Width / house.Width, 2)) / 2);
            }
        }
    }

    [Fact]
    public void No_house_stands_in_a_street()
    {
        (int houses, int blocking) = (0, 0); // of many towns: a few houses of each do, by the way the layout falls out
        foreach (Settlement town in People.Towns.Take(12))
        {
            Plan plan = People.PlanOf(town);
            houses += plan.Buildings.Count(b => b.Kind == BuildingKind.House);
            blocking += plan.Buildings.Count(house => house.Kind == BuildingKind.House && plan.Streets.Any(street => Enumerable.Range(1, street.Points.Length - 1).Any(k =>
                Away(house.At, street.Points[k - 1], street.Points[k]) * Unit < street.Width / 2)));
        }
        Assert.True(blocking <= 0.01 * houses, $"{blocking} of {houses}");
    }

    private static double Away(Vec2 at, Vec2 a, Vec2 b)
    {
        (double x, double y, double length) = (b.X - a.X, b.Y - a.Y, Math.Max(a.DistanceSquaredTo(b), 1e-12));
        double t = Math.Clamp((((at.X - a.X) * x) + ((at.Y - a.Y) * y)) / length, 0, 1);
        return at.DistanceTo(new Vec2(a.X + (t * x), a.Y + (t * y)));
    }

    [Fact]
    public void Houses_are_built_of_what_the_land_around_them_offers()
    {
        var cold = new TerrainDetail(WorldGenerator.Generate(new WorldSeed(123456)));
        var common = new HashSet<Walls>();
        foreach ((TerrainDetail detail, Settlements people) in new[] { (Detail, People), (cold, new Settlements(cold, [])) })
        {
            GeneratedWorld world = detail.World;
            foreach (Settlement town in people.Towns.Take(12))
            {
                List<Building> homes = [.. people.PlanOf(town).Buildings.Where(b => b.Kind == BuildingKind.House)];
                Walls most = homes.GroupBy(b => b.Walls).MaxBy(group => group.Count())!.Key;
                common.Add(most);
                List<int> near = [.. Enumerable.Range(world.Mesh.BoundaryRegionCount, world.CellCount).Where(r => world.Mesh.RegionPosition(r).DistanceSquaredTo(town.At) < 24 * 24)];
                double warmest = near.Max(r => world.Climate.Temperature[r]), timber = near.Max(r => Biomes.Traits[(int)world.Biomes[r]].Timber);
                Assert.True(most is not (Walls.Log or Walls.Reed) || timber >= 4, $"{town}: {most} without a wood");
                Assert.True(most is not (Walls.Log or Walls.Turf) || warmest < 12, $"{town}: {most} at {warmest} C");
                Assert.True(most != Walls.Reed || warmest > 15, $"{town}: {most} at {warmest} C");
                Assert.True(homes.TrueForAll(b => b.Roof != Roof.Flat) || detail.SiteAt(town.At.X, town.At.Y).Rain < 900, $"{town}: flat roofs in the rain");
            }
        }
        Assert.True(common.Count >= 5, string.Join(", ", common));
    }

    [Fact]
    public void People_work_at_what_their_land_offers()
    {
        var detail = new TerrainDetail(WorldGenerator.Generate(new WorldSeed(3)));
        var people = new Settlements(detail, []);
        bool BySea(Vec2 at) => Enumerable.Range(0, 24).Any(k => detail.SiteAt(at.X + ((0.1 + (0.13 * (k / 8))) * Math.Cos(k * Math.PI / 4)), at.Y + ((0.1 + (0.13 * (k / 8))) * Math.Sin(k * Math.PI / 4))) is { Dry: false, Metres: < 0.5 });
        Building[][] villages = [.. from row in Enumerable.Range(0, 16) from column in Enumerable.Range(0, 25) select people.Village(20 * column, 20 * row) into village where village is not null select people.PlanOf(village).Buildings.ToArray()];
        Building[] all = [.. villages.SelectMany(b => b)];
        Assert.All(all.Where(b => b.Kind == BuildingKind.Rack), rack => Assert.True(BySea(rack.At), $"{rack}"));
        double Share(BuildingKind kind) => villages.Count(b => b.Any(x => x.Kind == kind)) / (double)villages.Length;
        Assert.True(Share(BuildingKind.Feast) > 0.9);
        Assert.InRange(Share(BuildingKind.Rack), 0.02, 0.5);
        Assert.InRange(Share(BuildingKind.Fruit), 0.4, 1);
        Assert.InRange(Share(BuildingKind.Vines), 0.05, 0.8);
        Assert.InRange(Share(BuildingKind.Clamp), 0.05, 0.35);
    }

    [Fact]
    public void Cities_differ_in_shape_and_have_many_churches_several_squares_and_life_outside()
    {
        var people = new Settlements(Detail, [.. People.Towns.Take(8).Select(town => new Centre(CellAt(town.At), 20_000, false))]);
        Settlement[] cities = [.. people.Towns.Where(town => town.Kind != SettlementKind.Town)];
        Assert.Equal(8, cities.Length);
        double[] roundness = [.. cities.Select(city => city.Outline.Min() / city.Outline.Max())];
        Assert.True(roundness.Count(share => share < 0.6) >= cities.Length / 2, string.Join(" ", roundness));
        int squares = 0;
        foreach (Settlement city in cities)
        {
            Plan plan = people.PlanOf(city);
            double Out(Vec2 at) => at.DistanceTo(city.At) * Unit;
            bool Without(Building b) => Out(b.At) > city.Reach(Towards(city.At, b.At)) + 15;
            Building[] outside = [.. plan.Buildings.Where(Without)];
            Assert.InRange(plan.Buildings.Count(b => b.Kind == BuildingKind.Steeple), 5, 80);
            Assert.True(outside.Count(b => b.Kind is BuildingKind.House or BuildingKind.Cottage) > 60, $"{city.Name}: {outside.Length} outside");
            Assert.Contains(outside, b => b.Kind == BuildingKind.Church);
            // Stalls that stand well apart from those counted before are another square's.
            var markets = new List<Vec2>();
            foreach (Building stall in plan.Buildings.Where(b => b.Kind == BuildingKind.Stall && !Without(b)))
            {
                if (markets.TrueForAll(at => at.DistanceTo(stall.At) * Unit > 150))
                {
                    markets.Add(stall.At);
                }
            }
            squares += markets.Count;
        }
        Assert.True(squares >= 3 * cities.Length, $"{squares} squares in {cities.Length} cities");
    }

    [Fact]
    public void Hamlets_gather_around_the_great_cities()
    {
        Vec2 city = People.Towns[0].At;
        int Hamlets(int near, int far) => (from row in Enumerable.Range(0, 390) from column in Enumerable.Range(0, 620)
            let away = city.DistanceTo(new Vec2((column + 0.5) * 2.6, (row + 0.5) * 2.6))
            where away >= near && away < far select People.Hamlets(column, row).Count).Sum();
        Assert.InRange(Hamlets(0, 12), 8, 60);
        Assert.InRange(Hamlets(20, 24), 0, 3); // but for another town's
    }

    [Fact]
    public void Towns_keep_a_field_for_their_fair()
    {
        int with = People.Towns.Count(town => People.PlanOf(town).Buildings.Any(b => b.Kind == BuildingKind.Fair));
        Assert.InRange(with, 0.6 * People.Towns.Count, People.Towns.Count);
    }

    [Fact]
    public void Every_ore_that_can_be_reached_has_a_mine()
    {
        Assert.InRange(People.Mines.Count, 0.9 * Ore.In(Detail.World).Count, Ore.In(Detail.World).Count);
        foreach (Settlement mine in People.Mines.Take(12))
        {
            Assert.InRange(mine.Rank, 252, 254);
            Assert.Contains(People.PlanOf(mine).Buildings, b => b.Kind == BuildingKind.Heap);
            Assert.Contains(People.PlanOf(mine).Buildings, b => b.Kind == BuildingKind.Furnace);
        }
    }

    [Fact]
    public void Great_works_stand_on_dry_ground_clear_of_towns_and_forts_on_heights()
    {
        (double heights, double levels) = (0, 0);
        int found = 0;
        for (int number = 0; number < 16; number++)
        {
            Vec2 cell = People.Towns[number % People.Towns.Count].At;
            if (People.SiteFor(number, cell, height: true) is not WorkSite fort || People.SiteFor(number, cell, height: false) is not WorkSite temple)
            {
                continue;
            }
            Assert.Equal(fort, People.SiteFor(number, cell, height: true));
            foreach (WorkSite work in new[] { fort, temple })
            {
                Assert.True(Detail.SiteAt(work.At.X, work.At.Y, close: true) is { Dry: true, Slope: < 0.25 });
                Assert.All(People.Towns, town => Assert.True(town.At.DistanceTo(work.At) * Unit > town.Reach(Towards(town.At, work.At)) + 100));
            }
            found++;
            heights += Detail.SiteAt(fort.At.X, fort.At.Y).Metres;
            levels += Detail.SiteAt(temple.At.X, temple.At.Y).Metres;
        }
        Assert.True(found > 8 && heights > levels + (20 * found), $"{found}: {heights} {levels}");
    }

    [Fact]
    public void Lights_for_ships_stand_dry_in_sight_of_the_sea()
    {
        int found = 0;
        foreach (Settlement town in People.Towns.Take(16))
        {
            if (People.LightFor(town.At) is WorkSite light)
            {
                found++;
                Assert.True(Detail.SiteAt(light.At.X, light.At.Y, close: true).Dry);
                Assert.Contains(Enumerable.Range(0, 81), k => Detail.SiteAt(light.At.X + (0.03 * ((k % 9) - 4)), light.At.Y + (0.03 * ((k / 9) - 4))) is { Dry: false, Metres: < 0.5 });
            }
        }
        Assert.True(found > 0 && found < 16, $"{found} lights");
        Assert.Null(People.LightFor(new Vec2(-500, -500)));
    }

    [Fact]
    public void Besiegers_camp_on_dry_level_ground_out_of_bowshot()
    {
        int found = 0;
        foreach (Settlement town in People.Towns.Take(8))
        {
            if (People.Beside(town.At, 210) is (WorkSite camp, Vec2 city))
            {
                found++;
                Assert.Equal(town.At, city);
                Assert.True(Detail.SiteAt(camp.At.X, camp.At.Y, close: true) is { Dry: true, Slope: < 0.2 });
                Assert.InRange((camp.At.DistanceTo(city) * Unit) - town.Reach(Towards(city, camp.At)), 205, 215);
            }
        }
        Assert.True(found > 4, $"{found} camps");
        Assert.Null(People.Beside(new Vec2(-500, -500), 210));
    }

    [Fact]
    public void Caves_open_at_the_foot_of_steep_slopes()
    {
        int found = 0;
        for (int number = 0; number < Detail.World.CellCount; number += 97)
        {
            if (People.CaveFor(number, Detail.World.Mesh.RegionPosition(Detail.World.RegionOfCell(number))) is (WorkSite cave, Vec2 front))
            {
                found++;
                double foot = Detail.SiteAt(cave.At.X, cave.At.Y, close: true).Metres;
                Assert.True(Detail.SiteAt((2 * cave.At.X) - front.X, (2 * cave.At.Y) - front.Y, close: true).Metres > foot + 1.5);
                Assert.InRange(Detail.SiteAt(front.X, front.Y, close: true).Metres, foot - 4.9, foot + 0.7);
            }
        }
        Assert.True(found > 5, $"{found} caves");
    }

    [Fact]
    public void Landslides_dam_valleys_that_hold_their_water_and_drown_no_village()
    {
        GeneratedWorld world = Detail.World;
        int[] hills = [.. Enumerable.Range(world.Mesh.BoundaryRegionCount, world.CellCount).Where(r => world.Land.Landforms[r] == Landform.Mountains)];
        int found = 0;
        for (int k = 0; k < 8; k++)
        {
            if (People.LakeFor(world.Mesh.RegionPosition(hills[k * hills.Length / 8])) is not DammedLake lake)
            {
                continue;
            }
            found++;
            Assert.InRange(lake.Level - lake.Foot, 30, 100);
            Assert.InRange(lake.From.DistanceTo(lake.To) * Unit, 60, 800);
            Assert.InRange(lake.Water.Sum(row => row.Last - row.First + 1) * lake.Pixel * lake.Pixel * Unit * Unit / 1e6, 0.02, 8);
            Assert.All(People.Towns, town => Assert.DoesNotContain(lake.Water, row => row.Row == (int)(town.At.Y / lake.Pixel) && row.First <= town.At.X / lake.Pixel && row.Last >= town.At.X / lake.Pixel));
        }
        Assert.True(found >= 5, $"{found} lakes");
    }

    [Fact]
    public void Mills_stand_by_water_or_in_the_wind_and_quarries_where_a_town_builds_of_stone()
    {
        int turning = 0, dug = 0;
        foreach (Settlement town in People.Towns.Take(24))
        {
            IReadOnlyList<Building> all = People.PlanOf(town).Buildings;
            foreach (Building works in all.Where(b => b.Kind is BuildingKind.Windmill or BuildingKind.Wheel or BuildingKind.Pit))
            {
                Site site = Detail.SiteAt(works.At.X, works.At.Y, close: true);
                Assert.True(site.Dry, $"{town}: {works}");
                if (works.Kind == BuildingKind.Wheel)
                {
                    Assert.True(site.Bank < 15, $"{town}: a wheel {site.Bank} m from the river");
                    continue;
                }
                double houses = all.Where(b => b.Kind == BuildingKind.House).Min(b => b.At.DistanceTo(works.At)) * Unit;
                Assert.True(houses > 20, $"{town}: {works.Kind} {houses} m from a house");
                (turning, dug) = works.Kind == BuildingKind.Pit ? (turning, dug + 1) : (turning + 1, dug);
                Assert.True(works.Kind == BuildingKind.Windmill || works.Walls == Walls.Stone, $"{town} has a quarry but builds of {works.Walls}");
            }
            Assert.Equal(all.Count(b => b.Kind == BuildingKind.Windmill), all.Count(b => b.Kind == BuildingKind.Sails));
        }
        Assert.True(turning > 5 && dug > 5, $"{turning} windmills, {dug} quarries");
    }

    [Fact]
    public void An_army_finds_the_road_nearest_to_where_it_goes()
    {
        Vec2 on = People.Roads[3].Points[People.Roads[3].Points.Length / 2];
        IReadOnlyList<Vec2> way = People.RoadNear(on, 3);
        Assert.Contains(on, way);
        double long_ = way.Zip(way.Skip(1), (a, b) => a.DistanceTo(b)).Sum();
        Assert.InRange(long_, 1, 4.5);
        Assert.Empty(People.RoadNear(new Vec2(-500, -500), 3));
    }

    [Fact]
    public void Fields_keep_back_from_the_water()
    {
        const int Z = 8, N = TerrainDetail.TileSize, Near = 2; // pixels: 60 m
        double size = Detail.World.Settings.Width / (1 << Z);
        int fields = 0, shore = 0, ploughed = 0;
        foreach (Settlement town in People.Towns.Take(8))
        {
            (int x, int y) = ((int)(town.At.X / size), (int)(town.At.Y / size));
            TerrainTile tile = Detail.Tile(Z, x, y);
            float[] use = People.Of(tile, Z, x, y).Use;
            for (int n = 0; n < N * N; n++)
            {
                int field = use[n] > 0.35 && use[n] <= LandUse.Tilled ? 1 : 0;
                fields += field;
                if (tile.Cover[n] == Water.Land && Enumerable.Range(-Near, (2 * Near) + 1).Any(j => Enumerable.Range(-Near, (2 * Near) + 1).Any(i =>
                    (n / N) + j is >= 0 and < N && (n % N) + i is >= 0 and < N && tile.Cover[n + (j * N) + i] != Water.Land)))
                {
                    shore++;
                    ploughed += field;
                }
            }
        }
        Assert.True(fields > 10_000 && shore > 1000, $"{fields} pixels of fields, {shore} of shore");
        Assert.True(ploughed < 0.03 * shore, $"{ploughed} of {shore} pixels of shore are ploughed");
    }

    [Fact]
    public void A_towns_wall_runs_up_to_the_towers_of_its_gates()
    {
        int towers = 0, joined = 0;
        foreach (Settlement town in People.Towns.Take(12))
        {
            IReadOnlyList<Building> all = People.PlanOf(town).Buildings;
            Vec2[] ends = [.. all.Where(b => b is { Kind: BuildingKind.Wall, Depth: 2.4 }).SelectMany(b => new[] { -0.5, 0.5 }.Select(end => new Vec2(b.At.X + (end * b.Width / Unit * b.Way.X), b.At.Y + (end * b.Width / Unit * b.Way.Y))))];
            foreach (Building gate in all.Where(b => b is { Kind: BuildingKind.Wall, Depth: 9 }))
            {
                foreach (Building tower in all.Where(b => b.Kind == BuildingKind.Tower && b.Height == gate.Height + 5 && b.At.DistanceSquaredTo(gate.At) < Math.Pow(9 / Unit, 2)))
                {
                    towers++;
                    joined += ends.Any(end => end.DistanceSquaredTo(tower.At) < Math.Pow(7 / Unit, 2)) ? 1 : 0;
                }
            }
        }
        Assert.True(towers > 30 && joined == towers, $"{joined} of {towers} towers");
    }

    [Fact]
    public void A_road_between_towns_is_its_own_all_the_way()
    {
        const int Z = 11, N = TerrainDetail.TileSize;
        double size = Detail.World.Settings.Width / (1 << Z);
        int fields = 0;
        foreach (Vec2 at in People.Roads.SelectMany(road => road.Points).Where((_, k) => k % 400 == 0).Take(20))
        {
            (int x, int y) = ((int)(at.X / size), (int)(at.Y / size));
            LandUse land = People.Of(Detail.Tile(Z, x, y), Z, x, y);
            int n = (Math.Min(N - 1, (int)(((at.Y / size) - y) * N)) * N) + Math.Min(N - 1, (int)(((at.X / size) - x) * N));
            if (land.Use[n] is > 0 and <= (float)LandUse.Tilled)
            {
                fields++;
                Assert.True(land.Rank[n] is LandUse.Nobody or LandUse.Main, $"{at}: {land.Rank[n]}"); // not of the village whose fields it crosses
            }
        }
        Assert.True(fields > 3, $"{fields} spots on farmland");
    }

    [Fact]
    public void Ground_is_built_up_only_where_something_stands()
    {
        const int Z = 10, N = TerrainDetail.TileSize;
        double size = Detail.World.Settings.Width / (1 << Z), metre = 1 / (TerrainDetail.KilometresPerUnit * 1000);
        foreach (Settlement town in People.Towns.Take(6))
        {
            (int x, int y) = ((int)(town.At.X / size), (int)(town.At.Y / size));
            LandUse land = People.Of(Detail.Tile(Z, x, y), Z, x, y);
            Plan plan = People.PlanOf(town);
            List<Vec2> stands = [.. plan.Buildings.Select(b => b.At).Concat(plan.Streets.SelectMany(s => s.Points))];
            Assert.All(Enumerable.Range(0, N * N).Where(n => n % 37 == 0 && land.Rank[n] == 0 && land.Use[n] > 0.75), n =>
            {
                var at = new Vec2((x + (((n % N) + 0.5) / N)) * size, (y + (((n / N) + 0.5) / N)) * size);
                Assert.InRange(stands.Min(at.DistanceTo) / metre, 0, 160);
            });
        }
    }

    [Fact]
    public void Neighbouring_tiles_agree_on_fields_and_roads()
    {
        Vec2 at = People.Towns[0].At;
        foreach (int z in new[] { 8, 11 })
        {
            const int N = TerrainDetail.TileSize;
            double size = Detail.World.Settings.Width / (1 << z);
            (int x, int y) = ((int)(at.X / size), (int)(at.Y / size));
            LandUse here = People.Of(Detail.Tile(z, x, y), z, x, y), east = People.Of(Detail.Tile(z, x + 1, y), z, x + 1, y);
            Assert.Contains(here.Use, use => use > 0.3);
            // No more jumps from one tile to the next than between two columns of one.
            int Jumps(LandUse a, int i, LandUse b, int j) => Enumerable.Range(0, N).Count(row =>
                Math.Abs(a.Use[(row * N) + i] - b.Use[(row * N) + j]) > 0.1 || Math.Abs(a.Road[(row * N) + i] - b.Road[(row * N) + j]) > 1.01);
            int across = Jumps(here, N - 1, east, 0), within = Jumps(here, N - 2, here, N - 1);
            Assert.True(across <= within + 8, $"zoom {z}: {across} jumps across, {within} within");
        }
    }
}
