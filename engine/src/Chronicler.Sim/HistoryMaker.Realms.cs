using Chronicler.Core.Random;
using Chronicler.Peoples;

namespace Chronicler.Sim;

// Realms: how they rise, who rules them, and why their regions leave.
public sealed partial class HistoryMaker
{
    private const double RealmCraft = 1.8; // craft from which realms rise
    private const double Restless = 0.55, Risen = 0.8; // unrest at which a cell joins a rising, and at which it begins one

    private static readonly Reason[] Grievances = [Reason.Hunger, Reason.Timber, Reason.Distance, Reason.Faith, Reason.Tongue, Reason.Conquest, Reason.Throne, Reason.Misrule, Reason.Taxes, Reason.Bondage];

    private readonly Ledger _ruler;
    private readonly double[] _loyal, _unrest; // per cell: how far its people feel part of their realm, how far they want to leave it, 0 to 1
    private readonly bool[] _walled; // per cell: whether a ruler had walls built there
    private readonly double[] _danger; // per cell: how often it was attacked of late
    private readonly List<State> _realms = [];
    private readonly List<Bond> _bonds = [];
    private readonly List<Monument> _monuments = [];
    private readonly List<Revolt> _revolts = [];
    private readonly Dictionary<(int, int), int> _wed = []; // when two houses last married, the lower number first; only looked up

    // A realm as it stands.
    private sealed class State(Realm realm, int number)
    {
        public readonly Realm Realm = realm;
        public readonly int Number = number;
        public readonly double[] Wealth = new double[Enum.GetValues<Renown>().Length]; // what it had of each renown when it was largest
        public readonly List<int> Neighbours = [];
        public int Seat = realm.Seat; // the cell it is ruled from
        public int Latest = realm.Founded; // the year of what happened to it last
        public int Creed, Dies; // its ruler's faith and last year
        public Death How;
        public bool Falls; // whether its ruler will fall in this decade's next battle
        public double Wisdom, Valour, Piety, Honour; // the ruler's gifts, and how much their word is worth, 0 to 1
        public readonly SortedDictionary<int, Tie> Ties = []; // what they feel for the rulers of others
        public int Start; // its cells when they came to rule, and its tolls
        public double Fair;
        public int Size, Largest, Conquests, Learned; // its cells, now and at most; how many it won; what it found out first
        public double People, Might, Horse, Tolls, Starved; // those in it; those loyal to it; the share of it that is grass; who live off its trade; who died of hunger lately
        public int Mined, Metals; // a bit for each metal it digs; and can buy, too
        public int Contested = -1, Hungry = -1000; // until when its throne is in dispute; when it last starved
        public int Built = -1, Roads; // the last of its rulers who had something built; its great roads
        public bool Library, Laws, Coins; // whether it has them; coins of its own
        public double Tax, Purse, Hired; // the share it takes of what its people make; what it has saved, in livings; its soldiers for hire
        public int Debased; // until when its people remember what was done to their coins
        public League? League;
        public Bond? Bond; // the tribute it pays

        public bool Has(Metal metal) => ((Metals >> (int)metal) & 1) == 1;

        // How well its people learn to use a metal: what is bought is dear. Kingdoms have been built with stone, castles hardly.
        public double Ease(Metal metal) => ((Mined >> (int)metal) & 1) == 1 ? 1 : Has(metal) ? 0.45 : metal == Metal.Copper ? 0.35 : 0.15;
    }

