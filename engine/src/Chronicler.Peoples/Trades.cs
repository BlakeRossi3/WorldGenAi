using Chronicler.Core.Random;
using Chronicler.Geometry;
using Chronicler.Worldgen;

namespace Chronicler.Peoples;

// What people work at around their houses, and where they feast (TIME-050, D-084).
public sealed partial class Settlements
{
    private sealed partial class Plot
    {
        private readonly Pcg32 _trades = new(place.Key, 13);

        private void Trades()
        {
            double celsius = materials.Celsius;
            bool village = place.Kind == SettlementKind.Village;
            double rain = detail.SiteAt(place.At.X, place.At.Y).Rain;
            Feast();
            // Fruit trees keep near the houses, vines on the sunniest slope near by.
            if (celsius > 5 && rain > 250)
            {
                for (int k = village ? _trades.NextInt(1, 4) : 4; k > 0; k--)
                {
                    Orchard();
                }
            }
            if (celsius is > 9.5 and < 20 && rain is > 300 and < 1300 && _trades.Chance(celsius > 12 ? 0.8 : 0.4))
            {
                Vineyard();
            }
            if (village)
            {
                (Vec2 way, double far) = Shore();
                Racks(way, far, celsius < 7 ? _trades.NextInt(6, 13) : _trades.NextInt(2, 6));
                if (celsius > 11 && rain < 800)
                {
                    Saltpans(way, far);
                }
            }
            if (materials.Timber > 0.4 && _trades.Chance(village ? 0.35 : 1))
            {
                Charcoal(0.8 * place.Fields, 1.05 * place.Fields);
            }
            if (materials.Common[(int)Walls.Brick] > 0.2 * materials.Common.Sum() && _trades.Chance(village ? 0.25 : 1))
            {
                Claypits();
            }
            if (!village)
            {
                Fair();
            }
            if (brine)
            {
                Saltworks();
            }
        }

        // A spot so far beyond the houses with room for this much, the best of a few by `worth`.
        private (Vec2 At, Vec2 Way)? Spot(double from, double to, double wide, double deep, Func<Site, double>? worth = null)
        {
            ((Vec2 At, Vec2 Way)? best, double most) = (null, double.MinValue);
            for (int k = 0; k < 14; k++)
            {
                Vec2 way = Round(_trades.NextDouble()), at = At(way, _trades.NextDouble(from, to), 0), along = new(-way.Y, way.X);
                if (Free(at, along, wide, deep) && Buildable(at, Math.Max(wide, deep) / 2, out Vec2 map))
                {
                    Site site = detail.SiteAt(map.X, map.Y, true);
                    double good = worth?.Invoke(site) ?? -Length(at);
                    // Rows run along a slope, not up it.
                    (best, most) = good > most ? ((at, site.Slope > 0.03 ? new Vec2(-site.South / site.Slope, site.East / site.Slope) : along), good) : (best, most);
                }
            }
            return best;
        }

        private double Edge => place.Kind == SettlementKind.Village ? place.Radius : _far.Max();

        private void Orchard()
        {
            const double Apart = 7.5; // metres between the trees
            (int long_, int deep) = (_trades.NextInt(4, 8), _trades.NextInt(3, 6));
            if (Spot(0.5 * Edge, Edge + 120, long_ * Apart, deep * Apart) is var (middle, way))
            {
                for (int k = 0; k < long_ * deep; k++)
                {
                    if (_trades.Chance(0.93)) // an old one has died here and there
                    {
                        Build(At(way, ((k % long_) - ((long_ - 1) / 2.0)) * Apart, ((k / long_) - ((deep - 1) / 2.0)) * Apart, middle), way, 3, 3, 5, BuildingKind.Fruit);
                    }
                }
            }
        }

        private void Vineyard()
        {
            const double Apart = 2;
            const int Piece = 8; // metres: what a road cuts through is left out (buildings.ts)
            (int pieces, int rows) = (_trades.NextInt(4, 9), _trades.NextInt(14, 30));
            if (Spot(Edge, Edge + 350, pieces * Piece, rows * Apart, site => Math.Min(0.25, -site.South)) is var (middle, way)) // rising northwards, it faces the sun
            {
                for (int k = 0; k < rows * pieces; k++)
                {
                    Build(At(way, ((k % pieces) - ((pieces - 1) / 2.0)) * Piece, ((k / pieces) - ((rows - 1) / 2.0)) * Apart, middle), way, Piece, 0.6, 1.3, BuildingKind.Vines);
                }
            }
        }

        // Which way the sea is nearest, and how far; MaxValue if it is not near.
        private (Vec2 Way, double Far) Shore() => Enumerable.Range(0, 16).Select(k => Round(k / 16.0)).Select(way => (way, Enumerable.Range(1, 40).Select(k => 15.0 * k).FirstOrDefault(far =>
            {
                Vec2 map = Map(At(way, far, 0));
                return detail.SiteAt(map.X, map.Y) is { Dry: false, Metres: < 0.5 };
            }, double.MaxValue))).MinBy(shore => shore.Item2);

        // Racks for fish on the shore.
        private void Racks(Vec2 way, double far, int count)
        {
            if (far < double.MaxValue)
            {
                for (int k = 0; k < 15 * count && count > 0; k++)
                {
                    count -= Build(At(way, far - _trades.NextDouble(12, 70), _trades.NextDouble(-60, 60)), way, _trades.NextDouble(9, 14), 4.2, 3.2, BuildingKind.Rack) ? 1 : 0;
                }
            }
        }

