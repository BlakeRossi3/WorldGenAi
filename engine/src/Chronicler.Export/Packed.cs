using System.Buffers.Binary;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace Chronicler.Export;

/// <summary>
/// A JSON document in columns, a third to a half smaller on its way than as text (D-109). Things alike lie side by side: of a list of rulers first all names,
/// then all years. The file is the length of an outline (32 bits, little-endian), the outline as JSON, then the numbers. The outline tells what a list of values is, starting
/// with the document alone in one: <c>{"o": {name: outline}}</c> objects with these properties; <c>{"a": [lengths, items]}</c> arrays, the items of all in one list;
/// <c>{"n": [decimals, told, bytes]}</c> numbers; <c>{"j": [...]}</c> the values themselves. Numbers are whole ones once multiplied by 10 to the <c>decimals</c>, each less the one <c>told</c> places before it,
/// or for 4 less the largest so far plus one; folded (0, -1, 1, -2 … become 0, 1, 2, 3 …), and all their lowest <c>bytes</c> come first.
/// </summary>
public static class Packed
{
    private const int FromLargest = 4;

    /// <summary>The file for a document.</summary>
    public static byte[] ToBytes(JsonElement document)
    {
        using var numbers = new MemoryStream();
        byte[] outline = JsonSerializer.SerializeToUtf8Bytes(Outline([document], numbers));
        byte[] file = new byte[4 + outline.Length + numbers.Length];
        BinaryPrimitives.WriteInt32LittleEndian(file, outline.Length);
        outline.CopyTo(file, 4);
        numbers.ToArray().CopyTo(file, 4 + outline.Length);
        return file;
    }

    private static JsonObject Outline(IReadOnlyList<JsonElement> values, Stream numbers)
    {
        bool All(JsonValueKind kind) => values.Count > 0 && values.All(value => value.ValueKind == kind);
        if (All(JsonValueKind.Object))
        {
            return new JsonObject { ["o"] = new JsonObject(values[0].EnumerateObject().Select(property =>
                KeyValuePair.Create(property.Name, (JsonNode?)Outline([.. values.Select(value => value.GetProperty(property.Name))], numbers)))) };
        }
        if (All(JsonValueKind.Array))
        {
            JsonArray lengths = Column([.. values.Select(value => (decimal)value.GetArrayLength())], numbers);
            return new JsonObject { ["a"] = new JsonArray(new JsonObject { ["n"] = lengths }, Outline([.. values.SelectMany(value => value.EnumerateArray())], numbers)) };
        }
        return All(JsonValueKind.Number)
            ? new JsonObject { ["n"] = Column([.. values.Select(value => value.GetDecimal())], numbers) }
            : new JsonObject { ["j"] = new JsonArray([.. values.Select(value => JsonSerializer.SerializeToNode(value))]) };
    }

    private static JsonArray Column(decimal[] values, Stream numbers)
    {
        int decimals = values.Max(value => value.Scale);
        decimal scale = 1;
        for (int i = 0; i < decimals; i++)
        {
            scale *= 10;
        }
        long[] whole = [.. values.Select(value => (long)(value * scale))];
        // The way that leaves the smallest numbers.
        (int told, ulong[] left) = Enumerable.Range(0, FromLargest + 1).Select(way => (way, Left(whole, way))).MinBy(way => way.Item2.Sum(n => 64 - long.LeadingZeroCount((long)n)));
        int bytes = 1;
        while (left.Max() >> (8 * bytes) > 0)
        {
            bytes++;
        }
        for (int k = 0; k < bytes; k++)
        {
            numbers.Write([.. left.Select(n => (byte)(n >> (8 * k)))]);
        }
        return [decimals, told, bytes];
    }

    private static ulong[] Left(long[] whole, int told)
    {
        ulong[] left = new ulong[whole.Length];
        long largest = -1;
        for (int i = 0; i < whole.Length; i++)
        {
            long difference = whole[i] - (told == FromLargest ? largest + 1 : told > 0 && i >= told ? whole[i - told] : 0);
            largest = Math.Max(largest, whole[i]);
            left[i] = (ulong)((difference << 1) ^ (difference >> 63));
        }
        return left;
    }
}
