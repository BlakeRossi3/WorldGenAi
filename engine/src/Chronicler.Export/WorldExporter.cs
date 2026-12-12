using System.Text.Json;
using Chronicler.Core;
using Chronicler.Export.Contract;
using Chronicler.Geometry;
using Chronicler.Worldgen;

namespace Chronicler.Export;

/// <summary>Maps generated worlds to the versioned JSON contract.</summary>
public static class WorldExporter
{
    /// <summary>Builds the contract document for a world.</summary>
    public static WorldDocument ToDocument(GeneratedWorld world)
    {
        ArgumentNullException.ThrowIfNull(world);
        return new WorldDocument(
            ContractInfo.SchemaVersion,
            EngineInfo.EngineVersion,
            world.Seed.Value,
            new MapInfo(world.Settings.Width, world.Settings.Height, world.Settings.Spacing),
            ToPointSet(world.Points));
    }

    /// <summary>Serializes a document to compact UTF-8 JSON. Byte-identical for identical documents.</summary>
    public static byte[] ToJsonBytes(WorldDocument document) =>
        JsonSerializer.SerializeToUtf8Bytes(document, ContractJsonContext.Default.WorldDocument);

    /// <summary>Parses a document produced by <see cref="ToJsonBytes"/>.</summary>
    public static WorldDocument? FromJson(ReadOnlySpan<byte> utf8Json) =>
        JsonSerializer.Deserialize(utf8Json, ContractJsonContext.Default.WorldDocument);

    private static PointSet ToPointSet(IReadOnlyList<Vec2> points)
    {
        double[] xy = new double[points.Count * 2];
        for (int i = 0; i < points.Count; i++)
        {
            // Rounding keeps files small; Math.Round is exact IEEE arithmetic, so it is deterministic.
            xy[2 * i] = Math.Round(points[i].X, 2, MidpointRounding.ToEven);
            xy[(2 * i) + 1] = Math.Round(points[i].Y, 2, MidpointRounding.ToEven);
        }
        return new PointSet(points.Count, xy);
    }
}
