using System.Text.Json;
using Chronicler.Core;
using Chronicler.Export.Contract;
using Chronicler.Geometry;
using Chronicler.Peoples;
using Chronicler.Worldgen;

namespace Chronicler.Export;

/// <summary>Maps generated worlds to the versioned JSON contract.</summary>
public static class WorldExporter
{
    /// <summary>Builds the contract document for a world, naming its features (<see cref="Placenames"/>).</summary>
    public static WorldDocument ToDocument(GeneratedWorld world)
    {
        ArgumentNullException.ThrowIfNull(world);
        Placenames names = Placenames.Name(world);
        int boundary = world.Mesh.BoundaryRegionCount;
        return new WorldDocument(
            ContractInfo.SchemaVersion,
            EngineInfo.EngineVersion,
            world.Seed.Value,
            new MapInfo(world.Settings.Width, world.Settings.Height, world.Settings.Spacing, Heightmap.SeaLevel, Hydrology.RiverFlux, world.Archetype,
                TerrainDetail.KilometresPerUnit, TerrainDetail.MetresPerElevation, TerrainDetail.TileSize, TerrainDetail.MaxZoom, Math.Round(world.Climate.Snowline(0)), Math.Round(world.Climate.Snowline(1)), world.TerrainAttempts),
            ToCellMesh(world),
            [.. world.Land.Ranges.Select((r, i) => new RangeInfo(names.Ranges[i], [.. r.Regions.Select(c => c - boundary)], r.Peak - boundary, names.Peaks[i]))],
            [.. world.Volcanoes.Select((v, i) => new VolcanoInfo(names.Volcanoes[i], v.Region - boundary, v.Active))],
            [.. world.Reefs.Select(r => r - boundary)],
            [.. world.Land.Waters.Select((w, i) => new WaterInfo(names.Waters[i], w.Size, [.. w.Heart.Select(c => c - boundary)]))],
            [.. world.Rivers.Select((river, i) => new RiverInfo(names.Rivers[i], Course(river.Points)))],
            [.. world.Deltas.SelectMany(d => new[] { Math.Round(d.Apex.X, 2), Math.Round(d.Apex.Y, 2), Math.Round(d.Radius, 2) })],
            [.. world.Oxbows.Select(loop => new OxbowInfo(loop.River, loop.From, loop.From + Oxbows.Neck, loop.Year, loop.Silted, Course(loop.Points)))]);
    }

    /// <summary>Serializes a document to compact UTF-8 JSON. Byte-identical for identical documents.</summary>
    public static byte[] ToJsonBytes(WorldDocument document) =>
        JsonSerializer.SerializeToUtf8Bytes(document, ContractJsonContext.Default.WorldDocument);

    /// <summary>The same as the web app gets it (<see cref="Packed"/>).</summary>
    public static byte[] ToPackedBytes(WorldDocument document) =>
        Packed.ToBytes(JsonSerializer.SerializeToElement(document, ContractJsonContext.Default.WorldDocument));

    /// <summary>Parses a document produced by <see cref="ToJsonBytes"/>.</summary>
    public static WorldDocument? FromJson(ReadOnlySpan<byte> utf8Json) =>
        JsonSerializer.Deserialize(utf8Json, ContractJsonContext.Default.WorldDocument);

    // A course without its levels, which come with the detail.
    private static double[] Course(double[] points) => [.. points.Where((_, k) => k % Rivers.Stride != 3)];

    private static CellMesh ToCellMesh(GeneratedWorld world)
    {
        DualMesh mesh = world.Mesh;
        int cells = world.CellCount;

        double[] sites = new double[cells * 2];
        double[] elevation = new double[cells];
        int[] water = new int[cells], downstream = new int[cells], landform = new int[cells], rainfall = new int[cells], biome = new int[cells];
        double[] flux = new double[cells];
        double[] temperature = new double[cells];
        Hydrology hydrology = world.Water;
        int[] offsets = new int[cells + 1];
        var cellVertices = new List<int>(cells * 6);
        var around = new List<int>(8);
        var numbers = new Dictionary<int, int>();
        var vertices = new List<double>(cells * 4);
        for (int cell = 0; cell < cells; cell++)
        {
            int region = world.RegionOfCell(cell);
            Vec2 site = mesh.RegionPosition(region);
            sites[2 * cell] = Round(site.X);
            sites[(2 * cell) + 1] = Round(site.Y);
            elevation[cell] = Math.Round(world.Elevation[region], 3, MidpointRounding.ToEven);
            water[cell] = (int)hydrology.Cover[region];
            flux[cell] = Math.Round(hydrology.Flux[region], 1, MidpointRounding.ToEven);
            rainfall[cell] = (int)Math.Round(world.Climate.Rainfall[region], MidpointRounding.ToEven);
            landform[cell] = (int)world.Land.Landforms[region];
            biome[cell] = (int)world.Biomes[region];
            temperature[cell] = Math.Round(world.Climate.Temperature[region], 1, MidpointRounding.ToEven);
            int down = hydrology.Downstream[region];
            downstream[cell] = down < mesh.BoundaryRegionCount ? -1 : down - mesh.BoundaryRegionCount;

            offsets[cell] = cellVertices.Count;
            around.Clear();
            mesh.TrianglesAroundRegion(region, around);
            // Interior cells only touch real triangles (boundary points form the hull), so triangle ids
            // index directly into the solid-triangle vertex array. They are numbered anew in the order the cells use them, which packs well.
            foreach (int triangle in around)
            {
                if (!numbers.TryGetValue(triangle, out int number))
                {
                    numbers[triangle] = number = numbers.Count;
                    Vec2 at = mesh.TrianglePosition(triangle);
                    vertices.Add(Round(at.X));
                    vertices.Add(Round(at.Y));
                }
                cellVertices.Add(number);
            }
        }
        offsets[cells] = cellVertices.Count;

        return new CellMesh(cells, sites, numbers.Count, [.. vertices], offsets, [.. cellVertices], elevation, water, downstream, flux, landform, temperature, rainfall, biome);
    }

    // Rounding keeps files small; Math.Round is exact IEEE arithmetic, so it is deterministic.
    private static double Round(double value) => Math.Round(value, 2, MidpointRounding.ToEven);
}
