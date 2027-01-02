using Chronicler.Core.Random;
using Chronicler.Geometry;
using Chronicler.Peoples;
using Chronicler.Worldgen;

namespace Chronicler.Sim;

// What people live on: food, wood and metal. A tree is one full-grown, a cubic metre of wood (figures and sources: docs/SIMULATION.md).
public sealed partial class HistoryMaker
{
    private const double Area = 228; // km² in a cell
    private const double TreesPerTimber = 5000; // trees a km² bears by nature, per point of its biome's timber: 25,000 in temperate forest
    private const double Regrowth = 0.04; // a year, of what stands, while there is room: at most 1% of a full wood
    private const double Deadfall = 0.005; // share of the trees that falls by itself each year

    private const double Fuel = 150; // m³ of wood, burnt to charcoal, to smelt a tonne of copper or iron: some 100 kg a kg
    private const double Heat = 3; // m³ of wood that warm as much as a tonne of coal

    // By age: farmers a km² of the best land feeds; hectares of field, fallow, pasture and heath each keeps open; wood each builds and works with, m³ a year.
    private static ReadOnlySpan<double> Farmers => [0, 2, 6, 14, 28, 50];
    private static ReadOnlySpan<double> Hectares => [0, 5, 5, 5, 4.2, 2.2];
    private static ReadOnlySpan<double> Timber => [0.02, 0.1, 0.3, 0.45, 0.6, 0.7];
    // By age: what is left of the soil where all of it is worked, by burning a new patch, fallow every other year, every third, and dung.
    private static ReadOnlySpan<double> Tired => [1, 0.5, 0.65, 0.78, 0.86, 0.9];
    // By age: herders a km² of good grass feeds.
    private static ReadOnlySpan<double> Herders => [0, 0.3, 1, 1.3, 1.6, 1.8];

    private readonly double[] _wild, _soil, _rough, _wood, _cold; // per cell: foragers it feeds; how good its soil is, 0 to 1; how hard to cross, 0 to about 2; trees by nature; m³ of firewood a head a year
    private readonly double[] _trees; // per cell: how many stand
    private readonly double[] _smelted; // per cell: m³ of wood its furnaces burn a year
    private readonly double[] _hungry, _bare; // per cell: the share of food, and of wood, that its people lack
    private readonly double[] _health, _graze, _supply; // per cell: what is left of its soil, 0 to 1; how good its grass is, 0 to 1; how many the rest of a realm feeds there
    private readonly bool[] _watered; // per cell: fields that live on a river's water in a dry land, and salt up
    private readonly bool[] _thirsty; // per cell: level land without a river that would bear if water were led to it
    private readonly SimplexNoise _weather;
    private readonly List<Lode> _lodes;
    private readonly Lode?[] _seam; // per cell: its coal
    private readonly List<Mine> _mines = [];

    // Ore in the ground, and the mine on it since `Opened` (-1: none).
    private sealed class Lode(int cell, Metal metal, double tonnes)
    {
        public int Cell { get; } = cell;
        public Metal Metal { get; } = metal;
        public double Left { get; set; } = tonnes;
        public double Dug { get; set; }
        public int Opened { get; set; } = -1;
        public double Yield { get; set; } // of coal: tonnes a year that people want
    }

    private bool River(int c) => _world.Water.Flux[_world.RegionOfCell(c)] >= Hydrology.RiverFlux;

    // What a cell offers.
    private void Survey(int c)
    {
        int r = _world.RegionOfCell(c);
        BiomeTraits traits = Biomes.Traits[(int)_world.Biomes[r]];
        double celsius = _world.Climate.Temperature[r];
        bool river = River(c), shore = river || _beside[c].Length < _near[c].Length;
        double level = _world.Land.Landforms[r] switch { Landform.Plains => 1, Landform.Hills => 0.6, Landform.Plateau => 0.5, _ => 0.08 };
        _rough[c] = Ore.Rough(_world, c);
        _wild[c] = Area * ((0.02 * traits.Game) + (shore ? 0.12 : 0)) * Math.Clamp((celsius + 12) / 12, 0.1, 1);
        double rain = Math.Max(Math.Clamp((_world.Climate.Rainfall[r] - 250) / 400, 0, 1), river ? 0.8 : 0);
        _soil[c] = Math.Min(1, level * Math.Clamp(celsius / 7, 0, 1) * rain * (0.5 + (0.13 * traits.Food) + (river ? 0.35 : 0)));
        _health[c] = 1;
        bool dry = _world.Climate.Rainfall[r] < 1.2 * Biomes.DryLimit(celsius) && celsius > 5;
        (_watered[c], _thirsty[c]) = (dry && river, dry && !river && _world.Land.Landforms[r] == Landform.Plains);
        _graze[c] = (1 - Math.Min(0.8, 0.3 * _rough[c])) * _world.Biomes[r] switch { Biome.Grassland or Biome.Savanna => 1, Biome.Alpine or Biome.Tundra => 0.25, Biome.Desert => 0.1, _ => 0 };
        _trees[c] = _wood[c] = TreesPerTimber * traits.Timber * Area;
        _cold[c] = 1 + (2 * Math.Clamp((12 - celsius) / 14, 0, 1));
    }

