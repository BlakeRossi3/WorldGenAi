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
    public void Terrain_tiles_match_golden_hashes()
    {
        var detail = new Worldgen.TerrainDetail(Worldgen.WorldGenerator.Generate(new WorldSeed(42)));
        var people = new Peoples.Settlements(detail, Sim.HistoryMaker.Make(detail.World).Centres);
        double size = detail.World.Settings.Width / (1 << 11);
        (int, int, int) town = (11, (int)(people.Towns[0].At.X / size), (int)(people.Towns[0].At.Y / size));
        var output = new StringBuilder();
        output.Append("# z x y sha256(tile) for seed 42 — engine ").Append(EngineInfo.EngineVersion).Append('\n');
        foreach ((int z, int x, int y) in new[] { (5, 14, 8), (7, 57, 35), (9, 260, 160), (13, 4100, 2600), town })
        {
            Worldgen.TerrainTile ground = detail.Tile(z, x, y);
            byte[] tile = TileExporter.ToBytes(ground, people.Of(ground, z, x, y), detail.PixelMetres(z));
            output.Append($"{z} {x} {y} ").Append(Convert.ToHexStringLower(SHA256.HashData(tile))).Append('\n');
        }
        GoldenFile.Verify("tile-hashes.txt", output.ToString());
    }

    [Fact]
    public void Histories_match_golden_hashes()
    {
        var output = new StringBuilder();
        output.Append("# seed sha256(history) — engine ").Append(EngineInfo.EngineVersion).Append('\n');
        foreach (uint seed in GoldenSeeds)
        {
            byte[] history = HistoryExporter.ToBytes(Sim.HistoryMaker.Make(Worldgen.WorldGenerator.Generate(new WorldSeed(seed))));
            output.Append(seed).Append(' ').Append(Convert.ToHexStringLower(SHA256.HashData(history))).Append('\n');
        }
        GoldenFile.Verify("history-hashes.txt", output.ToString());
    }

    [Fact]
    public void Generating_twice_in_one_process_is_byte_identical()
    {
        byte[] a = WorldExporter.ToJsonBytes(WorldExporter.ToDocument(Worldgen.WorldGenerator.Generate(new WorldSeed(99))));
        byte[] b = WorldExporter.ToJsonBytes(WorldExporter.ToDocument(Worldgen.WorldGenerator.Generate(new WorldSeed(99))));
        Assert.Equal(a, b);
    }
}
