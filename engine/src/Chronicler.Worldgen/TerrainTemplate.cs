using System.Globalization;
using System.Text.Json;
using System.Text.Json.Serialization;
using Chronicler.Core.Random;
using Chronicler.Geometry;

namespace Chronicler.Worldgen;

/// <summary>
/// A heightmap recipe defining one world archetype: ordered <see cref="Heightmap"/> steps whose parameters are
/// [min, max] ranges, sampled per world. The built-in templates are the embedded <c>Templates/*.json</c> files.
/// </summary>
public sealed class TerrainTemplate
{
    // The parameters each op takes. Positions are fractions of the map; count and passes are whole numbers.
    private static readonly Dictionary<string, string[]> OpParams = new(StringComparer.Ordinal)
    {
        ["hill"] = ["count", "x", "y", "height", "decay"],
        ["pit"] = ["count", "x", "y", "height", "decay"],
        ["plateau"] = ["count", "x", "y", "height", "decay"],
        ["volcano"] = ["count", "x", "y", "height", "decay"],
        ["range"] = ["count", "x", "y", "toX", "toY", "height", "decay"],
        ["trough"] = ["count", "x", "y", "toX", "toY", "height", "decay"],
        ["noise"] = ["amplitude", "scale"],
        ["mask"] = ["strength"],
        ["smooth"] = ["passes"],
        ["plates"] = ["count", "height"],
        ["flood"] = ["land"],
        ["erode"] = ["passes", "height"],
    };

    private static readonly Dictionary<string, (float Min, float Max)> Bounds = new(StringComparer.Ordinal)
    {
        ["count"] = (0, 100), ["x"] = (0, 1), ["y"] = (0, 1), ["toX"] = (0, 1), ["toY"] = (0, 1), ["height"] = (0, 1),
        ["decay"] = (0.01f, 0.99f), ["amplitude"] = (0, 0.5f), ["scale"] = (1, 10_000), ["strength"] = (0, 1), ["land"] = (0, 1), ["passes"] = (0, 40),
    };

    private readonly List<(string Op, Dictionary<string, (float Min, float Max)> Ranges)> _steps;

    private TerrainTemplate(string archetype, List<(string, Dictionary<string, (float, float)>)> steps) =>
        (Archetype, _steps) = (archetype, steps);

    /// <summary>Archetype id, e.g. <c>great-continent</c>.</summary>
    public string Archetype { get; }

    /// <summary>The built-in templates, ordered by archetype id.</summary>
    public static IReadOnlyList<TerrainTemplate> All { get; } = LoadEmbedded();

    /// <summary>The built-in template for <paramref name="archetype"/>.</summary>
    public static TerrainTemplate Get(string archetype) =>
        All.FirstOrDefault(t => t.Archetype == archetype) ?? throw new ArgumentException(
            $"Unknown archetype '{archetype}'. Known: {string.Join(", ", All.Select(t => t.Archetype))}.", nameof(archetype));

    /// <summary>Parses and validates a template. Errors name <paramref name="source"/>, the step and the parameter.</summary>
    /// <exception cref="FormatException">The template is malformed.</exception>
    public static TerrainTemplate Parse(ReadOnlySpan<byte> json, string source)
    {
        TemplateFile? file;
        try
        {
            file = JsonSerializer.Deserialize(json, TemplateJsonContext.Default.TemplateFile);
        }
        catch (JsonException e)
        {
            throw new FormatException($"{source}: {e.Message}", e);
        }
        if (string.IsNullOrWhiteSpace(file?.Archetype) || file.Steps is null)
        {
            throw new FormatException($"{source}: needs \"archetype\" and \"steps\".");
        }

        var steps = new List<(string, Dictionary<string, (float, float)>)>();
        for (int i = 0; i < file.Steps.Count; i++)
        {
            Dictionary<string, JsonElement> raw = file.Steps[i];
            string where = $"{source}: step {i + 1}";
            string? op = raw.TryGetValue("op", out JsonElement o) && o.ValueKind == JsonValueKind.String ? o.GetString() : null;
            if (op is null || !OpParams.TryGetValue(op, out string[]? names))
            {
                throw new FormatException($"{where}: \"op\" must be one of {string.Join(", ", OpParams.Keys)}.");
            }
            where += $" ({op})";
            string? unknown = raw.Keys.Order(StringComparer.Ordinal).FirstOrDefault(k => k != "op" && !names.Contains(k));
            if (unknown is not null)
            {
                throw new FormatException($"{where}: unknown parameter \"{unknown}\"; {op} takes {string.Join(", ", names)}.");
            }
            var ranges = new Dictionary<string, (float, float)>(StringComparer.Ordinal);
            foreach (string name in names)
            {
                (float lo, float hi) = Bounds[name];
                if (!raw.TryGetValue(name, out JsonElement v) || v.ValueKind != JsonValueKind.Array || v.GetArrayLength() != 2
                    || v.EnumerateArray().Any(e => e.ValueKind != JsonValueKind.Number)
                    || v[0].GetSingle() > v[1].GetSingle() || v[0].GetSingle() < lo || v[1].GetSingle() > hi)
                {
                    throw new FormatException(string.Create(CultureInfo.InvariantCulture,
                        $"{where}: \"{name}\" must be [min, max] with {lo} ≤ min ≤ max ≤ {hi}."));
                }
                ranges[name] = (v[0].GetSingle(), v[1].GetSingle());
            }
            steps.Add((op, ranges));
        }
        return new TerrainTemplate(file.Archetype, steps);
    }

