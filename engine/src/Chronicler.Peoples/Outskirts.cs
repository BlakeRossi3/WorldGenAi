using Chronicler.Geometry;

namespace Chronicler.Peoples;

// What a town has outside its walls: houses along the roads, gardens, farms, abbeys and jetties.
public sealed partial class Settlements
{
    private sealed partial class Plot
    {
        // Who can't live within the walls or needn't: houses in rows along the road before the gate, thinning out along it, an inn with its yard,
        // sometimes a church, and an open market where the road is wide.
        private void Suburb(Vec2[] road)
        {
            double far = Math.Max(220, _out.NextDouble(0.6, 2) * place.Radius), wide = _out.Chance(0.4) ? 16 : 0;
            foreach (int side in new[] { -1, 1 })
            {
                Row(road, side, far, 4.2, wide);
                Row(road, side, 0.5 * far, 30, wide);
            }
            Vec2 inn = Along(road, 34, out Vec2 way), church = Along(road, far * _out.NextDouble(0.3, 0.6), out Vec2 there);
            int across = _out.Chance(0.5) ? 1 : -1;
            Vec2 yard = At(way, 0, across * (wide + 17), inn);
            foreach ((double x, double y, bool turned) in new[] { (0.0, -10.0, false), (-10, 2, true), (10, 2, true) })
            {
                Build(At(way, x, across * y, yard), turned ? new Vec2(-way.Y, way.X) : way, turned ? 15 : 26, 6.5, 6, BuildingKind.House);
            }
            if (place.Kind != SettlementKind.Town || _out.Chance(0.4))
            {
                Parish(At(there, 0, -across * 38, church), there, 18);
            }
        }

        private void Row(Vec2[] road, int side, double far, double back, double square)
        {
            double gone = 0;
            for (int k = 1; k < road.Length; k++)
            {
                (Vec2 a, Vec2 b) = (road[k - 1], road[k]);
                double length = a.DistanceTo(b);
                Vec2 way = Towards(a, b);
                for (double x = 2; x < length - 5;)
                {
                    double wide = _rng.NextDouble(6.5, 11), deep = _rng.NextDouble(7, 9);
                    double off = (gone + x) / far, open = gone + x is > 60 and < 190 ? back + square : back;
                    if (gone + x > 14 && _rng.NextDouble() > off * off)
                    {
                        Build(At(way, x + (wide / 2), side * (open + (deep / 2)), a), way, wide, deep, _rng.NextDouble(2.8, 4.5), BuildingKind.House);
                        if (_rng.Chance(0.5))
                        {
                            Build(At(way, x + wide + 0.6, side * (open + 2 + deep + 8), a), new Vec2(-way.Y, way.X), 18, 0.3, 1.2, BuildingKind.Fence);
                        }
                    }
                    x += wide + (_rng.NextDouble(0.3, 14) * Math.Min(1, 0.15 + off));
                }
                gone += length;
            }
        }

        // The point so many metres along a road, and which way it runs there.
        private static Vec2 Along(Vec2[] road, double metres, out Vec2 way)
        {
            for (int k = 1; ; k++)
            {
                double length = road[k - 1].DistanceTo(road[k]);
                way = Towards(road[k - 1], road[k]);
                if (metres <= length || k == road.Length - 1)
                {
                    return At(way, Math.Min(metres, length), 0, road[k - 1]);
                }
                metres -= length;
            }
        }

