using Chronicler.Geometry;
using Chronicler.Worldgen;

namespace Chronicler.Peoples;

// How a town is laid out: its walls and gates, its squares, its streets and what each block between them is for (ZOOM-005).
public sealed partial class Settlements
{
    private sealed partial class Plot
    {
        private const int Main = 1, Market = 2, Castled = 3, Churchyard = 4, Gardens = 5, Rich = 6, Close = 7; // what blocks are for; 0: houses
        private const double Old = 0.5; // the share of its radius that the first town had
        private const double Pitch = 58; // how far apart the cross streets of a laid-out town are, metres
        private readonly Settlement _first = place with { Outline = [], Radius = Old * place.Radius };
        private readonly List<(Vec2 At, int Use)> _sites = []; // the middles of the blocks
        private readonly double _keep = place.Kind == SettlementKind.Town ? 22 : Math.Clamp((0.065 + (0.05 * ((place.Key >> 44) % 16) / 15)) * place.Radius, 30, 66); // half the width of its castle, metres
        private readonly double _core = place.Radius > 300 ? 5.0 * ((place.Key >> 48) % 16) / 15 : 0; // how much higher than elsewhere houses are built where ground is dear, metres
        private const byte Part = 255; // the look of what belongs to a greater building
        private readonly double[] _far = new double[48]; // how far the town reaches, by direction, and the points there
        private readonly Vec2[] _edge = new Vec2[48];
        private int _towers; // of its families, still to be built

        // First the middles of its blocks, each with what it is for, and its streets; then all that is built on them and outside.
        public void Town(Vec2[][] roads)
        {
            double radius = place.Radius;
            bool great = place.Kind != SettlementKind.Town, walled = great || _rng.Chance(0.7);
            Survey();
            // Roads come in by the gates and run to the market, a little crooked.
            Vec2[][] outside = [.. roads.Select(road => road.Take(12).Select(at => new Vec2((at.X - place.At.X) * Unit, (at.Y - place.At.Y) * Unit)).ToArray())];
            List<Vec2> gates = [.. outside.Select(road => Direction(road[0])).Select(way => new Vec2(way.X * Reach(way), way.Y * Reach(way)))];
            // The market is long, along the greatest road; the church stands at its end.
            Vec2 along = place.Laid is { } main ? main : gates.Count > 0 ? Direction(gates[0]) : Round(_rng.NextDouble());
            (int count, double step, double nave, double long_) = great ? (radius > 500 ? 5 : radius > 300 ? 4 : 3, 56, Math.Clamp(0.022 * radius, 8, 13), Math.Clamp(0.17 * radius, 48, 104)) : (2, 42, 9, 24);
            step = place.Laid is null ? step : Pitch;
            // Or it lies broad where the roads meet.
            bool broad = count > 2 && _out.Chance(0.4);
            int length = broad ? 2 : count;
            double end = (length - 1) * step / 2;
            for (int k = 0; k < count; k++)
            {
                _sites.Add((At(along, ((k % length) - ((length - 1) / 2.0)) * step, k / length * 48 * (1 - (k / length % 2 * 2))), Market));
            }
            Vec2 castle = Stronghold(along, gates, great);
            // The cathedral at its end, or in a close of its own; other squares, and houses of monks in their gardens.
            Vec2 see = At(along, end, 0), seeWay = new(-along.X, -along.Y);
            if (great && _out.Chance(0.6))
            {
                Vec2 out_ = Round(_out.NextDouble());
                Vec2 spot = Snapped(At(out_, _out.NextDouble(0.35, 0.6) * Reach(out_), 0), along, count), way = place.Laid is null ? Round(_out.NextDouble()) : along;
                (see, seeWay) = Cleared(spot, way, long_ > 80 ? 3 : 2, Close) ? (spot, way) : (see, seeWay);
            }
            (Vec2 At, Vec2 Way)? second = place.Laid is null && place.Growth == Growth.Twin ? SecondTown() : null;
            Squares(along, gates, count, great);
            var through = new List<Vec2>(); // where streets pass the old wall
            if (place.Laid is not null)
            {
                Grid(along, gates, count);
            }
            else
            {
                gates.ForEach(gate => through.Add(Radial(gate, Road.Street)));
            }
            if (great && place.Laid is null && place.Growth is Growth.Round or Growth.OneSided)
            {
                // Where the first wall stood, a street runs around the old town.
                Faced([.. Enumerable.Range(0, 25).Select(k => Round(k / 24.0)).Select(way => At(way, Reach(way, Old), 0))], 5.5);
            }
            // Lesser streets lead where no road does.
            var ends = gates.ToList();
            for (int k = place.Laid is not null ? 0 : place.Kind switch { SettlementKind.Capital => 6, SettlementKind.City => 4, _ => 2 }; k > 0; k--)
            {
                double Near(Vec2 way) => ends.Count == 0 ? 0 : ends.Max(end => ((end.X * way.X) + (end.Y * way.Y)) / Length(end));
                Vec2 free = Enumerable.Range(0, 24).Select(n => Round((n + _rng.NextDouble()) / 24)).MinBy(Near);
                ends.Add(At(free, Reach(free) - 12, 0));
                if (castle == default || ends[^1].DistanceSquaredTo(castle) > 4 * _keep * _keep)
                {
                    through.Add(Radial(ends[^1], 5));
                }
            }
            for (int k = 0; k < outside.Length; k++)
            {
                Vec2[] road = [gates[k], .. outside[k]];
                Avenue(road, Road.Gate);
                Suburb(road);
            }
            Filled(great);
            Wards(great);

            if (castle != default)
            {
                Castle(castle, Direction(castle), _keep);
            }
            if (great)
            {
                Cathedral(see, seeWay, nave, long_);
                if (second is { } minster)
                {
                    Cathedral(minster.At, minster.Way, 0.75 * nave, Math.Min(0.75 * long_, 62));
                }
            }
            else
            {
                Church(At(along, end - (0.25 * long_), 0), along, nave, long_);
            }
            for (int k = 0; k < _sites.Count; k++)
            {
                Block(k);
            }
            Markets(along, At(along, -end - 4, 0), length, great);
            if (walled)
            {
                Ring(gates, great ? 9 : 7);
                if (great && place.Laid is null && place.Growth is not Growth.Star && _wards.Chance(0.6))
                {
                    Ring(through, 7, Old);
                }
            }
            Jetties();
            Outside(great);
            Mills(500, 900, great ? 5 : 2);
            if (materials.Great == Walls.Stone)
            {
                Quarry();
            }
            Trades();
            bool first = great;
            foreach ((Vec2 at, _) in _sites.Where(site => site.Use == Market))
            {
                Commons(at, along, 22, first);
                first = false;
            }
        }

