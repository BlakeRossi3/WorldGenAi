using System.Text;
using Chronicler.Core;
using Chronicler.Export.Contract;
using Chronicler.Geometry;
using Chronicler.Peoples;
using Chronicler.Worldgen;

namespace Chronicler.Export.Tests;

public class ExportTests
{
    private static readonly WorldGenSettings Small = new(200, 120, 8);

    [Fact]
    public void Document_carries_versions_and_seed()
    {
        WorldDocument doc = WorldExporter.ToDocument(WorldGenerator.Generate(new WorldSeed(7), Small));
        Assert.Equal(ContractInfo.SchemaVersion, doc.SchemaVersion);
        Assert.Equal(EngineInfo.EngineVersion, doc.EngineVersion);
        Assert.Equal(7u, doc.Seed);
        Assert.Equal(doc.Mesh.CellCount * 2, doc.Mesh.Sites.Length);
        Assert.Equal(doc.Mesh.CellCount + 1, doc.Mesh.CellOffsets.Length);
        Assert.Equal(doc.Mesh.VertexCount * 2, doc.Mesh.Vertices.Length);
        Assert.Equal(doc.Mesh.CellVertices.Length, doc.Mesh.CellOffsets[^1]);
        Assert.Equal(doc.Mesh.CellCount, doc.Mesh.Elevation.Length);
        Assert.All(doc.Mesh.Downstream, d => Assert.InRange(d, -1, doc.Mesh.CellCount - 1));
        Assert.All(doc.Mesh.CellVertices, v => Assert.InRange(v, 0, doc.Mesh.VertexCount - 1));
    }

    [Fact]
    public void Json_is_camelCase_and_round_trips()
    {
        WorldDocument doc = WorldExporter.ToDocument(WorldGenerator.Generate(new WorldSeed(7), Small));
        byte[] json = WorldExporter.ToJsonBytes(doc);
        string text = Encoding.UTF8.GetString(json);
        Assert.StartsWith($"{{\"schemaVersion\":{ContractInfo.SchemaVersion},", text, StringComparison.Ordinal);

        WorldDocument? back = WorldExporter.FromJson(json);
        Assert.NotNull(back);
        Assert.Equal(doc.Mesh.Vertices, back.Mesh.Vertices);
        Assert.Equal(doc.Mesh.CellVertices, back.Mesh.CellVertices);
        Assert.Equal(doc.Map, back.Map);
    }

