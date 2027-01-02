using Chronicler.Peoples;

namespace Chronicler.Sim;

/// <summary>What is carried from those who have it to those who lack it.</summary>
public enum Good : byte
{
    /// <summary>Volcanic glass, for blades before there was metal.</summary>
    Obsidian,
    /// <summary>Grain, for towns.</summary>
    Grain,
    /// <summary>Timber.</summary>
    Timber,
    /// <summary>Salt, from the sea or a spring.</summary>
    Salt,
    /// <summary>Copper.</summary>
    Copper,
    /// <summary>Iron.</summary>
    Iron,
    /// <summary>Silver and gold.</summary>
    Silver,
    /// <summary>Furs from the cold woods.</summary>
    Furs,
    /// <summary>Spices and dyes from the hot woods.</summary>
    Spices,
    /// <summary>Wine.</summary>
    Wine,
    /// <summary>Coal, to those whose wood is gone.</summary>
    Coal,
    /// <summary>Amber, that cold seas wash up.</summary>
    Amber,
    /// <summary>Gems.</summary>
    Gems,
}

/// <summary>A town that lives off the trade that passes.</summary>
/// <param name="Cell">Where.</param>
/// <param name="From">The year it became one.</param>
/// <param name="Good">What was traded there most.</param>
/// <param name="Port">Whether it lives off ships.</param>
/// <param name="Bought">What its own people bought most.</param>
public sealed record Market(int Cell, int From, Good Good, bool Port, Good Bought)
{
    /// <summary>The year trade left it, or <see cref="History.Years"/>.</summary>
    public int To { get; internal set; } = History.Years;

    /// <summary>The year silt from the fields up the river closed its harbour, or 0.</summary>
    public int Silted { get; internal set; }
}

/// <summary>A stretch of a busy trade route, between two cells side by side.</summary>
/// <param name="A">The one.</param>
/// <param name="B">The other.</param>
/// <param name="From">Since when.</param>
/// <param name="Good">What was carried there most.</param>
public sealed record Route(int A, int B, int From, Good Good)
{
    /// <summary>Until when.</summary>
    public int To { get; internal set; } = History.Years;
}

/// <summary>A mine, from the year it was opened to the year it was worked out or left.</summary>
/// <param name="Cell">Where it is.</param>
/// <param name="Metal">What it yields.</param>
/// <param name="Opened">Its first year.</param>
/// <param name="Closed">Its last.</param>
/// <param name="Tonnes">What it yielded in all.</param>
public sealed record Mine(int Cell, Metal Metal, int Opened, int Closed, int Tonnes);
