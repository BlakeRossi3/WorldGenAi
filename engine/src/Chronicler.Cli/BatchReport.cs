using System.Globalization;
using System.Text;
using Chronicler.Core;
using Chronicler.Worldgen;

namespace Chronicler.Cli;

/// <summary>One world of a batch: its terrain rolls (the last is the accepted world) and generation time.</summary>
internal sealed record BatchRow(uint Seed, string Archetype, IReadOnlyList<TerrainMetrics> Rolls, double Milliseconds);

/// <summary>Writes a batch as <c>terrain.csv</c> and a self-contained <c>terrain.html</c> report (QA-003).</summary>
internal static class BatchReport
{
    private static readonly (string Name, Func<TerrainMetrics, double> Value)[] Metrics =
    [
        ("Land ratio", m => m.LandRatio), ("Landmasses", m => m.Landmasses), ("Largest share", m => m.LargestShare),
        ("Slivers", m => m.Slivers), ("Edge contact", m => m.EdgeContact), ("Coast complexity", m => m.CoastComplexity),
    ];

    public static void Write(DirectoryInfo dir, IReadOnlyList<BatchRow> rows)
    {
        dir.Create();
        var csv = new StringBuilder("seed,archetype,attempts,firstRollFails,landRatio,landmasses,largestShare,slivers,edgeContact,coastComplexity,ms\n");
        foreach (BatchRow r in rows)
        {
            TerrainMetrics m = r.Rolls[^1];
            csv.Append(Inv($"{r.Seed},{r.Archetype},{r.Rolls.Count},{string.Join('+', r.Rolls[0].Failures(r.Archetype))},{m.LandRatio:F4},{m.Landmasses},{m.LargestShare:F4},{m.Slivers},{m.EdgeContact:F4},{m.CoastComplexity:F3},{r.Milliseconds:F0}\n"));
        }
        File.WriteAllText(Path.Combine(dir.FullName, "terrain.csv"), csv.ToString());

        string[] groups = [.. rows.Select(r => r.Archetype).Distinct().Order(StringComparer.Ordinal)];
        var html = new StringBuilder(Inv($"""
            <!doctype html><meta charset="utf-8"><title>Chronicler batch</title>
            <style>body{"{"}font:13px system-ui;margin:24px;color:#3b2f24;background:#f6efdf{"}"} table{"{"}border-collapse:collapse;margin:12px 0 24px{"}"}
            td,th{"{"}padding:3px 10px;text-align:right;border-bottom:1px solid #d8c9a6{"}"} th:first-child,td:first-child{"{"}text-align:left{"}"}
            svg{"{"}background:#fff9ec;margin-right:8px{"}"}</style>
            <h1>Terrain batch</h1><p>{rows.Count} worlds (seeds {rows[0].Seed}–{rows[^1].Seed}), engine {EngineInfo.EngineVersion}, {rows.Sum(r => r.Milliseconds) / 1000:F0} s.
            Metrics are of the accepted world; gate failures are of each world's first roll (docs/QUALITY.md).</p>
            <table><tr><th></th><th>worlds</th><th>mean attempts</th><th>max</th>{string.Concat(TerrainMetrics.Gates.Select(g => $"<th>first roll fails {g}</th>"))}<th>ms p50</th><th>ms p95</th></tr>
            """));
        foreach (string group in groups.Append("all"))
        {
            BatchRow[] g = [.. rows.Where(r => group == "all" || r.Archetype == group)];
            double[] ms = [.. g.Select(r => r.Milliseconds).Order()];
            html.Append(Inv($"<tr><td>{group}</td><td>{g.Length}</td><td>{g.Average(r => r.Rolls.Count):F2}</td><td>{g.Max(r => r.Rolls.Count)}</td>"));
            foreach (string gate in TerrainMetrics.Gates)
            {
                html.Append(Inv($"<td>{100.0 * g.Count(r => r.Rolls[0].Failures(r.Archetype).Contains(gate)) / g.Length:F1}%</td>"));
            }
            html.Append(Inv($"<td>{ms[ms.Length / 2]:F0}</td><td>{ms[(int)(0.95 * (ms.Length - 1))]:F0}</td></tr>\n"));
        }
        html.Append("</table>");
        foreach ((string name, Func<TerrainMetrics, double> value) in Metrics)
        {
            double lo = rows.Min(r => value(r.Rolls[^1])), hi = rows.Max(r => value(r.Rolls[^1]));
            html.Append(Inv($"<h2>{name}</h2><p>"));
            foreach (string group in groups)
            {
                html.Append(Histogram(group, [.. rows.Where(r => r.Archetype == group).Select(r => value(r.Rolls[^1]))], lo, hi));
            }
            html.Append("</p>");
        }
        File.WriteAllText(Path.Combine(dir.FullName, "terrain.html"), html.ToString());
    }

    // 20 bins from lo to hi, scaled to the fullest bin; the range is shared across archetypes so they compare.
    private static string Histogram(string title, double[] values, double lo, double hi)
    {
        const int Bins = 20, W = 300, H = 90;
        int[] counts = new int[Bins];
        foreach (double v in values)
        {
            counts[hi > lo ? Math.Min(Bins - 1, (int)((v - lo) / (hi - lo) * Bins)) : 0]++;
        }
        var svg = new StringBuilder(Inv($"<svg width=\"{W}\" height=\"{H + 30}\"><text x=\"4\" y=\"14\">{title} ({values.Length})</text>"));
        for (int i = 0; i < Bins; i++)
        {
            double h = H * counts[i] / (double)Math.Max(1, counts.Max());
            svg.Append(Inv($"<rect x=\"{i * W / Bins + 1}\" y=\"{20 + H - h:F1}\" width=\"{W / Bins - 2}\" height=\"{h:F1}\" fill=\"#8a6d3b\"/>"));
        }
        return svg.Append(Inv($"<text x=\"2\" y=\"{H + 28}\">{lo:G3}</text><text x=\"{W - 2}\" y=\"{H + 28}\" text-anchor=\"end\">{hi:G3}</text></svg>")).ToString();
    }

    private static string Inv(FormattableString text) => text.ToString(CultureInfo.InvariantCulture);
}
