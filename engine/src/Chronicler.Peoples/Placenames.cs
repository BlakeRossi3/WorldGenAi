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
/// <param name="Waters">One per <see cref="Geography.Waters"/>.</param>
/// <param name="Rivers">One per <see cref="GeneratedWorld.Rivers"/>; null for brooks and for the arms of a delta.</param>
/// <param name="Towns">As many as were asked for.</param>
public sealed record Placenames(IReadOnlyList<string> Ranges, IReadOnlyList<string> Peaks, IReadOnlyList<string> Volcanoes, IReadOnlyList<string> Waters, IReadOnlyList<string?> Rivers, IReadOnlyList<string> Towns)
{
    private const double RiverStrength = 1.3, RiverLength = 25; // a river this strong halfway down and this long (map units) has a name

    private static readonly string[] TownKeys = ["town", "ford", "haven", "hill", "field", "market"];

    /// <summary>Names a world's features, and then a number of <paramref name="towns"/>.</summary>
    public static Placenames Name(GeneratedWorld world, int towns = 0)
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
        string[] waters = [.. world.Land.Waters.Select(water => water.Kind switch
        {
            WaterKind.Lake => $"Lake {language.Name()}",
            WaterKind.Bay when water.Size >= 80 => $"Gulf of {language.Name()}",
            WaterKind.Bay => rng.Chance(0.5) ? $"Bay of {language.Name()}" : $"{language.Name()} Bay",
            WaterKind.Strait => rng.Chance(0.5) ? $"Strait of {language.Name()}" : $"{language.Name()} Sound",
            _ => rng.Chance(0.4) ? $"Sea of {language.Name()}" : $"{language.Name()} Sea",
        })];
        int courses = world.Rivers.Count - world.Deltas.Sum(delta => delta.Arms.Count / 2);
        string?[] rivers = [.. world.Rivers.Select((river, i) => i < courses && river.Points[(river.Points.Length / 2 / Worldgen.Rivers.Stride * Worldgen.Rivers.Stride) + 2] >= RiverStrength && Length(river.Points) >= RiverLength ? language.Name(rng.Chance(0.4) ? "river" : null) : null)];
        return new Placenames(ranges, peaks, volcanoes, waters, rivers, [.. Enumerable.Range(0, towns).Select(_ => language.Name(rng.Chance(0.4) ? rng.Pick(TownKeys) : null))]);
    }

    private static double Length(double[] course)
    {
        double length = 0;
        for (int i = Worldgen.Rivers.Stride; i < course.Length; i += Worldgen.Rivers.Stride)
        {
            (double x, double y) = (course[i] - course[i - Worldgen.Rivers.Stride], course[i + 1] - course[i + 1 - Worldgen.Rivers.Stride]);
            length += Math.Sqrt((x * x) + (y * y));
        }
        return length;
    }
}
