using System.Text;
using Chronicler.Core;
using Chronicler.Export.Contract;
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
        Assert.Equal(doc.Points.Count * 2, doc.Points.Xy.Length);
    }

    [Fact]
    public void Json_is_camelCase_and_round_trips()
    {
        WorldDocument doc = WorldExporter.ToDocument(WorldGenerator.Generate(new WorldSeed(7), Small));
        byte[] json = WorldExporter.ToJsonBytes(doc);
        string text = Encoding.UTF8.GetString(json);
        Assert.StartsWith("{\"schemaVersion\":1,", text, StringComparison.Ordinal);

        WorldDocument? back = WorldExporter.FromJson(json);
        Assert.NotNull(back);
        Assert.Equal(doc.Points.Xy, back.Points.Xy);
        Assert.Equal(doc.Map, back.Map);
    }

    [Fact]
    public void TypeScript_module_declares_every_contract_type()
    {
        string ts = ContractTypeScript.Generate();
        Assert.Contains("export const SCHEMA_VERSION = 1;", ts, StringComparison.Ordinal);
        Assert.Contains("export interface WorldDocument {", ts, StringComparison.Ordinal);
        Assert.Contains("  map: MapInfo;", ts, StringComparison.Ordinal);
        Assert.Contains("  xy: number[];", ts, StringComparison.Ordinal);
        Assert.Contains("export interface PointSet {", ts, StringComparison.Ordinal);
    }

    [Fact]
    public void TypeScript_generator_handles_nullables_lists_and_enums()
    {
        string ts = TypeScript.TypeScriptGenerator.Generate([typeof(Sample)]);
        Assert.Contains("  maybeName: string | null;", ts, StringComparison.Ordinal);
        Assert.Contains("  maybeCount: number | null;", ts, StringComparison.Ordinal);
        Assert.Contains("  tags: string[];", ts, StringComparison.Ordinal);
        Assert.Contains("  kind: SampleKind;", ts, StringComparison.Ordinal);
        Assert.Contains("export type SampleKind = 'Keep' | 'Town';", ts, StringComparison.Ordinal);
    }

    [Fact]
    public void TypeScript_generator_rejects_64_bit_integers()
        => Assert.Throws<NotSupportedException>(() => TypeScript.TypeScriptGenerator.Generate([typeof(Unsupported)]));

    public enum SampleKind { Keep, Town }

    public sealed record Sample(string? MaybeName, int? MaybeCount, IReadOnlyList<string> Tags, SampleKind Kind);

    public sealed record Unsupported(long Big);
}
