using Chronicler.Peoples;
using Chronicler.Worldgen;

namespace Chronicler.Sim;

// Trade: each good goes from where it is had to those who lack it, the cheapest way there is. Where much of it passes or changes ship,
// people live off it. Costs are for one map unit by sea; a river costs 5 to 10 times that and a wagon 50 (docs/SIMULATION.md).
public sealed partial class HistoryMaker
{
    private const int Round = 50; // years between two looks at who sells to whom
    private const double ByRiver = 7, ByLand = 50;
    private const double Loading = 1000, Toll = 400; // from shore to ship or back; over a border

    // By good: how much its price can bear before no one buys, in the same units.
    private static ReadOnlySpan<double> Worth => [40_000, 4_000, 3_000, 20_000, 60_000, 30_000, 150_000, 100_000, 200_000, 15_000, 4_000, 250_000, 300_000];

    // By metal: the good it is.
    private static readonly Good[] Dug = [Good.Copper, Good.Iron, Good.Silver, Good.Coal, Good.Gems];

    private readonly double[] _market; // per cell: how many live off the trade that passes
    private readonly double[] _lack, _shipped; // per cell: m³ of wood a year it needs beyond its own; that come (or, below zero, go) by trade
    private readonly double[] _granary; // per cell: how well grain from elsewhere can reach it, 0 to 1
    private readonly int[] _sold; // per cell: a bit for each metal it can buy
    private readonly int[] _partner; // per cell with a harbour: the harbour it deals with most, or -1
    private readonly bool[] _road, _brine; // per cell: whether trade has beaten a road through it; whether it has a salt spring
    private readonly bool[] _amber; // per cell: whether the sea washes up amber
    private readonly double[] _fetched; // per cell: tonnes of coal a year that others buy there
    private readonly int[] _glass; // the cells of volcanoes, where obsidian is found
    private readonly double[][] _apart, _step; // per cell: how far off each cell of _near is; what it costs now to ship goods there
    private readonly Dictionary<int, Market> _open = []; // by cell; only looked up
    private readonly Dictionary<(int, int), Route> _busy = []; // by the two cells, the lower first; only looked up
    private readonly List<Market> _markets = [];
    private List<(int Realm, int Town, Good Good, double Share)> _tolled = []; // towns a realm's goods come through before they reach it: what most of them are, and their share of all it buys
    private readonly List<Route> _routes = [];

    // What Spread works with, the same each time: it runs thousands of times. `Place`: where a cell stands in the heap, from 1; 0 not in it yet.
    private readonly (List<int> Reached, double[] Cost, int[] From, int[] Source, int[] Heap, int[] Place) _spread;

    // Who has a good to sell.
    private bool Sells(Good good, int c)
    {
        int r = _world.RegionOfCell(c);
        (double celsius, double rain, Biome biome) = (_world.Climate.Temperature[r], _world.Climate.Rainfall[r], _world.Biomes[r]);
        return _people[c] > 0 && good switch
        {
            Good.Grain => _craft[c] >= 2 && _hungry[c] < 0.02 && _soil[c] * _health[c] > 0.5,
            Good.Timber => _craft[c] >= 2 && _wood[c] >= 3 * TreesPerTimber * Area && _trees[c] > 0.6 * _wood[c],
            Good.Salt => _craft[c] >= 1 && (_brine[c] || (_beside[c].Length < _near[c].Length && celsius > 11 && rain < 800)),
            Good.Furs => biome is Biome.BorealForest or Biome.Tundra && _people[c] < 4 * _wild[c],
            Good.Spices => biome is Biome.Rainforest or Biome.TropicalForest && celsius > 22,
            Good.Amber => _craft[c] >= 1 && _amber[c],
            Good.Wine => _craft[c] >= 2 && celsius is > 11 and < 19 && rain is > 300 and < 900 && _soil[c] > 0.15,
            _ => false,
        };
    }

