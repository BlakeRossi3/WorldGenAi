namespace Chronicler.Sim;

/// <summary>Why a war began, a region broke away, a ruler was overthrown or a realm fell.</summary>
public enum Reason : byte
{
    /// <summary>No reason but its own strength: a realm that rose where none was.</summary>
    None,
    /// <summary>Its people had filled their land.</summary>
    Land,
    /// <summary>Its woods were gone.</summary>
    Timber,
    /// <summary>It had no copper or iron, and the other had.</summary>
    Metal,
    /// <summary>They held to another faith.</summary>
    Faith,
    /// <summary>A ruler who loved war.</summary>
    Glory,
    /// <summary>Land taken within living memory.</summary>
    Revenge,
    /// <summary>Harvests failed.</summary>
    Hunger,
    /// <summary>The seat was too far away to rule them.</summary>
    Distance,
    /// <summary>They had been conquered and never forgot it.</summary>
    Conquest,
    /// <summary>A poor ruler.</summary>
    Misrule,
}

/// <summary>What a realm came to.</summary>
public enum Fate : byte
{
    /// <summary>It lasts to the end of history.</summary>
    Lasts,
    /// <summary>Another took the last of it.</summary>
    Conquered,
    /// <summary>It fell apart, and no one ruled there for a while.</summary>
    Collapsed,
}

/// <summary>What a realm is remembered for.</summary>
public enum Renown : byte
{
    /// <summary>Its fields.</summary>
    Grain,
    /// <summary>Its herds and horses.</summary>
    Herds,
    /// <summary>Its ships and fisheries.</summary>
    Seafaring,
    /// <summary>Its timber and carpenters.</summary>
    Timber,
    /// <summary>Its copper and bronze.</summary>
    Bronze,
    /// <summary>Its iron and smiths.</summary>
    Iron,
    /// <summary>Its silver and gold.</summary>
    Treasure,
    /// <summary>Its conquests.</summary>
    War,
    /// <summary>What it found out before anyone else.</summary>
    Learning,
    /// <summary>The faith that began there.</summary>
    Faith,
}

/// <summary>What a ruler was best at, or that it was nothing.</summary>
public enum Gift : byte
{
    /// <summary>War.</summary>
    Warrior,
    /// <summary>Ruling.</summary>
    Wise,
    /// <summary>Faith.</summary>
    Pious,
    /// <summary>Nothing much.</summary>
    Weak,
}

/// <summary>What a mine yields.</summary>
public enum Metal : byte
{
    /// <summary>Copper, for bronze.</summary>
    Copper,
    /// <summary>Iron.</summary>
    Iron,
    /// <summary>Silver and gold.</summary>
    Precious,
}

/// <summary>What a faith reveres: whatever is great where it began.</summary>
public enum Reveres : byte
{
    /// <summary>The sea.</summary>
    Sea,
    /// <summary>A river.</summary>
    River,
    /// <summary>The mountains.</summary>
    Mountain,
    /// <summary>The fire in a volcano.</summary>
    Fire,
    /// <summary>The forest.</summary>
    Forest,
    /// <summary>The sun.</summary>
    Sun,
    /// <summary>The sky and its storms.</summary>
    Sky,
    /// <summary>The dead.</summary>
    Ancestors,
}

/// <summary>One who ruled a realm.</summary>
/// <param name="Name">Their name, with a number if others there bore it before.</param>
/// <param name="From">The year they came to rule.</param>
/// <param name="Gift">What they were best at.</param>
/// <param name="Faith">Their faith, or -1.</param>
/// <param name="Rose">Why the one before was overthrown, if so.</param>
public sealed record Ruler(string Name, int From, Gift Gift, int Faith, Reason Rose);

/// <summary>A people that has come to rule itself.</summary>
/// <param name="Name">Its name.</param>
/// <param name="Seat">The map cell it began in.</param>
/// <param name="Founded">The year it began.</param>
/// <param name="Parent">The realm it broke away from, or -1.</param>
/// <param name="Reason">Why it broke away.</param>
public sealed record Realm(string Name, int Seat, int Founded, int Parent, Reason Reason)
{
    /// <summary>The year it ended, or <see cref="History.Years"/>.</summary>
    public int Ended { get; internal set; } = History.Years;

    /// <summary>How it ended.</summary>
    public Fate Fate { get; internal set; }

    /// <summary>The realm that conquered it, or -1.</summary>
    public int By { get; internal set; } = -1;

