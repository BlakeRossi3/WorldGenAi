using Chronicler.Core.Random;
using Chronicler.Peoples;
using Chronicler.Worldgen;

namespace Chronicler.Sim;

// What people know, and what they believe.
public sealed partial class HistoryMaker
{
    private const double Kept = 2; // the craft people keep up without a realm: beyond it smiths and scribes must be fed by others
    private const double Behind = 0.8; // how far a people stays behind the neighbours it learns from

    private readonly Ledger _belief;
    private readonly List<Faith> _faiths = [];
    private readonly NamingLanguage _tongue;

    // Crafts are thought of where many live together and eat, beyond a point only in a realm with the metal for it; and learnt from neighbours.
    private void Learn()
    {
        double[] before = [.. _craft];
        foreach (int c in _land)
        {
            if (_people[c] <= 0)
            {
                _craft[c] = 0;
                continue;
            }
            (double craft, double crowd, double taught) = (before[c], _people[c], 0);
            foreach (int n in _beside[c])
            {
                if (_people[n] > 0)
                {
                    crowd += _people[n];
                    taught = Math.Max(taught, before[n] - (_ruler[c] >= 0 && _ruler[n] == _ruler[c] ? 0.05 : Behind));
                }
            }
            crowd /= crowd + 3000;
            double thought = craft < 1 ? (_soil[c] > 0.7 && _year > 1000 && _people[c] > 0.6 * _wild[c] ? 0.0045 * _soil[c] : 0)
                : craft < Kept ? 0.009 * crowd
                : _ruler[c] < 0 ? -0.006
                : 0.0095 * crowd * (1 - _hungry[c]) * (0.5 + _wisdom[_ruler[c]]) * (Has(_ruler[c], craft < 3 ? Metal.Copper : Metal.Iron) ? 1 : craft < 3 ? 0.4 : 0.2); // kingdoms have been built with stone, castles hardly
            // Farming is only taken up where something grows.
            double learnt = taught > craft && (craft >= 1 || _soil[c] > 0.2) ? 0.03 * (taught - craft) : 0;
            double now = Math.Clamp(craft + (thought * _rng.NextDouble(0, 2)) + learnt, 0, History.HighAge);
            if (_ruler[c] >= 0 && (int)now > _first)
            {
                _first = (int)now;
                _learned[_ruler[c]]++; // the first in the world
            }
            _craft[c] = now;
        }
    }

    // Faiths begin in villages without one, pass between neighbours, sooner where the ruler holds them, and change far from where they began.
    private void Believe()
    {
        foreach (int c in _land)
        {
            if (_people[c] <= 0 || _craft[c] < 1.2)
            {
                continue;
            }
            int mine = _belief[c];
            if (mine < 0 && _rng.Chance(0.00003))
            {
                _belief.Set(c, _year, Preach(c, -1));
                continue;
            }
            if (mine >= 0 && _craft[c] >= 3 && Away(c, _faiths[mine].Cell) > 250 && _rng.Chance(0.00002))
            {
                _belief.Set(c, _year, Preach(c, mine)); // a prophet
                continue;
            }
            if (_beside[c].Length == 0)
            {
                continue;
            }
            int other = _belief[_rng.Pick(_beside[c])], crown = _ruler[c] < 0 ? -1 : _creed[_ruler[c]];
            if (other >= 0 && other != mine && _rng.Chance(mine < 0 ? 0.15 : other == crown ? 0.2 : mine == crown ? 0.004 : _faiths[other].Founded > _faiths[mine].Founded ? 0.02 : 0.01))
            {
                _belief.Set(c, _year, other);
            }
        }
    }

    // A new faith reveres what is great where it begins.
    private int Preach(int c, int parent)
    {
        int r = _world.RegionOfCell(c);
        Reveres reveres = _world.Volcanoes.Any(v => _world.Mesh.RegionPosition(v.Region).DistanceSquaredTo(_at[c]) < 60 * 60) ? Reveres.Fire
            : parent >= 0 && _rng.Chance(0.5) ? Reveres.Ancestors
            : _world.Land.Landforms[r] == Landform.Mountains || _beside[c].Any(n => _rough[n] >= 2) ? Reveres.Mountain
            : _beside[c].Length < _near[c].Length ? Reveres.Sea
            : _world.Water.Flux[r] >= Hydrology.RiverFlux ? Reveres.River
            : _wood[c] >= 4 * TreesPerTimber * Area ? Reveres.Forest
            : _world.Climate.Temperature[r] > 16 ? Reveres.Sun : Reveres.Sky;
        _faiths.Add(new Faith(_tongue.Name(), reveres, c, SomeYear(), parent));
        return _faiths.Count - 1;
    }
}