        // Where its castle will stand, on the highest ground by the wall that no gate is near; nowhere if it is ruled by its merchants.
        private Vec2 Stronghold(Vec2 along, List<Vec2> gates, bool great)
        {
            if (!_wards.Chance(great ? 0.8 : 0.5))
            {
                return default;
            }
            Vec2 hill = Enumerable.Range(0, 16).Select(k => Round(k / 16.0)).Where(way => gates.TrueForAll(gate => (gate.X * way.X) + (gate.Y * way.Y) < 0.85 * Length(gate)))
                .DefaultIfEmpty(along).MaxBy(way => Height(way, 0.8 * Reach(way)));
            double far = (0.98 * Reach(hill)) - (1.4 * _keep);
            var castle = new Vec2(hill.X * far, hill.Y * far);
            _sites.Add((castle, Castled));
            return castle;
        }

        // The other of two towns that grew into one, with a market of its own; and where its church stands, if there is room.
        private (Vec2 At, Vec2 Way)? SecondTown()
        {
            Vec2 out_ = Enumerable.Range(0, 48).Select(k => Round(k / 48.0)).MaxBy(way => Reach(way)), twin = At(out_, 0.64 * Reach(out_), 0), cross = new(-out_.Y, out_.X);
            Cleared(twin, cross, 2, Market);
            Vec2 minster = At(out_, 0.64 * Reach(out_) + 62, 0);
            bool room = Cleared(minster, cross, 1, Close);
            Faced([.. Enumerable.Range(0, 25).Select(k => At(Round(k / 24.0), 0.3 * place.Radius, 0, twin)).Where(at => Inside(at, 20))], 5.5);
            return room ? (minster, cross) : null;
        }

