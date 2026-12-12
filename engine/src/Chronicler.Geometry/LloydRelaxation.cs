namespace Chronicler.Geometry;

/// <summary>
/// Lloyd's algorithm: move each interior site to the centroid of its Voronoi cell. One or two iterations make cells
/// rounder and more even, which later reads as "hand-drawn" rather than "random" once edges are noised.
/// </summary>
public static class LloydRelaxation
{
    /// <summary>
    /// Relaxes <paramref name="interior"/> sites <paramref name="iterations"/> times, keeping them inside
    /// <c>[0, width) × [0, height)</c>. Boundary sites never move.
    /// </summary>
    public static IReadOnlyList<Vec2> Relax(IReadOnlyList<Vec2> boundary, IReadOnlyList<Vec2> interior, double width, double height, int iterations)
    {
        ArgumentNullException.ThrowIfNull(boundary);
        ArgumentNullException.ThrowIfNull(interior);
        ArgumentOutOfRangeException.ThrowIfNegative(iterations);

        IReadOnlyList<Vec2> current = interior;
        var triangles = new List<int>();
        for (int iteration = 0; iteration < iterations; iteration++)
        {
            DualMesh mesh = DualMeshBuilder.Build(boundary, current);
            var next = new Vec2[current.Count];
            for (int i = 0; i < current.Count; i++)
            {
                triangles.Clear();
                mesh.TrianglesAroundRegion(boundary.Count + i, triangles);
                Vec2 centroid = PolygonCentroid(mesh, triangles, fallback: current[i]);
                next[i] = new Vec2(Clamp(centroid.X, width), Clamp(centroid.Y, height));
            }
            current = next;
        }
        return current;
    }

    /// <summary>Area-weighted centroid of the polygon formed by triangle circumcenters (shoelace formula).</summary>
    internal static Vec2 PolygonCentroid(DualMesh mesh, List<int> polygon, Vec2 fallback)
    {
        double area2 = 0, cx = 0, cy = 0;
        for (int i = 0; i < polygon.Count; i++)
        {
            Vec2 a = mesh.TrianglePosition(polygon[i]);
            Vec2 b = mesh.TrianglePosition(polygon[(i + 1) % polygon.Count]);
            double cross = (a.X * b.Y) - (b.X * a.Y);
            area2 += cross;
            cx += (a.X + b.X) * cross;
            cy += (a.Y + b.Y) * cross;
        }
        if (Math.Abs(area2) < 1e-12)
        {
            return fallback;
        }
        return new Vec2(cx / (3.0 * area2), cy / (3.0 * area2));
    }

    // Keep sites strictly inside the map so they never collide with the boundary ring.
    private static double Clamp(double value, double max) => Math.Clamp(value, 0.0, Math.BitDecrement(max));
}
