namespace Chronicler.Worldgen;

/// <summary>Elevation for <c>(TileSize + 2 Border)²</c> pixel centres (a border shared with the neighbouring tiles,
/// for shading) and water cover for the <c>TileSize²</c> pixels inside.</summary>
/// <param name="Elevation">Row-major, border included; same scale as the world's elevation.</param>
/// <param name="Depth">Water depth below the sea or lake surface (elevation units, 0 on land); same layout as
/// <paramref name="Elevation"/>.</param>
/// <param name="Cover">Row-major, interior pixels only.</param>
/// <param name="Rain">Annual rainfall, mm; interior pixels.</param>
/// <param name="Hand">Height above the nearest drainage (a river whose valley reaches the pixel, or a lake nearby),
/// metres, <see cref="double.PositiveInfinity"/> if none; interior pixels. The sea is left out: coastal plains are not
/// wet ground.</param>
/// <param name="Bank">Distance from a river's water, metres (0 in it, <see cref="double.PositiveInfinity"/> beyond
/// <see cref="BankReach"/>); interior pixels.</param>
/// <param name="Shadow">Share of the sun that hills and mountains hide, 0 to 1; interior pixels (RENDER-021).</param>
/// <param name="Sky">Share of the sky seen from the ground, 1 in the open; interior pixels (RENDER-022).</param>
/// <param name="Sand">How deep the land lies under blown sand, or a glacier under rubble, 0 to 1; interior pixels (WG-034).</param>
/// <param name="Ice">How deep a glacier lies over the ground, metres; below 0 how far the ground stands above the ice beside it,
/// at least where that is not much; interior pixels (WG-040).</param>
/// <param name="Silt">Per inner pixel, where a delta has filled the sea: the share of its reach it had when it came there, 0 to 1; else 0.</param>
/// <param name="Brooks">The stretches of brook that cross it (HYD-014), <see cref="TerrainDetail.BrookStride"/> values a point down the
/// stream: across and down the tile (0 to 1), width, height of the water and distance from the spring in metres.</param>
public sealed record TerrainTile(float[] Elevation, float[] Depth, Water[] Cover, float[] Rain, float[] Hand, float[] Bank, float[] Shadow, float[] Sky, float[] Sand, float[] Ice, float[] Silt, IReadOnlyList<float[]> Brooks)
{
    /// <summary>Pixels of <see cref="Elevation"/> beyond each edge of the tile.</summary>
    public const int Border = 8;

    /// <summary>Where interior pixel <paramref name="p"/> of a tile <paramref name="size"/> pixels wide lies in <see cref="Elevation"/>.</summary>
    public static int Inside(int p, int size = TerrainDetail.TileSize) => (((p / size) + Border) * (size + (2 * Border))) + (p % size) + Border;

    /// <summary>How far from a river <see cref="Bank"/> is measured, metres.</summary>
    public const double BankReach = 25;
}
