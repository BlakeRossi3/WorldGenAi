using Chronicler.Geometry;

namespace Chronicler.Peoples;

// What a town is known by from afar: its walls, castle and churches.
public sealed partial class Settlements
{
    private sealed partial class Plot
    {
        private void Ring(List<Vec2> gates, double high, double share = 1)
        {
            // A corner every 13 m along the edge, however steeply that runs in or out.
            var ring = new List<Vec2>();
            Vec2 last = At(Round(0), Reach(Round(0), share), 0);
            double since = 13;
            foreach (Vec2 at in Enumerable.Range(1, 2400).Select(k => Round(k / 2400.0)).Select(way => At(way, Reach(way, share), 0)))
            {
                since += at.DistanceTo(last);
                last = at;
                if (since >= 13)
                {
                    ring.Add(at);
                    since = 0;
                }
            }
            int count = ring.Count;
            for (int k = 0; k < count; k++)
            {
                (Vec2 a, Vec2 b) = (ring[k], ring[(k + 1) % count]);
                double length = a.DistanceTo(b);
                var middle = new Vec2((a.X + b.X) / 2, (a.Y + b.Y) / 2);
                Vec2 way = Towards(a, b);
                byte turn = (byte)(k * 254 / count); // it is built stretch after stretch (buildings.ts)
                int at = gates.FindIndex(gate => gate.DistanceSquaredTo(middle) < 100);
                if (at >= 0)
                {
                    // What is left of the stretch runs up to the tower beside the gate.
                    foreach (Vec2 end in new[] { a, b }.Where(end => end.DistanceSquaredTo(gates[at]) > 36))
                    {
                        Vec2 tower = Beside(gates[at], -8), other = Beside(gates[at], 8);
                        tower = other.DistanceSquaredTo(end) < tower.DistanceSquaredTo(end) ? other : tower;
                        double left = end.DistanceTo(tower);
                        Build(new Vec2((end.X + tower.X) / 2, (end.Y + tower.Y) / 2), new Vec2((end.X - tower.X) / left, (end.Y - tower.Y) / left), left + 1, 2.4, high, BuildingKind.Wall, crowded: true, look: turn);
                    }
                }
                else
                {
                    Build(middle, way, length + 1, 2.4, high, BuildingKind.Wall, crowded: true, look: turn);
                    if (k % 4 == 0)
                    {
                        Build(a, way, 7, 7, high + 3.5, BuildingKind.Tower, crowded: true, look: turn);
                    }
                }
            }
            foreach (Vec2 gate in gates)
            {
                Build(Beside(gate, 8), Direction(gate), 9, 8, high + 6, BuildingKind.Tower, crowded: true, look: 0);
                Build(Beside(gate, -8), Direction(gate), 9, 8, high + 6, BuildingKind.Tower, crowded: true, look: 0);
                Build(gate, Direction(gate), 5, 9, high + 1, BuildingKind.Wall, crowded: true, look: 0);
            }

            static Vec2 Beside(Vec2 gate, double metres) => At(Direction(gate), Length(gate), metres);
        }

        // A keep within walls; that of a city has a gatehouse, a tower on every side, a great hall and a chapel, the greatest a second wall within.
        private void Castle(Vec2 at, Vec2 way, double half)
        {
            bool great = place.Kind != SettlementKind.Town;
            Vec2 keep = At(way, great ? 0.3 * half : 0, great ? 0.25 * half : 0, at);
            if (!Build(keep, way, 0.55 * half, 0.6 * half, Math.Min(0.7 * half, 31), BuildingKind.Keep, look: Part))
            {
                return;
            }
            Vec2 aside = new(-way.Y, way.X);
            Walled(at, way, half, 9, 8, great);
            if (great)
            {
                foreach (int side in new[] { -1, 1 })
                {
                    Build(At(way, -half - 2, 6.5 * side, at), way, 12, 7, 16, BuildingKind.Tower, crowded: true, look: Part); // towards the town
                    foreach (int end in new[] { -1, 1 })
                    {
                        Build(At(way, (0.3 * half) + (0.27 * half * end), (0.25 * half) + (0.3 * half * side), at), way, 5, 5, Math.Min(0.7 * half, 31) + 4, BuildingKind.Tower, crowded: true, look: Part);
                    }
                }
                Build(At(way, 0.1 * half, -0.62 * half, at), way, 1.1 * half, 0.26 * half, 9, BuildingKind.Church, crowded: true, look: Part); // the great hall
                Build(At(way, -0.55 * half, 0.6 * half, at), way, 0.5 * half, 8, 8, BuildingKind.Church, crowded: true, look: Part);
                Build(At(way, -0.27 * half, 0.6 * half, at), way, 5, 5, 13, BuildingKind.Steeple, crowded: true, look: Part);
                Build(At(way, -0.75 * half, -0.6 * half, at), aside, 0.6 * half, 8, 5, BuildingKind.House, crowded: true); // the stables
                if (half > 45)
                {
                    Walled(keep, way, 0.5 * half, 12, 7, false);
                }
            }
            else
            {
                Build(At(way, -0.55 * half, 0, at), aside, 0.9 * half, 7, 5, BuildingKind.House); // the hall
            }
            Streets.Add(Paved([At(way, -0.5 * half, 0, at), At(way, 0.5 * half, 0, at)], half));
            _avenues.Add((At(way, -1, 0, at), At(way, 1, 0, at), 1.35 * half));
        }

