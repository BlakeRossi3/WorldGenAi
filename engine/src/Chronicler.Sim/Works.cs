namespace Chronicler.Sim;

/// <summary>A great work.</summary>
/// <param name="What">What it is.</param>
/// <param name="Year">When it was finished.</param>
/// <param name="Cell">Where it stands.</param>
/// <param name="Realm">Whose ruler had it built.</param>
/// <param name="Ruler">Which of its rulers.</param>
public sealed record Monument(Work What, int Year, int Cell, int Realm, int Ruler)
{
    /// <summary>The year people carried its stones off for their houses, or 0.</summary>
    public int Robbed { get; internal set; }

    /// <summary>The years in which it was finished in a greater form, at most three: a temple or a fort.</summary>
    public IReadOnlyList<int> Raised => Greater;

    internal List<int> Greater { get; } = [];

    internal double Labour { get; set; } // years of work done towards the next

    internal int Last => Greater.Count > 0 ? Greater[^1] : Year;
}

/// <summary>What a ruler had built.</summary>
public enum Work : byte
{
    /// <summary>A ring of standing stones.</summary>
    Stones,
    /// <summary>A mound over a ruler's grave.</summary>
    Mound,
    /// <summary>A temple.</summary>
    Temple,
    /// <summary>Walls around the seat.</summary>
    Walls,
    /// <summary>Canals that water the fields.</summary>
    Canal,
    /// <summary>A paved road through the realm.</summary>
    Road,
    /// <summary>A harbour with a light.</summary>
    Harbour,
    /// <summary>A library.</summary>
    Library,
    /// <summary>A fort where raiders or armies come through.</summary>
    Fort,
}

/// <summary>The first time anyone in the world found something out.</summary>
/// <param name="What">What.</param>
/// <param name="Year">When.</param>
/// <param name="Cell">Where.</param>
/// <param name="Realm">In which realm, or -1.</param>
public sealed record Discovery(Invention What, int Year, int Cell, int Realm);

/// <summary>What people found out, in the order they mostly do.</summary>
public enum Invention : byte
{
    /// <summary>Sowing and reaping.</summary>
    Farming,
    /// <summary>Fired pots.</summary>
    Pottery,
    /// <summary>The loom.</summary>
    Weaving,
    /// <summary>The ox-drawn plough.</summary>
    Plough,
    /// <summary>The wheel.</summary>
    Wheel,
    /// <summary>The sail.</summary>
    Sail,
    /// <summary>Bronze.</summary>
    Bronze,
    /// <summary>Writing.</summary>
    Writing,
    /// <summary>Riding horses.</summary>
    Riding,
    /// <summary>A calendar.</summary>
    Calendar,
    /// <summary>Iron from ore.</summary>
    Iron,
    /// <summary>Coins.</summary>
    Coins,
    /// <summary>The arch.</summary>
    Arch,
    /// <summary>The water mill.</summary>
    WaterMill,
    /// <summary>Glass blowing.</summary>
    Glass,
    /// <summary>The heavy plough.</summary>
    HeavyPlough,
    /// <summary>Paper.</summary>
    Paper,
    /// <summary>The compass.</summary>
    Compass,
    /// <summary>The windmill.</summary>
    Windmill,
    /// <summary>Stone castles.</summary>
    Castle,
    /// <summary>The mechanical clock.</summary>
    Clock,
    /// <summary>The blast furnace.</summary>
    BlastFurnace,
}
