using Chronicler.Core.Hashing;
using Chronicler.Core.Random;
using Chronicler.Geometry;
using Chronicler.Worldgen;

namespace Chronicler.Peoples;

/// <summary>What a mine yields.</summary>
public enum Metal : byte
{
    /// <summary>Copper, for bronze.</summary>
    Copper,
    /// <summary>Iron.</summary>
    Iron,
    /// <summary>Silver and gold.</summary>
    Precious,
    /// <summary>Coal, burnt where wood is dear.</summary>
    Coal,
    /// <summary>Gems.</summary>
    Gems,
}

/// <summary>What lies in the ground of a cell.</summary>
/// <param name="Cell">Where it lies.</param>
/// <param name="Metal">What it is.</param>
/// <param name="Rich">How much there is compared with the richest, 0 to 1; most are poor.</param>
public sealed record Ore(int Cell, Metal Metal, double Rich)
{
    /// <summary>How much can be dug.</summary>
    public double Tonnes => (Metal switch { Metal.Copper => 20_000, Metal.Iron => 60_000, Metal.Coal => 1_000_000, Metal.Gems => 200, _ => 1_500 } * Rich * Rich * Rich) + 50;

    /// <summary>How rugged a cell is: 0 open plains, 0.4 hills, 2 mountains, and more under trees or on wet ground.</summary>
    public static double Rough(GeneratedWorld world, int cell)
    {
        ArgumentNullException.ThrowIfNull(world);
        int r = world.RegionOfCell(cell);
        return world.Land.Landforms[r] switch { Landform.Plains => 0.0, Landform.Hills => 0.4, Landform.Plateau => 0.3, _ => 2.0 } + (0.4 * (Biomes.Traits[(int)world.Biomes[r]].Movement - 1));
    }

    /// <summary>
    /// The ores of a world: they lie in hills and mountains, and bogs hold a little iron. Stream "ores". After them its coal, in fields under low
    /// country and hills, and gems in its hills and mountains. Stream "coal".
    /// </summary>
    public static IReadOnlyList<Ore> In(GeneratedWorld world)
    {
        ArgumentNullException.ThrowIfNull(world);
        Pcg32 rng = WorldRng.Derive(world.Seed.Key, "ores");
        var ores = new List<Ore>();
        for (int c = 0; c < world.CellCount; c++)
        {
            int r = world.RegionOfCell(c);
            if (world.Water.Cover[r] != Water.Land)
            {
                continue;
            }
            double chance = 0.012 * Math.Min(1.2, Rough(world, c));
            foreach (Metal metal in new[] { Metal.Copper, Metal.Iron, Metal.Precious })
            {
                bool bog = metal == Metal.Iron && world.Biomes[r] is Biome.Marsh or Biome.BorealForest or Biome.TemperateForest;
                if (rng.Chance(chance * metal switch { Metal.Copper => 1.5, Metal.Iron => 4, _ => 0.6 }) || (bog && rng.Chance(0.01)))
                {
                    ores.Add(new Ore(c, metal, rng.NextDouble()));
                }
            }
        }
        rng = WorldRng.Derive(world.Seed.Key, "coal");
        var fields = new SimplexNoise(rng);
        for (int c = 0; c < world.CellCount; c++)
        {
            int r = world.RegionOfCell(c);
            if (world.Water.Cover[r] != Water.Land)
            {
                continue;
            }
            (Vec2 at, double rough) = (world.Mesh.RegionPosition(r), Rough(world, c));
            if (rough < 1 && fields.Sample(at.X * 0.009, at.Y * 0.009) > 0.5 && rng.Chance(0.12))
            {
                ores.Add(new Ore(c, Metal.Coal, rng.NextDouble()));
            }
            else if (rng.Chance(0.008 * rough))
            {
                ores.Add(new Ore(c, Metal.Gems, rng.NextDouble()));
            }
        }
        return ores;
    }

    /// <summary>By cell: whether brine springs from the ground there, to boil salt from. Stream "brine".</summary>
    public static bool[] Springs(GeneratedWorld world)
    {
        ArgumentNullException.ThrowIfNull(world);
        Pcg32 rng = WorldRng.Derive(world.Seed.Key, "brine");
        return [.. Enumerable.Range(0, world.CellCount).Select(c => rng.Chance(0.006) && world.Water.Cover[world.RegionOfCell(c)] == Water.Land)];
    }
}

// Where the ores are dug (TIME-020).
public sealed partial class Settlements
{
    private readonly Lazy<Settlement[]> _mines;

    /// <summary>Where each of the world's ores is dug once people know the metal: on a slope, off the fields of the towns.</summary>
    public IReadOnlyList<Settlement> Mines => _mines.Value;

    private IEnumerable<Settlement> FindMines()
    {
        foreach (Ore ore in Ore.In(_world))
        {
            ulong key = StableHash.Combine(StableHash.Combine(StableHash.Combine(_world.Seed.Key, "mines"), (ulong)ore.Cell), (ulong)ore.Metal);
            var rng = new Pcg32(key, 1);
            Vec2 middle = _world.Mesh.RegionPosition(_world.RegionOfCell(ore.Cell));
            (Vec2 best, double most) = (default, double.MinValue);
            for (int k = 0; k < 16; k++)
            {
                var at = new Vec2(middle.X + rng.NextDouble(-4, 4), middle.Y + rng.NextDouble(-4, 4));
                Site site = _detail.SiteAt(at.X, at.Y);
                double score = -Math.Abs(site.Slope - 0.2);
                if (score > most && site.Dry && !Drowns(site) && site.Bank > TerrainTile.BankReach && site.Metres > 3 && site.Slope < 0.4 && Towns.All(town => town.At.DistanceSquaredTo(at) > 4))
                {
                    (best, most) = (at, score);
                }
            }
            if (most > double.MinValue)
            {
                double radius = 40 + (80 * ore.Rich);
                yield return new Settlement("", SettlementKind.Mine, best, radius, radius, key) { Metal = ore.Metal };
            }
        }
    }
}
