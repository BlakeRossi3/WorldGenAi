using Chronicler.Core.Random;
using FsCheck;
using FsCheck.Fluent;
using FsCheck.Xunit;

namespace Chronicler.Geometry.Tests;

public class DualMeshTests
{
    private const double Width = 160, Height = 100, Spacing = 6;

    private static (DualMesh Mesh, IReadOnlyList<Vec2> Boundary, IReadOnlyList<Vec2> Interior) Make(uint seed)
    {
        IReadOnlyList<Vec2> boundary = BoundaryPoints.Generate(Width, Height, Spacing);
        IReadOnlyList<Vec2> interior = PoissonDiscSampler.Sample(new Pcg32(seed, 0), Width, Height, Spacing);
        return (DualMeshBuilder.Build(boundary, interior), boundary, interior);
    }

    [Property(MaxTest = 15)]
    public Property Every_side_has_a_consistent_opposite(uint seed)
    {
        DualMesh mesh = Make(seed).Mesh;
        bool ok = Enumerable.Range(0, mesh.SideCount).All(s =>
        {
            int o = mesh.Opposite(s);
            return o >= 0 && o != s && mesh.Opposite(o) == s
                && mesh.BeginRegion(o) == mesh.EndRegion(s) && mesh.EndRegion(o) == mesh.BeginRegion(s);
        });
        return ok.ToProperty();
    }

    [Property(MaxTest = 15)]
    public Property Euler_characteristic_of_the_closed_mesh_is_two(uint seed)
    {
        // With the ghost region the triangulation is topologically a sphere: V - E + F = 2.
        DualMesh mesh = Make(seed).Mesh;
        return (mesh.RegionCount - (mesh.SideCount / 2) + mesh.TriangleCount == 2).ToProperty();
    }

    [Property(MaxTest = 15)]
    public Property Neighbor_relation_is_symmetric(uint seed)
    {
        DualMesh mesh = Make(seed).Mesh;
        var around = new List<int>();
        var back = new List<int>();
        for (int r = 0; r < mesh.SolidRegionCount; r++)
        {
            around.Clear();
            mesh.RegionsAroundRegion(r, around);
            foreach (int n in around)
            {
                back.Clear();
                mesh.RegionsAroundRegion(n, back);
                if (!back.Contains(r))
                {
                    return false.Label($"{n} does not list {r}");
                }
            }
        }
        return true.ToProperty();
    }

    [Fact]
    public void Only_boundary_regions_touch_the_ghost()
    {
        DualMesh mesh = Make(42).Mesh;
        var around = new List<int>();
        mesh.RegionsAroundRegion(mesh.GhostRegion, around);
        Assert.NotEmpty(around);
        Assert.All(around, r => Assert.True(mesh.IsBoundaryRegion(r), $"Hull region {r} is not a boundary point"));
        Assert.Equal(mesh.BoundaryRegionCount, around.Count);
    }

    [Fact]
    public void Interior_cells_are_closed_polygons_of_real_triangles_around_their_site()
    {
        (DualMesh mesh, IReadOnlyList<Vec2> boundary, _) = Make(7);
        var triangles = new List<int>();
        for (int r = boundary.Count; r < mesh.SolidRegionCount; r++)
        {
            triangles.Clear();
            mesh.TrianglesAroundRegion(r, triangles);
            Assert.InRange(triangles.Count, 3, 16);
            Assert.All(triangles, t => Assert.False(mesh.IsGhostTriangle(t)));
            // The site lies inside its own Voronoi cell (the polygon is convex and wound consistently).
            Vec2 site = mesh.RegionPosition(r);
            int sign = 0;
            for (int i = 0; i < triangles.Count; i++)
            {
                Vec2 a = mesh.TrianglePosition(triangles[i]);
                Vec2 b = mesh.TrianglePosition(triangles[(i + 1) % triangles.Count]);
                double cross = ((b.X - a.X) * (site.Y - a.Y)) - ((b.Y - a.Y) * (site.X - a.X));
                int s = Math.Sign(cross);
                if (s != 0)
                {
                    Assert.True(sign == 0 || s == sign, $"Site {r} is outside its cell");
                    sign = s;
                }
            }
        }
    }

