using System.Numerics;

namespace Chronicler.Core.Random;

/// <summary>
/// PCG32 (XSH-RR 64/32) pseudo-random generator by Melissa O'Neill, https://www.pcg-random.org.
/// </summary>
/// <remarks>
/// <para>We own this algorithm instead of using <c>System.Random</c>, whose seeded sequence is not
/// contractually stable across .NET versions. Seeds must reproduce worlds forever (DECISIONS D-004).</para>
/// <para>The output matches the reference <c>pcg32_random_r</c> from pcg-c-basic exactly; a unit test locks that.
/// Every helper below is built only from integer arithmetic and exactly-rounded IEEE operations, so results
/// are identical on every platform.</para>
/// <para>This is a mutable reference type on purpose: copying a struct RNG silently duplicates a stream.</para>
/// </remarks>
public sealed class Pcg32
{
    private const ulong Multiplier = 6364136223846793005UL;
    private const double TwoPow53Inverse = 1.0 / 9007199254740992.0; // 2^-53
    private const float TwoPow24Inverse = 1.0f / 16777216.0f; // 2^-24

    private ulong _state;
    private readonly ulong _increment;

    /// <summary>Creates a generator, equivalent to <c>pcg32_srandom_r(rng, initState, initSequence)</c>.</summary>
    /// <param name="initState">Starting state (the "seed").</param>
    /// <param name="initSequence">Stream selector. Generators with different sequences never overlap.</param>
    public Pcg32(ulong initState, ulong initSequence)
    {
        _state = 0;
        _increment = (initSequence << 1) | 1UL;
        NextUInt();
        _state = unchecked(_state + initState);
        NextUInt();
    }

    /// <summary>Returns a uniformly distributed 32-bit value.</summary>
    public uint NextUInt()
    {
        ulong old = _state;
        _state = unchecked((old * Multiplier) + _increment);
        uint xorShifted = (uint)(((old >> 18) ^ old) >> 27);
        int rotation = (int)(old >> 59);
        return BitOperations.RotateRight(xorShifted, rotation);
    }

    /// <summary>Returns a uniform value in <c>[0, bound)</c> without modulo bias (Lemire's method).</summary>
    /// <exception cref="ArgumentOutOfRangeException"><paramref name="bound"/> is zero.</exception>
    public uint NextUInt(uint bound)
    {
        ArgumentOutOfRangeException.ThrowIfZero(bound);
        ulong product = (ulong)NextUInt() * bound;
        uint low = (uint)product;
        if (low < bound)
        {
            uint threshold = unchecked(0u - bound) % bound;
            while (low < threshold)
            {
                product = (ulong)NextUInt() * bound;
                low = (uint)product;
            }
        }
        return (uint)(product >> 32);
    }

    /// <summary>Returns a uniform integer in <c>[minInclusive, maxExclusive)</c>.</summary>
    /// <exception cref="ArgumentOutOfRangeException">The range is empty or wider than 2^32 - 1.</exception>
    public int NextInt(int minInclusive, int maxExclusive)
    {
        long range = (long)maxExclusive - minInclusive;
        if (range <= 0 || range > uint.MaxValue)
        {
            throw new ArgumentOutOfRangeException(nameof(maxExclusive), $"Invalid range [{minInclusive}, {maxExclusive}).");
        }
        return (int)(minInclusive + NextUInt((uint)range));
    }

    /// <summary>Returns a uniform integer in <c>[0, maxExclusive)</c>.</summary>
    public int NextInt(int maxExclusive) => NextInt(0, maxExclusive);

    /// <summary>Returns a uniform double in <c>[0, 1)</c> with 53 bits of precision (consumes two draws).</summary>
    public double NextDouble()
    {
        ulong high = NextUInt() >> 5; // 27 bits
        ulong low = NextUInt() >> 6;  // 26 bits
        return ((high << 26) | low) * TwoPow53Inverse;
    }

    /// <summary>Returns a uniform double in <c>[min, max)</c>.</summary>
    public double NextDouble(double min, double max) => min + ((max - min) * NextDouble());

    /// <summary>Returns a uniform float in <c>[0, 1)</c> with 24 bits of precision (one draw).</summary>
    public float NextFloat() => (NextUInt() >> 8) * TwoPow24Inverse;

    /// <summary>Returns a uniform float in <c>[min, max)</c>.</summary>
    public float NextFloat(float min, float max) => min + ((max - min) * NextFloat());

    /// <summary>Returns <c>true</c> with probability <paramref name="probability"/> (clamped to [0, 1]).</summary>
    public bool Chance(double probability) => NextDouble() < probability;

    /// <summary>Picks a uniformly random element.</summary>
    /// <exception cref="ArgumentException">The list is empty.</exception>
    public T Pick<T>(IReadOnlyList<T> items)
    {
        ArgumentNullException.ThrowIfNull(items);
        if (items.Count == 0)
        {
            throw new ArgumentException("Cannot pick from an empty list.", nameof(items));
        }
        return items[NextInt(items.Count)];
    }

    /// <summary>
    /// Picks an index with probability proportional to its weight. Zero-weight entries are never chosen.
    /// </summary>
    /// <exception cref="ArgumentException">A weight is negative or not finite, or all weights are zero.</exception>
    public int WeightedIndex(ReadOnlySpan<double> weights)
    {
        double total = 0;
        foreach (double w in weights)
        {
            if (!double.IsFinite(w) || w < 0)
            {
                throw new ArgumentException("Weights must be finite and non-negative.", nameof(weights));
            }
            total += w;
        }
        if (total <= 0)
        {
            throw new ArgumentException("At least one weight must be positive.", nameof(weights));
        }

        double target = NextDouble() * total;
        int lastPositive = -1;
        for (int i = 0; i < weights.Length; i++)
        {
            if (weights[i] <= 0)
            {
                continue;
            }
            lastPositive = i;
            target -= weights[i];
            if (target < 0)
            {
                return i;
            }
        }
        // Floating-point rounding can leave a tiny remainder; fall back to the last eligible index.
        return lastPositive;
    }

    /// <summary>Picks an element with probability proportional to <paramref name="weightOf"/>.</summary>
    public T WeightedPick<T>(IReadOnlyList<T> items, Func<T, double> weightOf)
    {
        ArgumentNullException.ThrowIfNull(items);
        ArgumentNullException.ThrowIfNull(weightOf);
        double[] weights = new double[items.Count];
        for (int i = 0; i < items.Count; i++)
        {
            weights[i] = weightOf(items[i]);
        }
        return items[WeightedIndex(weights)];
    }

    /// <summary>Shuffles in place with an unbiased Fisher–Yates shuffle.</summary>
    public void Shuffle<T>(Span<T> items)
    {
        for (int i = items.Length - 1; i > 0; i--)
        {
            int j = NextInt(i + 1);
            (items[i], items[j]) = (items[j], items[i]);
        }
    }

    /// <summary>Shuffles a list in place with an unbiased Fisher–Yates shuffle.</summary>
    public void Shuffle<T>(IList<T> items)
    {
        ArgumentNullException.ThrowIfNull(items);
        for (int i = items.Count - 1; i > 0; i--)
        {
            int j = NextInt(i + 1);
            (items[i], items[j]) = (items[j], items[i]);
        }
    }
}
