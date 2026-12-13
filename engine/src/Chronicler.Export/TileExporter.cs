using System.Buffers.Binary;
using Chronicler.Worldgen;

namespace Chronicler.Export;

/// <summary>
/// Binary terrain tile format (D-017), little-endian: three float32 (lowest and highest elevation, deepest water), then
/// <c>(TileSize + 2)²</c> uint16 elevations and as many uint16 water depths, each scaled over the tile's own range
/// (row-major, one-pixel border included), then four planes of <c>TileSize²</c> bytes: water cover (0 land, 1 ocean,
/// 2 lake), rainfall in 16 mm steps, height above the nearest drainage in metres, and distance from a river's water in
/// decimetres (255 beyond 25 m), each capped at 255 (D-022). Scaling per tile keeps steps far below a pixel: close up
/// a tile spans metres, not the whole 5 km relief.
/// </summary>
public static class TileExporter
{
    /// <summary>Encodes a tile.</summary>
    public static byte[] ToBytes(TerrainTile tile)
    {
        ArgumentNullException.ThrowIfNull(tile);
        int n = tile.Elevation.Length;
        float low = tile.Elevation.Min(), high = tile.Elevation.Max(), deepest = tile.Depth.Max();
        int plane = tile.Cover.Length;
        byte[] bytes = new byte[12 + (n * 4) + (4 * plane)];
        BinaryPrimitives.WriteSingleLittleEndian(bytes, low);
        BinaryPrimitives.WriteSingleLittleEndian(bytes.AsSpan(4), high);
        BinaryPrimitives.WriteSingleLittleEndian(bytes.AsSpan(8), deepest);
        for (int i = 0; i < n; i++)
        {
            BinaryPrimitives.WriteUInt16LittleEndian(bytes.AsSpan(12 + (i * 2)), Quantize(tile.Elevation[i] - low, high - low));
            BinaryPrimitives.WriteUInt16LittleEndian(bytes.AsSpan(12 + ((n + i) * 2)), Quantize(tile.Depth[i], deepest));
        }
        int offset = 12 + (n * 4);
        for (int i = 0; i < plane; i++)
        {
            bytes[offset + i] = (byte)tile.Cover[i];
            bytes[offset + plane + i] = Byte(tile.Rain[i] / 16);
            bytes[offset + (2 * plane) + i] = Byte(tile.Hand[i]);
            bytes[offset + (3 * plane) + i] = Byte(tile.Bank[i] * 10);
        }
        return bytes;
    }

    private static byte Byte(double value) => (byte)Math.Round(Math.Min(value, 255), MidpointRounding.ToEven);

    private static ushort Quantize(float value, float range) =>
        range > 0 ? (ushort)Math.Round(Math.Clamp(value / range, 0f, 1f) * 65535.0, MidpointRounding.ToEven) : (ushort)0;
}