        // Beasts are sold inside a gate, fish by the water, corn and cloth where there is room.
        private void Squares(Vec2 along, List<Vec2> gates, int count, bool great)
        {
            for (int k = great ? 2 + (int)(place.Radius / 170) : _out.NextInt(2); k > 0; k--)
            {
                Vec2 out_ = Direction(k % 2 == 0 && gates.Count > 0 ? gates[_out.NextInt(gates.Count)] : Round(_out.NextDouble()));
                double far = k % 2 == 0 ? Reach(out_) - 90 : _out.NextDouble(0.45, 0.8) * Reach(out_);
                Cleared(Snapped(At(out_, far, 0), along, count), place.Laid ?? (_out.Chance(0.5) ? out_ : new(-out_.Y, out_.X)), _out.NextInt(1, 4), Market);
            }
        }

        // A street from the nearest market out to `end`; returns where it passes the old wall.
        private Vec2 Radial(Vec2 end, double width)
        {
            double off = Length(end), bend = _rng.NextDouble(-0.12, 0.12) * off;
            Vec2 out_ = Direction(end), stalls = _sites.Where(site => site.Use == Market).MinBy(site => site.At.DistanceSquaredTo(end)).At;
            Vec2[] street = [At(out_, 0.6 * 56, 0, stalls), At(out_, 0.4 * off, bend), At(out_, 0.75 * off, 0.7 * bend), end];
            Faced(street, width);
            return Leaves(street);
        }

        // What is still empty fills up with blocks.
        private void Filled(bool great)
        {
            // Past the old wall a lord may have laid out a new town, all in straight streets, on one side of the old.
            Vec2 newer = Round(_wards.NextDouble());
            bool grew = great && place.Laid is null && _wards.Chance(0.6);
            bool New(Vec2 at) => grew && (at.X * newer.X) + (at.Y * newer.Y) > 0.25 * Length(at) && !Inside(at, -14, Old);
            for (int i = 0; grew && i * Pitch < 2 * place.Radius; i++)
            {
                for (int j = (int)(-2 * place.Radius / 46); j < 2 * place.Radius / 46; j++)
                {
                    Vec2 at = At(newer, i * Pitch, j * 46);
                    if (New(at) && Inside(at, 12) && Room(at, 38))
                    {
                        _sites.Add((at, 0));
                    }
                }
            }
            // The rest grew outwards from the market, in blocks that grow larger.
            double grain = _wards.NextDouble(0.85, 1.5);
            for (double ring = 30; place.Laid is null && ring < _far.Max(); ring += 30)
            {
                double turn = _rng.NextDouble(), size = (_rng.NextDouble(42, 58) + (14 * ring / place.Radius)) * grain;
                for (int k = 0, around = (int)(6.28 * ring / 22); k < around; k++)
                {
                    Vec2 way = Round(turn + ((k + _rng.NextDouble(-0.3, 0.3)) / around)), at = At(way, ring + _rng.NextDouble(-8, 8), 0);
                    if (!New(at) && Inside(at, 16) && Room(at, size))
                    {
                        _sites.Add((at, _rng.Chance(0.06) ? Churchyard : 0));
                    }
                }
            }
        }

        // Stalls in rows, and the hall where the market is held.
        private void Markets(Vec2 along, Vec2 hall, int length, bool great)
        {
            if (great && _wards.Chance(0.6))
            {
                // The hall of the guilds, and the bell that tells the hours over it.
                Build(hall, along, 12 + (4 * length), 12, 9, BuildingKind.Church);
                Build(At(along, -10 - (2 * length), 0, hall), along, 7.5, 7.5, _wards.NextDouble(30, 48), BuildingKind.Keep, crowded: true, look: Part);
            }
            else
            {
                Build(hall, along, 9 + (3 * length), 9, 5.5, BuildingKind.House);
            }
            foreach ((Vec2 at, _) in _sites.Where(site => site.Use == Market).Skip(length)) // beside the first row, and elsewhere
            {
                Vec2 way = Round(_out.NextDouble());
                if (_out.Chance(0.4))
                {
                    Church(At(way, 6, 0, at), way, _out.NextDouble(6.5, 8), _out.NextDouble(14, 20));
                }
                for (int k = 0; k < 9; k++)
                {
                    Build(At(way, ((k / 3) - 1) * 6.5, ((k % 3) - 1) * 8, at), way, 3.4, 2.6, 2.1, BuildingKind.Stall);
                }
            }
            for (int k = 0; k < 16 * length; k++)
            {
                if (_rng.Chance(0.7))
                {
                    Build(At(along, 14 + (k / 4 * 5.5), ((k % 4) - 1.5) * 7.5, hall), along, 3.4, 2.6, 2.1, BuildingKind.Stall);
                }
            }
        }