    // The first people: a few bands around one warm and rich spot.
    private void Begin()
    {
        int first = _land.MaxBy(c => _wild[c] * (_world.Climate.Temperature[_world.RegionOfCell(c)] > 10 ? 1 : 0.2) * _rng.NextDouble(0.5, 1.5));
        NewFolk(first, -1);
        foreach (int c in _land.OrderBy(c => Away(c, first)).Take(40))
        {
            _people[c] = 0.5 * _wild[c];
            _folk.Set(c, 0, 0);
        }
    }

    private static double ByAge(ReadOnlySpan<double> table, double craft)
    {
        int age = Math.Min((int)craft, table.Length - 2);
        return table[age] + ((table[age + 1] - table[age]) * (craft - age));
    }

    // How many a cell feeds at a craft in a middling year: by hunting, by herds or by its fields.
    private double Fed(int c, double craft) => Math.Max(_wild[c], Area * Math.Max(ByAge(Farmers, craft) * _soil[c] * _health[c], ByAge(Herders, craft) * _graze[c]));

    // People grow to what the land and the weather feed, some move on, and all of them need fields, fire and houses.
    private void Live()
    {
        foreach (int c in _land)
        {
            if (_people[c] > 0)
            {
                // Weather changes over some 500 km and a few decades; bad runs are what kills. A wise ruler keeps grain for them.
                double swing = 0.45 * _weather.Sample((_at[c].X / 400) + (_year * 0.011), (_at[c].Y / 400) - (_year * 0.007));
                double stores = _ruler[c] < 0 ? 0 : 0.5 * _realms[_ruler[c]].Wisdom * Math.Clamp((_craft[c] - 2) / 2, 0, 1);
                // A degree is worth 5% of the grain where summers are short.
                double cold = 0.05 * _warmth * Math.Clamp((16 - _world.Climate.Temperature[_world.RegionOfCell(c)]) / 8, 0, 1.6);
                double full = Fed(c, _craft[c]), fed = (full + _supply[c]) * (1 + (swing < 0 ? swing * (1 - stores) * (1 - (0.5 * _granary[c])) : swing) + cold) * (1 - (0.2 * _bare[c]));
                _hungry[c] += 0.5 * (Math.Clamp(1 - (fed / _people[c]), 0, 1) - _hungry[c]);
                double before = _people[c];
                _people[c] *= 1 + ((_craft[c] >= 1 ? 0.25 : 0.12) * Math.Max(-2, 1 - (_people[c] / fed)));
                if (_ruler[c] >= 0 && _people[c] < before)
                {
                    _realms[_ruler[c]].Starved += before - _people[c];
                }
                // Soil tires the more of it is worked, and rests when they are gone; watered fields in dry lands salt up for good.
                double tired = _craft[c] < 1 ? 1 : 1 - (Math.Min(1, before / Math.Max(1, full)) * (1 - (_watered[c] ? 0.35 : ByAge(Tired, _craft[c]))));
                _health[c] += (_watered[c] ? 0.025 : tired < _health[c] ? 0.08 : 0.05) * (tired - _health[c]);
                if (_people[c] < 2)
                {
                    _people[c] = 0; // the last of them left
                }
                else if (_people[c] > (_craft[c] < 1 ? 0.3 : 0.5) * fed)
                {
                    MoveOn(c);
                }
            }
            Fell(c);
        }
    }

    // The share of a cell that is field and pasture.
    private double Worked(int c) => Math.Min(0.9, _people[c] * ByAge(Hectares, _craft[c]) / 100 / Area);

    // Holy groves are left alone, and so are the forests kings keep to hunt in and, as wood grows dear, the coppices villages fence: how many of the trees.
    private double Spared(int c) => _wood[c] * ((_belief[c] >= 0 && _faiths[_belief[c]].Reveres == Reveres.Forest ? 0.1 : 0) + (_ruler[c] >= 0 ? 0.05 * Math.Clamp(_craft[c] - 2, 0, 2) : 0));

