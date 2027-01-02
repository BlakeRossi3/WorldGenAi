namespace Chronicler.Sim;

/// <summary>A people with a tongue of its own.</summary>
/// <param name="Name">What it calls itself.</param>
/// <param name="Cell">Where it began.</param>
/// <param name="Founded">When.</param>
/// <param name="Parent">The people it grew apart from, or -1.</param>
public sealed record Folk(string Name, int Cell, int Founded, int Parent);

/// <summary>A faith.</summary>
/// <param name="Name">The name it gives what it reveres.</param>
/// <param name="Reveres">What that is.</param>
/// <param name="Cell">Where it began.</param>
/// <param name="Founded">When.</param>
/// <param name="Parent">The faith it broke away from, or -1.</param>
public sealed record Faith(string Name, Reveres Reveres, int Cell, int Founded, int Parent)
{
    /// <summary>How many a year walked to where it began, by century.</summary>
    public IReadOnlyList<int> Pilgrims => Crowds;

    internal int[] Crowds { get; } = new int[History.Years / History.Frame];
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
