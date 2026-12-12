namespace Chronicler.Geometry;

/// <summary>
/// A Delaunay triangulation and its dual Voronoi diagram, in the "dual mesh" layout of Red Blob Games
/// (https://www.redblobgames.com/x/1722-b-rep-triangle-meshes/).
/// </summary>
/// <remarks>
/// <para>Naming: <b>regions</b> (r) are the input sites = Voronoi cells; <b>triangles</b> (t) are Delaunay triangles =
/// Voronoi vertices; <b>sides</b> (s) are directed half-edges. Side <c>s</c> belongs to triangle <c>s / 3</c>, starts at
/// region <see cref="BeginRegion"/> and has a twin <see cref="Opposite"/> running the other way.</para>
/// <para>The hull is closed by a <b>ghost region</b> "at infinity" plus one ghost triangle per hull side, so every side
/// has an opposite and circulating around any region always closes. That removes every "is this on the hull?" special
/// case from the algorithms built on top. Regions <c>[0, BoundaryRegionCount)</c> are boundary points placed just
/// outside the map, so the hull (and every ghost) only ever touches boundary regions; real cells are fully enclosed.</para>
/// <para>All data is struct-of-arrays: cheap to iterate, serialize and copy to the GPU.</para>
/// </remarks>
public sealed class DualMesh
{
    private readonly double[] _regionX;
    private readonly double[] _regionY;
    private readonly int[] _sideBeginRegion;
    private readonly int[] _sideOpposite;
    private readonly int[] _regionIncomingSide;
    private readonly double[] _triangleX;
    private readonly double[] _triangleY;

    internal DualMesh(double[] regionX, double[] regionY, int boundaryRegionCount, int[] sideBeginRegion, int[] sideOpposite, int solidSideCount)
    {
        _regionX = regionX;
        _regionY = regionY;
        _sideBeginRegion = sideBeginRegion;
        _sideOpposite = sideOpposite;
        BoundaryRegionCount = boundaryRegionCount;
        SolidSideCount = solidSideCount;

        _regionIncomingSide = new int[RegionCount];
        Array.Fill(_regionIncomingSide, -1);
        for (int s = 0; s < SideCount; s++)
        {
            int end = EndRegion(s);
            if (_regionIncomingSide[end] == -1)
            {
                _regionIncomingSide[end] = s;
            }
        }

        _triangleX = new double[TriangleCount];
        _triangleY = new double[TriangleCount];
        ComputeTrianglePositions();
    }

    /// <summary>Number of regions, including the ghost region (the last one).</summary>
    public int RegionCount => _regionX.Length;

    /// <summary>Number of real regions (boundary + interior), excluding the ghost.</summary>
    public int SolidRegionCount => RegionCount - 1;

    /// <summary>Number of boundary regions; they occupy indices <c>[0, BoundaryRegionCount)</c>.</summary>
    public int BoundaryRegionCount { get; }

    /// <summary>Index of the ghost region.</summary>
    public int GhostRegion => RegionCount - 1;

    /// <summary>Number of sides, including ghost sides.</summary>
    public int SideCount => _sideBeginRegion.Length;

    /// <summary>Number of sides belonging to real (non-ghost) triangles; they come first.</summary>
    public int SolidSideCount { get; }

    /// <summary>Number of triangles, including ghost triangles.</summary>
    public int TriangleCount => SideCount / 3;

    /// <summary>Number of real Delaunay triangles; they occupy indices <c>[0, SolidTriangleCount)</c>.</summary>
    public int SolidTriangleCount => SolidSideCount / 3;

    /// <summary>Site position of a region. The ghost region has no position (NaN).</summary>
    public Vec2 RegionPosition(int r) => new(_regionX[r], _regionY[r]);

    /// <summary>Voronoi vertex of a triangle: its circumcenter (ghost triangles: midpoint of their hull side).</summary>
    public Vec2 TrianglePosition(int t) => new(_triangleX[t], _triangleY[t]);

    /// <summary>True for boundary regions (outside the map).</summary>
    public bool IsBoundaryRegion(int r) => r < BoundaryRegionCount;

