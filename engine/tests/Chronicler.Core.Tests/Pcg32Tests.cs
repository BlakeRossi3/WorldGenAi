using System.Globalization;
using System.Text;
using Chronicler.Core.Random;
using FsCheck;
using FsCheck.Fluent;
using FsCheck.Xunit;

namespace Chronicler.Core.Tests;

public class Pcg32Tests
{
    [Fact]
    public void Matches_reference_implementation()
    {
        // Expected output of pcg32-demo from pcg-c-basic: pcg32_srandom_r(&rng, 42u, 54u).
        var rng = new Pcg32(42, 54);
        uint[] expected = [0xa15c02b7, 0x7b47f409, 0xba1d3330, 0x83d2f293, 0xbfa4784b, 0xcbed606e];
        uint[] actual = [.. Enumerable.Range(0, expected.Length).Select(_ => rng.NextUInt())];
        Assert.Equal(expected, actual);
    }

    [Fact]
    public void Golden_first_16_draws_for_seed_42()
    {
        // Locks both the algorithm and stream derivation. If this fails, every existing seed has changed.
        var output = new StringBuilder();
        foreach (string stream in new[] { "terrain", "history" })
        {
            Pcg32 rng = WorldRng.Derive(42, stream);
            output.Append(stream).Append(':');
            for (int i = 0; i < 16; i++)
            {
                output.Append(' ').Append(rng.NextUInt().ToString("x8", CultureInfo.InvariantCulture));
            }
            output.Append('\n');
        }
        Pcg32 helpers = WorldRng.Derive(42, "helpers");
        output.Append("int[0,100): ").AppendJoin(' ', Enumerable.Range(0, 8).Select(_ => helpers.NextInt(100))).Append('\n');
        output.Append("double: ").AppendJoin(' ', Enumerable.Range(0, 4).Select(_ => helpers.NextDouble().ToString("R", CultureInfo.InvariantCulture))).Append('\n');
        output.Append("float: ").AppendJoin(' ', Enumerable.Range(0, 4).Select(_ => helpers.NextFloat().ToString("R", CultureInfo.InvariantCulture))).Append('\n');
        GoldenFile.Verify("pcg32-seed42.txt", output.ToString());
    }

    [Fact]
    public void Same_seed_and_sequence_reproduce()
    {
        var a = new Pcg32(123, 7);
        var b = new Pcg32(123, 7);
        for (int i = 0; i < 1000; i++)
        {
            Assert.Equal(a.NextUInt(), b.NextUInt());
        }
    }

    [Fact]
    public void Different_sequences_differ()
    {
        var a = new Pcg32(123, 7);
        var b = new Pcg32(123, 8);
        int same = Enumerable.Range(0, 100).Count(_ => a.NextUInt() == b.NextUInt());
        Assert.True(same < 3);
    }

    [Property]
    public Property NextInt_stays_in_range(ulong seed, int min, NonNegativeInt width)
    {
        int span = (width.Get % 1_000_000) + 1;
        int lo = Math.Clamp(min, int.MinValue / 2, int.MaxValue / 2);
        var rng = new Pcg32(seed, 1);
        return Enumerable.Range(0, 50).Select(_ => rng.NextInt(lo, lo + span)).All(v => v >= lo && v < lo + span).ToProperty();
    }

    [Property]
    public Property NextDouble_and_NextFloat_are_in_unit_interval(ulong seed)
    {
        var rng = new Pcg32(seed, 3);
        return Enumerable.Range(0, 100).All(_ =>
        {
            double d = rng.NextDouble();
            float f = rng.NextFloat();
            return d >= 0 && d < 1 && f >= 0 && f < 1;
        }).ToProperty();
    }

    [Property]
    public Property Shuffle_is_a_permutation(ulong seed, int[] items)
    {
        int[] copy = [.. items];
        new Pcg32(seed, 9).Shuffle(copy.AsSpan());
        return items.Order().SequenceEqual(copy.Order()).ToProperty();
    }

    [Fact]
    public void NextUInt_bound_is_roughly_uniform()
    {
        var rng = new Pcg32(2024, 1);
        int[] counts = new int[6];
        const int draws = 60_000;
        for (int i = 0; i < draws; i++)
        {
            counts[rng.NextUInt(6)]++;
        }
        // Expected 10,000 each; 5 sigma ≈ 456.
        Assert.All(counts, c => Assert.InRange(c, 9_500, 10_500));
    }

    [Fact]
    public void WeightedIndex_never_picks_zero_weights_and_follows_proportions()
    {
        var rng = new Pcg32(5, 5);
        double[] weights = [0, 1, 0, 3, 0];
        int[] counts = new int[weights.Length];
        for (int i = 0; i < 40_000; i++)
        {
            counts[rng.WeightedIndex(weights)]++;
        }
        Assert.Equal(0, counts[0] + counts[2] + counts[4]);
        Assert.InRange(counts[3] / (double)counts[1], 2.8, 3.2);
    }

    [Fact]
    public void WeightedIndex_rejects_invalid_weights()
    {
        var rng = new Pcg32(1, 1);
        Assert.Throws<ArgumentException>(() => rng.WeightedIndex([0, 0]));
        Assert.Throws<ArgumentException>(() => rng.WeightedIndex([1, -1]));
        Assert.Throws<ArgumentException>(() => rng.WeightedIndex([double.NaN]));
    }

    [Fact]
    public void Invalid_ranges_throw()
    {
        var rng = new Pcg32(1, 1);
        Assert.Throws<ArgumentOutOfRangeException>(() => rng.NextInt(5, 5));
        Assert.Throws<ArgumentOutOfRangeException>(() => rng.NextUInt(0));
        Assert.Throws<ArgumentException>(() => rng.Pick(Array.Empty<int>()));
    }
}