        // How far the town reaches looking this way: to its outline, or as far as there is good ground.
        private double Reach(Vec2 way, double share = 1)
        {
            double at = Settlement.Turns(way) * (_edge.Length / 4);
            (int k, double t) = ((int)at, at - (int)at);
            double all = ((1 - t) * _far[k % _far.Length]) + (t * _far[(k + 1) % _far.Length]);
            return share < 1 ? Math.Min(0.85 * all, _first.Reach(way)) : all;
        }

        // Walks out from the market in every direction until the ground gets too wet, low or steep to build on.
        private void Survey()
        {
            Vec2 Way(int k)
            {
                double s = k % 12 / 12.0, x = (1 - (s * s)) / (1 + (s * s)), y = 2 * s / (1 + (s * s));
                return (k / 12) switch { 0 => new(x, y), 1 => new(-y, x), 2 => new(-x, -y), _ => new(y, -x) };
            }
            for (int k = 0; k < _far.Length; k++)
            {
                (Vec2 way, double good) = (Way(k), 60);
                double most = place.Reach(way);
                for (double far = 60; far <= most && far - good < 110; far += 12) // but over a river
                {
                    Vec2 at = Map(At(way, far, 0));
                    good = detail.SiteAt(at.X, at.Y, true) is { Dry: true, Metres: >= 1.5, Slope: <= Steepest } ? far : good; // a brook may run through it
                }
                _far[k] = most - good < 24 ? most : good;
            }
            for (int k = 0; k < 4 * _far.Length; k++) // no spikes
            {
                int n = k % _far.Length;
                double Share(int at) => _far[at % _far.Length] / place.Reach(Way(at % _far.Length));
                _far[n] = Math.Min(_far[n], (((Share(n + 1) + Share(n + _far.Length - 1)) / 2) + 0.03) * place.Reach(Way(n)));
            }
            for (int k = 0; k < _edge.Length; k++)
            {
                _edge[k] = At(Way(k), _far[k], 0);
            }
        }

        // Whether this lies so far within the town, or within the part of it that reaches `share` as far.
        private bool Inside(Vec2 at, double margin, double share = 1)
            => Length(at) < Reach(Direction(at), share) - margin;

        private double Height(Vec2 way, double far)
        {
            Vec2 at = Map(new Vec2(way.X * far, way.Y * far));
            Site site = detail.SiteAt(at.X, at.Y, true);
            return site.Dry ? site.Metres : double.MinValue;
        }

        // Keeps `many` blocks in a row clear for `use`, if none of them is taken.
        private bool Cleared(Vec2 at, Vec2 way, int many, int use)
        {
            Vec2[] all = [.. Enumerable.Range(0, many).Select(k => At(way, (k - ((many - 1) / 2.0)) * (place.Laid is null ? 46 : Pitch), 0, at))];
            if (!all.All(one => Inside(one, 34) && Room(one, 90) && Buildable(one, 4, out _)))
            {
                return false;
            }
            _sites.AddRange(all.Select(one => (one, use)));
            return true;
        }

        private bool Room(Vec2 at, double apart) => _sites.TrueForAll(site => site.At.DistanceSquaredTo(at) > (site.Use == Castled ? ((1.4 * _keep) + 42) * ((1.4 * _keep) + 42) : apart * apart));

        // A street with houses facing each other: each block along it has its mirror image on the other side.
        private void Faced(Vec2[] way, double width)
        {
            Avenue(way, width);
            double x = 12;
            for (int k = 1; k < way.Length; k++)
            {
                double length = way[k - 1].DistanceTo(way[k]);
                Vec2 on = Towards(way[k - 1], way[k]);
                for (; x < length; x += _rng.NextDouble(56, 74))
                {
                    (Vec2 left, Vec2 right) = (At(on, x, 27, way[k - 1]), At(on, x, -27, way[k - 1]));
                    if (Room(left, 42) && Room(right, 42) && Inside(left, 16) && Inside(right, 16))
                    {
                        _sites.AddRange([(left, Main), (right, Main)]);
                    }
                }
                x -= length;
            }
        }

