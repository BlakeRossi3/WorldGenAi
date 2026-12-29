using Chronicler.Core.Random;
using Chronicler.Geometry;
using Chronicler.Peoples;
using Chronicler.Worldgen;

namespace Chronicler.Sim;

/// <summary>
/// Plays out a world's history on its map cells, a decade at a time (D-066, D-067). No outcome is set: land feeds people, who grow,
/// clear woods, dig for metal and move on; crafts are thought of where many live together; realms rise, go to war for a reason, and lose
/// what they fail to feed, reach or persuade. Chance is left where it rules in life: weather, plague, ore, battles and who
/// inherits. Streams "history", "ores", "weather" and "realms" (names).
/// </summary>
public sealed partial class HistoryMaker
{
    private const int Step = History.Step;

    private readonly GeneratedWorld _world;
    private readonly Pcg32 _rng;
    private readonly int[][] _near, _beside; // the cells around each; those on land
    private readonly int[] _land;
    private readonly double[] _people, _craft; // per cell: how many live there; the ages behind them
    private readonly Vec2[] _at;
    private int _year;

    private HistoryMaker(GeneratedWorld world)
    {
        _world = world;
        _rng = WorldRng.Derive(world.Seed.Key, "history");
        int n = world.CellCount;
        bool Dry(int c) => world.Water.Cover[world.RegionOfCell(c)] == Water.Land;
        _at = [.. Enumerable.Range(0, n).Select(c => world.Mesh.RegionPosition(world.RegionOfCell(c)))];
        (_near, _beside) = (new int[n][], new int[n][]);
        var around = new List<int>(8);
        for (int c = 0; c < n; c++)
        {
            around.Clear();
            world.Mesh.RegionsAroundRegion(world.RegionOfCell(c), around);
            _near[c] = [.. around.Select(r => r - world.Mesh.BoundaryRegionCount).Where(near => near >= 0 && near < n)];
            _beside[c] = [.. _near[c].Where(Dry)];
        }
        _land = [.. Enumerable.Range(0, n).Where(Dry)];
        (_people, _craft) = (new double[n], new double[n]);
        (_wild, _soil, _rough, _wood, _cold) = (new double[n], new double[n], new double[n], new double[n], new double[n]);
        (_trees, _hungry, _bare) = (new double[n], new double[n], new double[n]);
        (_ruler, _belief) = (new Ledger(n), new Ledger(n));
        (_loyal, _unrest) = (new double[n], new double[n]);
        _weather = new SimplexNoise(WorldRng.Derive(world.Seed.Key, "weather"));
        _tongue = new NamingLanguage(WorldRng.Derive(world.Seed.Key, "realms"));
        _given = [.. Enumerable.Range(0, 60).Select(_ => _tongue.Name())];
        foreach (int c in _land)
        {
            Survey(c);
        }
        Lodes(WorldRng.Derive(world.Seed.Key, "ores"));
    }

    /// <summary>The history of <paramref name="world"/>.</summary>
    public static History Make(GeneratedWorld world)
    {
        ArgumentNullException.ThrowIfNull(world);
        return new HistoryMaker(world).Play();
    }

    private History Play()
    {
        var (people, craft, trees) = (new List<byte[]>(), new List<byte[]>(), new List<byte[]>());
        Begin();
        for (_year = 0; ; _year += Step)
        {
            if (_year % History.Frame == 0)
            {
                people.Add(Frame(c => _people[c] > 0 ? Math.Max(1, 1.25 * Math.Sqrt(_people[c])) : 0));
                craft.Add(Frame(c => 25 * _craft[c]));
                trees.Add(Frame(c => 0.05 * Math.Sqrt(_trees[c])));
            }
            if (_year == History.Years)
            {
                _lodes.ForEach(Close);
                Remember();
                return new History(people, craft, trees, _ruler.Changes, _belief.Changes, _realms, _wars, _faiths, _mines, _disasters);
            }
            Live();
            Dig();
            Meet();
            Learn();
            Believe();
            Govern();
            Fight();
            Suffer();
        }
    }

    private byte[] Frame(Func<int, double> value) => [.. Enumerable.Range(0, _people.Length).Select(c => (byte)Math.Round(Math.Min(255, value(c)), MidpointRounding.ToEven))];

    private double Away(int a, int b) => Math.Sqrt(_at[a].DistanceSquaredTo(_at[b]));

    // Any year of this decade.
    private int SomeYear() => _year + _rng.NextInt(Step);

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
