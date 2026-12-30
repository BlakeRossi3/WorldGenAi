using Chronicler.Core.Random;
using Chronicler.Peoples;

namespace Chronicler.Sim;

// Taxes and what they pay for: soldiers for hire, who plunder when no one pays them. Who is free, and the leagues of free towns.
public sealed partial class HistoryMaker
{
    private const double Custom = 0.05; // the share of what people make that they are used to give a ruler
    private const double Pay = 2; // what a hired soldier costs a year, in livings
    private const double Coined = 3.2; // craft from which money is in use

    private readonly double[] _bound; // per cell: the share of its people who are not free
    private readonly List<Decree> _decrees = [];
    private readonly List<League> _leagues = [];

    // A decade of a realm's money, counted in livings: what one person lives on for a year.
    private void Levy(State s)
    {
        (double craft, bool war) = (_craft[s.Seat], _raging.Exists(w => Side(w, s.Number) != 0));
        // Wars are dear, and so are poor rulers. Only where someone can write is much of it ever collected.
        double due = Math.Max(0.02, Custom + (war ? 0.04 : 0) + (0.06 * (0.5 - s.Wisdom))) * Math.Clamp((craft - 1.4) / 1.4, 0.2, 1);
        s.Tax += 0.5 * (due - s.Tax);
        s.Realm.Line[^1].Tax = Math.Max(s.Realm.Line[^1].Tax, (int)Math.Round(100 * s.Tax));
        bool money = craft >= Coined && Known(Invention.Coins);
        // A court and its officials cost two in a hundred; tolls are the easiest money there is.
        s.Purse = Math.Clamp(s.Purse + (Step * ((((money ? 1 : 0.7) * s.Tax) - 0.03) * s.People + (0.15 * s.Tolls))), 0, (0.2 * s.People) + (2 * s.Tolls));
        if (s.Realm.Line[^1].Gift == Gift.Wise && !s.Laws && craft >= 2.4 && Known(Invention.Writing) && _rng.Chance(0.1))
        {
            s.Laws = true;
            Proclaim(s, Edict.Laws);
        }
        if (money && !s.Coins && s.Has(Metal.Precious))
        {
            s.Coins = true;
            Proclaim(s, Edict.Coins);
        }
        double wanted = war && money ? (0.004 * s.People) + (0.1 * s.Tolls) : 0;
        if (s.Coins && s.Purse < 0.3 * wanted * Pay * Step && _year > s.Debased && _rng.Chance(0.4 * (1 - s.Wisdom)))
        {
            // The same coins with less silver in them pay for one war, until everyone notices.
            s.Purse += 0.05 * s.People;
            s.Debased = _year + 50;
            Proclaim(s, Edict.Debased);
        }
        double hired = Math.Min(wanted, s.Purse / (Pay * Step));
        s.Purse -= hired * Pay * Step;
        if (s.Hired - hired > 300 && _rng.Chance(war ? 0.7 : 0.3))
        {
            Plunder(s, s.Hired - hired);
        }
        s.Hired = hired;
        foreach (War w in _raging.Where(w => Side(w, s.Number) != 0))
        {
            w.Hired = Math.Max(w.Hired, (int)hired);
        }
    }

    private void Proclaim(State s, Edict what) => _decrees.Add(new Decree(what, Math.Max(s.Realm.Line[^1].From, SomeYear()), s.Number, s.Realm.Line.Count - 1));

    // Soldiers no one pays live off the land they last fought over.
    private void Plunder(State s, double soldiers)
    {
        int c = _wars.FindLast(w => Side(w, s.Number) != 0 && w.Greatest is not null)?.Greatest!.Cell ?? s.Seat;
        double dead = 0;
        foreach (int n in _beside[c].Append(c))
        {
            double lost = Math.Min(0.06 * _people[n], 0.1 * soldiers);
            dead += lost;
            _people[n] -= lost;
            _loyal[n] = Math.Max(0, _loyal[n] - 0.15);
            _danger[n]++;
        }
        _disasters.Add(new Disaster(SomeYear(), c, Blow.Company, (int)dead));
    }

    // Lords bind farmers to the land the more there is of it to every hand, and the conquered first. Towns offer a way out, and once
    // much is paid in coin, so do rents.
    private void Bind()
    {
        foreach (int c in _land)
        {
            double sold = 0;
            foreach (int n in _beside[c])
            {
                sold += _market[n];
            }
            double town = Math.Min(1, (_market[c] + sold) / 2000);
            double kept = _ruler[c] < 0 || _craft[c] < 2 ? 0
                : (_realms[_ruler[c]].Realm.Order == Order.Crown ? 0.45 + (0.5 * Math.Clamp(1 - (_people[c] / Fed(c, _craft[c])), 0, 1)) + (0.3 * (1 - _loyal[c])) : 0.1)
                    * Math.Min(1, _craft[c] - 2) * (1 - (0.6 * town)) * (1 - (0.5 * Math.Max(0, _craft[c] - 4)));
            _bound[c] += 0.05 * (kept - _bound[c]);
        }
    }

    // A free town that others threaten looks for its like; a league lasts while two of them do.
    private void Ally(State s)
    {
        if (s.League is null && _danger[s.Seat] > 0.5
            && _realms.Find(o => o != s && o.Size > 0 && o.Realm.Order == Order.Republic && Away(o.Seat, s.Seat) < 250 && !AtWar(o.Number, s.Number)) is State other)
        {
            if (other.League is null)
            {
                _leagues.Add(other.League = new League(SomeYear()));
                other.League.Towns.Add(other.Number);
            }
            s.League = other.League;
            s.League.Towns.Add(s.Number);
        }
    }

    private void Leave(State s)
    {
        if (s.League is League league && league.Towns.Count(t => _realms[t].Size > 0) < 2)
        {
            league.To = Math.Max(league.From, _year);
            league.Towns.ForEach(t => _realms[t].League = null);
        }
    }

    private bool Known(Invention what) => _unknown.TrueForAll(u => u.What != what);
}
