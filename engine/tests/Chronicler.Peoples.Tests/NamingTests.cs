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
            name.Length is >= 4 and <= 10 && char.IsUpper(name[0])
            && name[1..].All(c => char.IsLetter(c) && !char.IsUpper(c) && !"ʃʒʧɣŋx".Contains(c)))).ToProperty();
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
    public void Every_range_summit_and_volcano_gets_its_own_name()
    {
        GeneratedWorld world = WorldGenerator.Generate(new WorldSeed(5));
        Placenames names = Placenames.Name(world);
        Assert.Equal(world.Land.Ranges.Count, names.Ranges.Count);
        Assert.Equal(world.Land.Ranges.Count, names.Peaks.Count);
        Assert.Equal(world.Volcanoes.Count, names.Volcanoes.Count);
        string[] all = [.. names.Ranges, .. names.Peaks, .. names.Volcanoes];
        Assert.Equal(all.Length, all.Distinct().Count());
        Placenames again = Placenames.Name(world);
        Assert.Equal<string>(all, [.. again.Ranges, .. again.Peaks, .. again.Volcanoes]);
    }
}
