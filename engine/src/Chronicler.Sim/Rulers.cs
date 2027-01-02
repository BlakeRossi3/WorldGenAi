namespace Chronicler.Sim;

/// <summary>One who ruled a realm.</summary>
/// <param name="Name">Their name, with a number if others there bore it before.</param>
/// <param name="From">The year they came to rule.</param>
/// <param name="Born">The year they were born.</param>
/// <param name="Kin">What they were to the one before.</param>
/// <param name="Gift">What they were best at.</param>
/// <param name="Faith">Their faith, or -1.</param>
/// <param name="Rose">Why the one before was overthrown, if so.</param>
public sealed record Ruler(string Name, int From, int Born, Kin Kin, Gift Gift, int Faith, Reason Rose)
{
    /// <summary>How their time ended.</summary>
    public Death Death { get; internal set; } = Death.None;

    /// <summary>How many parts in a hundred of what their people made they took, at most.</summary>
    public int Tax { get; internal set; }

    /// <summary>Which ruler of the realm was their father or mother, or -1.</summary>
    public int Parent { get; internal init; } = -1;

    /// <summary>Their children, eldest first.</summary>
    public IReadOnlyList<Child> Children => Brood;

    /// <summary>What they want most.</summary>
    public Aim Aim { get; internal set; }

    /// <summary>The realm it is about, or -1.</summary>
    public int Target { get; internal set; } = -1;

    /// <summary>How many rulers before them wanted it and died without it.</summary>
    public int Sworn { get; internal set; }

    /// <summary>The year they got it, or 0.</summary>
    public int Done { get; internal set; }

    /// <summary>The realm that killed them, in battle or by murder; their own if their kin did; or -1.</summary>
    public int By { get; internal set; } = -1;

    internal List<Child> Brood { get; } = [];
}

/// <summary>A child of a ruler. One who came to rule has the same year of birth as that <see cref="Ruler"/>.</summary>
/// <param name="Born">The year they were born.</param>
public sealed record Child(int Born)
{
    /// <summary>The year they died, or would have.</summary>
    public int Died { get; internal set; }

    /// <summary>The realm whose ruling house they married into, or -1.</summary>
    public int To { get; internal set; } = -1;

    /// <summary>The year they did.</summary>
    public int Wed { get; internal set; }
}

/// <summary>What a ruler was to the one before.</summary>
public enum Kin : byte
{
    /// <summary>None: the first, or one who took the throne. Their house begins with them.</summary>
    None,
    /// <summary>A son or daughter.</summary>
    Child,
    /// <summary>A brother or sister.</summary>
    Sibling,
    /// <summary>A cousin, nephew or niece.</summary>
    Cousin,
    /// <summary>None, but chosen.</summary>
    Chosen,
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

/// <summary>What a ruler wants most.</summary>
public enum Aim : byte
{
    /// <summary>They ruled too short a time for anyone to know.</summary>
    None,
    /// <summary>To keep what they have.</summary>
    Keep,
    /// <summary>To make another pay for what it did.</summary>
    Vengeance,
    /// <summary>To rule more than they were left: a tenth, and some land besides.</summary>
    Conquest,
    /// <summary>To leave a great work behind.</summary>
    Build,
    /// <summary>To see their markets grow by half.</summary>
    Riches,
    /// <summary>To pay tribute no longer.</summary>
    Freedom,
    /// <summary>To hold the place where their faith began.</summary>
    HolyPlace,
    /// <summary>To join another realm of their people to their own.</summary>
    Unity,
    /// <summary>To be safe from a stronger neighbour.</summary>
    Safety,
}

/// <summary>What one house did to another, the worst last.</summary>
public enum Wrong : byte
{
    /// <summary>Nothing.</summary>
    None,
    /// <summary>It ruled them, until they broke away.</summary>
    Rule,
    /// <summary>It took land.</summary>
    Land,
    /// <summary>It broke away.</summary>
    Rebellion,
    /// <summary>It was a friend, and did not come when the other was attacked.</summary>
    Abandoned,
    /// <summary>Its army killed their ruler.</summary>
    Slain,
    /// <summary>It took their seat.</summary>
    Sack,
    /// <summary>It was a friend, and attacked them.</summary>
    Betrayal,
    /// <summary>It had their ruler murdered.</summary>
    Murder,
}

/// <summary>How a ruler's time ended.</summary>
public enum Death : byte
{
    /// <summary>In bed.</summary>
    Natural,
    /// <summary>In battle.</summary>
    Battle,
    /// <summary>By murder.</summary>
    Murder,
    /// <summary>Not by death: they were overthrown.</summary>
    Overthrown,
    /// <summary>Not at all: their realm ended, or history did.</summary>
    None,
}