        // Four walls with a tower at each corner, and one in the middle of each if they are long.
        private void Walled(Vec2 at, Vec2 way, double half, double high, double tower, bool long_)
        {
            for (int k = 0; k < 4; k++)
            {
                Vec2 out_ = k switch { 0 => way, 1 => new(-way.Y, way.X), 2 => new(-way.X, -way.Y), _ => new(way.Y, -way.X) };
                Build(At(out_, half, half, at), way, tower, tower, high + 4, BuildingKind.Tower, crowded: true, look: Part);
                foreach (int side in long_ ? new[] { -1, 1 } : [0])
                {
                    Build(At(out_, half, side * half / 2, at), new Vec2(-out_.Y, out_.X), (long_ ? half : 2 * half) - 3, 2.6, high, BuildingKind.Wall, crowded: true, look: Part);
                }
                if (long_ && k != 2)
                {
                    Build(At(out_, half, 0, at), way, tower, tower, high + 3, BuildingKind.Tower, crowded: true, look: Part);
                }
            }
        }

        // A great church looking along `way`: a nave between lower aisles, crossed by another, and a round end. Which towers it has is what a town is known by from afar.
        private void Cathedral(Vec2 at, Vec2 way, double wide, double long_)
        {
            if (!Build(at, way, long_, 2 * wide, 0.7 * wide, BuildingKind.Church))
            {
                return;
            }
            Building whole = Buildings[^1] with { Look = Part };
            void Add(double along, double aside, Vec2 front, double width, double depth, double high, BuildingKind kind, Roof? roof = null) =>
                Build(At(way, along, aside, at), front, width * wide, depth * wide, high * wide, kind, crowded: true, like: whole with { Roof = roof ?? whole.Roof });
            void Both(double along, double aside, double thick, double high)
            {
                Add(along, aside, way, thick, thick, high, BuildingKind.Steeple);
                Add(along, -aside, way, thick, thick, high, BuildingKind.Steeple);
            }
            Vec2 across = new(-way.Y, way.X);
            double front = long_ / 2, crossing = -0.18 * long_;
            Add(0, 0, way, long_ / wide, 1, 1.6, BuildingKind.Church);
            Add(crossing, 0, across, 3, 0.95, 1.6, BuildingKind.Church);
            Add(-front, 0, new Vec2(0.7071 * (way.X + across.X), 0.7071 * (way.Y + across.Y)), 0.9, 0.9, 1.3, BuildingKind.Church);
            switch (_wards.NextInt(4))
            {
                case 0: // two towers at the front
                    Add(crossing, 0, way, 0.8, 0.8, 2.5, BuildingKind.Steeple);
                    Both(front, 0.65 * wide, 0.72, 2.8);
                    break;
                case 1: // one, as high as they dared
                    Add(front, 0, way, 1.15, 1.15, 4.3, BuildingKind.Steeple);
                    break;
                case 2: // a dome, and the bells in a tower of their own
                    Add(crossing, 0, way, 1.5, 1.5, 2.1, BuildingKind.Steeple, Roof.Flat);
                    Add(0.3 * long_, 1.9 * wide, way, 0.7, 0.7, 4, BuildingKind.Steeple);
                    break;
                default: // four, about a great one
                    Add(crossing, 0, way, 1, 1, 3.3, BuildingKind.Steeple);
                    Both(front, 0.8 * wide, 0.55, 2.1);
                    Both(-0.42 * long_, 0.8 * wide, 0.55, 2.1);
                    break;
            }
        }

        // The church of a quarter: some small, some as rich as its people; its tower at the front, over the crossing or to one side.
        private void Parish(Vec2 at, Vec2 way, double room)
        {
            double wide = _out.NextDouble(6.5, 11), long_ = Math.Min(1.7 * room, _out.NextDouble(2.4, 3.6) * wide), thick = 0.7 * wide, high = 8 + (_out.NextDouble(1.6, 3.6) * wide);
            if (!Build(at, way, long_, wide, _out.NextDouble(0.7, 1) * wide, BuildingKind.Church))
            {
                return;
            }
            Building nave = Buildings[^1];
            int form = _out.NextInt(4);
            if (form > 1)
            {
                Build(At(way, -0.15 * long_, 0, at), new Vec2(-way.Y, way.X), 2.1 * wide, 0.85 * wide, nave.Height, BuildingKind.Church, crowded: true, like: nave);
            }
            Vec2 tower = form switch { 0 => At(way, (long_ + thick) / 2, 0, at), 1 => At(way, 0.3 * long_, (wide + thick) / 2, at), 2 => At(way, -0.15 * long_, 0, at), _ => At(way, long_ / 2, 0, at) };
            Build(tower, way, thick, thick, high, BuildingKind.Steeple, crowded: true, like: nave);
        }

        // A house of monks or nuns: a church with a court beside it, low wings around that, and a garden.
        private void Cloister(Vec2 at, Vec2 way, double room)
        {
            Church(room > 22 ? At(way, 0, -9, at) : at, way, 8, 19);
            if (room > 22)
            {
                Vec2 across = new(-way.Y, way.X);
                Build(At(way, 0, 14, at), way, 24, 5.5, 4, BuildingKind.House);
                Build(At(way, -9.2, 3.2, at), across, 15, 5.5, 4, BuildingKind.House);
                Build(At(way, 9.2, 3.2, at), across, 15, 5.5, 4, BuildingKind.House);
                Build(At(way, 0, 3.2, at), way, 9, 9, 0.15, BuildingKind.Garden);
            }
        }

        private void Church(Vec2 at, Vec2 way, double wide, double long_)
        {
            if (Build(at, way, long_, wide, 0.75 * wide, BuildingKind.Church))
            {
                Build(At(way, (long_ + (0.7 * wide)) / 2, 0, at), way, 0.7 * wide, 0.7 * wide, 1.7 * wide, BuildingKind.Steeple, crowded: true);
            }
        }
    }
}
