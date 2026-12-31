using Chronicler.Core.Random;
using Chronicler.Geometry;
using Chronicler.Worldgen;

namespace Chronicler.Peoples;

// Mills and quarries (TIME-020).
public sealed partial class Settlements
{
    private sealed partial class Plot
    {
        private readonly Pcg32 _works = new(place.Key, 11);

        // Sails and wheels are told where their mill stands, so that they come and go with it; the map hangs them on its front.
        // A water mill if a river or a brook that can turn a wheel runs no further off than `along`, windmills on the heights within `reach`.
        private void Mills(double reach, double along, int wind)
        {
            bool water = Watermill(along);
            for (int k = 0; k < wind; k++)
            {
                if (_works.Chance(water ? 0.15 : 0.35))
                {
                    Windmill(reach);
                }
            }
        }

        private bool Watermill(double reach)
        {
            // From each bend of the water near by, the nearest first, up on the bank towards the houses.
            const double Least = 1.8; // metres wide
            List<Vec2> bends = [.. detail.BrooksNear(place.At.X, place.At.Y, (place.Radius + reach) / Unit, Least).Select(at => new Vec2((at.X - place.At.X) * Unit, (at.Y - place.At.Y) * Unit))];
            foreach (double[] p in detail.World.Rivers.Select(river => river.Points))
            {
                for (int k = 0; k < p.Length; k += Rivers.Stride)
                {
                    bends.Add(new Vec2((p[k] - place.At.X) * Unit, (p[k + 1] - place.At.Y) * Unit));
                }
            }
            double Bank(Vec2 at)
            {
                Vec2 map = Map(at);
                return detail.SiteAt(map.X, map.Y, true).Bank;
            }
            foreach (Vec2 bend in bends.Where(bend => Length(bend) < place.Radius + reach && Length(bend) > 1).OrderBy(Length).Take(20))
            {
                var way = new Vec2(-bend.X / Length(bend), -bend.Y / Length(bend));
                double far = Enumerable.Range(0, 75).Select(k => 2.0 * k).FirstOrDefault(far => Bank(At(way, far, 0, bend)) is > 4 and < 9, -1);
                Vec2 at = At(way, far, 0, bend);
                (double east, double south) = (Bank(new Vec2(at.X - 3, at.Y)) - Bank(new Vec2(at.X + 3, at.Y)), Bank(new Vec2(at.X, at.Y - 3)) - Bank(new Vec2(at.X, at.Y + 3)));
                double steep = Math.Sqrt((east * east) + (south * south));
                if (far < 0 || !double.IsFinite(steep) || steep < 1)
                {
                    continue;
                }
                // The house a little back from the water, the wheel between them.
                Vec2 to = new(east / steep, south / steep), along = new(-to.Y, to.X);
                Vec2 shore = At(to, Bank(at), 0, at);
                if (Free(At(to, -5, 0, shore), along, 11, 6.5))
                {
                    Add(At(to, -5, 0, shore), along, 11, 6.5, 4.4, BuildingKind.Cottage);
                    Add(At(to, -5, 0, shore), along, 4.6, 1.3, 1.8, BuildingKind.Wheel);
                    return true;
                }
            }
            return false;
        }

        private void Windmill(double reach)
        {
            // The highest of a few spots outside the houses, not too far out and clear of what stands there already. Its sails look west,
            // where the wind comes from.
            Vec2 best = Enumerable.Range(0, 20).Select(k => Round((k + _works.NextDouble()) / 20)).Select(way => At(way, Reach(way) + (reach * _works.NextDouble(0.2, 0.6)), 0)).MaxBy(at =>
            {
                Vec2 map = Map(at);
                Site site = detail.SiteAt(map.X, map.Y, true);
                return site.Slope > 0.2 || !Free(at, new Vec2(1, 0), 50, 50) ? double.MinValue : site.Metres - (Length(at) / 50);
            });
            var wind = new Vec2(-0.92, -0.39);
            if (Build(best, new Vec2(-wind.Y, wind.X), 5.6, 5.4, 9, BuildingKind.Windmill))
            {
                Add(best, new Vec2(-wind.Y, wind.X), 15, 0.2, 9.6, BuildingKind.Sails);
            }
        }

        // Where a town builds with stone it has a quarry: a pit in steps on some slope near by, blocks and chippings around it.
        private void Quarry()
        {
            (double wide, double deep) = (_works.NextDouble(60, 95), _works.NextDouble(38, 58));
            (Vec2 best, Vec2 along, double most) = (default, default, -1);
            for (int k = 0; k < 60; k++)
            {
                Vec2 way = Round(_works.NextDouble()), at = At(way, Reach(way) + _works.NextDouble(120, 900), 0), map = Map(at);
                Site site = detail.SiteAt(map.X, map.Y, true);
                if (site.Dry && site.Bank > 40 + (wide / 2) && site.Metres > 20 && site.Slope < 0.3 && site.Slope > most)
                {
                    (best, most) = (at, site.Slope);
                    along = site.Slope > 0 ? new Vec2(-site.South / site.Slope, site.East / site.Slope) : way;
                }
            }
            if (most < 0 || !Free(best, along, wide, deep))
            {
                return;
            }
            Add(best, along, wide, deep, 12, BuildingKind.Pit);
            for (int k = 0; k < 40; k++)
            {
                double block = _works.NextDouble(1, 2.4);
                Vec2 way = Round(_works.NextDouble()), at = At(along, way.X * ((wide / 2) + _works.NextDouble(2, 14)), way.Y * ((deep / 2) + _works.NextDouble(2, 14)), best);
                Build(at, _works.Chance(0.6) ? along : Round(_works.NextDouble()), block, 0.6 * block, _works.NextDouble(0.5, 1), BuildingKind.Rock);
            }
            for (int k = 0; k < 6; k++)
            {
                double heap = _works.NextDouble(8, 15);
                Vec2 way = Round(_works.NextDouble());
                Build(At(along, way.X * ((wide / 2) + 16), way.Y * ((deep / 2) + 16), best), Round(_works.NextDouble()), heap, 0.8 * heap, 0.1, BuildingKind.Heap);
            }
            Build(At(along, (wide / 2) + 9, 0, best), along, 8, 5, 2.6, BuildingKind.Cottage);
        }

        // Puts up what need not keep clear of water, slopes or its neighbours.
        private void Add(Vec2 at, Vec2 way, double wide, double deep, double high, BuildingKind kind)
        {
            (Walls walls, Roof roof) = materials.Next(_works, kind);
            Buildings.Add(new Building(Map(at), way, wide, deep, high, kind, (byte)_works.NextInt(256), walls, roof));
        }
    }
}
