using Chronicler.Core.Random;

namespace Chronicler.Sim;

// What rulers want, whom they trust and whom they hate (SIM-HEARTS, D-097). What was done to a house outlives those it was done to. Stream "hearts".
public sealed partial class HistoryMaker
{
    private const double Dear = 0.35, Hated = -0.35; // from where on one house is another's friend, or its enemy

    private readonly Pcg32 _heart;

    // What one realm's rulers feel for another's, -1 to 1, and the worst they remember.
    private sealed class Tie
    {
        public double Love;
        public Wrong Wrong;
        public int Year;
    }

    private static double Love(State s, int other) => s.Ties.TryGetValue(other, out Tie? tie) ? tie.Love : 0;

    private static bool Wants(State s, Aim aim, int other) => s.Realm.Line[^1] is { Done: 0 } ruler && ruler.Aim == aim && ruler.Target == other;

    private void Feel(State s, int other, double change, Wrong wrong = Wrong.None)
    {
        if (!s.Ties.TryGetValue(other, out Tie? tie))
        {
            s.Ties.Add(other, tie = new Tie());
        }
        tie.Love = Math.Clamp(tie.Love + change, -1, 1);
        if (wrong != Wrong.None && (wrong >= tie.Wrong || _year - tie.Year > 100))
        {
            (tie.Wrong, tie.Year) = (wrong, _year);
        }
    }

    // Feelings cool with the years; heirs of the blood share most of what their parents felt, strangers little.
    private void Cool(State s, double left)
    {
        foreach ((int other, Tie tie) in s.Ties.ToArray())
        {
            tie.Love *= left;
            if (_realms[other].Size == 0 || Math.Abs(tie.Love) < 0.04)
            {
                s.Ties.Remove(other);
            }
        }
    }

    // A ruler finds out what they want most: what their parent left undone, or whatever weighs most on one like them.
    private void Dream(State s)
    {
        List<Ruler> line = s.Realm.Line;
        Ruler ruler = line[^1];
        (s.Start, s.Fair) = (s.Size, s.Tolls);
        if (line.Count > 1 && line[^2] is { Done: 0, Target: >= 0 } last && ruler.Kin is Kin.Child or Kin.Sibling && _realms[last.Target].Size > 0 && _heart.Chance(0.6))
        {
            (ruler.Aim, ruler.Target, ruler.Sworn) = (last.Aim, last.Target, last.Sworn + 1);
            return;
        }
        double might = Power(s);
        var wishes = new List<(Aim Aim, int Target, double Weight)>
        {
            (Aim.Keep, -1, 0.4),
            (Aim.Conquest, -1, 0.8 * s.Valour),
            (Aim.Build, -1, 0.8 * Math.Max(s.Wisdom, s.Piety)),
            (Aim.Riches, -1, _open.ContainsKey(s.Seat) ? s.Wisdom : 0),
            (Aim.Freedom, s.Bond?.Lord ?? -1, s.Bond is null ? 0 : 0.6 + s.Valour),
        };
        foreach (State other in s.Neighbours.Select(n => _realms[n]).Where(o => o.Size > 0))
        {
            int n = other.Number;
            wishes.Add((Aim.Vengeance, n, Love(s, n) < Hated ? (0.6 + s.Valour) * -Love(s, n) : 0));
            wishes.Add((Aim.HolyPlace, n, s.Creed >= 0 && _ruler[_faiths[s.Creed].Cell] == n ? 1.2 * s.Piety : 0));
            wishes.Add((Aim.Unity, n, other.Realm.Folk == s.Realm.Folk && might > Power(other) ? 0.8 * s.Valour : 0));
            wishes.Add((Aim.Safety, n, Power(other) > 1.5 * might && Love(s, n) < Dear ? 0.9 * (1 - s.Valour) : 0));
        }
        (ruler.Aim, ruler.Target, _) = wishes.MaxBy(w => w.Weight * _heart.NextDouble(0.5, 1.5));
    }

    // Whether they got it.
    private void Achieve(State s)
    {
        Ruler ruler = s.Realm.Line[^1];
        if (ruler.Done == 0 && ruler.Aim switch
        {
            Aim.Conquest => s.Size > (1.1 * s.Start) + 2,
            Aim.Build => s.Built == s.Realm.Line.Count - 1,
            Aim.Riches => s.Tolls > (1.5 * s.Fair) + 200,
            Aim.Freedom => s.Bond is null,
            Aim.HolyPlace => s.Creed >= 0 && _ruler[_faiths[s.Creed].Cell] == s.Number,
            Aim.Unity => _realms[ruler.Target].Size == 0,
            _ => false,
        })
        {
            ruler.Done = Math.Max(ruler.From, _year);
        }
    }

    // They have beaten one they hated, and it hurts less.
    private void Avenge(State s, int foe)
    {
        if (Wants(s, Aim.Vengeance, foe))
        {
            s.Realm.Line[^1].Done = Math.Max(s.Realm.Line[^1].From, _year);
        }
        if (Love(s, foe) < 0)
        {
            Feel(s, foe, 0.4);
        }
    }

    // Who had a ruler killed: one who came to rule by it, or an enemy without honour; or no one ever knew.
    private void Blame(State s, Ruler dead, Ruler heir)
    {
        if (heir.Kin is not (Kin.Child or Kin.Chosen) && _heart.Chance(0.6))
        {
            dead.By = s.Number;
        }
        else if (s.Neighbours.Select(n => _realms[n]).FirstOrDefault(n => n.Size > 0 && Love(n, s.Number) < -0.2 && n.Honour < 0.6) is State foe && _heart.Chance(0.6))
        {
            dead.By = foe.Number;
            Date(s.Latest, foe);
            Feel(s, foe.Number, -0.9, Wrong.Murder);
        }
    }
}
