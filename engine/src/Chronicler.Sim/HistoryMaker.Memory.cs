namespace Chronicler.Sim;

// What a country remembers (TIME-065, D-086): pilgrims on the way to where their faith began, and old works that later people take the stones of.
public sealed partial class HistoryMaker
{
    private const double Stay = 1 / 25.0; // of a year's living: what a pilgrim spends there
    private const double Devout = 0.0004, Bound = 0.0003; // of a realm's people, those at work on its holy place and on its castle
    private static readonly double[] Holy = [3000, 12000, 80000], Strong = [1000, 4000, 12000]; // years of work a greater form takes
    private static readonly int[] Least = [40, 70, 120]; // years it takes at least

    // How many go to where each faith began in a year: one in fifty of those who live there, half as many from 100 units off. The place lives off them,
    // and its rulers build where many come.
    private void Pilgrimage(double[] income)
    {
        double[] come = new double[_faiths.Count];
        foreach (int c in _land.Where(c => _belief[c] >= 0 && _craft[c] >= 2))
        {
            come[_belief[c]] += 0.02 * _people[c] / (1 + (Away(c, _faiths[_belief[c]].Cell) / 100));
        }
        for (int f = 0; f < come.Length; f++)
        {
            int holy = _faiths[f].Cell;
            if (_people[holy] <= 0)
            {
                continue;
            }
            income[holy] += Stay * come[f];
            _faiths[f].Crowds[_year / History.Frame] = (int)come[f];
            if (come[f] > 2000 && _ruler[holy] >= 0 && _realms[_ruler[holy]] is State s && s.Creed == f && !_monuments.Exists(m => m.What == Work.Temple && m.Cell == holy && m.Robbed == 0))
            {
                _monuments.Add(new Monument(Work.Temple, Math.Max(s.Realm.Line[^1].From, SomeYear()), holy, s.Number, s.Realm.Line.Count - 1));
            }
        }
    }

    // Great works grow over generations (D-100). A realm's people work on one holy place of its faith and on one castle at a time, for wages, for their
    // lord or for their souls; pilgrims leave something too. Each greater form takes so many years of work, and what falls to others waits for someone to go on.
    private void Enlarge()
    {
        var sites = new Dictionary<(int, Work), (Monument Site, double Worth)>();
        foreach (Monument work in _monuments.Where(m => m.What is Work.Temple or Work.Fort && m.Robbed == 0 && m.Greater.Count < Holy.Length && _ruler[m.Cell] >= 0))
        {
            State s = _realms[_ruler[work.Cell]];
            bool holy = work.What == Work.Temple;
            if (_craft[work.Cell] < (holy ? 2.5 : 4) || (holy && _realms[work.Realm].Realm.Line[work.Ruler].Faith != s.Creed))
            {
                continue;
            }
            // Where most pilgrims come; where most armies come, or the ruler lives near.
            double worth = holy ? 1 + Gifts(work, s) : 1 + _danger[work.Cell] + (work.Cell == s.Seat || _beside[work.Cell].Contains(s.Seat) ? 5 : 0);
            worth += work.Greater.Count; // rather go on than begin
            if (!sites.TryGetValue((s.Number, work.What), out var other) || worth > other.Worth)
            {
                sites[(s.Number, work.What)] = (work, worth);
            }
        }
        foreach (Monument work in _monuments)
        {
            if (_ruler[work.Cell] is not (int k and >= 0) || !sites.TryGetValue((k, work.What), out var site) || site.Site != work)
            {
                continue;
            }
            State s = _realms[k];
            work.Labour += Step * (work.What == Work.Temple ? (Devout * (0.5 + s.Piety) * s.People) + Gifts(work, s) : Bound * (0.5 + s.Valour) * s.People);
            int form = work.Greater.Count;
            if (work.Labour > (work.What == Work.Temple ? Holy : Strong)[form] && _year - work.Last > Least[form])
            {
                work.Labour = 0;
                work.Greater.Add(SomeYear());
            }
        }
        double Gifts(Monument work, State s) => s.Creed >= 0 && _faiths[s.Creed].Cell == work.Cell ? 0.5 * Stay * _faiths[s.Creed].Crowds[_year / History.Frame] : 0;
    }

    // Cut stone lies ready where a temple's faith has gone or no one mans a fort any more.
    private void Rob()
    {
        foreach (Monument work in _monuments.Where(m => m.Robbed == 0 && _people[m.Cell] > 1500))
        {
            bool left = work.What == Work.Temple ? _craft[work.Cell] >= 2 && _year - work.Last > 50 && _belief[work.Cell] != _realms[work.Realm].Realm.Line[work.Ruler].Faith
                : work.What == Work.Fort && _craft[work.Cell] >= 4 && _year - work.Last > 300 * (1 + work.Greater.Count);
            work.Robbed = left && _rng.Chance(0.25) ? SomeYear() : 0;
        }
    }
}
