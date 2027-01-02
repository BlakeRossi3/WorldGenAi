namespace Chronicler.Sim;

/// <summary>A war, begun by the ruler of <paramref name="Attacker"/> in the year <paramref name="From"/>.</summary>
/// <param name="Attacker">The realm that began it.</param>
/// <param name="Defender">The realm it was begun against.</param>
/// <param name="From">Its first year.</param>
/// <param name="Reason">Why.</param>
public sealed record War(int Attacker, int Defender, int From, Reason Reason)
{
    /// <summary>Realms that fought beside the attacker.</summary>
    public IReadOnlyList<int> With => Friends;

    /// <summary>Realms that fought beside the defender.</summary>
    public IReadOnlyList<int> Against => Foes;

    internal List<int> Friends { get; } = [];
    internal List<int> Foes { get; } = [];

    /// <summary>Its last year.</summary>
    public int To { get; internal set; } = History.Years;

    /// <summary>Map cells the attacker had won by then, less those it had lost.</summary>
    public int Won { get; internal set; }

    /// <summary>How many died of it.</summary>
    public int Dead { get; internal set; }

    /// <summary>The worst the attacker held against the defender when it began.</summary>
    public Wrong Wrong { get; internal init; }

    /// <summary>The year that was done, or 0.</summary>
    public int Since { get; internal init; }

    /// <summary>Whether the attacker was the defender's friend until then.</summary>
    public bool Broken { get; internal init; }

    /// <summary>If it was begun over trade: the defender's market town that the attacker's goods came through, and what most of them were.</summary>
    public (int Town, Good Good)? Over { get; internal init; }

    /// <summary>The most soldiers for hire that one side paid.</summary>
    public int Hired { get; internal set; }

    internal int Campaign { get; set; } // the year of its last battles

    /// <summary>Its deadliest battle, if any was fought.</summary>
    public Battle? Greatest { get; internal set; }
}

/// <summary>A battle.</summary>
/// <param name="Year">When.</param>
/// <param name="Cell">Where.</param>
/// <param name="Dead">How many died.</param>
public sealed record Battle(int Year, int Cell, int Dead);
