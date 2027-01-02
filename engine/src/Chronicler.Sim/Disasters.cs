namespace Chronicler.Sim;

/// <summary>A disaster that killed many.</summary>
/// <param name="Year">When.</param>
/// <param name="Cell">Where it began.</param>
/// <param name="Blow">What it was.</param>
/// <param name="Dead">How many died.</param>
public sealed record Disaster(int Year, int Cell, Blow Blow, int Dead);

/// <summary>What struck.</summary>
public enum Blow : byte
{
    /// <summary>A plague.</summary>
    Plague,
    /// <summary>A volcano erupted.</summary>
    Eruption,
    /// <summary>Harvests failed a whole realm.</summary>
    Famine,
    /// <summary>The ground shook.</summary>
    Earthquake,
    /// <summary>A river rose.</summary>
    Flood,
    /// <summary>A realm's seat was stormed and burnt.</summary>
    Sack,
    /// <summary>Raiders came over the border or the sea.</summary>
    Raid,
    /// <summary>A volcano's ash dimmed the sun for years.</summary>
    Winter,
    /// <summary>Soldiers for hire plundered the land when no one paid them any more.</summary>
    Company,
}

/// <summary>A lake behind a landslide or lava that dammed a valley.</summary>
/// <param name="Cell">Where.</param>
/// <param name="From">The year the dam came down.</param>
/// <param name="Lava">Whether lava dammed it.</param>
public sealed record Lake(int Cell, int From, bool Lava)
{
    /// <summary>The year its dam burst, or it had silted up; <see cref="History.Years"/> if it is still there.</summary>
    public int To { get; internal set; }

    /// <summary>How many drowned down the valley when the dam burst.</summary>
    public int Dead { get; internal set; }

    /// <summary>How many lived where its water stands, and had to leave.</summary>
    public int Homeless { get; internal init; }
}
