using Chronicler.Core.Hashing;

namespace Chronicler.Core.Random;

/// <summary>
/// Derives independent, named random streams from a world seed.
/// </summary>
/// <remarks>
/// Each subsystem draws from its own stream, e.g. <c>Derive(seed, "terrain")</c> and <c>Derive(seed, "history")</c>,
/// so adding draws to one subsystem never reshuffles another. Stream names are part of the determinism contract:
/// renaming one changes every world, so treat them like public API.
/// </remarks>
public static class WorldRng
{
    /// <summary>Creates the generator for a stream path, e.g. <c>("terrain")</c> or <c>("peoples", "culture:3")</c>.</summary>
    public static Pcg32 Derive(ulong worldSeed, params ReadOnlySpan<string> path)
    {
        if (path.IsEmpty)
        {
            throw new ArgumentException("A stream path needs at least one name.", nameof(path));
        }
        ulong key = worldSeed;
        foreach (string name in path)
        {
            key = StableHash.Combine(key, name);
        }
        return FromKey(key);
    }

    /// <summary>
    /// Creates the generator for a retry of a stage after a failed quality gate (QUALITY.md):
    /// attempt 0 is the normal stream, attempt <c>n</c> is a fresh, deterministic re-roll.
    /// </summary>
    public static Pcg32 DeriveAttempt(ulong worldSeed, string stage, int attempt)
    {
        ArgumentOutOfRangeException.ThrowIfNegative(attempt);
        ulong key = StableHash.Combine(worldSeed, stage);
        return FromKey(attempt == 0 ? key : StableHash.Combine(key, (ulong)attempt));
    }

    // State and stream both come from the key, so distinct names give non-overlapping sequences.
    private static Pcg32 FromKey(ulong key) => new(StableHash.Mix64(key), StableHash.Mix64(key ^ 0xD1B54A32D192ED03UL));
}
