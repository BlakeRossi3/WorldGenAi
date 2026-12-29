using Chronicler.Core.Random;

namespace Chronicler.Sim;

// Realms: how they rise, who rules them, and why their regions leave.
public sealed partial class HistoryMaker
{
    private const double RealmCraft = 1.8; // craft from which realms rise
    private const double Restless = 0.55, Risen = 0.8; // unrest at which a cell joins a rising, and at which it begins one

    private readonly Ledger _ruler;
    private readonly double[] _loyal, _unrest; // per cell: how far its people feel part of their realm, how far they want to leave it, 0 to 1
    private readonly string[] _given; // names people bear
    private readonly List<Realm> _realms = [];
    // Per realm: the cell it is ruled from; its ruler's gifts, 0 to 1, faith and last year; its cells; how many it won and ages it was first to reach.
    private readonly List<int> _seats = [], _creed = [], _dies = [], _sizes = [], _conquests = [], _learned = [];
    private readonly List<double> _wisdom = [], _valour = [], _piety = [], _might = [];
    private readonly List<double[]> _wealth = []; // per realm: what it had of each renown when it was largest
    private readonly List<int> _largest = [];
    private int[] _mined = [], _metals = []; // per realm: a bit for each metal it digs; and can buy, too
    private List<int>[] _neighbours = []; // per realm: those it borders on, by number
    private int _first = 1; // the last age anyone has reached

    private bool Has(int realm, Metal metal) => ((_metals[realm] >> (int)metal) & 1) == 1;

    // Counts realms' cells and people, finds who borders on whom, and what metal they can get: their own, or by trade in peace.
    private void Meet()
    {
        int count = _realms.Count;
        int[] own = new int[count];
        _neighbours = [.. Enumerable.Range(0, count).Select(_ => new List<int>())];
        for (int realm = 0; realm < count; realm++)
        {
            (_sizes[realm], _might[realm]) = (0, 0);
        }
        foreach (int c in _land)
        {
            int realm = _ruler[c];
            if (realm < 0)
            {
                continue;
            }
            _sizes[realm]++;
            _might[realm] += _people[c] * _loyal[c];
            foreach (int n in _beside[c])
            {
                if (_ruler[n] is int other and >= 0 && other != realm && !_neighbours[realm].Contains(other))
                {
                    _neighbours[realm].Add(other);
                }
            }
        }
        foreach (Lode lode in _lodes.Where(l => l.Opened >= 0 && _ruler[l.Cell] >= 0))
        {
            own[_ruler[lode.Cell]] |= 1 << (int)lode.Metal;
        }
        _mined = own;
        // Traders carry it on through three realms that are at peace.
        for (int k = 0; k < 3; k++)
        {
            own = [.. own.Select((mine, realm) => _neighbours[realm].Where(n => !AtWar(realm, n)).Aggregate(mine, (all, n) => all | own[n]))];
        }
        _metals = own;
    }

    private int Found(int seat, int parent, Reason reason)
    {
        _realms.Add(new Realm(_tongue.Name(), seat, SomeYear(), parent, reason));
        foreach (List<int> list in new[] { _creed, _dies, _sizes, _conquests, _learned, _largest })
        {
            list.Add(0);
        }
        foreach (List<double> list in new[] { _wisdom, _valour, _piety, _might })
        {
            list.Add(0);
        }
        _seats.Add(seat);
        _wealth.Add(new double[Enum.GetValues<Renown>().Length]);
        Crown(_realms.Count - 1, _realms[^1].Founded, Reason.None);
        return _realms.Count - 1;
    }

