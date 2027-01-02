namespace Chronicler.Sim;

/// <summary>A people that has come to rule itself.</summary>
/// <param name="Name">Its name.</param>
/// <param name="Seat">The map cell it began in.</param>
/// <param name="Folk">The people who founded it.</param>
/// <param name="Founded">The year it began.</param>
/// <param name="Parent">The realm it broke away from, or -1.</param>
/// <param name="Reason">Why it broke away.</param>
public sealed record Realm(string Name, int Seat, int Folk, int Founded, int Parent, Reason Reason)
{
    /// <summary>The year it ended, or <see cref="History.Years"/>.</summary>
    public int Ended { get; internal set; } = History.Years;

    /// <summary>How it ended.</summary>
    public Fate Fate { get; internal set; }

    /// <summary>The realm that conquered or inherited it, or -1.</summary>
    public int By { get; internal set; } = -1;

    /// <summary>Why it fell apart.</summary>
    public Reason Why { get; internal set; }

    /// <summary>Who holds power in it.</summary>
    public Order Order { get; internal set; }

    /// <summary>What it is known for.</summary>
    public Renown Renown { get; internal set; }

    /// <summary>Its rulers, in order.</summary>
    public IReadOnlyList<Ruler> Rulers => Line;

    /// <summary>Where its seat went, in order.</summary>
    public IReadOnlyList<Move> Moves => Seats;

    internal List<Ruler> Line { get; } = [];
    internal List<Move> Seats { get; } = [];
}

/// <summary>A realm's seat goes to another town.</summary>
/// <param name="Year">When.</param>
/// <param name="Cell">To which map cell.</param>
/// <param name="Reason">Why: distance, trade, safety, or conquest if the old one was lost.</param>
public sealed record Move(int Year, int Cell, Reason Reason);

/// <summary>Who holds power in a realm, once its people build strongholds; before that all have chiefs.</summary>
public enum Order : byte
{
    /// <summary>A ruler and their house.</summary>
    Crown,
    /// <summary>A city that chooses its first citizen.</summary>
    Republic,
    /// <summary>Its priests.</summary>
    Temple,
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
    /// <summary>Its last ruler left it to the ruler of another, by marriage or as its lord.</summary>
    Joined,
}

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
    /// <summary>What the other's house once did to theirs (<see cref="Wrong"/>).</summary>
    Revenge,
    /// <summary>Harvests failed.</summary>
    Hunger,
    /// <summary>The seat was too far away to rule them.</summary>
    Distance,
    /// <summary>They had been conquered and never forgot it.</summary>
    Conquest,
    /// <summary>A poor ruler.</summary>
    Misrule,
    /// <summary>More than one claimed the throne.</summary>
    Throne,
    /// <summary>They were another people, with a tongue of their own.</summary>
    Tongue,
    /// <summary>They paid tribute, and would no longer.</summary>
    Freedom,
    /// <summary>For a war, a town of the other's that takes toll of what they buy; for a seat, more trade.</summary>
    Trade,
    /// <summary>Taxes, or coins that were not worth what they said.</summary>
    Taxes,
    /// <summary>Too many of them were not free.</summary>
    Bondage,
    /// <summary>Armies and raiders came too often.</summary>
    Safety,
    /// <summary>To bring all who speak one tongue under one ruler.</summary>
    Unity,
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
    /// <summary>Its markets and merchants.</summary>
    Trade,
}

/// <summary>Tribute that realm <paramref name="Vassal"/> paid to realm <paramref name="Lord"/> from the year <paramref name="From"/>.</summary>
public sealed record Bond(int Vassal, int Lord, int From)
{
    /// <summary>The year it ended.</summary>
    public int To { get; internal set; } = History.Years;
}

/// <summary>Free towns that stand together from the year <paramref name="From"/> on.</summary>
public sealed record League(int From)
{
    /// <summary>The realms in it, in the order they joined.</summary>
    public IReadOnlyList<int> Realms => Towns;

    internal List<int> Towns { get; } = [];

    /// <summary>The year fewer than two were left.</summary>
    public int To { get; internal set; } = History.Years;
}

/// <summary>A rising that was put down.</summary>
/// <param name="Year">When.</param>
/// <param name="Cell">Where it began.</param>
/// <param name="Realm">Against whose ruler.</param>
/// <param name="Reason">Why.</param>
/// <param name="Dead">How many died.</param>
public sealed record Revolt(int Year, int Cell, int Realm, Reason Reason, int Dead);

/// <summary>What a ruler set down.</summary>
/// <param name="What">What.</param>
/// <param name="Year">When.</param>
/// <param name="Realm">For which realm.</param>
/// <param name="Ruler">Which of its rulers.</param>
public sealed record Decree(Edict What, int Year, int Realm, int Ruler);

/// <summary>What a ruler set down for their realm.</summary>
public enum Edict : byte
{
    /// <summary>Laws, in writing.</summary>
    Laws,
    /// <summary>Its first coins.</summary>
    Coins,
    /// <summary>Less silver in its coins, to pay for a war.</summary>
    Debased,
}
