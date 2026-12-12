namespace Chronicler.Worldgen;

/// <summary>Size and resolution of a generated world.</summary>
/// <param name="Width">Map width in map units.</param>
/// <param name="Height">Map height in map units.</param>
/// <param name="Spacing">Minimum distance between mesh points; smaller means more, finer cells.</param>
public sealed record WorldGenSettings(double Width, double Height, double Spacing)
{
    /// <summary>The default 16:10 map with roughly 15k cells.</summary>
    public static WorldGenSettings Default { get; } = new(1600, 1000, 9.5);

    /// <summary>Throws if a setting is out of range.</summary>
    public void Validate()
    {
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(Width);
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(Height);
        ArgumentOutOfRangeException.ThrowIfLessThan(Spacing, 1.0);
    }
}
