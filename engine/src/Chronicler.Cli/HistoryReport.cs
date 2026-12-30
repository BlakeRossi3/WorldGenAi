using System.Globalization;
using System.Text;
using Chronicler.Core;
using Chronicler.Sim;
using Chronicler.Worldgen;

namespace Chronicler.Cli;

/// <summary>What came of many worlds' histories, as the Markdown table of docs/SIMULATION.md (TIME-007): the middle world, the lowest and the highest.</summary>
internal sealed class HistoryReport
{
    private readonly List<(string Name, string Format, List<double> Values)> _rows = [];
    private readonly SortedDictionary<Reason, int> _left = [], _wars = [];
    private readonly SortedDictionary<Good, int> _goods = [];
    private int _worlds;

    public void Add(GeneratedWorld world, History h)
    {
        _worlds++;
        int first = world.Mesh.BoundaryRegionCount, last = h.People.Count - 1;
        int[] land = [.. Enumerable.Range(0, world.CellCount).Where(c => world.Water.Cover[first + c] == Water.Land)];
        double People(int c) => h.People[last][c] * h.People[last][c] / 0.64;
        double Trees(int frame) => land.Sum(c => (double)h.Trees[frame][c] * h.Trees[frame][c]);

        // How much each realm held, by decade, and who holds what in the end.
        int steps = History.Years / History.Step;
        var held = new int[h.Realms.Count, steps + 2];
        var owner = new Dictionary<int, int>();
        for (int i = 0; i < h.Rules.Count; i++)
        {
            (int cell, int year, int to) = h.Rules[i];
            owner[cell] = to;
            if (to >= 0)
            {
                held[to, year / History.Step]++;
                held[to, i + 1 < h.Rules.Count && h.Rules[i + 1].Cell == cell ? h.Rules[i + 1].Year / History.Step : steps + 1]--;
            }
        }
        double largest = 0;
        for (int realm = 0; realm < h.Realms.Count; realm++)
        {
            for (int step = 0, cells = 0; step <= steps; step++)
            {
                cells += held[realm, step];
                largest = Math.Max(largest, cells);
            }
        }

        foreach ((string name, int age) in new[] { ("First strongholds, year", 3), ("First kingdoms, year", 4), ("High age, year", 5) })
        {
            int at = Enumerable.Range(0, last + 1).FirstOrDefault(f => land.Any(c => h.Craft[f][c] >= 25 * age), -1);
            Row(name, "N0", at < 0 ? double.PositiveInfinity : at * History.Frame);
        }
        Ruler[] rulers = [.. h.Realms.SelectMany(r => r.Rulers)];
        double[] lives = [.. h.Realms.Where(r => r.Fate != Fate.Lasts).Select(r => (double)(r.Ended - r.Founded)).Order()];
        int[] today = [.. land.Where(c => owner.GetValueOrDefault(c, -1) >= 0)];
        Market[] open = [.. h.Markets.Where(m => m.To == History.Years)];
        Row("Realms that ever were", "N0", h.Realms.Count);
        Row("Realms in the end", "N0", h.Realms.Count(r => r.Fate == Fate.Lasts));
        Row("**Of them in the high age**", "N0", today.Where(c => h.Craft[last][c] >= 25 * History.HighAge).Select(c => owner[c]).Distinct().Count());
        Row("Realms conquered", "N0", h.Realms.Count(r => r.Fate == Fate.Conquered));
        Row("Realms inherited or merged", "N0", h.Realms.Count(r => r.Fate == Fate.Joined));
        Row("Realms that fell apart", "N0", h.Realms.Count(r => r.Fate == Fate.Collapsed));
        Row("City republics", "N0", h.Realms.Count(r => r.Order == Order.Republic));
        Row("The largest realm ever, share of the land", "0%", largest / land.Length);
        Row("Life of a realm, years", "N0", lives[lives.Length / 2]);
        Row("Seats moved because the old one fell", "N0", h.Realms.Sum(r => r.Moves.Count(m => m.Reason == Reason.Conquest)));
        Row("Seats moved by choice", "N0", h.Realms.Sum(r => r.Moves.Count(m => m.Reason != Reason.Conquest)));
        Row("Reign, years", "N1", h.Realms.Sum(r => r.Ended - r.Founded) / (double)rulers.Length);
        Row("Rulers murdered", "0%", rulers.Count(r => r.Death == Death.Murder) / (double)rulers.Count(r => r.Death != Death.None));
        Row("Wars", "N0", h.Wars.Count);
        Row("Wars with allies", "0%", h.Wars.Count(w => w.With.Count + w.Against.Count > 0) / (double)h.Wars.Count);
        Row("Wars with soldiers for hire", "0%", h.Wars.Count(w => w.Hired > 0) / (double)h.Wars.Count);
        Row("Risings put down", "N0", h.Revolts.Count);
        Row("Peoples with a tongue of their own, ever", "N0", h.Folks.Count);
        Row("Famines", "N0", Blows(Blow.Famine));
        Row("Cities sacked", "N0", Blows(Blow.Sack));
        Row("Plagues", "N0", Blows(Blow.Plague));
        Row("Raids that killed over 150", "N0", Blows(Blow.Raid));
        Row("Eruptions", "N0", Blows(Blow.Eruption));
        Row("Forts", "N0", h.Monuments.Count(m => m.What == Work.Fort));
        Row("Castles of stone", "N0", Raised(Work.Fort, 1));
        Row("Castles with a second ring of walls", "N0", Raised(Work.Fort, 2));
        Row("Great castles", "N0", Raised(Work.Fort, 3));
        Row("Temples", "N0", h.Monuments.Count(m => m.What == Work.Temple));
        Row("Temples made greater once", "N0", Raised(Work.Temple, 1));
        Row("Temples made greater twice", "N0", Raised(Work.Temple, 2));
        Row("Temples made greater three times", "N0", Raised(Work.Temple, 3));
        Row("Valleys dammed, by lava", "N0", h.Lakes.Count(l => l.Lava));
        Row("Valleys dammed, by landslides", "N0", h.Lakes.Count(l => !l.Lava));
        Row("Markets ever", "N0", h.Markets.Count);
        Row("Markets in the last year", "N0", open.Length);
        Row("Of them ports", "N0", open.Count(m => m.Port));
        Row("The largest capital and its country, people", "N0", h.Realms.Where(r => r.Fate == Fate.Lasts).Max(r => People(r.Moves.Count > 0 ? r.Moves[^1].Cell : r.Seat)));
        Row("People in the last year, millions", "N1", land.Sum(People) / 1e6);
        Row("Trees left", "0%", Trees(last) / Trees(0));

        Tally(_left, h.Realms.Where(r => r.Parent >= 0).Select(r => r.Reason));
        Tally(_wars, h.Wars.Select(w => w.Reason));
        Tally(_goods, open.Select(m => m.Good));

        int Raised(Work what, int times) => h.Monuments.Count(m => m.What == what && m.Raised.Count >= times);
        int Blows(Blow blow) => h.Disasters.Count(d => d.Blow == blow);
    }

