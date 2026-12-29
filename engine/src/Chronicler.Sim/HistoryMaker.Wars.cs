namespace Chronicler.Sim;

// Wars, and what no one chose: plagues and eruptions.
public sealed partial class HistoryMaker
{
    private const int Memory = 80; // years a people remembers land it lost

    private readonly List<War> _wars = [], _raging = []; // all of them; those not over yet
    private readonly List<Disaster> _disasters = [];
    private readonly Dictionary<(int Loser, int Winner), int> _losses = []; // when one last took land from the other; only looked up

    private bool AtWar(int a, int b) => _raging.Exists(w => (w.Attacker == a && w.Defender == b) || (w.Attacker == b && w.Defender == a));

    // What a realm can bring to bear in cell `c`: its loyal people, their arms and ruler, spread over its borders, less far from its seat.
    private double Strength(int realm, int c)
    {
        double x = Away(c, _seats[realm]) / Reach(realm);
        return Power(realm) / (1 + x + (0.5 * x * x));
    }

    // The larger a realm, the smaller the share of its people that can gather in one place.
    private static double Muster(double people, int cells, double craft) => people / Math.Sqrt(Math.Sqrt(Math.Max(1, cells))) * (1 + (0.4 * craft));

    private double Power(int realm) => Muster(_might[realm], _sizes[realm], _craft[_seats[realm]]) * (Has(realm, Metal.Iron) ? 1.3 : 1) * (0.7 + (0.6 * _valour[realm]));

    private void Fight()
    {
        int count = _neighbours.Length; // those founded this decade wait for the next
        bool[] fighting = new bool[_realms.Count];
        for (int realm = 0; realm < count; realm++)
        {
            if (_sizes[realm] >= 3)
            {
                Declare(realm);
            }
        }
        _raging.ForEach(w => fighting[w.Attacker] = fighting[w.Defender] = true);
        foreach (int c in _land)
        {
            int realm = _ruler[c];
            if (realm < 0 || realm >= count)
            {
                continue;
            }
            int to = _rng.Pick(_near[c]);
            if (_beside[c].Length < _near[c].Length && _craft[c] >= 3 && _rng.Chance(0.05))
            {
                to = Sail(c);
            }
            if (to < 0 || _people[to] <= 0 || _ruler[to] == realm)
            {
                continue;
            }
            int foe = _ruler[to];
            if (foe < 0)
            {
                // Those no one rules join the strong next door.
                if (_people[to] < 2 * _people[c] && _rng.Chance(0.2 / (1 + _rough[to])))
                {
                    Give(to, realm, _belief[to] == _belief[c] ? 0.7 : 0.5);
                    _sizes[realm]++;
                }
            }
            else if (foe < count && fighting[realm] && fighting[foe] && _raging.Find(w => (w.Attacker == realm && w.Defender == foe) || (w.Attacker == foe && w.Defender == realm)) is War war)
            {
                Battle(war, realm, foe, c, to);
            }
        }
        foreach (War war in _raging.Where(w => _year > w.From))
        {
            // It ends when those who began it can no longer win it, or everyone is tired of it.
            if (Power(war.Attacker) < 0.9 * Power(war.Defender) || _rng.Chance(0.3))
            {
                war.To = SomeYear();
            }
        }
        _raging.RemoveAll(w => w.To < History.Years);
    }