    // What the people of a cell would spend on a good a year if it cost no more than where it is had, in one worker's yearly earnings.
    private double Wants(Good good, int c)
    {
        (double craft, double people) = (_craft[c], _people[c]);
        return good switch
        {
            Good.Obsidian => craft is >= 0.8 and < 2.3 ? 0.002 * people : 0,
            Good.Grain => 0.3 * _supply[c],
            Good.Timber => 0.05 * _lack[c],
            Good.Salt => craft >= 1 ? 0.01 * people : 0,
            Good.Copper => craft >= 1.8 ? 0.01 * people : 0,
            Good.Iron => craft >= 2.8 ? 0.015 * people : 0,
            Good.Silver => 0.003 * people * Math.Max(0, craft - 2),
            Good.Furs => _cold[c] > 1 ? 0.003 * people * Math.Max(0, craft - 1) : 0,
            Good.Spices => 0.003 * people * Math.Max(0, craft - 2),
            Good.Coal => 0.05 * Math.Max(0, _lack[c] - Math.Max(0, _shipped[c])),
            Good.Amber => 0.0015 * people * Math.Max(0, craft - 1),
            Good.Gems => 0.0015 * people * Math.Max(0, craft - 2),
            _ => 0.006 * people * Math.Max(0, craft - 2),
        };
    }

