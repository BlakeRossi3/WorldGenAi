namespace Chronicler.Geometry;

/// <summary>An immutable 2D point or vector in map units.</summary>
/// <param name="X">Horizontal coordinate (grows to the east).</param>
/// <param name="Y">Vertical coordinate (grows to the south, like screen space).</param>
public readonly record struct Vec2(double X, double Y)
{
    /// <summary>Squared distance to <paramref name="other"/>. Prefer this to a square root in comparisons.</summary>
    public double DistanceSquaredTo(Vec2 other)
    {
        double dx = X - other.X;
        double dy = Y - other.Y;
        return (dx * dx) + (dy * dy);
    }

    /// <summary>Distance to <paramref name="other"/>.</summary>
    public double DistanceTo(Vec2 other) => Math.Sqrt(DistanceSquaredTo(other));
}
