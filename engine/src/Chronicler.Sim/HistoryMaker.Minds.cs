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
    private readonly List<Folk> _folks = [];
    private readonly List<(NamingLanguage Tongue, string[] Given)> _tongues = []; // per people: its language, and names it gives children
    private readonly Ledger _folk;
    private readonly List<Discovery> _discoveries = [];

    // What there is to find out, from which craft on, and what it takes to think of it.
    private readonly List<(Invention What, double Craft, Need Need)> _unknown =
    [
        (Invention.Farming, 1, Need.None), (Invention.Pottery, 1.15, Need.None), (Invention.Weaving, 1.3, Need.None), (Invention.Plough, 1.55, Need.None), (Invention.Wheel, 1.75, Need.None),
        (Invention.Sail, 1.9, Need.Coast), (Invention.Bronze, 2.1, Need.Copper), (Invention.Writing, 2.4, Need.Realm), (Invention.Riding, 2.5, Need.Grass), (Invention.Calendar, 2.7, Need.Realm),
        (Invention.Iron, 2.8, Need.Iron), (Invention.Coins, 3.2, Need.Silver), (Invention.Arch, 3.35, Need.Realm), (Invention.WaterMill, 3.5, Need.River), (Invention.Glass, 3.65, Need.Realm),
        (Invention.HeavyPlough, 3.9, Need.Iron), (Invention.Castle, 4, Need.Realm), (Invention.Paper, 4.1, Need.Realm), (Invention.Compass, 4.3, Need.Coast), (Invention.Windmill, 4.45, Need.Realm),
        (Invention.Clock, 4.75, Need.Realm), (Invention.BlastFurnace, 4.9, Need.Iron),
    ];

    private enum Need
    {
        None, Realm, Coast, River, Grass, Copper, Iron, Silver,
    }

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
            // Sailors bring home what they saw.
            taught = _partner[c] < 0 ? taught : Math.Max(taught, before[_partner[c]] - (1.5 * Behind));
            crowd /= crowd + 3000;
            State? home = _ruler[c] < 0 ? null : _realms[_ruler[c]];
            double thought = craft < 1 ? (_soil[c] > 0.7 && _year > 1000 && _people[c] > 0.6 * _wild[c] ? 0.0045 * _soil[c] : 0)
                : craft < Kept ? 0.009 * crowd
                : home is null ? -0.006
                : 0.0125 * crowd * (1 - _hungry[c]) * (0.5 + home.Wisdom) * (home.Library ? 1.15 : 1) * home.Ease(craft < 3 ? Metal.Copper : Metal.Iron);
            // Farming is only taken up where something grows, herding where there is grass.
            double learnt = taught > craft && (craft >= 1 || Math.Max(_soil[c], _graze[c]) > 0.2) ? 0.03 * (taught - craft) : 0;
            double now = Math.Clamp(craft + (thought * _rng.NextDouble(0, 2)) + learnt, 0, History.HighAge);
            for (int k = 0; k < _unknown.Count && _unknown[k].Craft <= now; k++)
            {
                if (Meets(_unknown[k].Need, c, home))
                {
                    _discoveries.Add(new Discovery(_unknown[k].What, home is null ? SomeYear() : Date(SomeYear(), home), c, _ruler[c]));
                    _unknown.RemoveAt(k--);
                    if (home is not null)
                    {
                        home.Learned++;
                    }
                }
            }
            _craft[c] = now;
        }
    }

    private bool Meets(Need need, int c, State? home) => need switch
    {
        Need.None => true,
        Need.Coast => _beside[c].Length < _near[c].Length,
        Need.River => River(c),
        Need.Grass => _graze[c] > 0.5,
        Need.Copper => home?.Has(Metal.Copper) == true,
        Need.Iron => home?.Has(Metal.Iron) == true,
        Need.Silver => home?.Has(Metal.Precious) == true,
        _ => home is not null,
    };

    private int NewFolk(int c, int parent)
    {
        var tongue = new NamingLanguage(WorldRng.Derive(_world.Seed.Key, $"tongue:{_folks.Count}"));
        _folks.Add(new Folk(tongue.Name(), c, parent < 0 ? 0 : SomeYear(), parent));
        _tongues.Add((tongue, [.. Enumerable.Range(0, 60).Select(_ => tongue.Name())]));
        return _folks.Count - 1;
    }

    // Tongues grow apart far from where they began, and are lost where another is spoken by those who rule or live all around.
    private void Drift()
    {
        foreach (int c in _land)
        {
            if (_people[c] <= 0 || _beside[c].Length == 0)
            {
                continue;
            }
            int mine = _folk[c], other = _folk[_rng.Pick(_beside[c])];
            if (_year - _folks[mine].Founded > 800 && Away(c, _folks[mine].Cell) > 120 && _rng.Chance(0.00004))
            {
                _folk.Set(c, _year, NewFolk(c, mine));
            }
            else if (other >= 0 && other != mine)
            {
                int crown = _ruler[c] < 0 ? -1 : _realms[_ruler[c]].Realm.Folk;
                if (_rng.Chance(other == crown ? 0.05 : mine == crown ? 0.002 : _folks[other].Parent == mine ? 0.06 : 0.01))
                {
                    _folk.Set(c, _year, other);
                }
            }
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
            int other = _belief[_partner[c] >= 0 && _rng.Chance(0.05) ? _partner[c] : _rng.Pick(_beside[c])], crown = _ruler[c] < 0 ? -1 : _realms[_ruler[c]].Creed;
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
            : River(c) ? Reveres.River
            : _wood[c] >= 4 * TreesPerTimber * Area ? Reveres.Forest
            : _world.Climate.Temperature[r] > 16 ? Reveres.Sun : Reveres.Sky;
        _faiths.Add(new Faith(_tongues[_folk[c]].Tongue.Name(), reveres, c, SomeYear(), parent));
        return _faiths.Count - 1;
    }
}
