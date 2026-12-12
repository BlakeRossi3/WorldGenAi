using System.Buffers.Binary;
using Chronicler.Worldgen;

namespace Chronicler.Export;

/// <summary>
/// Binary terrain tile format (D-017), little-endian: three float32 (lowest and highest elevation, deepest water), then
/// <c>(TileSize + 2)²</c> uint16 elevations and as many uint16 water depths, each scaled over the tile's own range
/// (row-major, one-pixel border included), then <c>TileSize²</c> bytes of water cover (0 land, 1 ocean, 2 lake).
/// Scaling per tile keeps steps far below a pixel: close up a tile spans metres, not the whole 5 km relief.
/// </summary>
public static class TileExporter
{
    /// <summary>Encodes a tile.</summary>
    public static byte[] ToBytes(TerrainTile tile)
    {
        ArgumentNullException.ThrowIfNull(tile);
        int n = tile.Elevation.Length;
        float low = tile.Elevation.Min(), high = tile.Elevation.Max(), deepest = tile.Depth.Max();
        byte[] bytes = new byte[12 + (n * 4) + tile.Cover.Length];
        BinaryPrimitives.WriteSingleLittleEndian(bytes, low);
        BinaryPrimitives.WriteSingleLittleEndian(bytes.AsSpan(4), high);
        BinaryPrimitives.WriteSingleLittleEndian(bytes.AsSpan(8), deepest);
        for (int i = 0; i < n; i++)
        {
            BinaryPrimitives.WriteUInt16LittleEndian(bytes.AsSpan(12 + (i * 2)), Quantize(tile.Elevation[i] - low, high - low));
            BinaryPrimitives.WriteUInt16LittleEndian(bytes.AsSpan(12 + ((n + i) * 2)), Quantize(tile.Depth[i], deepest));
        }
        int offset = 12 + (n * 4);
        for (int i = 0; i < tile.Cover.Length; i++)
        {
            bytes[offset + i] = (byte)tile.Cover[i];
        }
        return bytes;
    }

    private static ushort Quantize(float value, float range) =>
        range > 0 ? (ushort)Math.Round(Math.Clamp(value / range, 0f, 1f) * 65535.0, MidpointRounding.ToEven) : (ushort)0;
}
