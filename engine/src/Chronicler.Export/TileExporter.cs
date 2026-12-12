using System.Buffers.Binary;
using Chronicler.Worldgen;

namespace Chronicler.Export;

/// <summary>
/// Binary terrain tile format (D-017), little-endian: <c>(TileSize + 2)²</c> uint16 elevations (0–1 scaled to
/// 0–65535, row-major, one-pixel border included), then <c>TileSize²</c> bytes of water cover (0 land, 1 ocean, 2 lake).
/// </summary>
public static class TileExporter
{
    /// <summary>Encodes a tile.</summary>
    public static byte[] ToBytes(TerrainTile tile)
    {
        ArgumentNullException.ThrowIfNull(tile);
        byte[] bytes = new byte[(tile.Elevation.Length * 2) + tile.Cover.Length];
        for (int i = 0; i < tile.Elevation.Length; i++)
        {
            ushort quantized = (ushort)Math.Round(Math.Clamp(tile.Elevation[i], 0f, 1f) * 65535.0, MidpointRounding.ToEven);
            BinaryPrimitives.WriteUInt16LittleEndian(bytes.AsSpan(i * 2), quantized);
        }
        int offset = tile.Elevation.Length * 2;
        for (int i = 0; i < tile.Cover.Length; i++)
        {
            bytes[offset + i] = (byte)tile.Cover[i];
        }
        return bytes;
    }
}