        // What a town keeps outside: gardens and orchards under its walls, an abbey in its own walls, a house for the sick well away.
        private void Outside(bool great)
        {
            for (int k = (int)(place.Radius / 22); k > 0; k--)
            {
                Vec2 out_ = Round(_out.NextDouble()), at = At(out_, Reach(out_) + _out.NextDouble(35, 0.6 * place.Radius), 0), way = new(-out_.Y, out_.X);
                double wide = _out.NextDouble(26, 52), deep = _out.NextDouble(22, 40);
                bool trees = _out.Chance(0.45);
                if (!Free(at, way, wide, deep) || !Build(At(way, wide / 2 - 4, 0, at), way, 6, 5, 2.6, BuildingKind.House))
                {
                    continue;
                }
                Fenced(at, way, wide, deep);
                for (int n = 0; n < (trees ? 15 : 4); n++)
                {
                    Vec2 spot = trees ? At(way, ((n % 5) - 2.4) * wide / 5.6, ((n / 5) - 1) * deep / 3.6, at) : At(way, -4, (n - 1.5) * deep / 4.4, at);
                    Build(spot, way, trees ? 3 : wide - 14, trees ? 3 : deep / 5.5, trees ? 5 : 0.15, trees ? BuildingKind.Fruit : BuildingKind.Garden);
                }
            }
            // Farms that feed it, alone or a few together, further than its own gardens.
            for (int k = (int)(place.Radius / 25); k > 0; k--)
            {
                Vec2 out_ = Round(_out.NextDouble()), at = At(out_, Reach(out_) + _out.NextDouble(250, 2200), 0);
                for (int n = _out.NextInt(1, 5); n > 0; n--)
                {
                    Farm(At(Round(_out.NextDouble()), 65 * n, 0, at), Round(_out.NextDouble()));
                }
            }
            for (int k = great ? _out.NextInt(1, 4) : _out.NextInt(2); k > 0; k--)
            {
                Vec2 out_ = Round(_out.NextDouble());
                Abbey(At(out_, Reach(out_) + _out.NextDouble(170, 900), 0), Round(_out.NextDouble()));
            }
            Vec2 sick = Round(_out.NextDouble()), front = Round(_out.NextDouble());
            sick = At(sick, Reach(sick) + _out.NextDouble(450, 900), 0);
            Parish(sick, front, 9);
            Build(At(front, 0, 17, sick), front, 26, 6.5, 3.2, BuildingKind.House);
            Fenced(At(front, 0, 8, sick), front, 48, 42);
        }

        // Monks with land of their own: a great church, a court beside it, barns, a pond for fish and an orchard, and a wall around it all.
        private void Abbey(Vec2 at, Vec2 way)
        {
            if (!Free(at, way, 150, 120) || Enumerable.Range(0, 8).Any(k => !Buildable(At(Round(k / 8.0), 60, 0, at), 5, out _)))
            {
                return;
            }
            Vec2 across = new(-way.Y, way.X);
            Cathedral(At(way, 0, -20, at), way, 7, _out.NextDouble(42, 58));
            Build(At(way, 0, 21, at), way, 32, 7, 6.5, BuildingKind.House);
            Build(At(way, -13, 7, at), across, 21, 6.5, 6, BuildingKind.House);
            Build(At(way, 13, 7, at), across, 21, 6.5, 6, BuildingKind.House);
            Build(At(way, 0, 7, at), way, 13, 13, 0.15, BuildingKind.Garden);
            Build(At(way, 48, 24, at), across, 34, 11, 5, BuildingKind.House);
            Build(At(way, 48, -20, at), across, 18, 8, 3.5, BuildingKind.House);
            Build(At(way, -50, 34, at), way, 22, 13, 0.1, BuildingKind.Pond);
            for (int n = 0; n < 20; n++)
            {
                Build(At(way, -64 + (n % 4 * 7), -38 + (n / 4 * 8), at), way, 3, 3, 5, BuildingKind.Fruit);
            }
            foreach (int side in new[] { -1, 1 })
            {
                Build(At(way, 0, side * 58, at), way, 150, 0.6, 2.6, BuildingKind.Fence);
                Build(At(way, side * 75, side * 8, at), across, 100, 0.6, 2.6, BuildingKind.Fence);
            }
            Build(At(way, 75, -50, at), way, 6, 9, 7, BuildingKind.House); // the gate
        }

        // Where a town ends at the water, planks on piles go out to the ships.
        private void Jetties()
        {
            for (int k = 0; k < _far.Length; k++)
            {
                Vec2 way = new(_edge[k].X / _far[k], _edge[k].Y / _far[k]);
                bool Wet(double far)
                {
                    Vec2 at = Map(At(way, far, 0));
                    return !detail.SiteAt(at.X, at.Y, true).Dry;
                }
                double shore = Enumerable.Range(0, 12).Select(n => _far[k] + (6.0 * n)).FirstOrDefault(Wet), long_ = _wards.NextDouble(26, 48);
                if (shore > 0 && Wet(shore + long_) && Wet(shore + (long_ / 2)))
                {
                    Buildings.Add(new Building(Map(At(way, shore + (long_ / 2) - 6, 0)), way, long_, 3.4, 1.2, BuildingKind.Bridge, 0, Walls.Log, Roof.Flat));
                }
            }
        }
    }
}
