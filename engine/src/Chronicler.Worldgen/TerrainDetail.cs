using Chronicler.Core.Random;
using Chronicler.Geometry;

namespace Chronicler.Worldgen;

/// <summary>Elevation for <c>(TileSize + 2)²</c> pixel centres (a one-pixel border shared with the neighbouring tiles,
/// for shading) and water cover for the <c>TileSize²</c> pixels inside.</summary>
/// <param name="Elevation">Row-major, border included; same scale as the world's elevation.</param>
/// <param name="Cover">Row-major, interior pixels only.</param>
public sealed record TerrainTile(float[] Elevation, Water[] Cover);

/// <summary>
/// Terrain at any resolution (D-017). Elevation is a continuous function of position: the world mesh gives the shape,
/// interpolated across its triangles, and fractal noise adds the detail the mesh is too coarse to hold, at wavelengths
/// down to what a tile can show. Every zoom level samples the same function, so tiles join seamlessly and zooming in
/// only ever adds detail. Tiles form a pyramid: zoom <c>z</c> has <c>2^z</c> square tiles across the map width.
/// </summary>
public sealed class TerrainDetail
{
    /// <summary>Tile width and height in pixels.</summary>
    public const int TileSize = 256;

    /// <summary>Deepest zoom: about 1 m per pixel on the default map.</summary>
    public const int MaxZoom = 13;

    /// <summary>Kilometres per map unit: the default 1600-unit map is a 2,000 km continent.</summary>
    public const double KilometresPerUnit = 1.25;

    /// <summary>Metres above sea level per unit of elevation above <see cref="Heightmap.SeaLevel"/>.</summary>
    public const double MetresPerElevation = 5000;

    private readonly SimplexNoise _noise;

    /// <summary>Prepares detail for <paramref name="world"/>; the noise has its own <c>"detail"</c> stream.</summary>
    public TerrainDetail(GeneratedWorld world)
    {
        ArgumentNullException.ThrowIfNull(world);
        World = world;
        _noise = new SimplexNoise(WorldRng.Derive(world.Seed.Key, "detail"));
    }

    /// <summary>The world this detail refines.</summary>
    public GeneratedWorld World { get; }

    /// <summary>Number of tile rows at zoom <paramref name="z"/> (the map is wider than tall).</summary>
    public int Rows(int z) => (int)Math.Ceiling(World.Settings.Height / TileWidth(z));

    /// <summary>Generates tile (<paramref name="z"/>, <paramref name="x"/>, <paramref name="y"/>).</summary>
    public TerrainTile Tile(int z, int x, int y)
    {
        ArgumentOutOfRangeException.ThrowIfNegative(z);
        ArgumentOutOfRangeException.ThrowIfGreaterThan(z, MaxZoom);
        ArgumentOutOfRangeException.ThrowIfNegative(x);
        ArgumentOutOfRangeException.ThrowIfGreaterThanOrEqual(x, 1 << z);
        ArgumentOutOfRangeException.ThrowIfNegative(y);
        ArgumentOutOfRangeException.ThrowIfGreaterThanOrEqual(y, Rows(z));

        double size = TileWidth(z), pixel = size / TileSize;
        const int N = TileSize + 2;
        float[] elevation = new float[N * N];
        var cover = new Water[TileSize * TileSize];
        int t = 0;
        for (int j = 0; j < N; j++)
        {
            for (int i = 0; i < N; i++)
            {
                double px = (x * size) + ((i - 0.5) * pixel), py = (y * size) + ((j - 0.5) * pixel);
                (float e, Water w) = Sample(px, py, 2 * pixel, ref t);
                elevation[(j * N) + i] = e;
                if (i > 0 && j > 0 && i <= TileSize && j <= TileSize)
                {
                    cover[((j - 1) * TileSize) + i - 1] = w;
                }
            }
        }
        return new TerrainTile(elevation, cover);
    }

    private double TileWidth(int z) => World.Settings.Width / (1 << z);

