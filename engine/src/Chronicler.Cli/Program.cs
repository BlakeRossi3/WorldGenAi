using System.CommandLine;
using System.Diagnostics;
using System.Globalization;
using Chronicler.Cli;
using Chronicler.Core;
using Chronicler.Export;
using Chronicler.Sim;
using Chronicler.Worldgen;

var seedOption = new Option<WorldSeed>("--seed", "-s")
{
    Description = "World seed: 0 to 4294967295, or a word such as dragonfall.",
    Required = true,
    CustomParser = r => WorldSeed.TryParse(r.Tokens.Single().Value, out WorldSeed s) ? s : Fail(r),
};
var outOption = new Option<FileInfo?>("--out", "-o") { Description = "Output JSON path. Omit to write to stdout." };
var widthOption = new Option<double>("--width") { Description = "Map width in map units.", DefaultValueFactory = _ => WorldGenSettings.Default.Width };
var heightOption = new Option<double>("--height") { Description = "Map height in map units.", DefaultValueFactory = _ => WorldGenSettings.Default.Height };
var spacingOption = new Option<double>("--spacing") { Description = "Minimum distance between mesh points.", DefaultValueFactory = _ => WorldGenSettings.Default.Spacing };
var archetypeOption = new Option<string?>("--archetype", "-a") { Description = "Terrain archetype; omit to let the seed choose." };
archetypeOption.AcceptOnlyFromAmong([.. TerrainTemplate.All.Select(t => t.Archetype)]);

var gen = new Command("gen", "Generate a world and write it as JSON.")
{
    seedOption, outOption, widthOption, heightOption, spacingOption, archetypeOption,
};
gen.SetAction(parse =>
{
    var settings = new WorldGenSettings(parse.GetValue(widthOption), parse.GetValue(heightOption), parse.GetValue(spacingOption), Archetype: parse.GetValue(archetypeOption));
    WorldSeed seed = parse.GetValue(seedOption);
    long start = Stopwatch.GetTimestamp();
    GeneratedWorld world = WorldGenerator.Generate(seed, settings);
    byte[] json = WorldExporter.ToJsonBytes(WorldExporter.ToDocument(world));
    TimeSpan elapsed = Stopwatch.GetElapsedTime(start);

    FileInfo? output = parse.GetValue(outOption);
    if (output is null)
    {
        using Stream stdout = Console.OpenStandardOutput();
        stdout.Write(json);
    }
    else
    {
        output.Directory?.Create();
        File.WriteAllBytes(output.FullName, json);
    }
    Console.Error.WriteLine(string.Create(CultureInfo.InvariantCulture,
        $"seed {seed} ({world.Archetype}): {world.CellCount} cells, {json.Length / 1024.0:F1} KiB, {elapsed.TotalMilliseconds:F0} ms{(output is null ? "" : $" -> {output.FullName}")}"));
    return 0;
});

var countOption = new Option<int>("--count", "-n") { Description = "Worlds to generate: seeds 1 to count.", DefaultValueFactory = _ => 500 };
var reportOption = new Option<DirectoryInfo>("--out", "-o") { Description = "Folder for terrain.csv and terrain.html.", Required = true };
var batch = new Command("batch", "Generate many worlds and report their terrain metrics and gates (QA-003).") { countOption, reportOption };
batch.SetAction(parse =>
{
    var rows = new List<BatchRow>();
    for (uint seed = 1; seed <= parse.GetValue(countOption); seed++)
    {
        long start = Stopwatch.GetTimestamp();
        GeneratedWorld world = WorldGenerator.Generate(new WorldSeed(seed));
        rows.Add(new BatchRow(seed, world.Archetype, world.TerrainRolls, Stopwatch.GetElapsedTime(start).TotalMilliseconds));
    }
    DirectoryInfo dir = parse.GetValue(reportOption)!;
    BatchReport.Write(dir, rows);
    Console.Error.WriteLine($"wrote {rows.Count} worlds to {Path.Combine(dir.FullName, "terrain.html")} and terrain.csv");
    return 0;
});

var worldsOption = new Option<int>("--count", "-n") { Description = "Worlds to play out: seeds 1 to count. Each takes some 5 to 20 seconds.", DefaultValueFactory = _ => 24 };
var histories = new Command("histories", "Play out many worlds' histories and write what came of them as a Markdown table (TIME-007).") { worldsOption };
histories.SetAction(parse =>
{
    var report = new HistoryReport();
    for (uint seed = 1; seed <= parse.GetValue(worldsOption); seed++)
    {
        GeneratedWorld world = WorldGenerator.Generate(new WorldSeed(seed));
        report.Add(world, HistoryMaker.Make(world));
        Console.Error.WriteLine($"world {seed}");
    }
    Console.WriteLine(report);
    return 0;
});

var typesOut = new Option<FileInfo>("--out", "-o") { Description = "Where to write the TypeScript module.", Required = true };
var types = new Command("types", "Generate TypeScript types for the JSON contract.") { typesOut };
types.SetAction(parse =>
{
    FileInfo file = parse.GetValue(typesOut)!;
    file.Directory?.Create();
    File.WriteAllText(file.FullName, ContractTypeScript.Generate());
    Console.Error.WriteLine($"wrote {file.FullName}");
    return 0;
});

var templateFiles = new Argument<FileInfo[]>("files") { Description = "Template JSON files.", Arity = ArgumentArity.OneOrMore };
var validate = new Command("validate", "Check heightmap template files; errors name the step and parameter.") { templateFiles };
validate.SetAction(parse =>
{
    int failed = 0;
    foreach (FileInfo file in parse.GetValue(templateFiles)!)
    {
        try
        {
            Console.Error.WriteLine($"ok {TerrainTemplate.Parse(File.ReadAllBytes(file.FullName), file.Name).Archetype}");
        }
        catch (FormatException e)
        {
            Console.Error.WriteLine(e.Message);
            failed++;
        }
    }
    return failed == 0 ? 0 : 1;
});

var root = new RootCommand("Chronicler: generates fantasy worlds and their histories.")
{
    gen, batch, histories, types, new Command("templates", "Heightmap template tools.") { validate },
};
return root.Parse(args).Invoke();

static WorldSeed Fail(System.CommandLine.Parsing.ArgumentResult result)
{
    result.AddError("A seed is a number from 0 to 4294967295 or a word such as dragonfall.");
    return default;
}