    // A new ruler: who it is, is luck. They keep the faith of the seat's people.
    private void Crown(int realm, int year, Reason rose)
    {
        (_wisdom[realm], _valour[realm], _piety[realm]) = (_rng.NextDouble(), _rng.NextDouble(), _rng.NextDouble());
        _creed[realm] = _belief[_seats[realm]];
        _dies[realm] = year + _rng.NextInt(3, 26) + _rng.NextInt(0, 26);
        double best = Math.Max(_wisdom[realm], Math.Max(_valour[realm], _piety[realm]));
        Gift gift = best < 0.5 ? Gift.Weak : best == _valour[realm] ? Gift.Warrior : best == _wisdom[realm] ? Gift.Wise : Gift.Pious;
        List<Ruler> line = _realms[realm].Line;
        string name = _rng.Pick(_given);
        int before = line.Count(ruler => ruler.Name == name || ruler.Name.StartsWith(name + " ", StringComparison.Ordinal));
        line.Add(new Ruler(before == 0 ? name : $"{name} {Roman(before + 1)}", year, gift, _creed[realm], rose));
    }

    private static string Roman(int n) => string.Concat(new[] { (10, "X"), (9, "IX"), (5, "V"), (4, "IV"), (1, "I") }.Select(part =>
    {
        (int times, n) = (n / part.Item1, n % part.Item1);
        return string.Concat(Enumerable.Repeat(part.Item2, times));
    }));

    private void Give(int c, int realm, double loyal)
    {
        _ruler.Set(c, _year, realm);
        (_loyal[c], _unrest[c]) = (loyal, 0);
    }

    private void Govern()
    {
        // Where the land is full, someone comes to rule it.
        foreach (int c in _land)
        {
            if (_ruler[c] < 0 && _craft[c] >= RealmCraft && _people[c] > 400 && _people[c] > 0.8 * Fed(c, _craft[c]) && _rng.Chance(0.003))
            {
                Give(c, Found(c, -1, Reason.None), 0.8);
            }
        }
        for (int realm = 0; realm < _neighbours.Length; realm++)
        {
            for (int dies = _dies[realm]; _sizes[realm] > 0 && dies < _year + Step; dies = _dies[realm])
            {
                Crown(realm, dies, Reason.None);
            }
        }
        // The most restless cell of each realm, if it has had enough.
        int[] worst = new int[_neighbours.Length];
        Array.Fill(worst, -1);
        foreach (int c in _land)
        {
            int realm = _ruler[c];
            if (realm < 0 || realm >= worst.Length)
            {
                continue;
            }
            _loyal[c] += 0.04 * (1 - _loyal[c]);
            _unrest[c] += 0.35 * (Grievances(c, realm).Sum(g => g.Weight) - _unrest[c]);
            if (_unrest[c] > Risen && (worst[realm] < 0 || _unrest[c] > _unrest[worst[realm]]))
            {
                worst[realm] = c;
            }
        }
        for (int realm = 0; realm < worst.Length; realm++)
        {
            if (worst[realm] >= 0)
            {
                Rise(realm, worst[realm]);
            }
            Prosper(realm);
        }
    }

    // What the people of a cell hold against the realm that rules them.
    private (Reason Reason, double Weight)[] Grievances(int c, int realm) =>
    [
        (Reason.Hunger, 2.5 * _hungry[c]),
        (Reason.Timber, 0.3 * _bare[c]),
        (Reason.Distance, 0.5 * Away(c, _seats[realm]) / Reach(realm)),
        (Reason.Faith, _belief[c] >= 0 && _creed[realm] >= 0 && _belief[c] != _creed[realm] ? 0.2 + (0.3 * _piety[realm]) : 0),
        (Reason.Conquest, 0.4 * (1 - _loyal[c])),
        (Reason.Misrule, 0.8 * (0.5 - _wisdom[realm])),
    ];

    // How far from its seat a realm can rule, map units: a road, a horse and a written order carry further.
    private double Reach(int realm) => 50 + (45 * _craft[_seats[realm]]);

