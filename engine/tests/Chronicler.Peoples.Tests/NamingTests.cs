using Chronicler.Core;
using Chronicler.Core.Random;
using Chronicler.Worldgen;
using FsCheck;
using FsCheck.Fluent;
using FsCheck.Xunit;

namespace Chronicler.Peoples.Tests;

public class NamingTests
{
    [Property]
    public Property Names_are_new_short_capitalized_and_fully_spelled(ulong seed)
    {
        var language = new NamingLanguage(new Pcg32(seed, 1));
        string[] names = [.. Enumerable.Range(0, 30).Select(i => language.Name(i % 3 == 0 ? "mountain" : null))];
        return (names.Distinct().Count() == names.Length && names.All(name =>
            name.Length is >= 4 and <= 9 && char.IsUpper(name[0])
            && name[1..].All(c => char.IsLetter(c) && !char.IsUpper(c) && !"ʃʧθx".Contains(c)))).ToProperty();
    }

    [Fact]
    public void Each_world_speaks_its_own_language()
    {
        string[] alphabets = [.. Enumerable.Range(1, 8).Select(seed =>
        {
            var language = new NamingLanguage(WorldRng.Derive((ulong)seed, "names"));
            return string.Concat(Enumerable.Range(0, 30).SelectMany(_ => language.Name().ToLowerInvariant()).Distinct().Order());
        })];
        Assert.True(alphabets.Distinct().Count() >= 7, string.Join(" | ", alphabets));
    }

    [Fact]
    public void No_name_is_an_everyday_word()
    {
        // Each came up in the names of one world or another.
        string[] words = ["Divorce", "With", "Since", "Later", "Sharon", "Lion", "Mother", "Motor", "Pope"];
        string[] names = [.. Enumerable.Range(0, 3000).SelectMany(k =>
        {
            var language = new NamingLanguage(WorldRng.Derive((ulong)k, "tongue:0"));
            return Enumerable.Range(0, 60).Select(_ => language.Name());
        })];
        Assert.Empty(names.Intersect(words));
    }

    [Fact]
    public void Every_great_feature_gets_its_own_name()
    {
        GeneratedWorld world = WorldGenerator.Generate(new WorldSeed(5));
        Placenames names = Placenames.Name(world);
        Assert.Equal(world.Land.Ranges.Count, names.Ranges.Count);
        Assert.Equal(world.Land.Ranges.Count, names.Peaks.Count);
        Assert.Equal(world.Volcanoes.Count, names.Volcanoes.Count);
        Assert.Equal(world.Land.Waters.Count, names.Waters.Count);
        Assert.Equal(world.Rivers.Count, names.Rivers.Count);
        Assert.Contains(names.Rivers, name => name is null); // brooks
        static string[] All(Placenames n) => [.. n.Ranges, .. n.Peaks, .. n.Volcanoes, .. n.Waters, .. n.Rivers.OfType<string>()];
        Assert.True(All(names).Length > (world.Land.Ranges.Count * 2) + world.Volcanoes.Count + world.Land.Waters.Count, "no river is named");
        Assert.Equal(All(names).Length, All(names).Distinct().Count());
        Assert.Equal<string>(All(names), All(Placenames.Name(world)));
    }
}