    public override string ToString()
    {
        var text = new StringBuilder(Inv($"{_worlds} worlds, engine {EngineInfo.EngineVersion}\n\n| | Middle | Lowest | Highest |\n|---|---|---|---|\n"));
        foreach ((string name, string format, List<double> values) in _rows)
        {
            values.Sort();
            string Tell(double value) => double.IsInfinity(value) ? "never" : value.ToString(format, CultureInfo.InvariantCulture);
            double middle = (values[(values.Count - 1) / 2] + values[values.Count / 2]) / 2;
            text.Append(Inv($"| {name} | {Tell(middle)} | {Tell(values[0])} | {Tell(values[^1])}{(values.Count(double.IsInfinity) is > 1 and int never ? $" ({never} worlds)" : "")} |\n"));
        }
        return text.Append(Inv($"\n- Why regions left: {Shares(_left)}\n- Why wars began: {Shares(_wars)}\n- What the last year's markets live on: {Shares(_goods)}\n")).ToString();
    }

    private void Row(string name, string format, double value)
    {
        if (_rows.Find(r => r.Name == name).Values is not { } values)
        {
            _rows.Add((name, format, values = []));
        }
        values.Add(value);
    }

    private static void Tally<T>(SortedDictionary<T, int> counts, IEnumerable<T> all) where T : struct
    {
        foreach (T one in all)
        {
            counts[one] = counts.GetValueOrDefault(one) + 1;
        }
    }

    private static string Shares<T>(SortedDictionary<T, int> counts) where T : struct
    {
        double all = counts.Values.Sum();
        return string.Join(", ", counts.OrderByDescending(c => c.Value).Where(c => c.Value > 0.005 * all).Select(c => Inv($"{c.Key} {c.Value / all:0%}")));
    }

    private static string Inv(FormattableString text) => text.ToString(CultureInfo.InvariantCulture);
}