    // Counts realms' cells and people, finds who borders on whom, and what metal they can get: their own, or by trade.
    private void Meet()
    {
        foreach (State s in _realms)
        {
            (s.Size, s.People, s.Might, s.Horse, s.Tolls, s.Mined) = (0, 0, 0, 0, 0, 0);
            s.Neighbours.Clear();
        }
        foreach (int c in _land)
        {
            _supply[c] = _market[c];
            if (_ruler[c] < 0)
            {
                continue;
            }
            State s = _realms[_ruler[c]];
            s.Size++;
            s.People += _people[c];
            s.Might += _people[c] * _loyal[c];
            s.Horse += _graze[c];
            s.Tolls += _market[c];
            foreach (int n in _beside[c])
            {
                if (_ruler[n] is int other and >= 0 && other != s.Number && !s.Neighbours.Contains(other))
                {
                    s.Neighbours.Add(other);
                }
            }
        }
        foreach (Lode lode in _lodes.Where(l => l.Opened >= 0 && _ruler[l.Cell] >= 0))
        {
            _realms[_ruler[lode.Cell]].Mined |= 1 << (int)lode.Metal;
        }
        foreach (State s in _realms.Where(s => s.Size > 0))
        {
            s.Metals = s.Mined | _sold[s.Seat];
            s.Horse /= s.Size;
            // Taxes feed a court, its craftsmen and markets: 5,000 for a realm of 100,000, 24,000 for one of a million.
            double root = Math.Sqrt(s.People);
            _supply[s.Seat] += 1.83 * root * Math.Sqrt(Math.Sqrt(Math.Sqrt(root * root * root))) * Math.Clamp((_craft[s.Seat] - 1.5) / 2.5, 0, 1);
        }
    }

    private readonly Pcg32 _moves; // whether rulers move their seat

    private State Found(int seat, int parent, Reason reason)
    {
        string name;
        do
        {
            name = _tongues[_folk[seat]].Tongue.Name();
        }
        while (_realms.Exists(r => r.Realm.Name == name));
        var s = new State(new Realm(name, seat, _folk[seat], parent < 0 ? SomeYear() : Date(SomeYear(), _realms[parent]), parent, reason), _realms.Count);
        _realms.Add(s);
        Crown(s, s.Realm.Founded, Kin.None, Reason.None);
        return s;
    }

    // A new ruler: who it is, is luck, though children take after their parents. They keep the faith of the seat's people.
    private void Crown(State s, int year, Kin kin, Reason rose, Child? heir = null, int parent = -1)
    {
        double Gifted(double before, double own) => kin == Kin.Child && _heart.Chance(0.35) ? before : own;
        (s.Wisdom, s.Valour, s.Piety, s.Honour) = (Gifted(s.Wisdom, _rng.NextDouble()), Gifted(s.Valour, _rng.NextDouble()), Gifted(s.Piety, _rng.NextDouble()), Gifted(s.Honour, _heart.NextDouble()));
        s.Creed = _belief[s.Seat];
        Cool(s, kin switch { Kin.Child => 0.9, Kin.Sibling => 0.85, Kin.Cousin => 0.7, _ => 0.4 });
        List<Ruler> line = s.Realm.Line;
        int age = heir is not null ? year - heir.Born : kin switch { Kin.Sibling => Math.Clamp(year - line[^1].Born + _rng.NextInt(-15, 16), 16, 60), Kin.Cousin => _rng.NextInt(16, 50), Kin.Chosen => _rng.NextInt(38, 62), _ => _rng.NextInt(24, 45) };
        if (age < 16)
        {
            s.Wisdom *= 0.5; // others rule for a child
            s.Valour *= 0.5;
        }
        (s.How, s.Dies) = (Death.Natural, year + Math.Max(1, 24 + _rng.NextInt(31) + _rng.NextInt(31) - age));
        // Each year one ruler in a hundred is murdered, and more die of a fever or a fall.
        for (int y = year + 1; y < s.Dies; y++)
        {
            double luck = _rng.NextDouble();
            if (luck < 0.035)
            {
                (s.How, s.Dies) = (luck < 0.01 ? Death.Murder : Death.Natural, y);
            }
        }
        if (heir is not null)
        {
            heir.Died = s.Dies;
        }
        double best = Math.Max(s.Wisdom, Math.Max(s.Valour, s.Piety));
        Gift gift = best < 0.5 ? Gift.Weak : best == s.Valour ? Gift.Warrior : best == s.Wisdom ? Gift.Wise : Gift.Pious;
        string name = _rng.Pick(_tongues[s.Realm.Folk].Given);
        int before = line.Count(ruler => ruler.Name == name || ruler.Name.StartsWith(name + " ", StringComparison.Ordinal));
        line.Add(new Ruler(before == 0 ? name : $"{name} {Roman(before + 1)}", year, year - age, kin, gift, s.Creed, rose) { Parent = parent });
        if (kin != Kin.Chosen)
        {
            Bear(line[^1]);
        }
    }