        // Straight streets, crossing squarely: the main one passes the market, another crosses it there, and each gate has one that leads to them.
        private void Grid(Vec2 main, List<Vec2> gates, int markets)
        {
            const double Deep = 48; // of a block, across the main street
            double x = markets % 2 == 0 ? 0 : Pitch / 2, y = Deep / 2; // where the two cross
            double Along(Vec2 at) => (at.X * main.X) + (at.Y * main.Y);
            double Aside(Vec2 at) => (at.Y * main.X) - (at.X * main.Y);
            double long_ = Reach(main), back = Reach(new Vec2(-main.X, -main.Y)), left = Reach(new Vec2(-main.Y, main.X)), right = Reach(new Vec2(main.Y, -main.X));
            Avenue([At(main, 12 - back, y), At(main, long_ - 12, y)], Road.Street);
            Avenue([At(main, x, 12 - right), At(main, x, left - 12)], Road.Street);
            foreach (Vec2 gate in gates)
            {
                (double u, double v) = (Along(gate), Aside(gate));
                if (Math.Abs(u) * (left + right) > Math.Abs(v) * (long_ + back)) // by its short side
                {
                    double line = y + (Deep * Math.Round((v - y) / Deep));
                    Avenue([gate, At(main, 0.93 * u, line), At(main, x, line)], Road.Street);
                }
                else
                {
                    double line = x + (Pitch * Math.Round((u - x) / Pitch));
                    Avenue([gate, At(main, line, 0.93 * v), At(main, line, y)], Road.Street);
                }
            }
            for (int i = (int)(-2 * place.Radius / Pitch); i < 2 * place.Radius / Pitch; i++)
            {
                for (int j = (int)(-2 * place.Radius / Deep); j < 2 * place.Radius / Deep; j++)
                {
                    Vec2 at = At(main, x + ((i + 0.5) * Pitch), y + ((j + 0.5) * Deep));
                    if (Inside(at, 10) && Room(at, 40))
                    {
                        _sites.Add((at, j is 0 or -1 || i is 0 or -1 ? Main : _rng.Chance(0.03) ? Churchyard : 0));
                    }
                }
            }
        }

        // The middle of the block of a laid-out town (Grid) that is nearest.
        private Vec2 Snapped(Vec2 at, Vec2 main, int markets)
        {
            if (place.Laid is null)
            {
                return at;
            }
            double x = markets % 2 == 0 ? Pitch / 2 : 0, u = (at.X * main.X) + (at.Y * main.Y), v = (at.Y * main.X) - (at.X * main.Y);
            return At(main, x + (Pitch * Math.Round((u - x) / Pitch)), 48 * Math.Round(v / 48));
        }

        // Where a street leaves the old town.
        private Vec2 Leaves(Vec2[] street)
        {
            int k = Array.FindLastIndex(street, at => Inside(at, 0, Old));
            if (k < 0 || k == street.Length - 1)
            {
                return street[^1];
            }
            Vec2 On(int n) => new(street[k].X + (n / 50.0 * (street[k + 1].X - street[k].X)), street[k].Y + (n / 50.0 * (street[k + 1].Y - street[k].Y)));
            return On(Enumerable.Range(0, 50).First(n => !Inside(On(n + 1), 0, Old)));
        }

        // No quarter is like the next: gardens and orchards where walls took in more than was ever built on, the rich in wide houses around courts,
        // and in some towns families that build towers against each other.
        private void Wards(bool great)
        {
            double green = _wards.NextDouble(), rich = great ? _wards.NextDouble(0.12, 0.32) : 0.1;
            List<(Vec2 At, double Far)> gardens = [.. Enumerable.Range(0, green < 0.25 ? 0 : (int)(6 * green)).Select(_ => Round(_wards.NextDouble()))
                .Select(way => (At(way, _wards.NextDouble(0.62, 0.95) * Reach(way), 0), _wards.NextDouble(0.14, 0.34) * place.Radius))];
            Vec2 court = Round(_wards.NextDouble());
            court = At(court, _wards.NextDouble(0.3, 0.6) * Reach(court), 0);
            for (int k = 0; k < _sites.Count; k++)
            {
                (Vec2 at, int use) = _sites[k];
                if (use == 0)
                {
                    _sites[k] = (at, gardens.Exists(garden => garden.At.DistanceSquaredTo(at) < garden.Far * garden.Far) ? Gardens
                        : court.DistanceSquaredTo(at) < rich * rich * place.Radius * place.Radius ? Rich : 0);
                }
            }
            if (great && materials.Great is Walls.Stone or Walls.Brick && _wards.Chance(0.4))
            {
                _towers = _wards.NextInt(8, 36);
            }
        }
    }
}