    [Fact]
    public void Tiles_decode_to_their_surface_within_one_level_and_carry_depth_and_planes()
    {
        const int size = 2, side = size + (2 * TerrainTile.Border);
        float[] elevation = Enumerable.Range(0, side * side).Select(i => 0.3f + (0.01f * (i % side)) - (0.003f * (i / side * i % 3))).ToArray();
        float[] depth = new float[side * side];
        depth[TerrainTile.Inside(0, size)] = 1250 / (float)TerrainDetail.MetresPerElevation; // the first pixel lies under 1,250 m of water
        var tile = new TerrainTile(elevation, depth, [Water.Ocean, Water.Land, Water.Land, Water.Lake], [160, 0, 0, 0], [3, 0, 0, 0], [0.5f, 0, 0, 0], [1, 0, 0, 0], [0.2f, 0, 0, 0], [0, 0.4f, 0, 0], [-900, 40, -20, 0], [0, 0.5f, 0, 1], [[0, 0.5f, 3, 100, 250, 1, 0.5f, 4, 99, 260]]);
        byte[] bytes = TileExporter.ToBytes(tile, new LandUse([0.7f, 0, 1, 0], [8, 0, 0.25f, 1], [0, 7, 255, 255], [new Building(new Vec2(0.5, 0.25), new Vec2(0, -1), 9.5, 30, 4.25, BuildingKind.Church, 51, Walls.Stone, Roof.Shingle)]), metres: 2);

        // Reference decoder: undo the prediction, then scale the levels back.
        float low = BitConverter.ToSingle(bytes, 0), step = BitConverter.ToSingle(bytes, 4);
        int n = side * side;
        int[] level = new int[n];
        for (int i = 0; i < n; i++)
        {
            int row = i / side, column = i % side;
            int predicted = row > 0 && column > 0 ? level[i - 1] + level[i - side] - level[i - side - 1]
                : column > 0 ? level[i - 1] : row > 0 ? level[i - side] : 0;
            level[i] = predicted + Unfolded(bytes[8 + i] | (bytes[8 + n + i] << 8));
            Assert.Equal(elevation[i] + depth[i], low + (level[i] * step), step);
        }
        static int Unfolded(int value) => (value >> 1) ^ -(value & 1);
        int planes = 8 + (2 * n);
        byte[] steps = [1, 1, 1, 1, 1, 4, 4, 2, 2, 1, 1, 1];
        for (int k = 0; k < 12; k++)
        {
            Span<byte> plane = bytes.AsSpan(planes + (4 * k), 4);
            byte a = (byte)Unfolded(plane[0]), b = (byte)(a + Unfolded(plane[1])), c = (byte)(a + Unfolded(plane[2]));
            byte d = (byte)(Math.Clamp(b + c - a, Math.Min(b, c), Math.Max(b, c)) + Unfolded(plane[3]));
            new[] { a, b, c, d }.Select(value => (byte)Math.Min(255, value * steps[k])).ToArray().CopyTo(plane);
        }
        Assert.Equal([1, 0, 0, 2], bytes[planes..(planes + 4)]);
        Assert.Equal([255, 102], bytes[(planes + 4)..(planes + 6)]); // depth, and sand on land
        Assert.Equal([10, 3, 5, 255, 52], new[] { bytes[planes + 8], bytes[planes + 12], bytes[planes + 16], bytes[planes + 20], bytes[planes + 24] }); // rain, hand, bank, shadow, sky
        Assert.Equal([178, 0, 255, 0, 255, 0, 8, 32], bytes[(planes + 28)..(planes + 36)]); // use, road
        Assert.Equal([0, 70, 40, 50], bytes[(planes + 36)..(planes + 40)]); // ice
        Assert.Equal([0, 7, 255, 255], bytes[(planes + 40)..(planes + 44)]); // rank
        Assert.Equal([0, 128, 0, 255], bytes[(planes + 44)..(planes + 48)]); // silt
        Assert.Equal([1, 0, 2, 0], bytes[(planes + 48)..(planes + 52)]); // one brook of two points
        Assert.Equal([0.5f, 260], new[] { BitConverter.ToSingle(bytes, planes + 56), BitConverter.ToSingle(bytes, planes + 88) });
        Assert.Equal([0, 128, 0, 64, 0, 129, 95, 0, 44, 1, 17, 2, 51, 26], bytes[(planes + 92)..]); // the building
    }

    [Fact]
    public void TypeScript_module_declares_every_contract_type()
    {
        string ts = ContractTypeScript.Generate();
        Assert.Contains($"export const SCHEMA_VERSION = {ContractInfo.SchemaVersion};", ts, StringComparison.Ordinal);
        Assert.Contains("export interface WorldDocument {", ts, StringComparison.Ordinal);
        Assert.Contains("  mesh: CellMesh;", ts, StringComparison.Ordinal);
        Assert.Contains("  cellVertices: number[];", ts, StringComparison.Ordinal);
        Assert.Contains("export interface CellMesh {", ts, StringComparison.Ordinal);
    }

    [Fact]
    public void TypeScript_generator_handles_nullables_lists_and_nested_records()
    {
        string ts = TypeScript.TypeScriptGenerator.Generate([typeof(Sample)]);
        Assert.Contains("  maybeName: string | null;", ts, StringComparison.Ordinal);
        Assert.Contains("  maybeCount: number | null;", ts, StringComparison.Ordinal);
        Assert.Contains("  tags: string[];", ts, StringComparison.Ordinal);
        Assert.Contains("  child: Child | null;", ts, StringComparison.Ordinal);
        Assert.Contains("export interface Child {", ts, StringComparison.Ordinal);
    }

    [Fact]
    public void TypeScript_generator_rejects_64_bit_integers()
        => Assert.Throws<NotSupportedException>(() => TypeScript.TypeScriptGenerator.Generate([typeof(Unsupported)]));

    [System.ComponentModel.Description("Sample.")]
    public sealed record Sample(string? MaybeName, int? MaybeCount, IReadOnlyList<string> Tags, Child? Child);

    [System.ComponentModel.Description("Child.")]
    public sealed record Child(double[] Values);

    [System.ComponentModel.Description("Unsupported.")]
    public sealed record Unsupported(long Big);
}