    private static string Roman(int n) => string.Concat(new[] { (10, "X"), (9, "IX"), (5, "V"), (4, "IV"), (1, "I") }.Select(part =>
    {
        (int times, n) = (n / part.Item1, n % part.Item1);
        return string.Concat(Enumerable.Repeat(part.Item2, times));
    }));

    private int Since(Dictionary<(int, int), int> when, int a, int b) => when.TryGetValue((Math.Min(a, b), Math.Max(a, b)), out int year) ? _year - year : 1000;

    private void Join(State s, State to, int year)
    {
        foreach (int c in _land.Where(c => _ruler[c] == s.Number))
        {
            Give(c, to.Number, Math.Min(0.6, _loyal[c]));
            to.Size++;
        }
        End(s, Fate.Joined, to, Reason.Throne, year);
    }

    private void Give(int c, int realm, double loyal)
    {
        _ruler.Set(c, _year, realm);
        (_loyal[c], _unrest[c]) = (loyal, 0);
    }

    private void Govern()
    {
        int count = _realms.Count;
        // Where the land is full, someone comes to rule it.
        foreach (int c in _land)
        {
            if (_ruler[c] < 0 && _craft[c] >= RealmCraft && _people[c] > 200 && _people[c] > 0.8 * Fed(c, _craft[c]) && _rng.Chance(0.003))
            {
                Give(c, Found(c, -1, Reason.None).Number, 0.8);
            }
        }
        for (int k = 0; k < count; k++)
        {
            State s = _realms[k];
            while (s.Size > 0 && s.Dies < _year + Step)
            {
                Succeed(s, s.Dies, s.How);
            }
            if (s.Size > 0)
            {
                Reign(s);
            }
            if (s.Size > 0)
            {
                Levy(s);
            }
        }
        // The most restless cell of each realm, if it has had enough.
        int[] worst = new int[count];
        Array.Fill(worst, -1);
        foreach (int c in _land)
        {
            if (_ruler[c] < 0 || _ruler[c] >= count)
            {
                continue;
            }
            State s = _realms[_ruler[c]];
            _loyal[c] += 0.04 * (1 - _loyal[c]);
            double held = 0;
            foreach (Reason reason in Grievances)
            {
                held += Grievance(c, s, reason);
            }
            _unrest[c] += 0.35 * (held - _unrest[c]);
            if (_unrest[c] > Risen && (worst[s.Number] < 0 || _unrest[c] > _unrest[worst[s.Number]]))
            {
                worst[s.Number] = c;
            }
            // Forts go up where trouble keeps coming.
            if (_danger[c] > 2 && !_walled[c] && _craft[c] >= 2.5 && _rng.Chance(0.15 * s.Wisdom))
            {
                _walled[c] = true;
                _monuments.Add(new Monument(Work.Fort, Date(SomeYear(), s), c, s.Number, s.Realm.Line.Count - 1));
            }
        }
        for (int k = 0; k < count; k++)
        {
            if (worst[k] >= 0)
            {
                Rise(_realms[k], worst[k]);
            }
            Prosper(_realms[k]);
        }
    }

