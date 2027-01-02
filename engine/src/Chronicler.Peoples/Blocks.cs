using Chronicler.Geometry;

namespace Chronicler.Peoples;

// The blocks of a town: houses along the streets around them, yards and gardens behind (ZOOM-005).
public sealed partial class Settlements
{
    private sealed partial class Plot
    {
        // The block around a site: all that lies nearer to it than to any other, less half the street between them.
        private void Block(int k)
        {
            (Vec2 middle, int use) = _sites[k];
            List<(Vec2 From, double Half)> edges = Edges(middle, use);
            if (edges.Count < 3)
            {
                return;
            }
            if (use == Market)
            {
                int rings = 1 + (int)(edges.Max(edge => Length(edge.From)) / 7);
                for (int ring = 0; ring < rings; ring++)
                {
                    double share = 0.95 * (1 - ((double)ring / rings));
                    Streets.Add(Paved([.. edges.Append(edges[0]).Select(edge => new Vec2(middle.X + (share * edge.From.X), middle.Y + (share * edge.From.Y)))], 7.9));
                }
            }
            if (use is Market or Castled or Close)
            {
                return;
            }
            double off = Length(middle), outer = Math.Min(1, off / place.Radius);
            if (_towers > 0 && use != Gardens && outer < 0.6 && _wards.Chance(0.4))
            {
                (Vec2 corner, Vec2 next) = (edges[0].From, edges[1].From);
                double side = Math.Max(1, corner.DistanceTo(next));
                Vec2 along = new((next.X - corner.X) / side, (next.Y - corner.Y) / side);
                double wide = _wards.NextDouble(6, 8.5);
                _towers -= Build(At(along, wide, (wide / 2) + 0.2, new Vec2(middle.X + corner.X, middle.Y + corner.Y)), along, wide, wide, _wards.NextDouble(19, 26) + (22 * _wards.NextDouble() * (1 - outer)), BuildingKind.Keep, look: Part) ? 1 : 0;
            }
            var lanes = new List<Road>();
            var fronts = new List<(Building House, Vec2 At, Vec2 Inward, double Room)>();
            for (int e = 0; e < edges.Count; e++)
            {
                ((Vec2 from, double half), Vec2 to) = (edges[e], edges[(e + 1) % edges.Count].From);
                double length = from.DistanceTo(to);
                if (length < 1)
                {
                    continue;
                }
                Vec2 way = Towards(from, to), inward = new(-way.Y, way.X), a = new(middle.X + from.X, middle.Y + from.Y);
                double room = -((from.X * inward.X) + (from.Y * inward.Y)); // from the street to the middle
                lanes.Add(Paved([At(way, -half, -half, a), At(way, length + half, -half, a)], 2 * half)); // twice, once from each side: no harm
                if (use == Churchyard)
                {
                    Build(At(way, length / 2, 0.5, a), way, length - 5, 0.5, 1.5, BuildingKind.Fence);
                    continue;
                }
                for (double x = 0.2; x < length - 4.5;)
                {
                    // Narrow and tall by the market, low and wide by the wall.
                    double wide = Math.Min((_rng.NextDouble(5, 8) + (3 * outer)) * (use == Rich ? 1.9 : 1), length - x), deep = Math.Min(_rng.NextDouble(8.5, 12) + (use == Rich ? 2.5 : 0), room - 2);
                    double high = use == Rich ? _rng.NextDouble(7.5, 10.5) : _rng.NextDouble(3.4, 5.6) + (3.4 * (use == Main ? 1 : _rng.NextDouble()) * (1 - outer)) + (_core * (1 - outer) * (1 - outer));
                    bool empty = _rng.NextDouble() < (use == Gardens ? 0.88 : (0.45 * outer * outer * outer) + 0.03);
                    Vec2 at = At(way, x + (wide / 2), deep / 2, a);
                    if (deep > 4.5 && !empty && Build(at, way, wide - 0.1, deep, high, BuildingKind.House))
                    {
                        fronts.Add((Buildings[^1], at, inward, room));
                        x += wide;
                    }
                    else
                    {
                        x += empty ? wide : 1;
                    }
                }
            }
            if (fronts.Count > 0 || use == Churchyard)
            {
                Streets.AddRange(lanes);
            }
            if (use == Churchyard)
            {
                double room = edges.Min(edge => Length(edge.From));
                if (off > 0.65 * place.Radius && _out.Chance(0.5))
                {
                    Cloister(middle, Round(_rng.NextDouble()), room); // friars came last, and got what land was left
                }
                else
                {
                    Parish(middle, Round(_out.NextDouble()), room);
                }
            }
            if (use == Gardens)
            {
                Garden(middle, edges);
            }
            foreach ((Building house, Vec2 at, Vec2 inward, double room) in fronts)
            {
                Yard(house, at, inward, room - house.Depth - 1, outer);
            }
        }

