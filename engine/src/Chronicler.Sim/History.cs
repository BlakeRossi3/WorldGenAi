using Chronicler.Peoples;

namespace Chronicler.Sim;

/// <summary>From <paramref name="Year"/> on, map cell <paramref name="Cell"/> belongs to <paramref name="To"/> (-1: to none): a realm, a faith or a people.</summary>
public readonly record struct Change(int Cell, int Year, int To);

/// <summary>
/// All that happened in a world (D-066), from the first wanderers to the last year. It is decided once, by decades, and the map
/// then shows any year of it. Fields per map cell are kept every <see cref="Frame"/> years, the first in year 0.
/// </summary>
public sealed class History
{
    /// <summary>The last year.</summary>
    public const int Years = 10_000;

    /// <summary>Years it moves on at a time.</summary>
    public const int Step = 10;

    /// <summary>Years between two frames.</summary>
    public const int Frame = 100;

    /// <summary>The last age: the most a people's craft can be.</summary>
    public const int HighAge = 5;

    /// <summary>How many live in each cell, by frame: 0.8 times the square root of their number.</summary>
    public required IReadOnlyList<byte[]> People { get; init; }

    /// <summary>
    /// How far each cell's people have come, by frame: 25 times the ages behind them (0 wanderers, 1 farmers, 2 villages, 3
    /// strongholds, 4 kingdoms, 5 the high age).
    /// </summary>
    public required IReadOnlyList<byte[]> Craft { get; init; }

    /// <summary>Full-grown trees in each cell, by frame: 0.05 times the square root of their number.</summary>
    public required IReadOnlyList<byte[]> Trees { get; init; }

    /// <summary>How many in a hundred of each cell's people were not free, by frame.</summary>
    public required IReadOnlyList<byte[]> Bound { get; init; }

    /// <summary>How much warmer than usual it was, by frame, °C.</summary>
    public required IReadOnlyList<double> Warmth { get; init; }

    /// <summary>Every change of ruler, by cell and then by year.</summary>
    public required IReadOnlyList<Change> Rules { get; init; }

    /// <summary>Every change of faith, by cell and then by year.</summary>
    public required IReadOnlyList<Change> Beliefs { get; init; }

    /// <summary>Every change of tongue, by cell and then by year.</summary>
    public required IReadOnlyList<Change> Tongues { get; init; }

    /// <summary>The realms, in order of their founding.</summary>
    public required IReadOnlyList<Realm> Realms { get; init; }

    /// <summary>The wars, in order.</summary>
    public required IReadOnlyList<War> Wars { get; init; }

    /// <summary>Who paid tribute to whom, in order.</summary>
    public required IReadOnlyList<Bond> Bonds { get; init; }

    /// <summary>The great risings that were put down, in order.</summary>
    public required IReadOnlyList<Revolt> Revolts { get; init; }

    /// <summary>The leagues of free towns, in order.</summary>
    public required IReadOnlyList<League> Leagues { get; init; }

    /// <summary>What rulers set down, in order.</summary>
    public required IReadOnlyList<Decree> Decrees { get; init; }

    /// <summary>The faiths, in order.</summary>
    public required IReadOnlyList<Faith> Faiths { get; init; }

    /// <summary>The peoples, in order.</summary>
    public required IReadOnlyList<Folk> Folks { get; init; }

    /// <summary>What was found out, in order.</summary>
    public required IReadOnlyList<Discovery> Discoveries { get; init; }

    /// <summary>The great works, in order.</summary>
    public required IReadOnlyList<Monument> Monuments { get; init; }

    /// <summary>The mines, in the order they closed.</summary>
    public required IReadOnlyList<Mine> Mines { get; init; }

    /// <summary>The disasters, in order.</summary>
    public required IReadOnlyList<Disaster> Disasters { get; init; }

    /// <summary>The lakes that landslides and lava dammed, in order.</summary>
    public required IReadOnlyList<Lake> Lakes { get; init; }

    /// <summary>The market towns and trading ports, in order.</summary>
    public required IReadOnlyList<Market> Markets { get; init; }

    /// <summary>The trade routes, a stretch at a time, in order.</summary>
    public required IReadOnlyList<Route> Routes { get; init; }

    /// <summary>Every cell whose people lived in villages or better while a realm was ruled from it or it had a market, by number.</summary>
    public IReadOnlyList<Centre> Centres
    {
        get
        {
            var cells = new SortedSet<int>();
            void Add(int cell, int from, int to)
            {
                for (int f = (from + Frame - 1) / Frame; f <= to / Frame; f++)
                {
                    _ = Craft[f][cell] >= 62 && cells.Add(cell);
                }
            }
            foreach (Realm realm in Realms)
            {
                (int seat, int since) = (realm.Seat, realm.Founded);
                foreach (Move move in realm.Moves)
                {
                    Add(seat, since, move.Year);
                    (seat, since) = (move.Cell, move.Year);
                }
                Add(seat, since, realm.Ended);
            }
            foreach (Market market in Markets)
            {
                Add(market.Cell, market.From, market.To);
            }
            return [.. cells.Select(c => new Centre(c, People.Max(now => now[c] / 0.8 * now[c] / 0.8), Markets.Any(market => market.Cell == c && market.Port)))];
        }
    }

    /// <summary>By frame: how far each of the world's deltas reached, as a share of what it does at the end.</summary>
    public required IReadOnlyList<double[]> Deltas { get; init; }
}