    private void Trade()
    {
        int n = _people.Length;
        double[] passes = new double[n], lives = new double[n], most = new double[n], dealt = new double[n];
        double[] load = new double[n], sent = new double[n]; // of one good
        var main = new Good[n];
        int[] town = new int[n], gate = new int[n]; // on the way of one good: the last town where 200 live off trade; the last one before this realm
        double[] buys = new double[_realms.Count];
        var tolled = new Dictionary<(int Realm, int Town), double[]>(); // what comes through, by good
        var (bought, spent) = (new Good[n], new double[n]);
        var edges = new Dictionary<(int, int), (double All, double Most, Good Good)>();
        Array.Clear(_shipped);
        Array.Clear(_fetched);
        Array.Clear(_granary);
        Array.Clear(_sold);
        Array.Fill(_partner, -1);
        bool[] fighting = new bool[_realms.Count];
        foreach (int realm in _raging.SelectMany(Everyone))
        {
            fighting[realm] = true;
        }
        bool sails = Known(Invention.Sail), compass = Known(Invention.Compass);
        double[] pace = [.. Enumerable.Range(0, n).Select(c => Dry(c)
            ? ByLand * (1 + _rough[c]) * (_road[c] ? 0.6 : 1) * (_people[c] > 0 ? 1 : 2) * (_ruler[c] >= 0 && fighting[_ruler[c]] ? 3 : 1)
            : (sails ? 1 : 5) * (_beside[c].Length > 0 || compass ? 1 : sails ? 3 : 100))];
        for (int c = 0; c < n; c++)
        {
            for (int k = 0; k < _near[c].Length; k++)
            {
                int to = _near[c][k];
                _step[c][k] = (_apart[c][k] * (_stream[c] && _stream[to] ? ByRiver : 0.5 * (pace[c] + pace[to])))
                    + (Dry(c) != Dry(to) ? _worn[Dry(c) ? c : to] >= Choked ? 4 * Loading : Loading : 0) + (_ruler[c] != _ruler[to] && _ruler[c] >= 0 && _ruler[to] >= 0 ? Toll : 0);
            }
        }
        foreach (Good good in Enum.GetValues<Good>().Where(good => _land.Any(c => Wants(good, c) > 0)))
        {
            int[] sources = good switch
            {
                Good.Obsidian => _glass,
                Good.Copper or Good.Iron or Good.Silver or Good.Gems => [.. _lodes.Where(l => l.Opened >= 0 && Dug[(int)l.Metal] == good).Select(l => l.Cell).Distinct()],
                Good.Coal => [.. _lodes.Where(l => l.Metal == Metal.Coal && l.Left > 0 && _craft[l.Cell] >= 2.8 && _people[l.Cell] > 50).Select(l => l.Cell)],
                _ => [.. _land.Where(c => Sells(good, c))],
            };
            (List<int> reached, double[] cost, int[] from, int[] source) = Spread(sources, Worth[(int)good]);
            // What each buys, and how much of it each source has to send.
            Array.Clear(load);
            Array.Clear(sent);
            foreach (int c in reached)
            {
                double share = 1 - (cost[c] / Worth[(int)good]);
                if (Dry(c) && from[c] >= 0)
                {
                    load[c] = share * Wants(good, c);
                    (bought[c], spent[c]) = load[c] > spent[c] ? (good, load[c]) : (bought[c], spent[c]);
                    sent[source[c]] += 20 * load[c]; // m³, if it is wood or coal
                    _granary[c] = good == Good.Grain ? share : _granary[c];
                }
                if (good is Good.Copper or Good.Iron or Good.Silver)
                {
                    _sold[c] |= 1 << ((int)good - (int)Good.Copper);
                }
            }
            if (good is Good.Timber or Good.Coal)
            {
                foreach (int c in reached.Where(c => from[c] >= 0))
                {
                    // No wood gives more than 20,000 m³ a year to ships and rafts, nor any pit coal for more.
                    double met = Math.Min(1, 20_000 / Math.Max(1, sent[source[c]]));
                    load[c] *= met;
                    double came = Dry(c) ? 20 * load[c] : 0;
                    _shipped[c] += came;
                    if (good == Good.Timber)
                    {
                        _shipped[source[c]] -= came;
                    }
                    else
                    {
                        _fetched[source[c]] += came / Heat;
                    }
                }
            }
            // What a realm buys pays toll in the last town before its border.
            foreach (int c in reached)
            {
                (int to, int realm) = (from[c], _ruler[c]);
                gate[c] = to < 0 ? -1 : realm == _ruler[to] ? gate[to] : town[to];
                town[c] = _market[c] >= 200 ? c : to < 0 ? -1 : town[to];
                if (realm >= 0 && load[c] > 0)
                {
                    buys[realm] += load[c];
                    if (gate[c] >= 0)
                    {
                        if (!tolled.TryGetValue((realm, gate[c]), out double[]? goods))
                        {
                            tolled.Add((realm, gate[c]), goods = new double[Worth.Length]);
                        }
                        goods[(int)good] += load[c];
                    }
                }
            }
            // From the far ends back to where it came from, the loads add up.
            for (int k = reached.Count - 1; k >= 0; k--)
            {
                int c = reached[k], to = from[c];
                if (load[c] <= 0)
                {
                    continue;
                }
                passes[c] += load[c];
                (main[c], most[c]) = load[c] > most[c] ? (good, load[c]) : (main[c], most[c]);
                if (to < 0)
                {
                    lives[c] += 0.1 * load[c];
                    continue;
                }
                load[to] += load[c];
                if (load[c] > 100) // the rest never makes a busy route
                {
                    (int, int) edge = (Math.Min(c, to), Math.Max(c, to));
                    (double all, double top, Good what) = edges.GetValueOrDefault(edge);
                    edges[edge] = load[c] > top ? (all + load[c], load[c], good) : (all + load[c], top, what);
                }
                if (Dry(c) != Dry(to))
                {
                    lives[Dry(c) ? c : to] += 0.1 * load[c];
                    int far = to;
                    while (from[far] >= 0 && !Dry(far))
                    {
                        far = from[far];
                    }
                    if (Dry(c) && Dry(far))
                    {
                        (_partner[c], dealt[c]) = load[c] > dealt[c] ? (far, load[c]) : (_partner[c], dealt[c]);
                        (_partner[far], dealt[far]) = load[c] > dealt[far] ? (c, load[c]) : (_partner[far], dealt[far]);
                    }
                }
            }
        }
        _tolled = [.. tolled.OrderBy(t => t.Key).Select(t => (t.Key.Realm, t.Key.Town, (Good)Array.IndexOf(t.Value, t.Value.Max()), t.Value.Sum() / buys[t.Key.Realm]))];
        // Towns grow a day or two apart: the smaller places live off half of what passes them, the greatest near by off the rest.
        var towns = new List<int>();
        double[] income = new double[n];
        foreach (int c in _land.Where(c => lives[c] + (0.02 * passes[c]) > 50).OrderByDescending(c => (lives[c] + (0.02 * passes[c])) * (_open.ContainsKey(c) ? 1.5 : 1)))
        {
            double earned = lives[c] + (0.02 * passes[c]);
            int near = towns.FindIndex(t => Away(c, t) < 40);
            if (near < 0)
            {
                towns.Add(c);
                income[c] += earned;
            }
            else
            {
                income[c] += 0.5 * earned;
                income[towns[near]] += 0.5 * earned;
            }
        }
        Pilgrimage(income);
        Rob();
        Enlarge();
        foreach (int c in _land)
        {
            _market[c] += 0.3 * (income[c] - _market[c]); // a town outlasts a bad war
            _road[c] = passes[c] > 500;
            Market? open = _open.GetValueOrDefault(c);
            if (open is null && _market[c] > 1000 && towns.Contains(c))
            {
                _markets.Add(_open[c] = new Market(c, SomeYear(), main[c], _partner[c] >= 0 && lives[c] > 0.02 * passes[c], spent[c] > 0 ? bought[c] : main[c]));
            }
            else if (open is not null && _market[c] < 500)
            {
                open.To = _year;
                _open.Remove(c);
            }
        }
        foreach (Route route in _routes.Where(r => r.To == History.Years && edges.GetValueOrDefault((r.A, r.B)).All < 1200))
        {
            route.To = _year;
            _busy.Remove((route.A, route.B));
        }
        foreach (((int a, int b), (double all, _, Good good)) in edges.OrderBy(e => e.Key))
        {
            if (all > 2000 && !_busy.ContainsKey((a, b)))
            {
                _routes.Add(_busy[(a, b)] = new Route(a, b, _year, good));
            }
        }
    }

