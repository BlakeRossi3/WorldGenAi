using Chronicler.Core.Random;
using Chronicler.Worldgen;

namespace Chronicler.Peoples;

/// <summary>
/// Names of the land's great features, in one naming language per world (stream "names") until cultures bring their
/// own (M3). English generic terms frame names in the language ("Ossakar Mountains", "Mount Vel"), or the language's
/// own word for mountain or fire is built in ("Velkadur").
/// </summary>
/// <param name="Ranges">One per <see cref="Geography.Ranges"/>.</param>
/// <param name="Peaks">The summit of each range.</param>
/// <param name="Volcanoes">One per <see cref="GeneratedWorld.Volcanoes"/>.</param>
public sealed record Placenames(IReadOnlyList<string> Ranges, IReadOnlyList<string> Peaks, IReadOnlyList<string> Volcanoes)
{
    /// <summary>Names a world's features.</summary>
    public static Placenames Name(GeneratedWorld world)
    {
        ArgumentNullException.ThrowIfNull(world);
        Pcg32 rng = WorldRng.Derive(world.Seed.Key, "names");
        var language = new NamingLanguage(rng);
        string[] ranges = [.. world.Land.Ranges.Select(range => rng.NextInt(5) switch
        {
            0 => language.Name("mountain"),
            1 => $"{language.Name()} Range",
            2 when range.Regions.Length < 40 => $"{language.Name()} Peaks",
            _ => $"{language.Name()} Mountains",
        })];
        string[] peaks = [.. world.Land.Ranges.Select(_ => rng.Chance(0.6) ? $"Mount {language.Name()}" : language.Name("mountain"))];
        string[] volcanoes = [.. world.Volcanoes.Select(_ => rng.Chance(0.5) ? $"Mount {language.Name()}" : language.Name("fire"))];
        return new Placenames(ranges, peaks, volcanoes);
    }
}
