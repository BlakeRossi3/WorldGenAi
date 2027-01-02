using Chronicler.Core.Random;
using Chronicler.Peoples;
using Chronicler.Worldgen;

namespace Chronicler.Sim;

// Wars, and what no one chose: plagues, eruptions, earthquakes, floods and fires.
public sealed partial class HistoryMaker
{
    private const int Truce = 20; // years of peace after a war

    private readonly List<War> _wars = [], _raging = []; // all of them; those not over yet
    private readonly List<Disaster> _disasters = [];
    private readonly Dictionary<(int, int), int> _peace = []; // when two last made peace, the lower number first; only looked up

    // 1 for those who fight beside the attacker, -1 beside the defender, 0 for all others.
    private static int Side(War w, int realm) => w.Attacker == realm || w.Friends.Contains(realm) ? 1 : w.Defender == realm || w.Foes.Contains(realm) ? -1 : 0;

    private bool AtWar(int a, int b) => _raging.Exists(w => w.To == History.Years && Side(w, a) * Side(w, b) < 0);

    // What a realm can bring to bear in cell `c`: its loyal people, their arms and ruler, spread over its borders, less far from its seat.
    private double Strength(State s, int c)
    {
        double x = Away(c, s.Seat) / Reach(s);
        return Power(s) / (1 + x + (0.5 * x * x));
    }

    // The larger a realm, the smaller the share of its people that can gather in one place.
    private static double Muster(double people, int cells, double craft) => people / Math.Sqrt(Math.Sqrt(Math.Max(1, cells))) * (1 + (0.4 * craft));

    // With what it pays others to bring: a soldier by trade is worth some 50 of its people; and with the other towns of its league.
    private double Power(State s) => Own(s) + (0.3 * (s.League?.Towns.Where(t => t != s.Number && _realms[t].Size > 0).Sum(t => Own(_realms[t])) ?? 0));

    // On grass every man rides: herders are few but all of them fight.
    private double Own(State s) => Muster(s.Might + (50 * s.Hired), s.Size, _craft[s.Seat]) * (s.Has(Metal.Iron) ? 1.3 : 1) * (0.7 + (0.6 * s.Valour)) * (_craft[s.Seat] >= 2.5 ? 1 + (1.5 * s.Horse) : 1) * (_year < s.Contested ? 0.7 : 1);

