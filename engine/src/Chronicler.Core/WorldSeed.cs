using System.Globalization;

namespace Chronicler.Core;

/// <summary>
/// The user-facing seed of a world: an unsigned 32-bit integer.
/// </summary>
/// <remarks>
/// 32 bits keeps seeds exactly representable in JavaScript numbers and short in URLs (<c>/w/42</c>),
/// while giving four billion worlds. Internally it is widened to 64 bits and hashed per stream.
/// </remarks>
/// <param name="Value">The raw seed value.</param>
public readonly record struct WorldSeed(uint Value)
{
    /// <summary>Parses a decimal seed such as <c>"42"</c>.</summary>
    public static bool TryParse(string? text, out WorldSeed seed)
    {
        bool ok = uint.TryParse(text, NumberStyles.None, CultureInfo.InvariantCulture, out uint value);
        seed = new WorldSeed(value);
        return ok;
    }

    /// <summary>The 64-bit key that stream derivation starts from.</summary>
    public ulong Key => Value;

    /// <inheritdoc />
    public override string ToString() => Value.ToString(CultureInfo.InvariantCulture);
}
