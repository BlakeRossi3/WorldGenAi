namespace Chronicler.Geometry;

/// <summary>
/// A ring of sites just outside the map rectangle. They become the Delaunay hull, so every real cell is a closed,
/// bounded polygon, and they give later stages a natural "outer ocean".
/// </summary>
public static class BoundaryPoints
{
    /// <summary>
    /// Generates the ring at distance <paramref name="spacing"/> outside <c>[0, width] × [0, height]</c>, about
    /// <paramref name="spacing"/> apart. Each side bulges slightly outward (a parabola) so no three points are collinear,
    /// which keeps the triangulation free of degenerate hull triangles.
    /// </summary>
    public static IReadOnlyList<Vec2> Generate(double width, double height, double spacing)
    {
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(width);
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(height);
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(spacing);

        double left = -spacing, top = -spacing, right = width + spacing, bottom = height + spacing;
        double bulge = spacing * 0.5;
        var points = new List<Vec2>();

        void Side(Vec2 from, Vec2 to, double outwardX, double outwardY)
        {
            double length = Math.Sqrt(from.DistanceSquaredTo(to));
            int segments = Math.Max(2, (int)Math.Ceiling(length / spacing));
            points.Add(from); // corner
            for (int i = 1; i < segments; i++)
            {
                double t = i / (double)segments;
                double push = bulge * 4.0 * t * (1.0 - t);
                points.Add(new Vec2(
                    from.X + ((to.X - from.X) * t) + (outwardX * push),
                    from.Y + ((to.Y - from.Y) * t) + (outwardY * push)));
            }
        }

        // Clockwise in screen space starting at the top-left corner; each corner is emitted once.
        Side(new Vec2(left, top), new Vec2(right, top), 0, -1);
        Side(new Vec2(right, top), new Vec2(right, bottom), 1, 0);
        Side(new Vec2(right, bottom), new Vec2(left, bottom), 0, 1);
        Side(new Vec2(left, bottom), new Vec2(left, top), -1, 0);
        return points;
    }
}
