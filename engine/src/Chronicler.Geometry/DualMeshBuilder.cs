using DelaunatorSharp;

namespace Chronicler.Geometry;

/// <summary>Builds a <see cref="DualMesh"/> from boundary and interior sites using Delaunator.</summary>
public static class DualMeshBuilder
{
    /// <summary>
    /// Triangulates <paramref name="boundary"/> followed by <paramref name="interior"/> sites (region ids follow that
    /// order) and closes the hull with a ghost region.
    /// </summary>
    /// <param name="boundary">Sites outside the map that enclose every interior site (see <see cref="BoundaryPoints"/>).</param>
    /// <param name="interior">The map's real sites.</param>
    public static DualMesh Build(IReadOnlyList<Vec2> boundary, IReadOnlyList<Vec2> interior)
    {
        ArgumentNullException.ThrowIfNull(boundary);
        ArgumentNullException.ThrowIfNull(interior);
        int solidRegions = boundary.Count + interior.Count;
        if (solidRegions < 3)
        {
            throw new ArgumentException("A mesh needs at least three sites.", nameof(interior));
        }

        var points = new IPoint[solidRegions];
        double[] regionX = new double[solidRegions + 1];
        double[] regionY = new double[solidRegions + 1];
        for (int i = 0; i < solidRegions; i++)
        {
            Vec2 p = i < boundary.Count ? boundary[i] : interior[i - boundary.Count];
            points[i] = new Point(p.X, p.Y);
            regionX[i] = p.X;
            regionY[i] = p.Y;
        }
        regionX[solidRegions] = double.NaN; // ghost
        regionY[solidRegions] = double.NaN;

        var delaunay = new Delaunator(points);
        (int[] sideBegin, int[] opposite) = AddGhostStructure(delaunay.Triangles, delaunay.Halfedges, ghostRegion: solidRegions);
        return new DualMesh(regionX, regionY, boundary.Count, sideBegin, opposite, delaunay.Triangles.Length);
    }

    /// <summary>
    /// Pairs every unpaired hull side with a ghost triangle (hull side reversed + the ghost region), and links consecutive
    /// ghost triangles to each other. Port of the idea in Red Blob's dual-mesh <c>addGhostStructure</c>.
    /// </summary>
    private static (int[] SideBegin, int[] Opposite) AddGhostStructure(int[] triangles, int[] halfedges, int ghostRegion)
    {
        int solidSides = triangles.Length;
        int unpairedCount = 0;
        int firstUnpaired = -1;
        // Maps a region on the hull to the unpaired side that begins there.
        int[] unpairedSideAtRegion = new int[ghostRegion];
        Array.Fill(unpairedSideAtRegion, -1);
        for (int s = 0; s < solidSides; s++)
        {
            if (halfedges[s] == -1)
            {
                unpairedCount++;
                unpairedSideAtRegion[triangles[s]] = s;
                firstUnpaired = s;
            }
        }

        int totalSides = solidSides + (3 * unpairedCount);
        int[] sideBegin = new int[totalSides];
        int[] opposite = new int[totalSides];
        Array.Copy(triangles, sideBegin, solidSides);
        Array.Copy(halfedges, opposite, solidSides);

        int sCurrent = firstUnpaired;
        for (int i = 0; i < unpairedCount; i++)
        {
            int ghost = solidSides + (3 * i);
            opposite[sCurrent] = ghost;
            opposite[ghost] = sCurrent;
            sideBegin[ghost] = sideBegin[DualMesh.NextSide(sCurrent)];
            sideBegin[ghost + 1] = sideBegin[sCurrent];
            sideBegin[ghost + 2] = ghostRegion;
            int k = solidSides + (((3 * i) + 4) % (3 * unpairedCount));
            opposite[ghost + 2] = k;
            opposite[k] = ghost + 2;
            sCurrent = unpairedSideAtRegion[sideBegin[DualMesh.NextSide(sCurrent)]];
        }
        return (sideBegin, opposite);
    }
}