    // Elevation and cover at (x, y) with detail down to minWavelength. `t` is the triangle to start the search from,
    // updated to the one found: neighbouring pixels are almost always in the same or an adjacent triangle.
    private (float Elevation, Water Cover) Sample(double x, double y, double minWavelength, ref int t)
    {
        DualMesh mesh = World.Mesh;
        int found = Locate(mesh, x, y, t);
        if (found < 0)
        {
            return (0, Water.Ocean); // beyond the mesh, far outside the map
        }
        t = found;
        int a = mesh.BeginRegion(3 * t), b = mesh.BeginRegion((3 * t) + 1), c = mesh.BeginRegion((3 * t) + 2);
        Vec2 pa = mesh.RegionPosition(a), pb = mesh.RegionPosition(b), pc = mesh.RegionPosition(c);
        double d = ((pb.Y - pc.Y) * (pa.X - pc.X)) + ((pc.X - pb.X) * (pa.Y - pc.Y));
        double wa = (((pb.Y - pc.Y) * (x - pc.X)) + ((pc.X - pb.X) * (y - pc.Y))) / d;
        double wb = (((pc.Y - pa.Y) * (x - pc.X)) + ((pa.X - pc.X) * (y - pc.Y))) / d;
        double coarse = (wa * World.Elevation[a]) + (wb * World.Elevation[b]) + ((1 - wa - wb) * World.Elevation[c]);

        // Fractal detail below the mesh spacing, halving amplitude with wavelength. Relief grows with height, from
        // gentle coasts to rugged highlands, and mountain noise is ridged (1 - 2|n|) so it forms crests and valleys.
        double relief = 0.25 + (3 * Math.Clamp(coarse - Heightmap.SeaLevel, 0, 0.6));
        double ridged = Math.Clamp((coarse - Geography.HillLevel) / 0.3, 0, 1);
        double detail = 0, amplitude = 0.04, wavelength = 2 * World.Settings.Spacing;
        for (int octave = 0; wavelength >= minWavelength; octave++)
        {
            double n = _noise.Sample((x / wavelength) + (octave * 31.7), (y / wavelength) - (octave * 17.3));
            detail += amplitude * (n + (ridged * (1 - (2 * Math.Abs(n)) - n)));
            amplitude *= 0.5;
            wavelength *= 0.5;
        }
        float e = (float)(coarse + (detail * relief));

        // Water follows the corners: under a lake corner's surface it is lake; at or below sea level next to an
        // ocean corner it is sea. Shores are therefore smooth contour lines, not cell edges.
        Hydrology h = World.Water;
        float lake = Math.Max(Math.Max(LakeLevel(h, a), LakeLevel(h, b)), LakeLevel(h, c));
        bool sea = h.Cover[a] == Water.Ocean || h.Cover[b] == Water.Ocean || h.Cover[c] == Water.Ocean;
        return (e, e < lake ? Water.Lake : sea && e <= Heightmap.SeaLevel ? Water.Ocean : Water.Land);
    }

    private static float LakeLevel(Hydrology h, int r) => h.Cover[r] == Water.Lake ? h.Level[r] : -1;

    // Visibility walk: step across any edge that has the point on its far side, until the point is inside.
    private static int Locate(DualMesh mesh, double x, double y, int t)
    {
        for (int steps = 0; steps < 100_000; steps++)
        {
            int next = -1;
            for (int k = 0; k < 3 && next < 0; k++)
            {
                int s = (3 * t) + k;
                Vec2 a = mesh.RegionPosition(mesh.BeginRegion(s)), b = mesh.RegionPosition(mesh.EndRegion(s));
                Vec2 c = mesh.RegionPosition(mesh.EndRegion(DualMesh.NextSide(s)));
                double side = ((b.X - a.X) * (y - a.Y)) - ((b.Y - a.Y) * (x - a.X));
                double inner = ((b.X - a.X) * (c.Y - a.Y)) - ((b.Y - a.Y) * (c.X - a.X));
                if (side * inner < 0)
                {
                    next = mesh.Opposite(s);
                }
            }
            if (next < 0)
            {
                return t;
            }
            t = DualMesh.InnerTriangle(next);
            if (mesh.IsGhostTriangle(t))
            {
                return -1;
            }
        }
        return -1;
    }
}
