using Chronicler.Geometry;
using Chronicler.Worldgen;

namespace Chronicler.Peoples;

/// <summary>What people have made of the ground of a tile; per interior pixel, row-major.</summary>
/// <param name="Use">How much of the land is used: 0 wild, up to <see cref="Tilled"/> the share under the plough, and from there to 1 the nearer the middle of a town (of a village or mine 0.9).</param>
/// <param name="Road">Pixels to the edge of the nearest road, at most <see cref="Beyond"/>.</param>
/// <param name="Rank">The <see cref="Settlement.Rank"/> of the place whose land or wood it is; on a road and its verges that of the road: of the younger of the villages it joins, <see cref="Main"/>, or <see cref="Nobody"/> between towns.</param>
/// <param name="Buildings">On the finest tiles, the buildings whose middle lies on it, that middle given as shares of the way across and down it.</param>
public sealed record LandUse(float[] Use, float[] Road, byte[] Rank, IReadOnlyList<Building> Buildings)
{
    /// <summary>The rank of land that belongs to no place.</summary>
    public const byte Nobody = 255;

    /// <summary>The rank of a main street, which leads to the middle of a town however small that is yet.</summary>
    public const byte Main = 1;

    /// <summary><see cref="Use"/> where all is fields and nothing is built.</summary>
    public const double Tilled = 0.7;

    /// <summary>Distances from a road are told up to this many pixels.</summary>
    public const double Beyond = 8;

    /// <summary>A tile with nobody on it.</summary>
    public static LandUse Wild { get; } = new(new float[TerrainDetail.TileSize * TerrainDetail.TileSize], [.. Enumerable.Repeat((float)Beyond, TerrainDetail.TileSize * TerrainDetail.TileSize)],
        [.. Enumerable.Repeat(Nobody, TerrainDetail.TileSize * TerrainDetail.TileSize)], []);
}

// What a tile shows of people.
public sealed partial class Settlements
{
    /// <summary>The first zoom at which tiles show people; before that they lie under the map of realms.</summary>
    public const int VillagesFrom = 5;

    private const int LanesFrom = 8, PlansFrom = 9, BuildingsFrom = 10, TownsFrom = 6; // zooms

