using Chronicler.Geometry;
using Chronicler.Worldgen;

namespace Chronicler.Peoples;

// Villages, farms and mines (ZOOM-005).
public sealed partial class Settlements
{
    private sealed partial class Plot
    {
        public void Village()
        {
            // The street runs along the slope, bending a little. It may part around a green, or meet others in the middle.
            Site site = detail.SiteAt(place.At.X, place.At.Y, true);
            Vec2 way = site.Slope > 0.02 ? new Vec2(-site.South / site.Slope, site.East / site.Slope) : Round(_rng.NextDouble()), aside = new(-way.Y, way.X);
            double long_ = place.Radius, form = _rng.NextDouble(), green = form < 0.4 ? _rng.NextDouble(16, 26) : 0;
            var streets = new List<Vec2[]>();
            if (green > 0)
            {
                foreach (int side in new[] { -1, 1 })
                {
                    streets.Add([.. Enumerable.Range(-5, 11).Select(k => At(way, k / 5.0 * long_, side * green * (1 - (k * k / 25.0))))]);
                }
                Church(At(way, _rng.NextDouble(-0.3, 0.1) * long_, 0), way, 7, 15);
            }
            else
            {
                streets.Add(Street(way, long_, -1));
                if (form > 0.8)
                {
                    streets.Add(Street(At(way, 0.6, 0.8), 0.8 * long_, 0));
                    streets.Add(Street(At(way, -0.5, -0.87), 0.8 * long_, 0));
                }
                else if (long_ > 95)
                {
                    streets.Add(Street(aside, 0.75 * long_, _rng.Chance(0.5) ? -1 : 0));
                }
            }
            foreach (Vec2[] street in streets)
            {
                Avenue(street, 4);
            }
            if (green == 0 && long_ > 60 && _rng.Chance(0.75))
            {
                Church(At(way, _rng.NextDouble(10, 30), 24), way, 7, 15);
            }
            for (int k = 0; k < streets.Count; k++)
            {
                for (int side = -1; side <= 1; side += 2)
                {
                    if (green == 0 || side == (2 * k) - 1) // nobody builds on the green
                    {
                        Crofts(streets[k], side);
                    }
                }
            }
            // Farms out in the fields: house, barn and stable around a yard.
            for (int k = _rng.NextInt(2, 6); k > 0; k--)
            {
                Farm(At(Round(_rng.NextDouble()), _rng.NextDouble(0.35, 0.8) * place.Fields, 0), Round(_rng.NextDouble()));
            }
            Mills(0.35 * place.Fields, 0.8 * place.Fields, 1);
            Trades();
            Commons(default, way, green > 0 ? green : 12);
        }

        private void Farm(Vec2 farm, Vec2 front)
        {
            if (Build(farm, front, 13, 7, 3, BuildingKind.Cottage))
            {
                Build(At(front, 13, 14, farm), new Vec2(-front.Y, front.X), 17, 8, 3.5, BuildingKind.Cottage);
                Build(At(front, -11, 13, farm), new Vec2(-front.Y, front.X), 10, 6, 2.6, BuildingKind.Cottage);
                Build(At(front, 5, 32, farm), front, 5, 5, 3, BuildingKind.Stack);
                Fenced(At(front, 1, 12, farm), front, 42, 36);
            }
        }

