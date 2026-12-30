namespace Chronicler.Sim;

// What a country remembers (TIME-065, D-086): pilgrims on the way to where their faith began, and old works that later people take the stones of.
public sealed partial class HistoryMaker
{
    private const double Stay = 1 / 25.0; // of a year's living: what a pilgrim spends there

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

    // Cut stone lies ready where a temple's faith has gone or no one mans a fort any more.
    private void Rob()
    {
        foreach (Monument work in _monuments.Where(m => m.Robbed == 0 && _people[m.Cell] > 1500))
        {
            bool left = work.What == Work.Temple ? _craft[work.Cell] >= 2 && _belief[work.Cell] != _realms[work.Realm].Realm.Line[work.Ruler].Faith
                : work.What == Work.Fort && _craft[work.Cell] >= 4 && _year - work.Year > 300;
            work.Robbed = left && _rng.Chance(0.25) ? SomeYear() : 0;
        }
    }
}