        // Shallow ponds on a warm, dry shore, where the sun leaves the salt of the sea behind, and heaps of it.
        private void Saltpans(Vec2 way, double far)
        {
            int pans = 0;
            for (int k = 0; k < 200 && pans < 40 && far < double.MaxValue && far - 24 - (11 * (k / 10)) > Edge; k++)
            {
                (double inland, double aside) = (far - 24 - (11 * (k / 10)), 16 * ((k % 10) - 4.5));
                if (Build(At(way, inland, aside), new Vec2(-way.Y, way.X), 14, 9, 0.15, BuildingKind.Pond) && ++pans % 5 == 0)
                {
                    Build(At(way, inland - 9, aside + 8), way, 3.4, 3, 0.4, BuildingKind.Salt);
                }
            }
        }

        // Where brine springs from the ground it is boiled in long sheds over fires that eat the woods around.
        private void Saltworks()
        {
            if (Spot(Edge + 20, Edge + 200, 46, 40, site => -site.Slope) is not var (middle, way))
            {
                return;
            }
            for (int k = -1; k < 2; k++)
            {
                Build(At(way, -4, 13 * k, middle), way, 15, 6.5, 2.4, BuildingKind.Cottage);
                Build(At(way, 6.5, 13 * k, middle), way, 1.6, 1.5, 1.8, BuildingKind.Furnace);
                Build(At(way, 13, (13 * k) + 3, middle), way, 3.4, 3, 0.4, BuildingKind.Salt);
                Logs(At(way, -18, 13 * k, middle), way, 3);
            }
        }

        // A charcoal burners' clearing: a stack of wood smouldering under turf, the black rings of older ones, cut wood and a hut.
        private void Charcoal(double from, double to)
        {
            if (Spot(from, to, 30, 30) is not var (middle, way))
            {
                return;
            }
            for (int k = 0, stacks = _trades.NextInt(3, 6); k < stacks; k++)
            {
                double wide = _trades.NextDouble(6, 9);
                Vec2 at = At(Round((k + (0.4 * _trades.NextDouble())) / stacks), 11, 0, middle);
                if (Build(at, way, wide, wide, 0.05, BuildingKind.Clamp) && k < 2)
                {
                    for (int turn = 0; turn < 4; turn++) // four beams crossed make an eight-sided heap
                    {
                        Add(at, Round(turn / 8.0), wide, 0.414 * wide, 0.16 * wide, BuildingKind.Clamp);
                    }
                }
            }
            Logs(middle, way, 4);
            Build(At(way, 21, 0, middle), way, 4.2, 3.6, 1.7, BuildingKind.Cottage);
        }

        // Cut wood stacked in rows.
        private void Logs(Vec2 middle, Vec2 way, int rows)
        {
            for (int k = 0; k < rows; k++)
            {
                Build(At(way, 0, 1.9 * (k - ((rows - 1) / 2.0)), middle), way, _trades.NextDouble(3, 6), 1.1, 1.3, BuildingKind.Logs);
            }
        }

        // Pits dug for clay fill with water; the bricks and tiles are burnt beside them.
        private void Claypits()
        {
            if (Spot(Edge + 60, Edge + 400, 50, 50, site => -site.Slope) is not var (middle, way))
            {
                return;
            }
            Build(middle, way, 5.5, 4, 3, BuildingKind.Furnace);
            Logs(At(way, 9, 0, middle), way, 3);
            for (int k = 0; k < 6; k++)
            {
                Vec2 at = At(Round((k + (0.5 * _trades.NextDouble())) / 6), _trades.NextDouble(15, 26), 0, middle);
                double wide = _trades.NextDouble(7, 16);
                Build(at, Round(_trades.NextDouble()), wide, wide * _trades.NextDouble(0.55, 0.9), 0.2, k % 3 == 2 ? BuildingKind.Heap : BuildingKind.Pond);
            }
        }

        // Ore is smelted where it is dug, with charcoal from the woods around.
        private void Smelters(Vec2 way)
        {
            for (int k = 0, hearths = 2 + (int)(place.Radius / 40); k < hearths; k++)
            {
                Build(At(way, _trades.NextDouble(-0.9, 0.9) * place.Radius, (_trades.Chance(0.5) ? 1 : -1) * _trades.NextDouble(16, 30)), way, 1.5, 1.4, 2.1, BuildingKind.Furnace);
            }
            Logs(At(way, 0.5 * place.Radius, 19), way, 3);
            if (materials.Timber > 0.25)
            {
                Charcoal(place.Radius + 30, place.Radius + 140);
                Charcoal(place.Radius + 60, place.Radius + 260);
            }
        }

        // A field by the town where merchants from far off set up their stalls once a year, in rows.
        private void Fair()
        {
            const int Rows = 5, InRow = 9;
            if (Spot(Edge, Edge + 200, InRow * 5, Rows * 7, site => -site.Slope) is var (middle, way))
            {
                for (int k = 0; k < Rows * InRow; k++)
                {
                    if (_trades.Chance(0.9))
                    {
                        Build(At(way, ((k % InRow) - ((InRow - 1) / 2.0)) * 5, ((k / InRow) - ((Rows - 1) / 2.0)) * 7, middle), way, 3.6, 2.6, 2.1, BuildingKind.Fair);
                    }
                }
            }
        }

        // Where a village lights its fires at midsummer and midwinter, sets up its pole in spring and its tables after the harvest.
        private void Feast()
        {
            if (Spot(0, Edge + 60, 15, 15, site => -site.Slope) is var (middle, way))
            {
                Build(middle, way, 3, 3, 3, BuildingKind.Feast);
                foreach (int side in new[] { -1, 1 })
                {
                    Build(At(way, 0, side * 3.6, middle), way, 9, 0.9, 0.8, BuildingKind.Feast);
                }
            }
        }
    }
}
