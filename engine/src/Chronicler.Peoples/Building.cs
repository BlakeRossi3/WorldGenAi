using Chronicler.Geometry;

namespace Chronicler.Peoples;

/// <summary>What a building is.</summary>
public enum BuildingKind : byte
{
    /// <summary>A house or barn in the country.</summary>
    Cottage,
    /// <summary>A house in town.</summary>
    House,
    /// <summary>The nave of a church.</summary>
    Church,
    /// <summary>A church's tower, under a spire.</summary>
    Steeple,
    /// <summary>A stretch of wall.</summary>
    Wall,
    /// <summary>A tower of a wall or a castle.</summary>
    Tower,
    /// <summary>A castle's great square tower.</summary>
    Keep,
    /// <summary>A bridge, its height that of its deck.</summary>
    Bridge,
    /// <summary>A fence, hedge or garden wall.</summary>
    Fence,
    /// <summary>A market stall under an awning.</summary>
    Stall,
    /// <summary>A haystack.</summary>
    Stack,
    /// <summary>Beds of vegetables.</summary>
    Garden,
    /// <summary>A heap of spoil, as steep as spoil lies.</summary>
    Heap,
    /// <summary>A windlass over the shaft of a mine, under a small roof.</summary>
    Shaft,
    /// <summary>A windmill, without its sails.</summary>
    Windmill = 15,
    /// <summary>The sails of a windmill, their height that of the axle.</summary>
    Sails,
    /// <summary>The wheel of a water mill, its height that of the axle.</summary>
    Wheel,
    /// <summary>A block of cut stone.</summary>
    Rock,
    /// <summary>A quarry, its height that of the pit's floor below the ground.</summary>
    Pit,
    /// <summary>A stack of wood that turns to charcoal under turf; what is left of an old one if it has no height.</summary>
    Clamp = 25,
    /// <summary>A furnace for ore; a wide one burns bricks.</summary>
    Furnace,
    /// <summary>A rack of poles for drying fish.</summary>
    Rack,
    /// <summary>Cut wood in a stack.</summary>
    Logs,
    /// <summary>A tree in an orchard.</summary>
    Fruit,
    /// <summary>A row of vines.</summary>
    Vines,
    /// <summary>A clay pit full of water.</summary>
    Pond,
    /// <summary>What a village puts up for its feasts: a fire or a pole, or, if narrow, a table.</summary>
    Feast,
    /// <summary>A stall of a town's yearly fair.</summary>
    Fair = 34,
    /// <summary>A white heap of salt.</summary>
    Salt,
    /// <summary>A whole town, on tiles that don't show its houses: what most of them are made of.</summary>
    Town = 37,
}

/// <summary>A building.</summary>
/// <param name="At">Its middle, map units.</param>
/// <param name="Way">The way its front runs, a unit vector.</param>
/// <param name="Width">Along <paramref name="Way"/>, metres.</param>
/// <param name="Depth">Across it, metres.</param>
/// <param name="Height">Of its walls, up to the eaves, metres.</param>
/// <param name="Kind">What it is.</param>
/// <param name="Look">Its own number, for its colours.</param>
/// <param name="Walls">What its walls are made of.</param>
/// <param name="Roof">What its roof is made of.</param>
/// <param name="Tint">Which of 16 colours of clay and limewash its country uses (buildings.ts).</param>
public readonly record struct Building(Vec2 At, Vec2 Way, double Width, double Depth, double Height, BuildingKind Kind, byte Look, Walls Walls, Roof Roof, byte Tint = 0);

/// <summary>How a settlement is laid out.</summary>
public sealed record Plan(IReadOnlyList<Building> Buildings, IReadOnlyList<Road> Streets);