    [Fact]
    public void Circumcenter_is_equidistant()
    {
        var a = new Vec2(0, 0);
        var b = new Vec2(4, 0);
        var c = new Vec2(1, 3);
        Vec2 o = DualMesh.Circumcenter(a, b, c);
        Assert.Equal(o.DistanceSquaredTo(a), o.DistanceSquaredTo(b), 9);
        Assert.Equal(o.DistanceSquaredTo(a), o.DistanceSquaredTo(c), 9);
    }

    [Fact]
    public void Boundary_ring_surrounds_the_map_without_collinear_runs()
    {
        IReadOnlyList<Vec2> ring = BoundaryPoints.Generate(Width, Height, Spacing);
        Assert.All(ring, p => Assert.True(p.X < 0 || p.Y < 0 || p.X > Width || p.Y > Height));
        for (int i = 0; i < ring.Count; i++)
        {
            Vec2 a = ring[i], b = ring[(i + 1) % ring.Count], c = ring[(i + 2) % ring.Count];
            double cross = ((b.X - a.X) * (c.Y - b.Y)) - ((b.Y - a.Y) * (c.X - b.X));
            Assert.True(cross > 0, $"Ring is not strictly convex at {i + 1}");
        }
    }

    [Property(MaxTest = 10)]
    public Property Lloyd_relaxation_keeps_points_in_bounds_and_spread(uint seed)
    {
        (_, IReadOnlyList<Vec2> boundary, IReadOnlyList<Vec2> interior) = Make(seed);
        IReadOnlyList<Vec2> relaxed = LloydRelaxation.Relax(boundary, interior, Width, Height, iterations: 2);
        bool inBounds = relaxed.All(p => p.X >= 0 && p.X < Width && p.Y >= 0 && p.Y < Height);
        double minSquared = double.MaxValue;
        for (int i = 0; i < relaxed.Count; i++)
        {
            for (int j = i + 1; j < relaxed.Count; j++)
            {
                minSquared = Math.Min(minSquared, relaxed[i].DistanceSquaredTo(relaxed[j]));
            }
        }
        double half = 0.5 * Spacing;
        return (relaxed.Count == interior.Count && inBounds && minSquared >= half * half)
            .Label($"count={relaxed.Count}/{interior.Count} inBounds={inBounds} min={Math.Sqrt(minSquared):F2}");
    }

    [Fact]
    public void Lloyd_relaxation_makes_cells_more_even()
    {
        (DualMesh before, IReadOnlyList<Vec2> boundary, IReadOnlyList<Vec2> interior) = Make(3);
        IReadOnlyList<Vec2> relaxed = LloydRelaxation.Relax(boundary, interior, Width, Height, iterations: 1);
        DualMesh after = DualMeshBuilder.Build(boundary, relaxed);
        Assert.True(AreaSpread(after, boundary.Count) < AreaSpread(before, boundary.Count));
    }

    // Coefficient of variation of interior cell areas.
    private static double AreaSpread(DualMesh mesh, int firstInterior)
    {
        var areas = new List<double>();
        var triangles = new List<int>();
        for (int r = firstInterior; r < mesh.SolidRegionCount; r++)
        {
            triangles.Clear();
            mesh.TrianglesAroundRegion(r, triangles);
            double a2 = 0;
            for (int i = 0; i < triangles.Count; i++)
            {
                Vec2 a = mesh.TrianglePosition(triangles[i]);
                Vec2 b = mesh.TrianglePosition(triangles[(i + 1) % triangles.Count]);
                a2 += (a.X * b.Y) - (b.X * a.Y);
            }
            areas.Add(Math.Abs(a2) / 2);
        }
        double mean = areas.Average();
        return Math.Sqrt(areas.Average(a => (a - mean) * (a - mean))) / mean;
    }
}
