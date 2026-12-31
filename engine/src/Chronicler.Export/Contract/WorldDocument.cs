using System.ComponentModel;

namespace Chronicler.Export.Contract;

// The JSON contract between the engine and the web app. TypeScript types are generated from these records
// (`chronicler types`), so they are the single source of truth. [Description] becomes a TSDoc comment.
// Changing a shape here requires bumping ContractInfo.SchemaVersion.

/// <summary>Root of an exported world.</summary>
[Description("Root of an exported world (engine → web contract).")]
public sealed record WorldDocument(
    [property: Description("Version of this JSON shape. The web app refuses versions it does not know.")] int SchemaVersion,
    [property: Description("Engine version that generated the world; a different engine may generate a different world from the same seed.")] string EngineVersion,
    [property: Description("World seed (unsigned 32-bit integer).")] uint Seed,
    [property: Description("Map dimensions and resolution.")] MapInfo Map,
    [property: Description("Voronoi cells of the map.")] CellMesh Mesh,
    [property: Description("Mountain ranges, largest first.")] RangeInfo[] Ranges,
    [property: Description("Volcanoes, by cell.")] VolcanoInfo[] Volcanoes,
    [property: Description("Cells holding coral reefs (warm, shallow sea near land), ascending.")] int[] Reefs,
    [property: Description("Named bodies of water: lakes, then parts of the sea, largest first of each.")] WaterInfo[] Waters,
    [property: Description("River courses, source first.")] RiverInfo[] Rivers,
    [property: Description("Deltas, flat [x, y, radius] triples: where the river first splits, and how far its arms reach.")] double[] Deltas,
    [property: Description("Loops the rivers ran through until they cut them off.")] OxbowInfo[] Oxbows);

/// <summary>A named body of water.</summary>
[Description("A named body of water: a lake, or a part of the sea.")]
public sealed record WaterInfo(
    [property: Description("Its name, e.g. \"Gulf of Ossakar\".")] string Name,
    [property: Description("How many cells it covers.")] int Size,
    [property: Description("The cells of its widest part, where its name belongs, ascending.")] int[] Cells);

/// <summary>A river's course.</summary>
[Description("A river's course, as carved into the terrain tiles.")]
public sealed record RiverInfo(
    [property: Description("Its name, or null for a brook or an arm of a delta.")] string? Name,
    [property: Description("Flat [x, y, strength] triples. Strength is √(flux / riverFlux): 1 at a source, growing downstream; the river is min(400, 15 × strength^1.5) metres wide.")] double[] Points);

/// <summary>A loop a river cut off.</summary>
[Description("A loop a river ran through until it broke through its neck, a lake until it silted up.")]
public sealed record OxbowInfo(
    [property: Description("Its river, by number.")] int River,
    [property: Description("The point of the river's course where it leaves it.")] int From,
    [property: Description("The point where it comes back.")] int To,
    [property: Description("The year the river broke through.")] int Year,
    [property: Description("The year it has silted up, which may be after the last.")] int Silted,
    [property: Description("Its course, as in RiverInfo.")] double[] Points);

/// <summary>A mountain range.</summary>
[Description("A mountain range: a connected area of mountain cells.")]
public sealed record RangeInfo(
    [property: Description("Its name, e.g. \"Ossakar Mountains\".")] string Name,
    [property: Description("Its cells, ascending.")] int[] Cells,
    [property: Description("Cell of its summit, the highest of its cells.")] int Peak,
    [property: Description("Name of its summit.")] string PeakName);

/// <summary>A volcano.</summary>
[Description("A volcano.")]
public sealed record VolcanoInfo(
    [property: Description("Its name.")] string Name,
    [property: Description("Cell of its peak.")] int Cell,
    [property: Description("Whether it can still erupt.")] bool Active);

/// <summary>Map dimensions and resolution.</summary>
[Description("Map dimensions and resolution.")]
public sealed record MapInfo(
    [property: Description("Width in map units.")] double Width,
    [property: Description("Height in map units.")] double Height,
    [property: Description("Minimum distance between mesh sites, in map units.")] double Spacing,
    [property: Description("Cells with elevation above this are land (unless they hold a lake).")] double SeaLevel,
    [property: Description("Land cells with at least this much flux carry a river.")] int RiverFlux,
    [property: Description("Terrain archetype id, e.g. \"great-continent\".")] string Archetype,
    [property: Description("Kilometres per map unit.")] double KilometresPerUnit,
    [property: Description("Metres above sea level per unit of elevation above seaLevel.")] double MetresPerElevation,
    [property: Description("Terrain tile width and height in pixels (GET /api/worlds/{seed}/tiles/{z}/{x}/{y}).")] int TileSize,
    [property: Description("Deepest tile zoom; zoom z has 2^z tiles across the map width.")] int MaxZoom,
    [property: Description("Height of the permanent snowline at the map's top edge, metres; it changes linearly to snowlineSouth.")] double SnowlineNorth,
    [property: Description("Height of the permanent snowline at the map's bottom edge, metres.")] double SnowlineSouth,
    [property: Description("Terrain rolls until one passed the quality gates (1 = the first); see docs/QUALITY.md.")] int TerrainAttempts);

/// <summary>The map's Voronoi cells in compressed-sparse-row form.</summary>
[Description("The map's Voronoi cells in compressed-sparse-row form. Cell i's polygon is vertices[cellVertices[cellOffsets[i] .. cellOffsets[i+1]-1]]. Cells along the map edge extend slightly past it; clip to the map rectangle when drawing.")]
public sealed record CellMesh(
    [property: Description("Number of cells.")] int CellCount,
    [property: Description("Cell sites, flat [x0, y0, x1, y1, ...], rounded to 2 decimals.")] double[] Sites,
    [property: Description("Number of Voronoi vertices.")] int VertexCount,
    [property: Description("Voronoi vertices (Delaunay circumcenters), flat [x0, y0, ...], rounded to 2 decimals.")] double[] Vertices,
    [property: Description("Start of each cell's run in cellVertices; length cellCount + 1.")] int[] CellOffsets,
    [property: Description("Vertex indices of every cell's polygon, in winding order.")] int[] CellVertices,
    [property: Description("Elevation per cell in [0, 1], rounded to 3 decimals.")] double[] Elevation,
    [property: Description("Water cover per cell: 0 land, 1 ocean, 2 lake.")] int[] Water,
    [property: Description("Cell each cell drains into, or -1 (ocean, or off the map).")] int[] Downstream,
    [property: Description("Rain draining through each cell, itself included, in cells' worth of 1,000 mm a year; rounded to 0.1.")] double[] Flux,
    [property: Description("Landform per cell: 0 water, 1 plains, 2 hills, 3 mountains, 4 plateau.")] int[] Landform,
    [property: Description("Mean annual temperature per cell at its surface (water or ground), °C, rounded to 0.1.")] double[] Temperature,
    [property: Description("Mean annual rainfall per cell, mm.")] int[] Rainfall,
    [property: Description("Biome per cell: 0 water, 1 ice, 2 tundra, 3 alpine, 4 boreal forest, 5 temperate forest, 6 temperate rainforest, 7 grassland, 8 desert, 9 savanna, 10 tropical forest, 11 rainforest, 12 marsh.")] int[] Biome);

/// <summary>Contract-level constants.</summary>
public static class ContractInfo
{
    /// <summary>Current version of the JSON shape. Bump on any breaking or additive change to the records.</summary>
    public const int SchemaVersion = 29;
}
