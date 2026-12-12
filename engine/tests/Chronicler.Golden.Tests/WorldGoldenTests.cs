using System.Security.Cryptography;
using System.Text;
using Chronicler.Core;
using Chronicler.Export;

namespace Chronicler.Golden.Tests;

/// <summary>
/// The determinism contract: the exported JSON of these seeds must not change unless we mean it to.
/// When a change is intentional: bump EngineInfo.EngineVersion, rerun with CHRONICLER_UPDATE_GOLDENS=1,
/// and explain the change in docs/DEVLOG.md.
/// </summary>
public class WorldGoldenTests
{
    private static readonly uint[] GoldenSeeds = [1, 42, 1337, 4_294_967_295];

    [Fact]
    public void Exported_worlds_match_golden_hashes()
    {
        var output = new StringBuilder();
        output.Append("# seed sha256(world.json) — engine ").Append(EngineInfo.EngineVersion).Append('\n');
        foreach (uint seed in GoldenSeeds)
        {
            byte[] json = WorldExporter.ToJsonBytes(WorldExporter.ToDocument(Worldgen.WorldGenerator.Generate(new WorldSeed(seed))));
            output.Append(seed).Append(' ').Append(Convert.ToHexStringLower(SHA256.HashData(json))).Append('\n');
        }
        GoldenFile.Verify("world-hashes.txt", output.ToString());
    }

    [Fact]
    public void Generating_twice_in_one_process_is_byte_identical()
    {
        byte[] a = WorldExporter.ToJsonBytes(WorldExporter.ToDocument(Worldgen.WorldGenerator.Generate(new WorldSeed(99))));
        byte[] b = WorldExporter.ToJsonBytes(WorldExporter.ToDocument(Worldgen.WorldGenerator.Generate(new WorldSeed(99))));
        Assert.Equal(a, b);
    }
}
