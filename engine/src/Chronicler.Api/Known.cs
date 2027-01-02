using Chronicler.Core;
using Chronicler.Geometry;
using Chronicler.Peoples;
using Chronicler.Sim;
using Chronicler.Worldgen;

// What takes long to find of a world, as servers tell each other: its land, and the cells in which its works stand, its wars'
// greatest battles were fought, its disasters struck and its lakes lay, in the order of the history.
internal sealed record Found(Land Land, IReadOnlyList<WorkAt> Works, IReadOnlyList<int?> Battles, IReadOnlyList<int> Disasters, IReadOnlyList<int> Lakes)
{
    public static Found Of(Settlements people, History history) => new(new Land(people.Towns, people.Roads), [.. history.Monuments.Select(work => new WorkAt(work.Cell, work.What))],
        [.. history.Wars.Select(war => war.Greatest?.Cell)], [.. history.Disasters.Select(disaster => disaster.Cell)], [.. history.Lakes.Select(lake => lake.Cell)]);
}

internal readonly record struct WorkAt(int Cell, Work What);

// A world and what is known of it, each made when first asked for: requests that arrive together wait for one instead of each making it.
internal sealed class Known
{
    public Known(WorldSeed seed, Func<WorldSeed, Task<Found?>> told)
    {
        Seed = seed.Value;
        World = new(() => WorldGenerator.Generate(seed));
        Detail = new(() => new TerrainDetail(World.Value));
        History = new(() => HistoryMaker.Make(World.Value));
        Own = new(() => new Settlements(Detail.Value, History.Value.Centres));
        Best = new(() =>
        {
            Task<Found?> asked = Own.IsValueCreated ? Task.FromResult<Found?>(null) : told(seed);
            TerrainDetail detail = Detail.Value; // meanwhile
            return asked.GetAwaiter().GetResult() is Found found ? (new Settlements(detail, found.Land), found) : (Own.Value, Found.Of(Own.Value, History.Value));
        });
    }

    public uint Seed { get; }
    public Lazy<GeneratedWorld> World { get; }
    public Lazy<TerrainDetail> Detail { get; }
    public Lazy<History> History { get; }

    /// <summary>Who lives there, worked out here.</summary>
    public Lazy<Settlements> Own { get; }

    /// <summary>The same and the rest of what there is to find, as another server found it if one has.</summary>
    public Lazy<(Settlements People, Found Found)> Best { get; }

    public Settlements People => Best.Value.People;
    public Found Found => Best.Value.Found;

    /// <summary>The middle of a cell.</summary>
    public Vec2 At(int cell) => World.Value.Mesh.RegionPosition(World.Value.RegionOfCell(cell));
}
