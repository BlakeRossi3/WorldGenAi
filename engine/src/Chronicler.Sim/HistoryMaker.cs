using Chronicler.Core.Random;
using Chronicler.Geometry;
using Chronicler.Peoples;
using Chronicler.Worldgen;

namespace Chronicler.Sim;

/// <summary>
/// Plays out a world's history on its map cells, a decade at a time (D-066, D-067). No outcome is set: land feeds people, who grow,
/// clear woods, dig for metal and move on; crafts are thought of where many live together; realms rise, go to war for a reason, and lose
/// what they fail to feed, reach or persuade. Chance is left where it rules in life: weather, plague, ore, battles and who
/// inherits. Streams "history", "houses", "ores", "weather", "landslides" and, for the names of each people, "tongue:n".
/// </summary>
public sealed partial class HistoryMaker
{
    private const int Step = History.Step;

    private readonly GeneratedWorld _world;
    private readonly Pcg32 _rng;
    private readonly int[][] _near, _beside; // the cells around each; those on land
    private readonly int[] _land, _rivers;
    private readonly double[] _people, _craft; // per cell: how many live there; the ages behind them
    private readonly Vec2[] _at;
    private int _year;
    private readonly bool[] _dry, _stream; // per cell: whether it is land; whether a river runs through it
    private double _warmth, _veil; // how much warmer than usual, °C, and how much of that a volcano's ash takes away
    private int _pest = -1000; // when the last great plague came

    private HistoryMaker(GeneratedWorld world)
    {
        _world = world;
        (_rng, _cradle) = (WorldRng.Derive(world.Seed.Key, "history"), WorldRng.Derive(world.Seed.Key, "houses"));
        _heart = WorldRng.Derive(world.Seed.Key, "hearts");
        int n = world.CellCount;
        _dry = [.. Enumerable.Range(0, n).Select(c => world.Water.Cover[world.RegionOfCell(c)] == Water.Land)];
        _at = [.. Enumerable.Range(0, n).Select(c => world.Mesh.RegionPosition(world.RegionOfCell(c)))];
        (_near, _beside) = (new int[n][], new int[n][]);
        for (int c = 0; c < n; c++)
        {
            _near[c] = [.. world.Mesh.RegionsAround(world.RegionOfCell(c)).Select(r => r - world.Mesh.BoundaryRegionCount).Where(near => near >= 0 && near < n)];
            _beside[c] = [.. _near[c].Where(Dry)];
        }
        _land = [.. Enumerable.Range(0, n).Where(Dry)];
        _rivers = [.. _land.Where(River)];
        _stream = [.. Enumerable.Range(0, n).Select(c => Dry(c) && River(c))];
        (_people, _craft) = (new double[n], new double[n]);
        _smelted = new double[n];
        (_wild, _soil, _rough, _wood, _cold) = (new double[n], new double[n], new double[n], new double[n], new double[n]);
        (_trees, _hungry, _bare, _health, _graze, _supply) = (new double[n], new double[n], new double[n], new double[n], new double[n], new double[n]);
        (_ruler, _belief, _folk) = (new Ledger(n), new Ledger(n), new Ledger(n));
        (_watered, _thirsty, _walled, _danger) = (new bool[n], new bool[n], new bool[n], new double[n]);
        (_loyal, _unrest, _bound) = (new double[n], new double[n], new double[n]);
        (_market, _lack, _shipped, _fetched, _granary, _sold, _partner, _road) = (new double[n], new double[n], new double[n], new double[n], new double[n], new int[n], new int[n], new bool[n]);
        _apart = [.. _near.Select((near, c) => near.Select(to => Away(c, to)).ToArray())];
        _step = [.. _near.Select(near => new double[near.Length])];
        _spread = (new List<int>(n), new double[n], new int[n], new int[n], new int[n], new int[n]);
        _brine = Ore.Springs(world);
        var amber = new SimplexNoise(WorldRng.Derive(world.Seed.Key, "amber"));
        _amber = [.. Enumerable.Range(0, n).Select(c => _dry[c] && _beside[c].Length < _near[c].Length && _world.Climate.Temperature[_world.RegionOfCell(c)] is > 0 and < 11 && amber.Sample(_at[c].X * 0.006, _at[c].Y * 0.006) > 0.45)];
        _glass = [.. world.Volcanoes.Select(v => v.Region - world.Mesh.BoundaryRegionCount).Where(Dry)];
        _weather = new SimplexNoise(WorldRng.Derive(world.Seed.Key, "weather"));
        foreach (int c in _land)
        {
            Survey(c);
        }
        (_slides, _steep) = (WorldRng.Derive(world.Seed.Key, "landslides"), [.. _land.Where(c => _rough[c] >= 1)]);
        (_flows, _moves) = (WorldRng.Derive(world.Seed.Key, "lava dams"), WorldRng.Derive(world.Seed.Key, "seats"));
        // Old ash makes the best soil.
        foreach (Volcano volcano in world.Volcanoes)
        {
            foreach (int c in _land.Where(c => Away(c, volcano.Region - world.Mesh.BoundaryRegionCount) < 30))
            {
                _soil[c] = Math.Min(1, 1.3 * _soil[c]);
            }
        }
        _mouth = [.. Enumerable.Range(0, n).Select(c => Dry(c) ? Mouth(c) : -1)];
        (_silt, _worn) = (new double[n], new double[n]);
        _fans = [.. world.Deltas.Select(d => _land.Where(c => _mouth[c] == c && _world.Mesh.RegionPosition(_world.Water.Downstream[_world.RegionOfCell(c)]).Equals(d.Arms[0].To))
            .MaxBy(c => _world.Water.Flux[_world.RegionOfCell(c)]))];
        _lodes = [.. Ore.In(world).Select(ore => new Lode(ore.Cell, ore.Metal, ore.Tonnes))];
        _seam = new Lode?[n];
        _lodes.FindAll(l => l.Metal == Metal.Coal).ForEach(l => _seam[l.Cell] = l);
    }