    // A decade of a realm's own affairs.
    private void Reign(State s)
    {
        int seat = s.Seat;
        bool port = _beside[seat].Length < _near[seat].Length;
        // Once there are strongholds, merchants may throw out their chiefs, and priests may rule where faith made the realm.
        if (_craft[seat] >= 3 && s.Realm.Order == Order.Crown && s.Size < 40 && _rng.Chance(s.Realm.Reason == Reason.Faith ? 0.1 : _open.ContainsKey(seat) ? 0.15 : 0))
        {
            s.Realm.Order = s.Realm.Reason == Reason.Faith ? Order.Temple : Order.Republic;
        }
        if (s.Starved > Math.Max(3000, 0.08 * s.People) && _year - s.Hungry > 50)
        {
            s.Hungry = _year;
            _disasters.Add(new Disaster(Date(SomeYear(), s), seat, Blow.Famine, (int)s.Starved));
        }
        s.Starved = 0;
        if (s.Realm.Order == Order.Republic)
        {
            Ally(s);
        }
        if (s.Realm.Line[^1].Aim == Aim.None)
        {
            Dream(s);
            if (s.Realm.Line[^1].Target is int target and >= 0)
            {
                Date(s.Realm.Line[^1].From, _realms[target]);
            }
        }
        Cool(s, 0.95);
        Marry(s);
        Resettle(s);
        // Tribute is paid while the lord is much the stronger; after long enough the two are one realm.
        if (s.Bond is Bond bond)
        {
            State lord = _realms[bond.Lord];
            if (Power(s) > 0.8 * Power(lord))
            {
                Free(s, Date(SomeYear(), s, lord));
            }
            else if (_year - bond.From > 60 && s.Creed == lord.Creed && s.Neighbours.Contains(bond.Lord) && _rng.Chance(0.06))
            {
                Join(s, lord, SomeYear());
                return;
            }
        }
        // A gifted ruler of many people leaves something behind.
        if (s.Built < s.Realm.Line.Count - 1 && (s.Realm.Line[^1].Gift != Gift.Weak || s.Realm.Line[^1].Aim == Aim.Build) && _rng.Chance(Math.Min(0.12, s.People / 2_000_000) * (s.Realm.Line[^1].Aim == Aim.Build ? 5 : 1)))
        {
            double craft = _craft[seat];
            // Where the busiest of its rivers in dry country could water more than it does.
            int river = _land.Where(c => _ruler[c] == s.Number && _watered[c] && River(c) && _beside[c].Any(to => _thirsty[to])).DefaultIfEmpty(-1).MaxBy(c => c < 0 ? 0 : _people[c]);
            Work what = craft < 2.5 && river < 0 ? Work.Stones : s.Realm.Line[^1].Gift switch
            {
                Gift.Pious => Work.Temple,
                Gift.Warrior => Work.Walls,
                _ => river >= 0 ? Work.Canal : port && _rng.Chance(0.4) ? Work.Harbour : craft > 3 && !s.Library && _rng.Chance(0.4) ? Work.Library : Work.Road,
            };
            Build(s, what, Date(SomeYear(), s), what == Work.Canal ? river : seat);
        }
        Achieve(s);
    }

    private void Build(State s, Work what, int year, int cell)
    {
        s.Built = s.Realm.Line.Count - 1;
        _monuments.Add(new Monument(what, year, cell, s.Number, s.Built));
        switch (what)
        {
            case Work.Walls:
                _walled[s.Seat] = true;
                break;
            case Work.Temple:
                foreach (int c in _beside[s.Seat].Where(c => _ruler[c] == s.Number))
                {
                    _loyal[c] = 1;
                }
                break;
            case Work.Canal:
                foreach (int c in _beside[cell].Where(c => _thirsty[c]))
                {
                    (_soil[c], _watered[c], _thirsty[c]) = (Math.Max(_soil[c], 0.8 * _soil[cell]), true, false);
                }
                break;
            case Work.Library:
                s.Library = true;
                break;
            case Work.Road:
                s.Roads++;
                break;
            default:
                break;
        }
    }

    private static void Settle(State s, int seat, int year, Reason why)
    {
        s.Seat = seat;
        s.Realm.Seats.Add(new Move(Date(year, s), seat, why));
    }

