using Chronicler.Core.Hashing;

namespace Chronicler.Core.Random;

/// <summary>
/// Derives independent, named random streams from a world seed.
/// </summary>
/// <remarks>
/// Each subsystem draws from its own stream, e.g. <c>Derive(seed, "terrain")</c> and <c>Derive(seed, "history")</c>.
/// Adding draws to one subsystem therefore never reshuffles another: a new history feature does not move a
/// single mountain on an existing seed. Stream names are part of the determinism contract: renaming one
/// changes every world, so treat them like public API.
/// </remarks>
public static class WorldRng
{
    /// <summary>Creates the generator for a named stream of a world.</summary>
    public static Pcg32 Derive(ulong worldSeed, string streamName)
    {
        ArgumentNullException.ThrowIfNull(streamName);
        return FromKey(StableHash.Combine(worldSeed, streamName));
    }

    /// <summary>Creates the generator for a nested stream path, e.g. <c>("peoples", "names", "culture:3")</c>.</summary>
    public static Pcg32 Derive(ulong worldSeed, params ReadOnlySpan<string> path)
    {
        if (path.IsEmpty)
        {
            throw new ArgumentException("A stream path needs at least one name.", nameof(path));
        }
        ulong key = worldSeed;
        foreach (string name in path)
        {
            ArgumentNullException.ThrowIfNull(name);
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
        if (attempt > 0)
        {
            key = StableHash.Combine(key, (ulong)attempt);
        }
        return FromKey(key);
    }

    private static Pcg32 FromKey(ulong key) =>
        // State and stream both come from the key, so distinct names give non-overlapping sequences.
        new(StableHash.Mix64(key), StableHash.Mix64(key ^ 0xD1B54A32D192ED03UL));
}
