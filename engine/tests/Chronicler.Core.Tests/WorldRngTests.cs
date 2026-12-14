using Chronicler.Core.Hashing;
using Chronicler.Core.Random;

namespace Chronicler.Core.Tests;

public class WorldRngTests
{
    private static uint[] Draw(Pcg32 rng, int n = 8) => [.. Enumerable.Range(0, n).Select(_ => rng.NextUInt())];

    [Fact]
    public void Same_name_gives_same_stream()
        => Assert.Equal(Draw(WorldRng.Derive(42, "terrain")), Draw(WorldRng.Derive(42, "terrain")));

    [Fact]
    public void Different_names_seeds_and_attempts_give_different_streams()
    {
        uint[] terrain = Draw(WorldRng.Derive(42, "terrain"));
        Assert.NotEqual(terrain, Draw(WorldRng.Derive(42, "history")));
        Assert.NotEqual(terrain, Draw(WorldRng.Derive(43, "terrain")));
        Assert.NotEqual(terrain, Draw(WorldRng.DeriveAttempt(42, "terrain", 1)));
    }

    [Fact]
    public void Attempt_zero_is_the_plain_stream()
        => Assert.Equal(Draw(WorldRng.Derive(42, "terrain")), Draw(WorldRng.DeriveAttempt(42, "terrain", 0)));

    [Fact]
    public void Single_element_path_equals_named_stream()
        => Assert.Equal(Draw(WorldRng.Derive(42, "terrain")), Draw(WorldRng.Derive(42, ["terrain"])));

    [Fact]
    public void Path_order_matters()
        => Assert.NotEqual(Draw(WorldRng.Derive(42, ["a", "b"])), Draw(WorldRng.Derive(42, ["b", "a"])));

    [Fact]
    public void Drawing_from_one_stream_does_not_affect_another()
    {
        uint[] untouched = Draw(WorldRng.Derive(7, "history"));
        Pcg32 terrain = WorldRng.Derive(7, "terrain");
        Draw(terrain, 10_000);
        Assert.Equal(untouched, Draw(WorldRng.Derive(7, "history")));
    }

    [Fact]
    public void StableHash_values_are_fixed()
    {
        // FNV-1a 64 test vectors (http://www.isthe.com/chongo/tech/comp/fnv/) plus locked values for our mix.
        Assert.Equal(0xcbf29ce484222325UL, StableHash.Fnv1a64(""));
        Assert.Equal(0xaf63dc4c8601ec8cUL, StableHash.Fnv1a64("a"));
        Assert.Equal(0x85944171f73967e8UL, StableHash.Fnv1a64("foobar"));
        Assert.Equal(0UL, StableHash.Mix64(0));
        Assert.NotEqual(StableHash.Combine(1, 2), StableHash.Combine(2, 1));
    }

    [Fact]
    public void WorldSeed_parses_unsigned_integers_and_words()
    {
        Assert.True(WorldSeed.TryParse("42", out WorldSeed seed));
        Assert.Equal(42u, seed.Value);
        Assert.True(WorldSeed.TryParse("4294967295", out _));
        Assert.False(WorldSeed.TryParse("4294967296", out _));
        Assert.False(WorldSeed.TryParse("-1", out _));
        Assert.False(WorldSeed.TryParse(" 42", out _));
        Assert.False(WorldSeed.TryParse(null, out _));

        // Word seeds are hashed; the value is pinned because it is public (URLs people share).
        Assert.True(WorldSeed.TryParse("Dragonfall", out WorldSeed word));
        Assert.Equal(2060782359u, word.Value);
        Assert.True(WorldSeed.TryParse("dragonfall", out WorldSeed lower) && lower == word);
        Assert.True(WorldSeed.TryParse("The Grey Marches", out _));
        Assert.True(WorldSeed.TryParse("Ærø", out _));
        foreach (string bad in new[] { "", "4dragons", "dragon!", "dragon/fall", new string('a', 65) })
        {
            Assert.False(WorldSeed.TryParse(bad, out _));
        }
    }
}