    // A new ruler with a will of their own may rule from another great town: one that armies do not reach, or nearer to most of the people, or richer.
    private void Resettle(State s)
    {
        Ruler ruler = s.Realm.Line[^1];
        if (s.Size < 8 || s.Realm.Order != Order.Crown || ruler.Gift == Gift.Weak || ruler.From < _year - Step || _craft[s.Seat] < 2 || !_moves.Chance(0.2))
        {
            return;
        }
        int[] land = [.. _land.Where(c => _ruler[c] == s.Number)];
        double Off(int seat) => land.Sum(c => _people[c] * Away(c, seat));
        foreach (int c in land.Where(c => c != s.Seat && _people[c] > 0.5 * _people[s.Seat]).OrderByDescending(c => _people[c]).Take(5))
        {
            Reason why = _danger[s.Seat] > 1 && _danger[c] < 0.3 ? Reason.Safety
                : Off(c) < 0.7 * Off(s.Seat) ? Reason.Distance
                : _market[c] > 2 * _market[s.Seat] && _people[c] > _people[s.Seat] ? Reason.Trade : Reason.None;
            if (why != Reason.None)
            {
                Settle(s, c, SomeYear(), why);
                return;
            }
        }
    }

    private void Free(State s, int year)
    {
        Date(s.Bond!.To = year, s);
        Date(year, _realms[s.Bond.Lord]);
        s.Bond = null;
    }

    // What the people of a cell hold against the realm that rules them.
    private double Grievance(int c, State s, Reason reason) => reason switch
    {
        Reason.Hunger => 2.5 * _hungry[c],
        Reason.Timber => 0.3 * _bare[c],
        Reason.Distance => 0.5 * Away(c, s.Seat) / Reach(s),
        Reason.Faith => _belief[c] >= 0 && s.Creed >= 0 && _belief[c] != s.Creed ? 0.25 + (0.35 * s.Piety) : 0,
        Reason.Tongue => _folk[c] != s.Realm.Folk ? 0.2 : 0,
        Reason.Conquest => 0.4 * (1 - _loyal[c]),
        Reason.Throne => _year < s.Contested ? 0.3 : 0,
        Reason.Misrule => (s.Realm.Order == Order.Republic ? 0.4 : 0.8) * (0.5 - s.Wisdom) * (s.Laws ? 0.6 : 1),
        // Merchants have the most to lose, and some to pay soldiers with.
        Reason.Taxes => (4 * (s.Tax - Custom)) + (_year < s.Debased ? 0.15 : 0) + (_open.ContainsKey(c) ? 5 * s.Tax : 0),
        Reason.Bondage => 1.2 * Math.Max(0, _bound[c] - 0.45),
        _ => 0,
    };

    // How far from its seat a realm can rule, map units: a road, a horse and a written order carry further.
    private double Reach(State s) => (50 + (45 * _craft[s.Seat])) * (s.Realm.Order == Order.Republic ? 0.7 : 1) * (1 + (0.3 * s.Horse) + Math.Min(0.3, 0.1 * s.Roads));

    // A rising: the restless country around `c` leaves for a realm of its own; or if the seat is part of it, the ruler falls, and over hunger the realm.
    private void Rise(State s, int c)
    {
        var rebels = new List<int> { c };
        var seen = new HashSet<int>(rebels);
        for (int k = 0; k < rebels.Count; k++)
        {
            rebels.AddRange(_beside[rebels[k]].Where(n => _ruler[n] == s.Number && _unrest[n] > Restless && seen.Add(n)));
        }
        Reason reason = Grievances.MaxBy(g => rebels.Sum(cell => Grievance(cell, s, g)));
        bool town = _open.ContainsKey(c) && _craft[c] >= 3;
        if (seen.Contains(s.Seat))
        {
            if (reason == Reason.Hunger && rebels.Count * 2 > s.Size)
            {
                foreach (int cell in _land.Where(cell => _ruler[cell] == s.Number))
                {
                    Give(cell, -1, 0);
                }
                End(s, Fate.Collapsed, null, reason, SomeYear());
                return;
            }
            int year = Date(SomeYear(), s);
            s.Realm.Line[^1].Death = Death.Overthrown;
            Retire(s, year, false);
            Crown(s, year, s.Realm.Order == Order.Crown ? Kin.None : Kin.Chosen, reason);
            s.Contested = -1;
            rebels.ForEach(cell => _unrest[cell] *= 0.4);
        }
        else if ((rebels.Count < 4 && !town) || Muster(rebels.Sum(cell => _people[cell] + (20 * _market[cell])), rebels.Count, _craft[c]) < Strength(s, c))
        {
            // Too weak: put down, as most are.
            double dead = 0.015 * rebels.Sum(cell => _people[cell]);
            rebels.ForEach(cell => (_unrest[cell], _people[cell]) = (0.2, 0.985 * _people[cell]));
            if (dead > 500)
            {
                _revolts.Add(new Revolt(Date(SomeYear(), s), c, s.Number, reason, (int)dead));
            }
        }
        else
        {
            State born = Found(town ? c : rebels.MaxBy(cell => _people[cell]), s.Number, reason);
            Feel(born, s.Number, -0.5, Wrong.Rule);
            Feel(s, born.Number, -0.5, Wrong.Rebellion);
            born.Realm.Order = town && rebels.Count < 10 ? Order.Republic : Order.Crown;
            foreach (int cell in rebels)
            {
                Give(cell, born.Number, 0.9);
                _bound[cell] *= 0.5;
            }
            born.Size = rebels.Count;
            s.Size -= rebels.Count;
        }
    }