    /// <summary>What people have made of the ground of <paramref name="tile"/> (<paramref name="z"/>, <paramref name="x"/>, <paramref name="y"/>).</summary>
    public LandUse Of(TerrainTile tile, int z, int x, int y)
    {
        ArgumentNullException.ThrowIfNull(tile);
        const int N = TerrainDetail.TileSize;
        double size = _world.Settings.Width / (1 << z), pixel = size / N, left = x * size, top = y * size;
        float[] use = new float[N * N], road = new float[N * N];
        Array.Fill(road, (float)LandUse.Beyond);
        byte[] rank = new byte[N * N], ways = new byte[N * N]; // whose road it is, 0 where there is none
        Array.Fill(rank, LandUse.Nobody);
        var buildings = new List<Building>();
        double margin = z < LanesFrom ? 1.6 * MostFields / Unit : 1.5 * LongestLane;
        List<Settlement> villages = [.. VillagesIn(left, top, size, margin), .. Mines.Where(mine => Near(mine.At, margin * Unit))];
        List<Settlement> towns = [.. Towns.Where(town => Near(town.At, 1.6 * town.Fields))];
        bool Near(Vec2 at, double metres) => at.X > left - (metres / Unit) && at.Y > top - (metres / Unit) && at.X < left + size + (metres / Unit) && at.Y < top + size + (metres / Unit);

        foreach (Settlement place in villages.Concat(towns))
        {
            // Whoever lives in a pixel larger than their village still farms their share of it.
            double fields = Math.Max(place.Fields / Unit, pixel), furthest = 1.2 * (place.Outline.Count > 0 ? place.Outline.Max() : 1.35 * place.Radius) / Unit; // no house stands so far off
            Each(place.At, 1.6 * fields, (n, at) =>
            {
                double away = at.DistanceTo(place.At);
                double within = away > furthest ? double.PositiveInfinity : away / (place.Reach(Towards(place.At, at)) / Unit); // 1 where its houses end
                double stray = 1 + (0.5 * _wander.Sample(at.X / 1.6, at.Y / 1.6)) + (0.25 * _wander.Sample(at.X / 0.5, (at.Y / 0.5) + 9)); // good soil runs on here and ends there
                double share = place.Kind == SettlementKind.Mine ? 0 : LandUse.Tilled * Ease(2.2 * (1 - (away * stray / fields))), size = place.Kind is SettlementKind.Village or SettlementKind.Mine ? 0.65 : 1, middle = size * Math.Clamp(1 - (within / 1.15), 0, 1), town = size * Ease((1.15 - within) / 0.25);
                float used = (float)(town > 0 ? Math.Max(share, (LandUse.Tilled * Ease(3 * town)) + ((1 - LandUse.Tilled) * middle)) : share);
                bool woods = place.Kind == SettlementKind.Village && rank[n] == LandUse.Nobody && away * stray < 1.4 * fields; // where its people cut their firewood
                (use[n], rank[n]) = used > use[n] || woods ? (used, place.Rank) : (use[n], rank[n]);
            });
        }
        Wild(tile, use, left, top, pixel);

        const double Around = (1.5 * LongestLane) + NearRoad;
        double verge = 1 + Math.Min(2.6 / (pixel * Unit), 3); // as far as it is drawn (ground.ts)
        List<(Road Line, byte Rank)> roads = [.. Roads.Select(road => (road, LandUse.Nobody))];
        if (z >= LanesFrom)
        {
            roads.AddRange(Lanes(villages, [.. Roads.SelectMany(road => road.Points).Where(at => Near(at, Around * Unit))]));
        }
        roads.ForEach(road => Draw(z < PlansFrom ? road.Line : villages.Aggregate(road.Line, Entering), road.Rank));
        if (z >= BuildingsFrom)
        {
            buildings.AddRange(roads.Select(road => road.Line).Where(road => road.Points.Any(at => Near(at, 500))).SelectMany(road => _bridges.GetOrAdd(road, _ => [.. Bridges(road)])));
        }
        if (z >= PlansFrom)
        {
            foreach (Settlement place in villages.Concat(towns).Where(place => Near(place.At, place.Fields)))
            {
                Plan plan = PlanOf(place);
                if (place.Rank == 0)
                {
                    // Where a town stays empty within its reach, behind a river or between two quarters, people plough and graze.
                    const double Block = 35 / Unit;
                    (int I, int J) BlockOf(Vec2 at) => ((int)Math.Floor((at.X - place.At.X) / Block), (int)Math.Floor((at.Y - place.At.Y) / Block));
                    HashSet<(int, int)> lived = [.. plan.Buildings.Where(b => b.Kind is BuildingKind.House or BuildingKind.Church or BuildingKind.Keep).Select(b => b.At).Concat(plan.Streets.Where(s => s.Points[0] == s.Points[^1]).SelectMany(square => square.Points))
                        .Select(BlockOf).Distinct().SelectMany(c => Enumerable.Range(0, 9).Select(k => (c.I + (k % 3) - 1, c.J + (k / 3) - 1)))];
                    Each(place.At, 1.6 * place.Fields / Unit, (n, at) =>
                    {
                        if (rank[n] == 0 && use[n] > LandUse.Tilled && at.DistanceTo(place.At) < 1.2 * place.Reach(Towards(place.At, at)) / Unit)
                        {
                            var corner = new Vec2(at.X - (Block / 2), at.Y - (Block / 2));
                            (int i, int j) = BlockOf(corner);
                            (double u, double v) = (((corner.X - place.At.X) / Block) - i, ((corner.Y - place.At.Y) / Block) - j);
                            double Lived(int di, int dj) => lived.Contains((i + di, j + dj)) ? 1 : 0;
                            double there = ((1 - v) * (((1 - u) * Lived(0, 0)) + (u * Lived(1, 0)))) + (v * (((1 - u) * Lived(0, 1)) + (u * Lived(1, 1))));
                            use[n] = (float)(LandUse.Tilled + ((use[n] - LandUse.Tilled) * Ease(there)));
                        }
                    });
                }
                foreach (Road street in plan.Streets)
                {
                    Draw(street, street.Width is Road.Street or Road.Gate ? LandUse.Main : (byte)0);
                }
                if (z >= BuildingsFrom)
                {
                    buildings.AddRange(plan.Buildings);
                }
                foreach (Building house in plan.Buildings.Where(b => b.Kind is BuildingKind.Cottage or BuildingKind.House or BuildingKind.Church && Near(b.At, 60)))
                {
                    // Yards and trodden ground around those that stand outside, where the map else shows fields. Farms are there long before a town grows out of its gates.
                    double off = house.At.DistanceTo(place.At), most = place.Rank > 0 ? 0.65 : 1;
                    double edge = place.Reach(Towards(place.At, house.At)) / Unit;
                    float yard = (float)(LandUse.Tilled + ((1 - LandUse.Tilled) * most * (house.Kind == BuildingKind.Cottage ? 0.6 : 0.15)));
                    if (off > edge)
                    {
                        double around = Math.Max(pixel * 0.75, ((house.Width / 2) + 7) / Unit);
                        Each(house.At, around, (n, at) => (use[n], rank[n]) = yard > use[n] && at.DistanceSquaredTo(house.At) < around * around ? (yard, place.Rank) : (use[n], rank[n]));
                    }
                }
            }
        }
        for (int n = 0; n < rank.Length; n++)
        {
            rank[n] = ways[n] == 0 || (rank[n] == 0 && use[n] > LandUse.Tilled && ways[n] != LandUse.Main) ? rank[n] : ways[n];
        }
        if (z is >= TownsFrom and < BuildingsFrom)
        {
            buildings.AddRange(towns.Where(town => Near(town.At, 1.6 * town.Radius)).Select(town =>
                MaterialsOf(town).Usual(new Vec2(Math.Clamp(town.At.X, left, left + size - (pixel / 2)), Math.Clamp(town.At.Y, top, top + size - (pixel / 2))), town.Radius)));
        }
        return new LandUse(use, road, rank, [.. buildings.Where(b => b.At.X >= left && b.At.Y >= top && b.At.X < left + size && b.At.Y < top + size)
            .Select(b => b with { At = new Vec2((b.At.X - left) / size, (b.At.Y - top) / size) })]);

        // A lane that meets a village: it comes in along the street whose end is nearest, not through the crofts.
        Road Entering(Road lane, Settlement village)
        {
            bool last = lane.Points[^1] == village.At;
            if (!last && lane.Points[0] != village.At)
            {
                return lane;
            }
            List<Vec2> way = FromGate([.. lane.Points], village with { Radius = 1.25 * village.Radius }, last);
            Vec2 edge = last ? way[^1] : way[0], street = PlanOf(village).Streets.SelectMany(line => new[] { line.Points[0], line.Points[^1] }).MinBy(edge.DistanceSquaredTo);
            way.Insert(last ? way.Count : 0, street);
            return new Road([.. way], lane.Width);
        }
        void Draw(Road line, byte whose)
        {
            double half = line.Width / 2 / Unit, reach = half + (LandUse.Beyond * pixel);
            for (int k = 1; k < line.Points.Length; k++)
            {
                (Vec2 a, Vec2 b) = (line.Points[k - 1], line.Points[k]);
                if (Math.Min(a.X, b.X) > left + size + reach || Math.Max(a.X, b.X) < left - reach || Math.Min(a.Y, b.Y) > top + size + reach || Math.Max(a.Y, b.Y) < top - reach)
                {
                    continue;
                }
                if (z >= BuildingsFrom && line.Points[0] != line.Points[^1]) // not those that only pave a square
                {
                    buildings.AddRange(Footbridges(a, b, line.Width).Where(bridge => !buildings.Exists(other => other.Kind == BuildingKind.Bridge && other.At.DistanceSquaredTo(bridge.At) < 64 / Unit / Unit)));
                }
                Box(new Vec2(Math.Min(a.X, b.X) - reach, Math.Min(a.Y, b.Y) - reach), new Vec2(Math.Max(a.X, b.X) + reach, Math.Max(a.Y, b.Y) + reach),
                    (n, at) =>
                    {
                        double off = Math.Max(0, Away(at, a, b) - half) / pixel;
                        road[n] = Math.Min(road[n], (float)off);
                        if (off < verge && whose > 0)
                        {
                            ways[n] = (ways[n], whose) switch
                            {
                                (0, _) => whose,
                                (LandUse.Main, _) or (_, LandUse.Main) => LandUse.Main,
                                (LandUse.Nobody, _) or (_, LandUse.Nobody) => LandUse.Nobody,
                                (byte one, _) => Math.Min(one, whose),
                            };
                        }
                    });
            }
        }
        // Where the way from a to b meets a brook too wide to step over: of planks, or of stone under a road.
        IEnumerable<Building> Footbridges(Vec2 a, Vec2 b, double width)
        {
            const int Stride = TerrainDetail.BrookStride;
            const double Ford = 1.8; // metres wide
            (Vec2 way, double length) = (new Vec2(b.X - a.X, b.Y - a.Y), a.DistanceTo(b));
            foreach (float[] run in tile.Brooks)
            {
                for (int k = Stride; k < run.Length; k += Stride)
                {
                    var from = new Vec2(left + (run[k - Stride] * size) - a.X, top + (run[k - Stride + 1] * size) - a.Y);
                    var to = new Vec2(left + (run[k] * size) - a.X - from.X, top + (run[k + 1] * size) - a.Y - from.Y);
                    double cross = (way.X * to.Y) - (way.Y * to.X), t = ((from.X * to.Y) - (from.Y * to.X)) / cross, u = ((from.X * way.Y) - (from.Y * way.X)) / cross;
                    if (t is >= 0 and < 1 && u is >= 0 and < 1 && run[k + 2] > Ford)
                    {
                        double span = run[k + 2] * length * Math.Sqrt((to.X * to.X) + (to.Y * to.Y)) / Math.Max(Math.Abs(cross), 1e-12);
                        yield return new Building(new Vec2(a.X + (t * way.X), a.Y + (t * way.Y)), new Vec2(way.X / length, way.Y / length),
                            Math.Max(Math.Min(span, 25) + 3, width + 1), width + 0.5, 0.8, BuildingKind.Bridge, 0, width > 3 ? Walls.Stone : Walls.Log, Roof.Flat);
                    }
                }
            }
        }
        void Each(Vec2 middle, double reach, Action<int, Vec2> pixels) => Box(new Vec2(middle.X - reach, middle.Y - reach), new Vec2(middle.X + reach, middle.Y + reach), pixels);
        void Box(Vec2 from, Vec2 to, Action<int, Vec2> pixels)
        {
            int Pixel(double t) => (int)Math.Clamp(Math.Floor(t / pixel), 0, N - 1);
            for (int j = Pixel(from.Y - top); j <= Pixel(to.Y - top); j++)
            {
                for (int i = Pixel(from.X - left); i <= Pixel(to.X - left); i++)
                {
                    pixels((j * N) + i, new Vec2(left + ((i + 0.5) * pixel), top + ((j + 0.5) * pixel)));
                }
            }
        }
    }

