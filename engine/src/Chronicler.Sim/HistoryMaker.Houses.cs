using Chronicler.Core.Random;
using Chronicler.Geometry;

namespace Chronicler.Sim;

// Ruling houses (TIME-060, D-085): who is born, who lives, whom they marry, and so who follows whom. Stream "houses".
public sealed partial class HistoryMaker
{
    private readonly Pcg32 _cradle;

    // The children a ruler will have if they live to: from their twenties on, every two to four years, for some twenty years. One marriage in six stays childless.
    private void Bear(Ruler ruler)
    {
        if (_cradle.Chance(1 / 6.0))
        {
            return;
        }
        for (int age = _cradle.NextInt(20, 28), last = age + _cradle.NextInt(16, 23); age < last; age += _cradle.NextInt(2, 5))
        {
            // Of a hundred born, 27 die in their first year and 49 before they are 15; then 12 in a thousand each year, until they are old (ages in history.ts).
            double luck = _cradle.NextDouble();
            int lives = luck < 0.27 ? 0 : luck < 0.49 ? _cradle.NextInt(1, 15) : 45 + _cradle.NextInt(20) + _cradle.NextInt(20);
            for (int y = 15; y < lives; y++)
            {
                lives = _cradle.Chance(0.012) ? y : lives;
            }
            ruler.Brood.Add(new Child(ruler.Born + age) { Died = ruler.Born + age + lives });
        }
    }

    // A realm's last ruler rules no more: no more children are told of, and they lived until then at least.
    private static void Retire(State s, int year, bool dead)
    {
        List<Ruler> line = s.Realm.Line;
        Ruler last = line[^1];
        last.Brood.RemoveAll(child => child.Born > year);
        if (last.Parent >= 0 && line[last.Parent].Brood.Find(child => child.Born == last.Born) is Child self)
        {
            self.Died = dead ? year : Math.Max(self.Died, year);
        }
    }

    // A ruler is gone, killed in battle by the realm `by` or otherwise. Who follows: their eldest living child; or first a grown brother or sister, if the
    // child is not grown and no law says otherwise yet; else some cousin. Those passed over, and those far off, make for dispute. Where no one is left, a ruler who married into the house may inherit it all.
    private void Succeed(State s, int year, Death how, int by = -1)
    {
        year = Date(year, s);
        List<Ruler> line = s.Realm.Line;
        Ruler last = line[^1];
        last.Death = how;
        Retire(s, year, true);
        if (by >= 0)
        {
            last.By = by;
            Feel(s, by, -0.5, Wrong.Slain);
        }
        if (last.Gift == Gift.Warrior && _craft[s.Seat] < 3.4 && _rng.Chance(0.06))
        {
            Build(s, Work.Mound, year, s.Seat);
        }
        if (s.Realm.Order != Order.Crown)
        {
            Crown(s, year, Kin.Chosen, Reason.None);
            Blamed();
            return;
        }
        Child? Living(int parent) => parent < 0 ? null : line[parent].Brood.Find(child => child.Died > year);
        (Child? child, Child? sibling) = (Living(line.Count - 1), Living(last.Parent));
        if (sibling is not null && (child is null || (year - child.Born < 16 && year - sibling.Born >= 16 && _craft[s.Seat] < 4)))
        {
            Crown(s, year, Kin.Sibling, Reason.None, sibling, last.Parent);
            Dispute(child is null ? 0.1 : 0.3);
        }
        else if (child is not null)
        {
            bool passed = last.Kin == Kin.Sibling && Living(line.Count - 2) is not null; // the children of the elder one, whom an uncle or aunt came before
            Crown(s, year, Kin.Child, Reason.None, child, line.Count - 1);
            Dispute(passed ? 0.3 : year - child.Born < 16 ? 0.25 : 0.04);
        }
        else if (last.Parent < 0 && _cradle.Chance(0.5))
        {
            Crown(s, year, Kin.Sibling, Reason.None);
            Dispute(0.15);
        }
        else if (_cradle.Chance(0.65))
        {
            Crown(s, year, Kin.Cousin, Reason.None);
            Dispute(0.35);
        }
        else if (s.Neighbours.Select(n => _realms[n]).FirstOrDefault(n => n.Size > s.Size && n.Realm.Order == Order.Crown && n.Creed == s.Creed && !AtWar(n.Number, s.Number) && Since(_wed, s.Number, n.Number) < 80) is State heir)
        {
            Join(s, heir, year);
            return;
        }
        else
        {
            Crown(s, year, Kin.None, Reason.None);
            Dispute(0.7);
        }
        Blamed();

        void Blamed()
        {
            if (how == Death.Murder)
            {
                Blame(s, last, line[^1]);
            }
        }
        void Dispute(double chance) => s.Contested = _rng.Chance(chance) ? year + 20 : s.Contested;
    }

    // Houses marry their neighbours', and are friends for it.
    private void Marry(State s)
    {
        if (s.Realm.Order != Order.Crown || s.Neighbours.Count == 0)
        {
            return;
        }
        Wed(s, _realms[_cradle.Pick(s.Neighbours)]);
    }

    // A grown child of one house marries into the other, if there is one, and both are of one faith and at peace. Whether they did.
    private bool Wed(State s, State other)
    {
        if (other.Size > 0 && s.Realm.Order == Order.Crown && other.Realm.Order == Order.Crown && other.Creed == s.Creed && !AtWar(s.Number, other.Number)
            && s.Realm.Line[^1].Brood.Find(child => child.To < 0 && child.Born <= _year - 15 && child.Born > _year - 35 && child.Died >= _year + Step) is Child bride)
        {
            (bride.To, bride.Wed) = (other.Number, Date(SomeYear(), s, other));
            _wed[(Math.Min(s.Number, other.Number), Math.Max(s.Number, other.Number))] = _year;
            Feel(s, other.Number, 0.4);
            Feel(other, s.Number, 0.4);
            return true;
        }
        return false;
    }
}