        public void Mine()
        {
            Vec2 way = Round(_rng.NextDouble());
            Avenue(Street(way, place.Radius, -1), 4);
            for (int k = 0, shafts = 1 + (int)(place.Radius / 45); k < shafts; k++)
            {
                Vec2 at = At(way, (k - ((shafts - 1) / 2.0)) * 45, _rng.Chance(0.5) ? 14 : -14);
                Build(at, way, 4, 4, 2.6, BuildingKind.Shaft);
                // What comes up is tipped as near as it can be, heap on heap.
                for (int n = 0; n < 7; n++)
                {
                    Vec2 out_ = Round((n + _rng.NextDouble()) / 7);
                    double wide = _rng.NextDouble(8, 19);
                    Vec2 heap = At(out_, 6 + (0.75 * wide), 0, at);
                    if (Build(heap, Round(_rng.NextDouble()), wide, wide, 0.1, BuildingKind.Heap))
                    {
                        for (int tip = 0; tip < 4; tip++)
                        {
                            double less = wide * _rng.NextDouble(0.6, 0.95);
                            Build(At(Round((tip + _rng.NextDouble()) / 4), 0.3 * wide, 0, heap), Round(_rng.NextDouble()), less, less * _rng.NextDouble(0.7, 1), 0.1, BuildingKind.Heap, crowded: true);
                        }
                    }
                }
            }
            for (int k = 0; k < 9; k++)
            {
                Build(At(way, _rng.NextDouble(-0.95, 0.95) * place.Radius, _rng.Chance(0.5) ? 9 : -9), way, _rng.NextDouble(6, 9), 5, 2.4, BuildingKind.Cottage);
            }
            Smelters(way);
        }

        // Holdings along one side of a village street: a house, often a barn behind it, and a long fenced croft.
        private void Crofts(Vec2[] street, int side)
        {
            const double Deep = 46; // metres from the street to the back of the crofts
            for (int k = 1; k < street.Length; k++)
            {
                (Vec2 a, Vec2 b) = (street[k - 1], street[k]);
                double length = a.DistanceTo(b);
                Vec2 way = Towards(a, b);
                int plots = Math.Max(1, (int)Math.Round(length / _rng.NextDouble(17, 24)));
                double wide = length / plots;
                for (int plot = 0; plot < plots; plot++)
                {
                    double x = (plot + 0.5) * wide, back = _rng.NextDouble(4, 7);
                    Vec2 Spot(double along, double off) => At(way, x + along, side * off, a);
                    bool gable = _rng.Chance(0.35); // its narrow end to the street
                    double deep = gable ? _rng.NextDouble(10, 13) : 6.5;
                    if (_rng.Chance(0.12) || !(gable ? Build(Spot(-0.15 * wide, back + (deep / 2)), new Vec2(-way.Y, way.X), deep, 6.5, 2.8, BuildingKind.Cottage)
                        : Build(Spot(0, back + (deep / 2)), way, Math.Min(wide - 4, _rng.NextDouble(9, 13)), deep, 2.8, BuildingKind.Cottage)))
                    {
                        continue;
                    }
                    if (_rng.Chance(0.55))
                    {
                        Build(Spot(0.22 * wide, back + deep + 9), new Vec2(-way.Y, way.X), _rng.NextDouble(8, 12), 6, 3, BuildingKind.Cottage);
                    }
                    if (_rng.Chance(0.3))
                    {
                        Build(Spot(-0.25 * wide, back + deep + _rng.NextDouble(10, 18)), way, 4.5, 4.5, 2.6, BuildingKind.Stack);
                    }
                    double end = Deep - _rng.NextDouble(0, 5), beds = _rng.NextDouble(8, 15);
                    Build(Spot(0, end - 2 - (beds / 2)), way, wide - 5, beds, 0.15, BuildingKind.Garden);
                    Build(Spot(wide / 2, (3 + end) / 2), new Vec2(-way.Y, way.X), end - 3, 0.3, 1.2, BuildingKind.Fence);
                    Build(Spot(0, end), way, wide - 1, 0.3, 1.2, BuildingKind.Fence);
                }
            }
        }

        // A bending street through the middle, or from it.
        private Vec2[] Street(Vec2 way, double long_, int from)
        {
            double bend = _rng.NextDouble(-0.25, 0.25) * long_;
            return [.. Enumerable.Range(4 * from, 5 - (4 * from)).Select(k => At(way, k / 4.0 * long_, bend * k * k / 16))];
        }
    }
}
