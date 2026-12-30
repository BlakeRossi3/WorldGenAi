using System.Buffers.Binary;
using System.Text.Json;
using Chronicler.Export.Contract;
using Chronicler.Sim;

namespace Chronicler.Export;

/// <summary>
/// Writes a history as one file: the length of its <see cref="HistoryDocument"/> (32 bits, little-endian) and that document
/// as JSON; people, craft, trees and those not free (<see cref="History"/>), each cell by cell, a byte a frame, less the frame before; then
/// who ruled, who believed what and who spoke what, each as how often it changed in every cell, and the moments (in <see cref="History.Step"/>s)
/// and new owners (plus one, 0 for none) of all changes. Of these the low bytes come first, then the high ones: that compresses best.
/// </summary>
public static class HistoryExporter
{
    /// <summary>The file.</summary>
    public static byte[] ToBytes(History history)
    {
        ArgumentNullException.ThrowIfNull(history);
        var document = new HistoryDocument(History.Years, History.Frame, History.Step, [.. history.Warmth],
            [.. history.Realms.Select(r => new RealmInfo(r.Name, r.Seat, r.Folk, r.Founded, r.Parent, (int)r.Reason, r.Ended, (int)r.Fate, r.By, (int)r.Why, (int)r.Order, (int)r.Renown, [.. r.Moves.Select(m => new MoveInfo(m.Year, m.Cell, (int)m.Reason))],
                [.. r.Rulers.Select(q => new RulerInfo(q.Name, q.From, q.Born, (int)q.Kin, (int)q.Gift, q.Faith, (int)q.Rose, (int)q.Death, q.Tax, q.Parent, [.. q.Children.SelectMany(k => new[] { k.Born - q.Born, k.Died - k.Born })], (int)q.Aim, q.Target, q.Sworn, q.Done, q.By))]))],
            [.. history.Wars.Select(w => new WarInfo(w.Attacker, w.Defender, w.From, w.To, (int)w.Reason, w.Won, w.Dead, w.Hired, w.Greatest is Battle b ? [b.Year, b.Cell, b.Dead] : [], [.. w.With], [.. w.Against], (int)w.Wrong, w.Since, w.Broken))],
            [.. history.Realms.SelectMany((r, realm) => r.Rulers.SelectMany((q, ruler) => q.Children.Select((k, child) => (k, child)).Where(x => x.k.To >= 0).Select(x => new WeddingInfo(x.k.Wed, realm, ruler, x.child, x.k.To))))],
            [.. history.Bonds.Select(b => new BondInfo(b.Vassal, b.Lord, b.From, b.To))],
            [.. history.Revolts.Select(r => new RevoltInfo(r.Year, r.Cell, r.Realm, (int)r.Reason, r.Dead))],
            [.. history.Leagues.Select(l => new LeagueInfo(l.From, l.To, [.. l.Realms]))],
            [.. history.Decrees.Select(d => new DecreeInfo((int)d.What, d.Year, d.Realm, d.Ruler))],
            [.. history.Faiths.Select(f => new FaithInfo(f.Name, (int)f.Reveres, f.Cell, f.Founded, f.Parent, [.. f.Pilgrims]))],
            [.. history.Folks.Select(f => new FolkInfo(f.Name, f.Cell, f.Founded, f.Parent))],
            [.. history.Discoveries.Select(d => new DiscoveryInfo((int)d.What, d.Year, d.Cell, d.Realm))],
            [.. history.Monuments.Select(m => new MonumentInfo((int)m.What, m.Year, m.Cell, m.Realm, m.Ruler, m.Robbed, [.. m.Raised]))],
            [.. history.Mines.Select(m => new MineInfo(m.Cell, (int)m.Metal, m.Opened, m.Closed, m.Tonnes))],
            [.. history.Disasters.Select(d => new DisasterInfo(d.Year, d.Cell, (int)d.Blow, d.Dead))],
            [.. history.Lakes.Select(l => new LakeInfo(l.Cell, l.From, l.To, l.Dead, l.Homeless, l.Lava))],
            [.. history.Markets.Select(m => new MarketInfo(m.Cell, m.From, m.To, (int)m.Good, m.Port, m.Silted, (int)m.Bought))],
            [.. history.Routes.SelectMany(r => new[] { r.A, r.B, r.From, r.To, (int)r.Good })],
            [.. history.Deltas]);
        byte[] json = JsonSerializer.SerializeToUtf8Bytes(document, ContractJsonContext.Default.HistoryDocument);

        using var file = new MemoryStream();
        Span<byte> length = stackalloc byte[4];
        BinaryPrimitives.WriteInt32LittleEndian(length, json.Length);
        file.Write(length);
        file.Write(json);
        int cells = history.People[0].Length;
        foreach (IReadOnlyList<byte[]> field in new[] { history.People, history.Craft, history.Trees, history.Bound })
        {
            for (int c = 0; c < cells; c++)
            {
                int before = 0;
                foreach (byte[] frame in field)
                {
                    file.WriteByte((byte)(frame[c] - before));
                    before = frame[c];
                }
            }
        }
        foreach (IReadOnlyList<Change> changes in new[] { history.Rules, history.Beliefs, history.Tongues })
        {
            int[] often = new int[cells];
            foreach (Change change in changes)
            {
                often[change.Cell]++;
            }
            foreach (int[] numbers in new int[][] { often, [.. changes.Select(c => c.Year / History.Step)], [.. changes.Select(c => c.To + 1)] })
            {
                file.Write([.. numbers.Select(n => (byte)n)]);
                file.Write([.. numbers.Select(n => (byte)(n >> 8))]);
            }
        }
        return file.ToArray();
    }
}
