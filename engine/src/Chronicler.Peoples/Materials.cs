using Chronicler.Core.Hashing;
using Chronicler.Core.Random;
using Chronicler.Geometry;
using Chronicler.Worldgen;

namespace Chronicler.Peoples;

/// <summary>What a building's walls are made of.</summary>
public enum Walls : byte
{
    /// <summary>A timber frame filled with clay and limewashed.</summary>
    Timbered,
    /// <summary>Whole logs.</summary>
    Log,
    /// <summary>The country's stone.</summary>
    Stone,
    /// <summary>Fired clay.</summary>
    Brick,
    /// <summary>Mud brick or cob, plastered with mud.</summary>
    Earth,
    /// <summary>Sods on a foot of stones.</summary>
    Turf,
    /// <summary>Boards and mats of reed or bamboo, on stilts.</summary>
    Reed,
}

/// <summary>What a building's roof is made of.</summary>
public enum Roof : byte
{
    /// <summary>Straw, reeds or palm leaves.</summary>
    Thatch,
    /// <summary>Fired clay.</summary>
    Tiles,
    /// <summary>Slate or thin slabs of stone.</summary>
    Slate,
    /// <summary>Split wood.</summary>
    Shingle,
    /// <summary>Sods on birch bark.</summary>
    Turf,
    /// <summary>A flat one of beams and mud.</summary>
    Flat,
}

// What people build with: what lies near enough to haul (ZOOM-020).
public sealed partial class Settlements
{
    private const double Haul = 24; // as far as anyone fetches it, map units: 30 km

    /// <summary>What there is to build with around a place, and how it is used there.</summary>
    /// <param name="Common">How many houses have each kind of <see cref="Walls"/>, compared with each other.</param>
    /// <param name="Great">The walls of what is built to last: churches, castles and town walls.</param>
    /// <param name="Stony">Share of good stone, 0 to 1.</param>
    /// <param name="Dry">Whether so little rain falls that roofs are flat.</param>
    /// <param name="Timber">How wooded the country is by nature, 0 to 1.</param>
    /// <param name="Celsius">The year's mean temperature.</param>
    /// <param name="Tint">See <see cref="Building"/>: a town has its own, villages one for every 50 km of country.</param>
    internal sealed record Materials(double[] Common, Walls Great, double Stony, bool Dry, double Timber, double Celsius, byte Tint)
    {
        /// <summary>The walls and roof of the next building.</summary>
        public (Walls Walls, Roof Roof) Next(Pcg32 rng, BuildingKind kind)
        {
            Walls walls = Great;
            double roll = rng.NextDouble() * Common.Sum(), look = rng.NextDouble();
            if (kind is BuildingKind.Cottage or BuildingKind.House)
            {
                walls = (Walls)Enumerable.Range(0, Common.Length - 1).TakeWhile(k => (roll -= Common[k]) >= 0).Count();
            }
            if (kind == BuildingKind.Fence)
            {
                return (Stony > 0.5 ? Walls.Stone : Dry ? Walls.Earth : Walls.Timbered, Roof.Flat);
            }
            return (walls, Over(walls, kind, look));
        }

        /// <summary>A whole town in one: what most of its houses are made of.</summary>
        public Building Usual(Vec2 at, double radius)
        {
            var walls = (Walls)Enumerable.Range(0, Common.Length).MaxBy(k => Common[k]);
            return new Building(at, new Vec2(1, 0), radius, radius, 1, BuildingKind.Town, 0, walls, Over(walls, BuildingKind.House, 0.5), Tint);
        }

        private Roof Over(Walls walls, BuildingKind kind, double look) => walls switch
        {
            Walls.Turf => Roof.Turf,
            Walls.Reed => Roof.Thatch,
            Walls.Log => kind == BuildingKind.Cottage && look < 0.45 ? Roof.Turf : Roof.Shingle,
            _ when Dry => Roof.Flat,
            _ when kind == BuildingKind.Cottage && look > Stony => Roof.Thatch,
            _ => look < 0.1 + Stony ? Roof.Slate : Roof.Tiles,
        };
    }

    /// <summary>What there is to build with around <paramref name="place"/>.</summary>
    internal Materials MaterialsOf(Settlement place)
    {
        (double timber, double hills, double all) = (0, 0, 1e-9);
        for (int r = _world.Mesh.BoundaryRegionCount; r < _world.Biomes.Length; r++)
        {
            double away = _world.Mesh.RegionPosition(r).DistanceSquaredTo(place.At);
            if (away < Haul * Haul && _world.Water.Cover[r] == Water.Land)
            {
                double near = 1 - (away / (Haul * Haul));
                all += near;
                timber += near * Biomes.Traits[(int)_world.Biomes[r]].Timber / 5;
                hills += near * _world.Land.Landforms[r] switch { Landform.Mountains => 1, Landform.Hills or Landform.Plateau => 0.6, _ => 0 };
            }
        }
        Site site = _detail.SiteAt(place.At.X, place.At.Y);
        double celsius = Celsius(place.At, site), limit = Biomes.DryLimit(celsius);
        bool town = place.Kind is not (SettlementKind.Village or SettlementKind.Mine);
        timber /= all;
        // Hills are quarried anywhere; belts of good stone run under the plains, too.
        double stone = Math.Clamp((1.5 * hills / all) + Ease(2.5 * (_belts.Sample(place.At.X / 160, place.At.Y / 160) - 0.15)), 0, 1);
        double cold = Ease((9 - celsius) / 5), hot = Ease((celsius - 15) / 4), dry = Ease(2 * (1.6 - (site.Rain / limit)));
        double[] worth =
        [
            (0.4 + (0.5 * timber)) * (1 - (cold * timber)) * (1 - hot) * (1 - dry),
            1.2 * timber * cold,
            1.4 * stone * (1 - (0.4 * timber)),
            (town ? 0.9 : 0.45) * (1 - (0.6 * timber)) * (1 - stone) * (1 - dry) * (1 - (0.7 * cold)), // clay needs fuel, but less than its houses would need timber
            (1.3 * dry) + (0.7 * (1 - timber) * (1 - cold) * (town ? 0.5 : 1)),
            (town ? 0.6 : 1.1) * Ease((7 - celsius) / 4) * (1 - timber),
            1.1 * hot * timber,
        ];
        // What costs more is worth it where it is to last; a frame, sods and reeds don't.
        double[] lasting = [0, 1, 3, 2, 1, 0, 0];
        return new Materials([.. worth.Select(w => w * w * w)], (Walls)Enumerable.Range(0, worth.Length).MaxBy(k => lasting[k] * worth[k]), stone, site.Rain < 1.35 * limit, timber, celsius,
            (byte)((town ? place.Key >> 36 : StableHash.Combine(_villages, (ulong)((((int)place.At.X / 40) * 1000) + ((int)place.At.Y / 40)))) % 16));
    }
}