    // Goes to war if there is enough to win, and a fair chance of winning it.
    private void Declare(int realm)
    {
        if (_raging.Exists(w => w.Attacker == realm))
        {
            return;
        }
        int seat = _seats[realm];
        int[] rivals = [.. _neighbours[realm].Where(foe => _sizes[foe] > 0 && !AtWar(realm, foe))];
        if (rivals.Length == 0)
        {
            return;
        }
        int foe = _rng.Pick(rivals);
        Metal needed = _craft[seat] < 3 ? Metal.Copper : Metal.Iron;
        (Reason Reason, double Weight)[] motives =
        [
            (Reason.Land, 2 * Math.Max(0, (_people[seat] / Fed(seat, _craft[seat])) - 0.8)),
            (Reason.Timber, _bare[seat]),
            (Reason.Metal, (((_mined[foe] & ~_mined[realm]) >> (int)needed) & 1) == 1 ? 0.4 : 0), // what it buys could be its own
            (Reason.Faith, _creed[realm] >= 0 && _creed[foe] >= 0 && _creed[realm] != _creed[foe] ? 0.5 * _piety[realm] : 0),
            (Reason.Glory, 0.6 * Math.Max(0, _valour[realm] - 0.5)),
            (Reason.Revenge, _losses.TryGetValue((realm, foe), out int when) && _year - when < Memory ? 0.4 : 0),
        ];
        double odds = Math.Min(2, Power(realm) / Math.Max(1, Power(foe)));
        if (motives.Sum(m => m.Weight) * odds * _rng.NextDouble(0.6, 1.4) > 0.85)
        {
            _wars.Add(new War(realm, foe, SomeYear(), motives.MaxBy(m => m.Weight).Reason));
            _raging.Add(_wars[^1]);
        }
    }

    // An attack from cell `c` on cell `to`.
    private void Battle(War war, int realm, int foe, int c, int to)
    {
        double dead = 0.02 * (_people[c] + _people[to]);
        (_people[c], _people[to]) = (0.98 * _people[c], 0.98 * _people[to]);
        if (Strength(realm, c) * _rng.NextDouble(0.7, 1.4) >= 1.2 * Strength(foe, to) * (1 + (0.5 * _rough[to])))
        {
            dead += 0.08 * _people[to];
            _people[to] *= 0.92;
            Give(to, realm, _belief[to] == _creed[realm] ? 0.4 : 0.2);
            _sizes[realm]++;
            _sizes[foe]--;
            _conquests[realm]++;
            war.Won += war.Attacker == realm ? 1 : -1;
            _losses[(foe, realm)] = _year;
            if (_seats[foe] == to)
            {
                int[] rest = [.. _land.Where(other => _ruler[other] == foe)];
                // Without its seat a realm goes on from its next greatest town, unless the victor is far stronger.
                if (rest.Length > 0 && Power(realm) < 2 * Power(foe))
                {
                    _seats[foe] = rest.MaxBy(other => _people[other]);
                }
                else
                {
                    foreach (int other in rest)
                    {
                        Give(other, realm, 0.2);
                    }
                    (_sizes[realm], _conquests[realm]) = (_sizes[realm] + rest.Length, _conquests[realm] + rest.Length);
                    war.Won += war.Attacker == realm ? rest.Length : -rest.Length;
                    End(foe, Fate.Conquered, realm, war.Reason);
                }
            }
        }
        war.Dead += (int)dead;
    }

    // Plagues begin where people crowd and run through crowded land; volcanoes bury what is near.
    private void Suffer()
    {
        int first = _rng.Pick(_land);
        if (_rng.Chance(_people[first] / 30_000))
        {
            var reached = new List<int> { first };
            var seen = new HashSet<int>(reached);
            double left = _rng.NextDouble(0.5, 0.85);
            for (int k = 0; k < reached.Count; k++)
            {
                reached.AddRange(_beside[reached[k]].Where(n => _rng.Chance(Math.Min(0.6, _people[n] / 3000)) && seen.Add(n)));
            }
            Strike(first, -1, reached, left);
        }
        for (int v = 0; v < _world.Volcanoes.Count; v++)
        {
            if (_rng.Chance(0.02))
            {
                int c = _world.Volcanoes[v].Region - _world.Mesh.BoundaryRegionCount;
                Strike(c, v, [c, .. _beside[c]], 0.3);
            }
        }
    }

    private void Strike(int cell, int volcano, List<int> reached, double left)
    {
        double before = reached.Sum(c => _people[c]);
        reached.ForEach(c => _people[c] *= left);
        _disasters.Add(new Disaster(SomeYear(), cell, volcano, (int)(before * (1 - left))));
    }
}