    private void End(State s, Fate fate, State? by, Reason why, int year)
    {
        Realm gone = s.Realm;
        (gone.Ended, gone.Fate, gone.By, gone.Why) = (Date(year, s), fate, by?.Number ?? -1, why);
        if (by is not null)
        {
            Date(gone.Ended, by);
        }
        s.Size = 0;
        _supply[s.Seat] = 0;
        Leave(s);
        foreach (State vassal in _realms.Where(v => v.Bond is Bond bond && (v == s || bond.Lord == s.Number)))
        {
            Free(vassal, gone.Ended);
        }
        foreach (War war in _raging.Where(w => w.Attacker == s.Number || w.Defender == s.Number))
        {
            Date(war.To = gone.Ended, _realms[war.Attacker]);
            Date(war.To, _realms[war.Defender]);
        }
        _raging.RemoveAll(w => w.To < History.Years);
    }

    // Notes what a realm has at its largest.
    private void Prosper(State s)
    {
        if (s.Size <= 1.1 * s.Largest)
        {
            return;
        }
        s.Largest = s.Size;
        Array.Clear(s.Wealth);
        double share = 1.0 / s.Size;
        foreach (int c in _land.Where(c => _ruler[c] == s.Number))
        {
            s.Wealth[(int)Renown.Grain] += share * _soil[c];
            s.Wealth[(int)Renown.Herds] += share * 1.1 * _graze[c];
            s.Wealth[(int)Renown.Seafaring] += share * (_beside[c].Length < _near[c].Length ? 1.2 : 0);
            s.Wealth[(int)Renown.Trade] += _market[c] / (0.15 * s.People);
            s.Wealth[(int)Renown.Timber] += share * (_trees[c] > 3.5 * TreesPerTimber * Area ? 0.8 : 0);
        }
        foreach (Lode lode in _lodes.Where(l => l.Opened >= 0 && l.Metal != Metal.Coal && _ruler[l.Cell] == s.Number))
        {
            s.Wealth[(int)(lode.Metal switch { Metal.Copper => Renown.Bronze, Metal.Iron => Renown.Iron, _ => Renown.Treasure })] += (lode.Metal is Metal.Precious or Metal.Gems ? 100.0 : 50.0) / (10 + s.Size);
        }
    }

    // What each realm is remembered for.
    private void Remember()
    {
        foreach (State s in _realms)
        {
            Realm r = s.Realm;
            s.Wealth[(int)Renown.War] = 2.0 * s.Conquests / (20 + s.Largest);
            s.Wealth[(int)Renown.Learning] = (0.7 * s.Learned) + (s.Library ? 0.5 : 0);
            s.Wealth[(int)Renown.Faith] = _faiths.Any(f => f.Founded >= r.Founded && f.Founded < r.Ended && Away(f.Cell, r.Seat) < 40) ? 1.4 : 0;
            r.Renown = (Renown)Array.IndexOf(s.Wealth, s.Wealth.Max());
        }
    }
}