        // The corners of a block from its middle, each with half the street along the edge that starts there.
        private List<(Vec2 From, double Half)> Edges(Vec2 middle, int use)
        {
            var edges = new List<(Vec2 From, double Half)>();
            foreach ((int x, int y) in new[] { (-1, -1), (1, -1), (1, 1), (-1, 1) })
            {
                edges.Add((new Vec2(90 * x, 90 * y), 0));
            }
            for (int n = 0; n < _edge.Length; n++)
            {
                (Vec2 a, Vec2 b) = (_edge[n], _edge[(n + 1) % _edge.Length]);
                double length = a.DistanceTo(b);
                if (length > 1 && Away(middle, a, b) < 100)
                {
                    var out_ = new Vec2((b.Y - a.Y) / length, (a.X - b.X) / length);
                    Clip(edges, out_, ((a.X - middle.X) * out_.X) + ((a.Y - middle.Y) * out_.Y) - 7, 2); // a lane runs along the wall
                }
            }
            foreach ((Vec2 at, int other) in _sites)
            {
                double apart = at.DistanceTo(middle);
                if (apart is > 0 and < 180)
                {
                    double half = use == Market && other == Market ? 0 : use == Main && other == Main && apart < 55 ? 3.9 : 1.6 + (0.9 * ((int)apart % 2)); // 55: across a main street
                    Clip(edges, Towards(middle, at), (apart / 2) - half, half);
                }
            }
            return edges;
        }

        // Cuts off what lies further than `off` along `way`; the new edge has a street of twice `half` along it.
        private static void Clip(List<(Vec2 From, double Half)> edges, Vec2 way, double off, double half)
        {
            double Over((Vec2 From, double Half) edge) => (edge.From.X * way.X) + (edge.From.Y * way.Y) - off;
            (Vec2, double)[] old = [.. edges];
            edges.Clear();
            for (int k = 0; k < old.Length; k++)
            {
                ((Vec2 From, double Half) a, (Vec2 From, double Half) b) = (old[k], old[(k + 1) % old.Length]);
                (double here, double there) = (Over(a), Over(b));
                if (here <= 0)
                {
                    edges.Add(a);
                }
                if (here <= 0 != there <= 0)
                {
                    double t = here / (here - there);
                    edges.Add((new Vec2(a.From.X + (t * (b.From.X - a.From.X)), a.From.Y + (t * (b.From.Y - a.From.Y))), here <= 0 ? half : a.Half));
                }
            }
        }

        // Beds or rows of fruit trees behind the few houses of a block.
        private void Garden(Vec2 middle, List<(Vec2 From, double Half)> edges)
        {
            Vec2 rows = new(edges[1].From.X - edges[0].From.X, edges[1].From.Y - edges[0].From.Y);
            rows = new(rows.X / Math.Max(1, Length(rows)), rows.Y / Math.Max(1, Length(rows)));
            double far = 0.62 * edges.Min(edge => Length(edge.From));
            bool trees = _wards.Chance(0.55);
            for (int n = 0; n < (trees ? 16 : 6); n++)
            {
                Vec2 at = trees ? At(rows, far * (((n % 4) / 1.5) - 1), far * (((n / 4) / 1.5) - 1), middle) : At(rows, 0, far * ((n / 2.5) - 1), middle);
                Build(at, rows, trees ? 3 : 1.6 * far, trees ? 3 : 0.34 * far, trees ? 5 : 0.15, trees ? BuildingKind.Fruit : BuildingKind.Garden);
            }
        }

        // Behind a house its wing, then beds, and a fence to the next yard, `left` metres deep.
        private void Yard(Building house, Vec2 at, Vec2 inward, double left, double outer)
        {
            double wing = Math.Min(left, _rng.NextDouble(5, 9)), narrow = _rng.NextDouble(0.5, 0.66) * house.Width;
            if (left > 5 && _rng.NextDouble() < 0.75 - (0.35 * outer))
            {
                Build(At(inward, (house.Depth + wing) / 2, (_rng.Chance(0.5) ? 0.5 : -0.5) * (house.Width - narrow), at), inward, wing, narrow - 0.2, 0.72 * house.Height, BuildingKind.House, like: house);
            }
            if (left > 9 && _rng.Chance(0.6))
            {
                double beds = Math.Min(0.4 * left, 9);
                Build(At(inward, (house.Depth / 2) + (0.72 * left) - (beds / 2), 0, at), inward, beds, house.Width - 1.5, 0.15, BuildingKind.Garden);
            }
            if (left > 6 && _rng.Chance(0.6))
            {
                Build(At(inward, (house.Depth + (0.8 * left)) / 2, house.Width / 2, at), inward, (0.8 * left) - 1, 0.25, 1.6, BuildingKind.Fence);
            }
        }
    }
}