    /// <summary>Why it fell apart.</summary>
    public Reason Why { get; internal set; }

    /// <summary>What it is known for.</summary>
    public Renown Renown { get; internal set; }

    /// <summary>Its rulers, in order.</summary>
    public IReadOnlyList<Ruler> Rulers => Line;

    internal List<Ruler> Line { get; } = [];
}

/// <summary>A war, begun by the ruler of <paramref name="Attacker"/> in the year <paramref name="From"/>.</summary>
/// <param name="Attacker">The realm that began it.</param>
/// <param name="Defender">The realm it was begun against.</param>
/// <param name="From">Its first year.</param>
/// <param name="Reason">Why.</param>
public sealed record War(int Attacker, int Defender, int From, Reason Reason)
{
    /// <summary>Its last year.</summary>
    public int To { get; internal set; } = History.Years;

    /// <summary>Map cells the attacker had won by then, less those it had lost.</summary>
    public int Won { get; internal set; }

    /// <summary>How many died of it.</summary>
    public int Dead { get; internal set; }
}

/// <summary>A faith.</summary>
/// <param name="Name">The name it gives what it reveres.</param>
/// <param name="Reveres">What that is.</param>
/// <param name="Cell">Where it began.</param>
/// <param name="Founded">When.</param>
/// <param name="Parent">The faith it broke away from, or -1.</param>
public sealed record Faith(string Name, Reveres Reveres, int Cell, int Founded, int Parent);

/// <summary>A mine, from the year it was opened to the year it was worked out or left.</summary>
/// <param name="Cell">Where it is.</param>
/// <param name="Metal">What it yields.</param>
/// <param name="Opened">Its first year.</param>
/// <param name="Closed">Its last.</param>
/// <param name="Tonnes">What it yielded in all.</param>
public sealed record Mine(int Cell, Metal Metal, int Opened, int Closed, int Tonnes);

/// <summary>A plague, or if it began at a <paramref name="Volcano"/>, an eruption.</summary>
/// <param name="Year">When.</param>
/// <param name="Cell">Where it began.</param>
/// <param name="Volcano">The volcano's place in the world's list, or -1.</param>
/// <param name="Dead">How many died.</param>
public sealed record Disaster(int Year, int Cell, int Volcano, int Dead);

/// <summary>From <paramref name="Year"/> on, map cell <paramref name="Cell"/> belongs to <paramref name="To"/> (-1: to none): a realm, or a faith.</summary>
public readonly record struct Change(int Cell, int Year, int To);

/// <summary>
/// All that happened in a world (D-066), from the first wanderers to the last year. It is decided once, by decades, and the map
/// then shows any year of it. Fields per map cell are kept every <see cref="Frame"/> years, the first in year 0.
/// </summary>
/// <param name="People">How many live in each cell: 1.25 times the square root of their number.</param>
/// <param name="Craft">How far each cell's people have come: 25 times the ages behind them (0 wanderers, 1 farmers, 2 villages, 3
/// strongholds, 4 kingdoms, 5 the high age).</param>
/// <param name="Trees">Full-grown trees in each cell: 0.05 times the square root of their number.</param>
/// <param name="Rules">Every change of ruler, by cell and then by year.</param>
/// <param name="Beliefs">Every change of faith, by cell and then by year.</param>
/// <param name="Realms">The realms, in order of their founding.</param>
/// <param name="Wars">The wars, in order.</param>
/// <param name="Faiths">The faiths, in order.</param>
/// <param name="Mines">The mines, in the order they closed.</param>
/// <param name="Disasters">Plagues and eruptions, in order.</param>
public sealed record History(IReadOnlyList<byte[]> People, IReadOnlyList<byte[]> Craft, IReadOnlyList<byte[]> Trees, IReadOnlyList<Change> Rules, IReadOnlyList<Change> Beliefs, IReadOnlyList<Realm> Realms, IReadOnlyList<War> Wars, IReadOnlyList<Faith> Faiths, IReadOnlyList<Mine> Mines, IReadOnlyList<Disaster> Disasters)
{
    /// <summary>The last year.</summary>
    public const int Years = 10_000;

    /// <summary>Years it moves on at a time.</summary>
    public const int Step = 10;

    /// <summary>Years between two frames.</summary>
    public const int Frame = 100;

    /// <summary>The last age: the most a people's craft can be.</summary>
    public const int HighAge = 5;
}