    /// <summary>
    /// Runs the steps on a flat sea floor. Returns elevation per mesh region and the volcanoes raised, each moved to
    /// the summit of its cone.
    /// </summary>
    public (float[] Elevation, List<Volcano> Volcanoes) Apply(DualMesh mesh, Pcg32 rng, double width, double height)
    {
        ArgumentNullException.ThrowIfNull(mesh);
        ArgumentNullException.ThrowIfNull(rng);
        float[] e = new float[mesh.RegionCount];
        var volcanoes = new List<Volcano>();
        List<int> melting = [];
        // The same recipe lies another way in each world: mirrored, or turned on its side.
        (bool turned, bool west, bool north) = (rng.Chance(0.5), rng.Chance(0.5), rng.Chance(0.5));
        foreach ((string op, Dictionary<string, (float Min, float Max)> ranges) in _steps)
        {
            // Parameters are drawn in the order the calls below are written: part of the determinism contract.
            float Sample(string name) => rng.NextFloat(ranges[name].Min, ranges[name].Max);
            int Whole(string name) => rng.NextInt((int)ranges[name].Min, (int)ranges[name].Max + 1);
            int Cell(string x, string y)
            {
                (float across, float down) = (Sample(x), Sample(y));
                (across, down) = turned ? (down, across) : (across, down);
                return NearestCell(mesh, (west ? 1 - across : across) * width, (north ? 1 - down : down) * height);
            }
            switch (op)
            {
                case "noise": Heightmap.Noise(mesh, e, rng, Sample("amplitude"), Sample("scale")); break;
                case "mask": Heightmap.Mask(mesh, e, width, height, Sample("strength")); break;
                case "plates": melting = Tectonics.Plates(mesh, e, rng, width, height, Whole("count"), Sample("height")); break;
                case "flood": Heightmap.Flood(mesh, e, Sample("land")); break;
                case "erode": Erosion.Wash(mesh, e, Whole("passes"), Sample("height")); break;
                case "smooth": Heightmap.Smooth(mesh, e, Whole("passes")); break;
                default:
                    for (int i = Whole("count"); i > 0; i--)
                    {
                        // Most volcanoes grow over a melting plate, the rest over hot spots anywhere.
                        int at = op == "volcano" && melting.Count > 0 && rng.Chance(0.75) ? rng.Pick(melting) : Cell("x", "y");
                        switch (op)
                        {
                            case "hill": Heightmap.Hill(mesh, e, rng, at, Sample("height"), Sample("decay")); break;
                            case "pit": Heightmap.Pit(mesh, e, rng, at, Sample("height"), Sample("decay")); break;
                            case "plateau": Heightmap.Plateau(mesh, e, rng, at, Sample("height"), Sample("decay")); break;
                            case "volcano":
                                Heightmap.Hill(mesh, e, rng, at, Sample("height"), Sample("decay"));
                                volcanoes.Add(new Volcano(at, rng.Chance(0.6)));
                                break;
                            case "range": Heightmap.Range(mesh, e, rng, at, Cell("toX", "toY"), Sample("height"), Sample("decay")); break;
                            default: Heightmap.Trough(mesh, e, rng, at, Cell("toX", "toY"), Sample("height"), Sample("decay")); break;
                        }
                    }
                    break;
            }
        }
        // Later steps may have raised higher ground beside a cone, so each volcano climbs to its summit.
        return (e, [.. volcanoes.Select(v => v with { Region = Summit(mesh, e, v.Region) }).DistinctBy(v => v.Region)]);
    }

    private static int Summit(DualMesh mesh, float[] e, int r)
    {
        var neighbors = new List<int>(8);
        while (true)
        {
            neighbors.Clear();
            mesh.RegionsAroundRegion(r, neighbors);
            int best = neighbors.Where(n => n < mesh.SolidRegionCount).MaxBy(n => e[n]);
            if (e[best] <= e[r])
            {
                return r;
            }
            r = best;
        }
    }

    // The map cell whose site is closest to (x, y); ties go to the lower region id.
    private static int NearestCell(DualMesh mesh, double x, double y) =>
        Enumerable.Range(mesh.BoundaryRegionCount, mesh.SolidRegionCount - mesh.BoundaryRegionCount)
            .MinBy(r => mesh.RegionPosition(r).DistanceSquaredTo(new Vec2(x, y)));

    private static List<TerrainTemplate> LoadEmbedded()
    {
        var assembly = typeof(TerrainTemplate).Assembly;
        return [.. assembly.GetManifestResourceNames().Where(n => n.StartsWith("templates/", StringComparison.Ordinal)).Order(StringComparer.Ordinal).Select(name =>
        {
            using Stream stream = assembly.GetManifestResourceStream(name)!;
            using var bytes = new MemoryStream();
            stream.CopyTo(bytes);
            return Parse(bytes.ToArray(), name);
        })];
    }
}

/// <summary>A volcano: the region of its peak, and whether it can still erupt.</summary>
public readonly record struct Volcano(int Region, bool Active);

internal sealed record TemplateFile(string? Archetype, List<Dictionary<string, JsonElement>>? Steps);

[JsonSourceGenerationOptions(PropertyNamingPolicy = JsonKnownNamingPolicy.CamelCase, ReadCommentHandling = JsonCommentHandling.Skip, AllowTrailingCommas = true)]
[JsonSerializable(typeof(TemplateFile))]
internal sealed partial class TemplateJsonContext : JsonSerializerContext;
