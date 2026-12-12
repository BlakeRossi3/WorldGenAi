namespace Chronicler.Worldgen;

/// <summary>Size and resolution of a generated world.</summary>
/// <param name="Width">Map width in map units.</param>
/// <param name="Height">Map height in map units.</param>
/// <param name="Spacing">Minimum distance between mesh points; smaller means more, finer cells.</param>
/// <param name="RelaxIterations">Lloyd relaxation passes applied to the sites (0 disables).</param>
/// <param name="Archetype">Terrain archetype (see <see cref="TerrainTemplate.All"/>); null lets the seed choose.</param>
public sealed record WorldGenSettings(double Width, double Height, double Spacing, int RelaxIterations = 1, string? Archetype = null)
{
    /// <summary>The default 16:10 map with roughly 11k cells.</summary>
    public static WorldGenSettings Default { get; } = new(1600, 1000, 9.5);

    /// <summary>Throws if a setting is out of range.</summary>
    public void Validate()
    {
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(Width);
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(Height);
        ArgumentOutOfRangeException.ThrowIfLessThan(Spacing, 1.0);
        ArgumentOutOfRangeException.ThrowIfNegative(RelaxIterations);
        ArgumentOutOfRangeException.ThrowIfGreaterThan(RelaxIterations, 10);
    }
}