    // A rising: the restless country around `c` leaves for a realm of its own; or if the seat is part of it, the ruler falls, and over hunger the realm.
    private void Rise(int realm, int c)
    {
        var rebels = new List<int> { c };
        var seen = new HashSet<int>(rebels);
        for (int k = 0; k < rebels.Count; k++)
        {
            rebels.AddRange(_beside[rebels[k]].Where(n => _ruler[n] == realm && _unrest[n] > Restless && seen.Add(n)));
        }
        Reason reason = rebels.SelectMany(cell => Grievances(cell, realm)).GroupBy(g => g.Reason).MaxBy(g => g.Sum(x => x.Weight))!.Key;
        if (seen.Contains(_seats[realm]))
        {
            if (reason == Reason.Hunger && rebels.Count * 2 > _sizes[realm])
            {
                foreach (int cell in _land.Where(cell => _ruler[cell] == realm))
                {
                    Give(cell, -1, 0);
                }
                End(realm, Fate.Collapsed, -1, reason);
                return;
            }
            Crown(realm, SomeYear(), reason);
            rebels.ForEach(cell => _unrest[cell] *= 0.4);
        }
        else if (rebels.Count < 4 || Muster(rebels.Sum(cell => _people[cell]), rebels.Count, _craft[c]) < Strength(realm, c))
        {
            rebels.ForEach(cell => (_unrest[cell], _people[cell]) = (0.2, 0.95 * _people[cell])); // too weak: put down
        }
        else
        {
            int born = Found(rebels.MaxBy(cell => _people[cell]), realm, reason);
            rebels.ForEach(cell => Give(cell, born, 0.9));
            _sizes[born] = rebels.Count;
            _sizes[realm] -= rebels.Count;
        }
    }

    private void End(int realm, Fate fate, int by, Reason why)
    {
        Realm gone = _realms[realm];
        (gone.Ended, gone.Fate, gone.By, gone.Why) = (Math.Max(gone.Founded, SomeYear()), fate, by, why);
        _sizes[realm] = 0;
        foreach (War war in _raging.Where(w => w.Attacker == realm || w.Defender == realm))
        {
            war.To = Math.Max(war.From, gone.Ended);
        }
        _raging.RemoveAll(w => w.Attacker == realm || w.Defender == realm);
    }

    // Notes what a realm has at its largest.
    private void Prosper(int realm)
    {
        if (_sizes[realm] <= 1.1 * _largest[realm])
        {
            return;
        }
        _largest[realm] = _sizes[realm];
        double[] wealth = _wealth[realm];
        Array.Clear(wealth);
        foreach (int c in _land.Where(c => _ruler[c] == realm))
        {
            Worldgen.Biome biome = _world.Biomes[_world.RegionOfCell(c)];
            double share = 1.0 / _sizes[realm];
            wealth[(int)Renown.Grain] += share * _soil[c];
            wealth[(int)Renown.Herds] += share * (biome is Worldgen.Biome.Grassland or Worldgen.Biome.Savanna or Worldgen.Biome.Tundra ? 1.1 : 0);
            wealth[(int)Renown.Seafaring] += share * (_beside[c].Length < _near[c].Length ? 1.2 : 0);
            wealth[(int)Renown.Timber] += share * (_trees[c] > 3.5 * TreesPerTimber * Area ? 0.8 : 0);
        }
        foreach (Lode lode in _lodes.Where(l => l.Opened >= 0 && _ruler[l.Cell] == realm))
        {
            wealth[(int)(lode.Metal switch { Metal.Copper => Renown.Bronze, Metal.Iron => Renown.Iron, _ => Renown.Treasure })] += (lode.Metal == Metal.Precious ? 100.0 : 50.0) / (10 + _sizes[realm]);
        }
    }

    // What each realm is remembered for.
    private void Remember()
    {
        for (int realm = 0; realm < _realms.Count; realm++)
        {
            double[] wealth = _wealth[realm];
            wealth[(int)Renown.War] = 2.0 * _conquests[realm] / (20 + _largest[realm]);
            wealth[(int)Renown.Learning] = 2 * _learned[realm];
            Realm r = _realms[realm];
            wealth[(int)Renown.Faith] = _faiths.Any(f => f.Founded >= r.Founded && f.Founded < r.Ended && Away(f.Cell, r.Seat) < 40) ? 1.4 : 0;
            r.Renown = (Renown)Array.IndexOf(wealth, wealth.Max());
        }
    }
}
