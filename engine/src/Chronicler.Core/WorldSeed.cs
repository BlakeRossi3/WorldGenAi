using System.Globalization;
using Chronicler.Core.Hashing;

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
    /// <summary>
    /// Parses a decimal seed such as <c>"42"</c>, or a word seed such as <c>"Dragonfall"</c>: 1–64 letters, digits,
    /// spaces, hyphens and apostrophes, starting with a letter, A–Z folded to lower case, hashed (CORE-004).
    /// </summary>
    public static bool TryParse(string? text, out WorldSeed seed)
    {
        bool ok = uint.TryParse(text, NumberStyles.None, CultureInfo.InvariantCulture, out uint value);
        if (!ok && text is { Length: > 0 and <= 64 } && char.IsLetter(text[0])
            && text.All(c => char.IsLetterOrDigit(c) || c is ' ' or '-' or '\''))
        {
            ulong hash = StableHash.Fnv1a64(string.Concat(text.Select(c => c is >= 'A' and <= 'Z' ? (char)(c + 32) : c)));
            (ok, value) = (true, (uint)(hash ^ (hash >> 32)));
        }
        seed = new WorldSeed(value);
        return ok;
    }

    /// <summary>The 64-bit key that stream derivation starts from.</summary>
    public ulong Key => Value;

    /// <inheritdoc />
    public override string ToString() => Value.ToString(CultureInfo.InvariantCulture);
}
