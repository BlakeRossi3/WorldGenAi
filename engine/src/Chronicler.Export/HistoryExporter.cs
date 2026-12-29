using System.Buffers.Binary;
using System.Text.Json;
using Chronicler.Export.Contract;
using Chronicler.Sim;

namespace Chronicler.Export;

/// <summary>
/// Writes a history as one file: the length of its <see cref="HistoryDocument"/> (32 bits, little-endian) and that document
/// as JSON; people, craft and trees (<see cref="History"/>), each cell by cell, a byte a frame, less the frame before; then
/// who ruled and who believed what, each as how often it changed in every cell, and the moments (in <see cref="History.Step"/>s)
/// and new owners (plus one, 0 for none) of all changes. Of these the low bytes come first, then the high ones: that compresses best.
/// </summary>
public static class HistoryExporter
{
    /// <summary>The file.</summary>
    public static byte[] ToBytes(History history)
    {
        ArgumentNullException.ThrowIfNull(history);
        var document = new HistoryDocument(History.Years, History.Frame, History.Step,
            [.. history.Realms.Select(r => new RealmInfo(r.Name, r.Seat, r.Founded, r.Parent, (int)r.Reason, r.Ended, (int)r.Fate, r.By, (int)r.Why, (int)r.Renown,
                [.. r.Rulers.Select(q => new RulerInfo(q.Name, q.From, (int)q.Gift, q.Faith, (int)q.Rose))]))],
            [.. history.Wars.Select(w => new WarInfo(w.Attacker, w.Defender, w.From, w.To, (int)w.Reason, w.Won, w.Dead))],
            [.. history.Faiths.Select(f => new FaithInfo(f.Name, (int)f.Reveres, f.Cell, f.Founded, f.Parent))],
            [.. history.Mines.Select(m => new MineInfo(m.Cell, (int)m.Metal, m.Opened, m.Closed, m.Tonnes))],
            [.. history.Disasters.Select(d => new DisasterInfo(d.Year, d.Cell, d.Volcano, d.Dead))]);
        byte[] json = JsonSerializer.SerializeToUtf8Bytes(document, ContractJsonContext.Default.HistoryDocument);

        using var file = new MemoryStream();
        Span<byte> length = stackalloc byte[4];
        BinaryPrimitives.WriteInt32LittleEndian(length, json.Length);
        file.Write(length);
        file.Write(json);
        int cells = history.People[0].Length;
        foreach (IReadOnlyList<byte[]> field in new[] { history.People, history.Craft, history.Trees })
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
        foreach (IReadOnlyList<Change> changes in new[] { history.Rules, history.Beliefs })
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