    private void Fight()
    {
        int count = _realms.Count;
        for (int k = 0; k < count; k++)
        {
            if (_realms[k].Size >= 3 && _realms[k].Neighbours.Count > 0)
            {
                Declare(_realms[k]);
            }
        }
        bool[] fighting = new bool[count];
        foreach (War w in _raging)
        {
            foreach (int realm in Everyone(w))
            {
                fighting[realm] = true;
                _realms[realm].Falls = _rng.Chance(0.12 * _realms[realm].Valour); // at the head of their men
            }
        }
        foreach (int c in _land)
        {
            int realm = _ruler[c];
            if (realm < 0)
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
                    _realms[realm].Size++;
                }
            }
            else if (fighting[realm] && fighting[foe] && _raging.Find(w => Side(w, realm) * Side(w, foe) < 0) is War war)
            {
                Battle(war, _realms[realm], _realms[foe], c, to);
            }
        }
        // Whoever begins a war marches first; and if it is over a town, on that town until it falls.
        foreach (War war in _raging.Where(w => w.Campaign == 0 || (w.Over is var (town, _) && _ruler[town] == w.Defender)).ToArray())
        {
            (int From, int To)[] border = [.. _land.Where(c => _ruler[c] == war.Attacker).SelectMany(c => _beside[c].Where(n => _ruler[n] == war.Defender).Select(n => (c, n)))];
            if (war.To == History.Years && border.Length > 0)
            {
                (int c, int to) = war.Over is var (town, _) ? border.MinBy(b => Away(b.To, town)) : _rng.Pick(border);
                Battle(war, _realms[war.Attacker], _realms[war.Defender], c, to);
            }
        }
        foreach (War war in _raging.Where(w => _year > w.From))
        {
            // It ends when the town it is about has fallen, when those who began it can no longer win it, when no one has fought for ten years, or when everyone is tired of it, as they are sooner each decade.
            (State a, State d) = (_realms[war.Attacker], _realms[war.Defender]);
            (double attack, double defence) = (Force(a, war.With), Force(d, war.Against));
            bool sworn = a.Realm.Line[^1] is { Done: 0 } ruler && ruler.Target == d.Number;
            int town = war.Over?.Town ?? -1;
            if ((town >= 0 && _ruler[town] != d.Number) || attack < 0.9 * defence || war.Campaign < _year || _rng.Chance((sworn ? 0.15 : 0.3) * (((_year - war.From) / Step) + 1)))
            {
                war.To = Date(SomeYear(), a, d);
                if (Math.Abs(war.Won) > 2)
                {
                    Avenge(war.Won > 0 ? a : d, war.Won > 0 ? d.Number : a.Number);
                }
                // An attacker who comes out ahead and the stronger has the town handed over, if it lies next to their land and isn't what the other rules from.
                if (town >= 0 && _ruler[town] == d.Number && war.Won > 0 && attack > defence && town != d.Seat && _near[town].Any(c => _ruler[c] == a.Number))
                {
                    Give(town, a.Number, 0.2);
                    (a.Size, d.Size, a.Conquests, war.Won) = (a.Size + 1, d.Size - 1, a.Conquests + 1, war.Won + 1);
                    Feel(d, a.Number, -0.12, Wrong.Land);
                }
                _peace[(Math.Min(a.Number, d.Number), Math.Max(a.Number, d.Number))] = _year;
                // Beaten by one far stronger, it buys what is left of its land with tribute.
                if (war.Won > 0 && d.Bond is null && a.Bond?.Lord != d.Number && Power(a) > 1.8 * Power(d) && _rng.Chance(0.6))
                {
                    d.Bond = new Bond(d.Number, a.Number, war.To);
                    _bonds.Add(d.Bond);
                }
                // Else a marriage seals it, if the defender's house or the attacker's has a child of age.
                else if (!Wed(d, a))
                {
                    Wed(a, d);
                }
            }
        }
        _raging.RemoveAll(w => w.To < History.Years);
    }

    private double Force(State s, IReadOnlyList<int> allies) => Power(s) + (0.5 * allies.Select(r => _realms[r]).Where(ally => ally.Size > 0).Sum(Power));

    private static IEnumerable<int> Everyone(War w) => [w.Attacker, w.Defender, .. w.Friends, .. w.Foes];

    // Goes to war if there is enough to win, and a fair chance of winning it.
    private void Declare(State s)
    {
        if (_raging.Exists(w => w.Attacker == s.Number))
        {
            return;
        }
        // A ruler with someone on their mind looks there first.
        int minded = s.Realm.Line[^1] is { Done: 0 } ruler && s.Neighbours.Contains(ruler.Target) && _heart.Chance(0.6) ? ruler.Target : -1, next = _rng.Pick(s.Neighbours);
        State foe = _realms[minded >= 0 ? minded : next];
        bool lord = s.Bond?.Lord == foe.Number;
        if (foe.Size == 0 || _raging.Exists(w => Side(w, s.Number) * Side(w, foe.Number) != 0) || foe.Bond?.Lord == s.Number || Since(_peace, s.Number, foe.Number) < Truce)
        {
            return;
        }
        int wed = Since(_wed, s.Number, foe.Number);
        double love = Love(s, foe.Number);
        double Driven(Aim aim, double by) => Wants(s, aim, foe.Number) ? by : 0;
        Metal needed = _craft[s.Seat] < 3 ? Metal.Copper : Metal.Iron;
        (int Realm, int Town, Good Good, double Share)[] tolled = [.. _tolled.Where(t => t.Realm == s.Number && _ruler[t.Town] == foe.Number).OrderByDescending(t => t.Share)];
        (Reason Reason, double Weight)[] motives = lord ? [(Reason.Freedom, 0.9 + s.Valour)] :
        [
            (Reason.Land, 2 * Math.Max(0, (_people[s.Seat] / (Fed(s.Seat, _craft[s.Seat]) + _supply[s.Seat])) - 0.8)),
            (Reason.Timber, _bare[s.Seat]),
            (Reason.Hunger, _year - s.Hungry <= Step && _year - foe.Hungry > Step ? 0.7 : 0), // there is grain over the border
            (Reason.Trade, (s.Realm.Line[^1] is { Done: 0, Aim: Aim.Riches } ? 3 : 2) * tolled.Sum(t => t.Share)), // what its people buy is taxed on the way, in towns of the other's
            (Reason.Metal, (((foe.Mined & ~s.Mined) >> (int)needed) & 1) == 1 ? 0.4 : 0), // what it buys could be its own
            (Reason.Faith, s.Creed >= 0 && foe.Creed >= 0 && s.Creed != foe.Creed ? (0.5 * s.Piety) + (_ruler[_faiths[s.Creed].Cell] == foe.Number ? 0.3 : 0) + Driven(Aim.HolyPlace, 0.7) : 0), // above all for where their faith began
            (Reason.Glory, (0.6 * Math.Max(0, s.Valour - 0.5)) + (s.Realm.Line[^1] is { Done: 0, Aim: Aim.Conquest } ? 0.3 : 0)),
            (Reason.Revenge, (0.5 * Math.Max(0, -love)) + Driven(Aim.Vengeance, 0.6)),
            (Reason.Unity, Driven(Aim.Unity, 0.6)),
            (Reason.Throne, _year < foe.Contested ? wed < 80 ? 0.7 : 0.2 : 0),
        ];
        double odds = Math.Min(2, Power(s) / Math.Max(1, Power(foe)));
        Reason reason = motives.MaxBy(m => m.Weight).Reason;
        if (motives.Sum(m => m.Weight) * odds * _rng.NextDouble(0.6, 1.4) * (1 - (Math.Max(0, love) * (0.4 + (0.6 * s.Honour)))) * (Wants(s, Aim.Safety, foe.Number) ? 0.3 : 1) <= 0.85)
        {
            return;
        }
        Tie? tie = love < 0 ? s.Ties[foe.Number] : null;
        var war = new War(s.Number, foe.Number, Date(SomeYear(), s, foe), reason) { Wrong = tie?.Wrong ?? Wrong.None, Since = tie?.Year ?? 0, Broken = love > Dear, Over = reason == Reason.Trade ? (tolled[0].Town, tolled[0].Good) : null };
        if (lord)
        {
            Free(s, war.From);
        }
        if (war.Broken)
        {
            Feel(foe, s.Number, -1.2, Wrong.Betrayal);
        }
        // Those who owe tribute must follow and lords protect; friends should come, and those with a score to settle do; those who fear to be next stand together.
        foreach (State other in _realms.Where(o => o.Size > 0 && o != s && o != foe && !AtWar(o.Number, s.Number) && !AtWar(o.Number, foe.Number)))
        {
            bool nearS = s.Neighbours.Contains(other.Number), nearFoe = foe.Neighbours.Contains(other.Number);
            double loves = Love(other, foe.Number);
            bool friend = (nearS || nearFoe) && loves > Dear && loves > Love(other, s.Number), comes = friend && _heart.Chance(loves * (0.4 + (0.6 * other.Honour)));
            if (other.Bond?.Lord == foe.Number || foe.Bond?.Lord == other.Number || (foe.League is not null && other.League == foe.League) || comes || (nearS && Power(other) < Power(s) && Since(_wed, s.Number, other.Number) > 40 && _rng.Chance(Wants(other, Aim.Safety, s.Number) ? 0.6 : s.Conquests > 10 ? 0.35 : 0.1)))
            {
                war.Foes.Add(other.Number);
                Date(war.From, other);
                Feel(foe, other.Number, 0.4);
                Feel(other, foe.Number, 0.2);
            }
            else if (friend && Love(foe, other.Number) > Dear)
            {
                Feel(foe, other.Number, -0.8, Wrong.Abandoned);
            }
            else if (other.Bond?.Lord == s.Number || (nearFoe && loves < Hated && _rng.Chance(-0.7 * loves)))
            {
                war.Friends.Add(other.Number);
                Date(war.From, other);
            }
        }
        _wars.Add(war);
        _raging.Add(war);
    }

    // An attack from cell `c` on cell `to`.
    private void Battle(War war, State s, State foe, int c, int to)
    {
        double dead = 0.02 * (_people[c] + _people[to]);
        // The battles of a decade are one campaign.
        war.Campaign = Date(war.Campaign < _year ? SomeYear() : war.Campaign, _realms[war.Attacker], _realms[war.Defender], s, foe);
        _danger[to]++;
        (_people[c], _people[to]) = (0.98 * _people[c], 0.98 * _people[to]);
        if (Strength(s, c) * _rng.NextDouble(0.7, 1.4) >= 1.2 * Strength(foe, to) * (1 + (0.5 * _rough[to]) + (_walled[to] ? 0.6 : 0)))
        {
            dead += 0.04 * _people[to];
            _people[to] *= 0.96;
            // One in ten flees to their own.
            if (_beside[to].Where(n => _ruler[n] == foe.Number).DefaultIfEmpty(-1).MaxBy(n => n < 0 ? 0 : Fed(n, _craft[n]) - _people[n]) is int refuge and >= 0)
            {
                _people[refuge] += 0.1 * _people[to];
                _people[to] *= 0.9;
            }
            Give(to, s.Number, _belief[to] == s.Creed ? 0.4 : 0.2);
            s.Size++;
            foe.Size--;
            s.Conquests++;
            war.Won += Side(war, s.Number);
            Feel(foe, s.Number, -0.12, Wrong.Land);
            _bound[to] = Math.Min(0.9, _bound[to] + (_craft[to] >= 2 ? 0.1 : 0)); // captives
            if (foe.Seat == to)
            {
                double lost = _craft[to] >= 2 ? 0.3 * _people[to] : 0;
                if (lost > 500)
                {
                    _disasters.Add(new Disaster(war.Campaign, to, Blow.Sack, (int)lost));
                }
                _people[to] -= lost;
                dead += lost;
                (_walled[to], _supply[to]) = (false, 0);
                (s.Purse, foe.Purse) = (s.Purse + foe.Purse, 0);
                Feel(foe, s.Number, -0.6, Wrong.Sack);
                Avenge(s, foe.Number);
                int[] rest = [.. _land.Where(other => _ruler[other] == foe.Number)];
                // Without its seat a realm goes on from its next greatest town, unless the victor is far stronger.
                if (rest.Length > 0 && Power(s) < 2 * Power(foe))
                {
                    Settle(foe, rest.MaxBy(other => _people[other]), war.Campaign, Reason.Conquest);
                }
                else
                {
                    foreach (int other in rest)
                    {
                        Give(other, s.Number, 0.2);
                    }
                    (s.Size, s.Conquests) = (s.Size + rest.Length, s.Conquests + rest.Length);
                    war.Won += Side(war, s.Number) * rest.Length;
                    End(foe, Fate.Conquered, s, war.Reason, war.Campaign);
                }
            }
        }
        war.Dead += (int)dead;
        if (dead > (war.Greatest?.Dead ?? 0))
        {
            war.Greatest = new Battle(war.Campaign, to, (int)dead);
        }
        foreach ((State fallen, State by) in new[] { (s, foe), (foe, s) })
        {
            if (fallen.Falls && fallen.Size > 0)
            {
                fallen.Falls = false;
                Succeed(fallen, war.Campaign, Death.Battle, by.Number);
            }
        }
    }

    // The hungry take what they lack from those who have it, and go home: most of all riders, seafarers and people no one rules.
    private void Raid()
    {
        foreach (int c in _land)
        {
            _danger[c] *= 0.9;
            if (_people[c] < 200 || _craft[c] < 1)
            {
                continue;
            }
            bool sails = _craft[c] >= 3 && _beside[c].Length < _near[c].Length;
            double riders = _craft[c] >= 2.5 ? _graze[c] : 0;
            // Sailors know which harbour is rich.
            bool rich = sails && _partner[c] >= 0 && _market[_partner[c]] > 500;
            if (!_rng.Chance(Math.Min(1, (2 * _hungry[c]) + (rich ? 0.03 : 0)) * (_ruler[c] < 0 || sails ? 0.7 : 0.1 + (0.6 * riders))))
            {
                continue;
            }
            int to = rich && _rng.Chance(0.5) ? _partner[c] : sails && _rng.Chance(0.5) ? Sail(c) : _rng.Pick(_near[c]);
            if (to < 0 || _people[to] < 200 || _hungry[to] > _hungry[c] || (_ruler[c] >= 0 && _ruler[to] == _ruler[c])
                || _people[c] * (1 + (1.5 * riders)) * _rng.NextDouble(0.5, 1.5) < (_walled[to] ? 1 : 0.4) * _people[to])
            {
                continue;
            }
            double dead = 0.03 * Math.Min(_people[c], _people[to]);
            _people[to] -= 1.5 * dead;
            _people[c] += 0.5 * dead; // carried off
            _hungry[c] *= 0.6;
            _loyal[to] = Math.Max(0, _loyal[to] - 0.15); // to rulers who did not keep them safe
            _danger[to]++;
            if (dead > 150)
            {
                _disasters.Add(new Disaster(SomeYear(), to, Blow.Raid, (int)dead));
            }
        }
    }

    // Plagues begin where people crowd, run through crowded land and take ship; volcanoes bury what is near.
    private void Suffer()
    {
        // Once in many centuries comes a sickness nobody has had, and kills a third to a half of those it reaches. It returns
        // for two centuries, weaker each time. All others are old acquaintances: they stay near and kill a few in a hundred.
        int first = _rng.Pick(_land), since = _year - _pest;
        if (_rng.Chance(_people[first] / (since < 200 ? 6000 : 30_000)))
        {
            bool unknown = since > 400 && _rng.Chance(0.15), back = since < 200;
            double far = unknown ? 0.6 : back ? 0.5 : 0.3;
            var reached = new List<int> { first };
            var seen = new HashSet<int>(reached);
            double left = 1 - (unknown ? _rng.NextDouble(0.3, 0.5) : back ? _rng.NextDouble(0.1, 0.2) * (1 - (since / 250.0)) : _rng.NextDouble(0.01, 0.06));
            _pest = unknown ? _year : _pest;
            for (int k = 0; k < reached.Count; k++)
            {
                int c = reached[k];
                reached.AddRange(_beside[c].Where(n => _rng.Chance(Math.Min(far, _people[n] / 3000)) && seen.Add(n)));
                if (_partner[c] is int port and >= 0 && _rng.Chance(far) && seen.Add(port))
                {
                    reached.Add(port);
                }
            }
            Strike(first, Blow.Plague, reached, left);
        }
        foreach (Volcano volcano in _world.Volcanoes)
        {
            if (_rng.Chance(volcano.Active ? 0.03 : 0.008))
            {
                // Most bury a village or two; a few, all around; the rarest dim the sun.
                int c = volcano.Region - _world.Mesh.BoundaryRegionCount;
                double size = _rng.NextDouble();
                List<int> reached = size < 0.7 ? [c] : [c, .. _beside[c]];
                Strike(c, Blow.Eruption, reached, size < 0.7 ? 0.8 : 0.3);
                reached.ForEach(at => _health[at] *= size < 0.7 ? 0.7 : 0.3); // fields under ash
                // Lava that comes down into a valley may dam its stream, and is harder to wash away than a landslide.
                if (reached.FindAll(at => _rough[at] >= 0.4) is { Count: > 0 } valleys && _flows.Chance(0.1))
                {
                    Dam(_flows.Pick(valleys), _disasters[^1].Year, _flows, 0.6, true);
                }
                if (size > 0.93)
                {
                    _veil = 1.5;
                    _disasters.Add(new Disaster(_disasters[^1].Year, c, Blow.Winter, 0));
                }
            }
        }
        // Mud and stone kill where a tent would not.
        int shaken = _rng.Pick(_land), flooded = _rng.Pick(_rivers), burnt = _rng.Pick(_land);
        if (_rough[shaken] >= 0.4 && _craft[shaken] >= 2)
        {
            Strike(shaken, Blow.Earthquake, [shaken, .. _beside[shaken]], _rng.NextDouble(0.85, 0.99));
        }
        if (_craft[flooded] >= 1)
        {
            Strike(flooded, Blow.Flood, [flooded], _rng.NextDouble(0.9, 0.99));
            _health[flooded] = Math.Min(1, _health[flooded] + 0.15); // silt
        }
        if (_world.Climate.Rainfall[_world.RegionOfCell(burnt)] < 1200)
        {
            foreach (int c in _beside[burnt].Append(burnt))
            {
                _trees[c] *= _rng.NextDouble(0.3, 1);
            }
        }
    }

    private void Strike(int cell, Blow blow, List<int> reached, double left)
    {
        double before = reached.Sum(c => _people[c]);
        reached.ForEach(c => _people[c] *= left);
        if (blow is Blow.Eruption || before * (1 - left) > 300)
        {
            _disasters.Add(new Disaster(SomeYear(), cell, blow, (int)(before * (1 - left))));
        }
    }
}