    // How cheaply goods come from the nearest of `sources` to each cell where they are still worth buying, nearest first; from which
    // cell they come, and from which source.
    private (List<int> Reached, double[] Cost, int[] From, int[] Source) Spread(int[] sources, double worth)
    {
        (List<int> reached, double[] cost, int[] from, int[] source, int[] heap, int[] place) = _spread;
        reached.Clear();
        Array.Fill(cost, worth);
        Array.Clear(place);
        // A heap of the cells to go on from, the cheapest first, that knows where each stands in it: most of a history's time goes here (PERF-008).
        int count = 0;
        void Lift(int c, int at)
        {
            while (at > 0 && cost[heap[(at - 1) / 4]] > cost[c])
            {
                place[heap[at] = heap[(at - 1) / 4]] = at + 1;
                at = (at - 1) / 4;
            }
            place[heap[at] = c] = at + 1;
        }
        foreach (int c in sources)
        {
            if (place[c] == 0)
            {
                (cost[c], from[c], source[c]) = (0, -1, c);
                Lift(c, count++);
            }
        }
        while (count > 0)
        {
            int c = heap[0], last = heap[--count], hole = 0;
            for (int least; (least = (4 * hole) + 1) < count; hole = least)
            {
                for (int k = least + 1, end = Math.Min(least + 4, count); k < end; k++)
                {
                    least = cost[heap[k]] < cost[heap[least]] ? k : least;
                }
                if (cost[heap[least]] >= cost[last])
                {
                    break;
                }
                place[heap[hole] = heap[least]] = hole + 1;
            }
            place[heap[hole] = last] = hole + 1;
            reached.Add(c);
            (int[] near, double[] steps, double here) = (_near[c], _step[c], cost[c]);
            for (int k = 0; k < near.Length; k++)
            {
                int to = near[k];
                if (here + steps[k] < cost[to])
                {
                    (cost[to], from[to], source[to]) = (here + steps[k], c, source[c]);
                    Lift(to, place[to] > 0 ? place[to] - 1 : count++);
                }
            }
        }
        return (reached, cost, from, source);
    }
}