    /// <summary>True for the ghost region.</summary>
    public bool IsGhostRegion(int r) => r == GhostRegion;

    /// <summary>True for ghost triangles and their sides.</summary>
    public bool IsGhostTriangle(int t) => (3 * t) >= SolidSideCount;

    /// <summary>The next side counter-clockwise within the same triangle.</summary>
    public static int NextSide(int s) => (s % 3 == 2) ? s - 2 : s + 1;

    /// <summary>The previous side within the same triangle.</summary>
    public static int PreviousSide(int s) => (s % 3 == 0) ? s + 2 : s - 1;

    /// <summary>The triangle containing side <paramref name="s"/>.</summary>
    public static int InnerTriangle(int s) => s / 3;

    /// <summary>The triangle on the other side of <paramref name="s"/>.</summary>
    public int OuterTriangle(int s) => _sideOpposite[s] / 3;

    /// <summary>The twin of a side (same edge, opposite direction).</summary>
    public int Opposite(int s) => _sideOpposite[s];

    /// <summary>The region a side starts at.</summary>
    public int BeginRegion(int s) => _sideBeginRegion[s];

    /// <summary>The region a side ends at.</summary>
    public int EndRegion(int s) => _sideBeginRegion[NextSide(s)];

    /// <summary>Appends the neighbors of region <paramref name="r"/> in circulation order. May include the ghost.</summary>
    public void RegionsAroundRegion(int r, List<int> output)
    {
        ArgumentNullException.ThrowIfNull(output);
        int start = _regionIncomingSide[r];
        int incoming = start;
        do
        {
            output.Add(BeginRegion(incoming));
            incoming = _sideOpposite[NextSide(incoming)];
        }
        while (incoming != start);
    }

    /// <summary>Appends the triangles around region <paramref name="r"/> in circulation order (its Voronoi polygon).</summary>
    public void TrianglesAroundRegion(int r, List<int> output)
    {
        ArgumentNullException.ThrowIfNull(output);
        int start = _regionIncomingSide[r];
        int incoming = start;
        do
        {
            output.Add(InnerTriangle(incoming));
            incoming = _sideOpposite[NextSide(incoming)];
        }
        while (incoming != start);
    }

    private void ComputeTrianglePositions()
    {
        for (int t = 0; t < TriangleCount; t++)
        {
            int s0 = 3 * t;
            if (IsGhostTriangle(t))
            {
                // Sides 0 and 1 of a ghost triangle span its solid hull edge; place the vertex at the edge midpoint.
                Vec2 a = RegionPosition(_sideBeginRegion[s0]);
                Vec2 b = RegionPosition(_sideBeginRegion[s0 + 1]);
                _triangleX[t] = (a.X + b.X) * 0.5;
                _triangleY[t] = (a.Y + b.Y) * 0.5;
                continue;
            }
            Vec2 c = Circumcenter(
                RegionPosition(_sideBeginRegion[s0]),
                RegionPosition(_sideBeginRegion[s0 + 1]),
                RegionPosition(_sideBeginRegion[s0 + 2]));
            _triangleX[t] = c.X;
            _triangleY[t] = c.Y;
        }
    }

    /// <summary>Circumcenter of a triangle; falls back to the centroid for (near-)degenerate triangles.</summary>
    public static Vec2 Circumcenter(Vec2 a, Vec2 b, Vec2 c)
    {
        double bx = b.X - a.X, by = b.Y - a.Y;
        double cx = c.X - a.X, cy = c.Y - a.Y;
        double d = 2.0 * ((bx * cy) - (by * cx));
        if (Math.Abs(d) < 1e-12)
        {
            return new Vec2((a.X + b.X + c.X) / 3.0, (a.Y + b.Y + c.Y) / 3.0);
        }
        double b2 = (bx * bx) + (by * by);
        double c2 = (cx * cx) + (cy * cy);
        return new Vec2(a.X + (((cy * b2) - (by * c2)) / d), a.Y + (((bx * c2) - (cx * b2)) / d));
    }
}