    private List<Settlement> VillagesIn(double left, double top, double size, double margin)
    {
        var villages = new List<Settlement>();
        int Cell(double at) => (int)Math.Floor(at / Parish);
        for (int row = Cell(top - margin); row <= Cell(top + size + margin); row++)
        {
            for (int column = Cell(left - margin); column <= Cell(left + size + margin); column++)
            {
                villages.AddRange(new[] { Village(column, row) }.OfType<Settlement>().Concat(Hamlets(column, row)));
            }
        }
        return villages;
    }

    // Leaves what no plough reaches: steep slopes; the shore, for salt and storms; what a lake or river floods, and its banks; and in
    // dry country all but the land by the river, which there is watered right up to its banks. How high water comes, and how much of
    // the shore is left for grazing and wood, a hundred metres or two, differs from place to place.
    private void Wild(TerrainTile tile, float[] use, double left, double top, double pixel)
    {
        double metres = pixel * Unit;
        var wet = new Dictionary<(int, int), bool>();
        var near = new Dictionary<(int, int), double>();
        const int N = TerrainDetail.TileSize, Side = N + (2 * TerrainTile.Border);
        const double Step = 80 / Unit;
        for (int n = 0; n < use.Length; n++)
        {
            if (tile.Cover[n] != Water.Land)
            {
                use[n] = 0;
                continue;
            }
            int p = TerrainTile.Inside(n);
            double above = (tile.Elevation[p] - Heightmap.SeaLevel) * TerrainDetail.MetresPerElevation;
            if (use[n] > LandUse.Tilled && above > 1.5)
            {
                continue; // built on
            }
            double east = (tile.Elevation[p + 1] - tile.Elevation[p - 1]) * TerrainDetail.MetresPerElevation / (2 * metres), south = (tile.Elevation[p + Side] - tile.Elevation[p - Side]) * TerrainDetail.MetresPerElevation / (2 * metres);
            double level = Ease((0.26 - Math.Sqrt((east * east) + (south * south))) / 0.12), rain = Ease((tile.Rain[n] - 350) / 150);
            (double x, double y) = (left + ((n % N) + 0.5) * pixel, top + ((n / N) + 0.5) * pixel);
            double reach = 1 + (0.6 * _wander.Sample(x / 0.9, (y / 0.9) + 20)) + (0.3 * _wander.Sample(x / 0.3, (y / 0.3) + 40)), high = tile.Hand[n] / reach;
            double safe = Ease(((above / reach) - 6) / 6) * Ease((high - 1 - (2 * rain)) / (2 + (3 * rain))) * Math.Max(1 - rain, Ease((tile.Bank[n] - 10) / 15));
            if (use[n] > 0 && Math.Min(above, tile.Hand[n]) < 40 && metres < 40)
            {
                safe *= 1 - Ease(((reach * Open(x / Step, y / Step)) - 0.02) / 0.08);
            }
            use[n] *= (float)(level * safe * Math.Max(rain, Ease((22 - tile.Hand[n]) / 10)));
        }

        // How much open water lies around, seen on a grid of a step: a half on a straight shore, none from three steps away.
        double Open(double x, double y)
        {
            (int i, int j) = ((int)Math.Floor(x), (int)Math.Floor(y));
            (double u, double v) = (x - i, y - j);
            return (((Around(i, j) * (1 - u)) + (Around(i + 1, j) * u)) * (1 - v)) + (((Around(i, j + 1) * (1 - u)) + (Around(i + 1, j + 1) * u)) * v);
        }
        double Around(int i, int j)
        {
            if (!near.TryGetValue((i, j), out double sum))
            {
                for (int k = 0; k < 25; k++)
                {
                    (int a, int b) = ((k % 5) - 2, (k / 5) - 2);
                    if (!wet.TryGetValue((i + a, j + b), out bool open))
                    {
                        wet[(i + a, j + b)] = open = AtSea(_detail.SiteAt((i + a) * Step, (j + b) * Step));
                    }
                    sum += open ? (3 - Math.Abs(a)) * (3 - Math.Abs(b)) / 81.0 : 0;
                }
                near[(i, j)] = sum;
            }
            return sum;
        }
    }
}
