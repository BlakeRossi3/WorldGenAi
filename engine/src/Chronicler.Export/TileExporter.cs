using System.Buffers.Binary;
using Chronicler.Peoples;
using Chronicler.Worldgen;

namespace Chronicler.Export;

/// <summary>
/// Binary terrain tile format (D-017, D-025), little-endian: two float32 (lowest and highest elevation), then the
/// <c>(TileSize + 2 × <see cref="TerrainTile.Border"/>)²</c> elevations (row-major, border included; over water its flat surface, which a 3D view stands on: the bed is the depth
/// plane below it, D-032) as 14-bit levels over the tile's own range,
/// each stored as its difference from the prediction left + up − up-left (left on the top row, up in the left column,
/// 0 first), an int16 split into a plane of low bytes and then one of high bytes; then twelve planes of
/// <c>TileSize²</c> bytes: water cover (0 land, 1 ocean, 2 lake), √(water depth / 1,250 m) × 255 (on land, how sandy it is × 255), rainfall in 16 mm
/// steps, height above the nearest drainage in metres, distance from a river's water in decimetres (255 beyond
/// 25 m), each capped at 255 (D-022), the shares of the sun that hills hide and of the sky seen × 255 (D-040, D-044), and
/// <see cref="LandUse"/>'s use × 255 and distance from a road in 32nds of a pixel (D-058), and how deep a glacier lies there in 2 m
/// steps, 50 where its ice begins (D-060), and <see cref="LandUse"/>'s rank (D-068), and where a delta has filled the sea, 1 + 254 × the share of its reach it had when it came there (D-082). Then come its brooks (HYD-014): how many stretches there are (uint16), and for each how
/// many points (uint16) and their <see cref="TerrainDetail.BrookStride"/> values (float32). What follows are buildings, 14 bytes
/// each: across and down the tile in 65,536ths (uint16), the way its front runs × 127 (two int8), width and depth in
/// decimetres (uint16), height in quarter metres, kind, look, walls + 8 × roof. Scaling per tile keeps steps far below a pixel: close up a tile spans metres,
/// not the whole 5 km relief; 14 bits keep the light on smooth snow free of steps, and the predicted differences
/// compress to about half the size of the raw levels.
/// </summary>
public static class TileExporter
{
    /// <summary>Elevation levels: 14 bits.</summary>
    public const int Levels = 16383;

    private const int BuildingBytes = 14;

    /// <summary>Encodes a tile.</summary>
    public static byte[] ToBytes(TerrainTile tile, LandUse people)
    {
        ArgumentNullException.ThrowIfNull(tile);
        ArgumentNullException.ThrowIfNull(people);
        int n = tile.Elevation.Length, side = (int)Math.Sqrt(n), size = side - (2 * TerrainTile.Border), plane = tile.Cover.Length;
        float[] surface = [.. tile.Elevation.Zip(tile.Depth, (ground, depth) => ground + depth)];
        float low = surface.Min(), high = surface.Max();
        byte[] bytes = new byte[8 + (n * 2) + (12 * plane) + 2 + tile.Brooks.Sum(run => 2 + (4 * run.Length)) + (BuildingBytes * people.Buildings.Count)];
        BinaryPrimitives.WriteSingleLittleEndian(bytes, low);
        BinaryPrimitives.WriteSingleLittleEndian(bytes.AsSpan(4), high);
        int[] level = new int[n];
        for (int i = 0; i < n; i++)
        {
            level[i] = high > low ? (int)Math.Round((surface[i] - low) / (high - low) * (double)Levels, MidpointRounding.ToEven) : 0;
            int row = i / side, column = i % side;
            int predicted = row > 0 && column > 0 ? level[i - 1] + level[i - side] - level[i - side - 1]
                : column > 0 ? level[i - 1] : row > 0 ? level[i - side] : 0;
            int residual = level[i] - predicted;
            bytes[8 + i] = (byte)(residual & 0xff);
            bytes[8 + n + i] = (byte)((residual >> 8) & 0xff);
        }
        int offset = 8 + (n * 2);
        for (int i = 0; i < plane; i++)
        {
            double depth = tile.Depth[TerrainTile.Inside(i, size)] * TerrainDetail.MetresPerElevation;
            bytes[offset + i] = (byte)tile.Cover[i];
            bytes[offset + plane + i] = Byte((tile.Cover[i] == Water.Land ? tile.Sand[i] : Math.Sqrt(Math.Min(depth, 1250) / 1250)) * 255);
            // Rain in 16 mm steps, dithered over each 2×2 block, so the block's mean keeps 4 mm (the shader reads it there).
            double dither = ((i / size) % 2 == 0 ? (i % 2 == 0 ? 0.125 : 0.625) : (i % 2 == 0 ? 0.875 : 0.375)) - 0.5;
            bytes[offset + (2 * plane) + i] = Byte(Math.Max(0, (tile.Rain[i] / 16) + dither));
            bytes[offset + (3 * plane) + i] = Byte(tile.Hand[i]);
            bytes[offset + (4 * plane) + i] = Byte(tile.Bank[i] * 10);
            bytes[offset + (5 * plane) + i] = Byte(tile.Shadow[i] * 255);
            bytes[offset + (6 * plane) + i] = Byte(tile.Sky[i] * 255);
            bytes[offset + (7 * plane) + i] = Byte(people.Use[i] * 255);
            bytes[offset + (8 * plane) + i] = Byte(people.Road[i] * 32);
            bytes[offset + (9 * plane) + i] = Byte(Math.Max(0, 50 + (tile.Ice[i] / 2)));
            bytes[offset + (10 * plane) + i] = people.Rank[i];
            bytes[offset + (11 * plane) + i] = Byte(tile.Silt[i] > 0 ? 1 + (tile.Silt[i] * 254) : 0);
        }
        Span<byte> rest = bytes.AsSpan(offset + (12 * plane));
        BinaryPrimitives.WriteUInt16LittleEndian(rest, (ushort)tile.Brooks.Count);
        rest = rest[2..];
        foreach (float[] run in tile.Brooks)
        {
            BinaryPrimitives.WriteUInt16LittleEndian(rest, (ushort)(run.Length / TerrainDetail.BrookStride));
            for (int k = 0; k < run.Length; k++)
            {
                BinaryPrimitives.WriteSingleLittleEndian(rest[(2 + (4 * k))..], run[k]);
            }
            rest = rest[(2 + (4 * run.Length))..];
        }
        foreach (Building b in people.Buildings)
        {
            BinaryPrimitives.WriteUInt16LittleEndian(rest, (ushort)(b.At.X * 65536));
            BinaryPrimitives.WriteUInt16LittleEndian(rest[2..], (ushort)(b.At.Y * 65536));
            (rest[4], rest[5]) = ((byte)(sbyte)Math.Round(b.Way.X * 127), (byte)(sbyte)Math.Round(b.Way.Y * 127));
            BinaryPrimitives.WriteUInt16LittleEndian(rest[6..], (ushort)Math.Round(b.Width * 10));
            BinaryPrimitives.WriteUInt16LittleEndian(rest[8..], (ushort)Math.Round(b.Depth * 10));
            (rest[10], rest[11], rest[12], rest[13]) = (Byte(b.Height * 4), (byte)b.Kind, b.Look, (byte)((int)b.Walls | ((int)b.Roof << 3)));
            rest = rest[BuildingBytes..];
        }
        return bytes;
    }

    private static byte Byte(double value) => (byte)Math.Round(Math.Min(value, 255), MidpointRounding.ToEven);
}