    /// <summary>The history of <paramref name="world"/>.</summary>
    public static History Make(GeneratedWorld world)
    {
        ArgumentNullException.ThrowIfNull(world);
        return new HistoryMaker(world).Play();
    }

    private History Play()
    {
        var (people, craft, trees, bound, warmth) = (new List<byte[]>(), new List<byte[]>(), new List<byte[]>(), new List<byte[]>(), new List<double>());
        Begin();
        for (_year = 0; ; _year += Step)
        {
            // Cold and warm centuries, up to about a degree either way.
            _warmth = (0.9 * _weather.Sample(_year * 0.0012, 50)) + (0.3 * _weather.Sample(_year * 0.005, 90)) - _veil;
            _veil *= 0.4;
            if (_year % History.Frame == 0)
            {
                people.Add(Frame(c => _people[c] > 0 ? Math.Max(1, 0.8 * Math.Sqrt(_people[c])) : 0));
                craft.Add(Frame(c => 25 * _craft[c]));
                trees.Add(Frame(c => 0.05 * Math.Sqrt(_trees[c])));
                bound.Add(Frame(c => _people[c] > 0 ? 100 * _bound[c] : 0));
                _fanned.Add([.. _fans.Select(c => _silt[c])]);
                warmth.Add(Math.Round(_warmth, 2));
            }
            if (_year == History.Years)
            {
                _lodes.ForEach(Close);
                _realms.ForEach(s => Retire(s, s.Realm.Ended, false));
                Remember();
                return new History
                {
                    People = people,
                    Craft = craft,
                    Trees = trees,
                    Bound = bound,
                    Warmth = warmth,
                    Rules = _ruler.Changes,
                    Beliefs = _belief.Changes,
                    Tongues = _folk.Changes,
                    Realms = [.. _realms.Select(r => r.Realm)],
                    Wars = _wars,
                    Bonds = _bonds,
                    Revolts = _revolts,
                    Leagues = _leagues,
                    Decrees = _decrees,
                    Faiths = _faiths,
                    Folks = _folks,
                    Discoveries = _discoveries,
                    Monuments = _monuments,
                    Mines = _mines,
                    Disasters = _disasters,
                    Lakes = _lakes,
                    Markets = _markets,
                    Routes = _routes,
                    Deltas = [.. _fanned.Select(now => now.Select((silt, k) => Math.Round(Math.Sqrt((Early + (silt / _fanned[^1][k])) / (Early + 1)), 3)).ToArray())],
                };
            }
            Live();
            Dig();
            Meet();
            if (_year % Round == 0)
            {
                Trade();
            }
            Learn();
            Believe();
            Drift();
            Bind();
            Govern();
            Fight();
            Raid();
            Suffer();
            Slide();
            Wash();
        }
    }

    private bool Dry(int c) => _dry[c];

    private byte[] Frame(Func<int, double> value) => [.. Enumerable.Range(0, _people.Length).Select(c => (byte)Math.Round(Math.Min(255, value(c)), MidpointRounding.ToEven))];

    private double Away(int a, int b) => _at[a].DistanceTo(_at[b]);

    // Any year of this decade.
    private int SomeYear() => _year + _rng.NextInt(Step);

    // The year in which something happens to these realms: `year`, unless something else already happened to one of them later in the decade.
    private static int Date(int year, params ReadOnlySpan<State> realms)
    {
        foreach (State s in realms)
        {
            year = Math.Max(year, s.Latest);
        }
        foreach (State s in realms)
        {
            s.Latest = year;
        }
        return year;
    }

    // Who or what each cell belongs to, and every change of it.
    private sealed class Ledger
    {
        private readonly int[] _now;
        private readonly List<Change>[] _changes;

        public Ledger(int cells)
        {
            _now = new int[cells];
            Array.Fill(_now, -1);
            _changes = [.. _now.Select(_ => new List<Change>())];
        }

        public int this[int cell] => _now[cell];

        public IReadOnlyList<Change> Changes => [.. _changes.SelectMany(list => list)];

        public void Set(int cell, int year, int to)
        {
            _now[cell] = to;
            List<Change> list = _changes[cell];
            if (list.Count > 0 && list[^1].Year == year)
            {
                list.RemoveAt(list.Count - 1);
            }
            list.Add(new Change(cell, year, to));
        }
    }
}