    // Woods: cleared for fields, felled for what fire, houses and smelting need beyond the wood that falls by itself, and grown back.
    private void Fell(int c)
    {
        double kept = Spared(c);
        double fields = Worked(c), room = Math.Max(kept, _wood[c] * (1 - fields));
        if (_trees[c] < room)
        {
            _trees[c] += Step * Regrowth * Math.Max(_trees[c], 0.01 * room) * (1 - (_trees[c] / room));
        }
        double cleared = Math.Max(0, _trees[c] - room), burnt = (_people[c] * (_cold[c] + ByAge(Timber, _craft[c]))) + _smelted[c], need = (Step * burnt) - (Step * Deadfall * _trees[c]) - cleared + (Step * Math.Max(0, -_shipped[c]));
        _trees[c] -= cleared;
        double lack = _lack[c] = 0;
        // Where half the woods are gone, people dig for coal, if there is any.
        if (_seam[c] is Lode seam)
        {
            double own = _craft[c] >= 2.8 && _people[c] > 50 ? Math.Clamp(1 - (2 * _trees[c] / Math.Max(1, room)), 0, 1) * Math.Max(0, need) / Step / Heat : 0;
            seam.Yield = Math.Min(seam.Left / Step, Math.Min(200 * _craft[c] * _craft[c], own + _fetched[c]));
            need -= Step * Heat * Math.Min(own, seam.Yield);
        }
        if (need > 0)
        {
            double felled = Math.Min(need, Math.Max(0, Math.Min(0.9 * _trees[c], _trees[c] - kept)));
            _trees[c] -= felled;
            lack = need - felled;
            // What is missing comes from the best wood next door, if it is no one else's.
            int n = -1;
            foreach (int near in _beside[c])
            {
                n = (_ruler[near] == _ruler[c] || _ruler[near] < 0) && (n < 0 || _trees[near] > _trees[n]) ? near : n;
            }
            if (lack > 0 && n >= 0)
            {
                double carted = Math.Min(lack, 0.1 * Math.Max(0, _trees[n] - Spared(n)));
                _trees[n] -= carted;
                lack -= carted;
            }
            _lack[c] = lack / Step;
            lack = Math.Max(0, lack - (Step * Math.Max(0, _shipped[c])));
            lack /= Step * Math.Max(1, burnt);
        }
        _bare[c] += 0.5 * (lack - _bare[c]);
    }

    private void MoveOn(int c)
    {
        (int to, double most) = (-1, 0);
        foreach (int n in _beside[c])
        {
            double room = (Fed(n, Math.Max(_craft[n], Math.Min(_craft[c], 1))) + _supply[n] - _people[n]) / (1 + _rough[n]);
            (to, most) = room > most ? (n, room) : (to, most);
        }
        if (_rng.Chance(0.02 + (0.02 * _craft[c])) && Sail(c) is int far and >= 0 && _people[far] < 0.2 * _wild[far])
        {
            (to, most) = (far, _wild[far]);
        }
        // They go as a band or a few families, not one by one.
        double band = _craft[c] < 1 ? 6 : 10, going = Math.Min(0.08 * _people[c], 0.25 * most);
        if (to < 0 || _people[c] < 2 * band || _rng.NextDouble(0, band) > going)
        {
            return;
        }
        going = Math.Max(going, band);
        if (_people[to] <= 0)
        {
            _folk.Set(to, _year, _folk[c]);
        }
        _craft[to] = Math.Max(_craft[to], ((_craft[to] * _people[to]) + (_craft[c] * going)) / (_people[to] + going));
        _people[c] -= going;
        _people[to] += going;
    }

    // The coast that a boat from `c` reaches on a straight course, or -1: further, the better its people's craft.
    private int Sail(int c)
    {
        var there = new Vec2(_at[c].X + _rng.NextDouble(-400, 400), _at[c].Y + _rng.NextDouble(-400, 400));
        int at = c;
        for (int k = 0; k < 4 + (int)(4 * _craft[c]); k++)
        {
            at = _near[at].MinBy(n => _at[n].DistanceSquaredTo(there));
            if (_world.Water.Cover[_world.RegionOfCell(at)] == Water.Land)
            {
                return k > 0 ? at : -1;
            }
        }
        return -1;
    }

    // Mines open where people know the metal, yield more with better craft, and close when worked out or no one is left to dig.
    private void Dig()
    {
        Array.Clear(_smelted);
        foreach (Lode lode in _lodes)
        {
            int c = lode.Cell;
            bool known = _craft[c] >= lode.Metal switch { Metal.Copper => 1.8, Metal.Iron or Metal.Coal => 2.8, _ => 2.3 } && _people[c] > 50 && (lode.Metal != Metal.Coal || lode.Yield > (lode.Opened < 0 ? 50 : 10));
            if (lode.Opened < 0 ? !known || lode.Left <= 0 : !known)
            {
                Close(lode);
                continue;
            }
            lode.Opened = lode.Opened < 0 ? SomeYear() : lode.Opened;
            // Where wood is short, the furnaces stand cold.
            double yield = Math.Min(lode.Left, Step * (lode.Metal == Metal.Coal ? lode.Yield : _craft[c] * _craft[c] * (lode.Metal is Metal.Precious or Metal.Gems ? 0.05 : 1.5) * (1 - _bare[c])));
            _smelted[c] += yield / Step * lode.Metal switch { Metal.Precious => 20 * Fuel, Metal.Copper or Metal.Iron => Fuel, _ => 0 }; // the little silver there is in much lead
            (lode.Dug, lode.Left) = (lode.Dug + yield, lode.Left - yield);
            if (lode.Left <= 0)
            {
                Close(lode);
            }
        }
    }

    private void Close(Lode lode)
    {
        if (lode.Opened >= 0)
        {
            _mines.Add(new Mine(lode.Cell, lode.Metal, lode.Opened, Math.Min(_year + Step, History.Years), (int)Math.Round(lode.Dug, MidpointRounding.ToEven)));
            (lode.Opened, lode.Dug) = (-1, 0);
        }
    }
}
