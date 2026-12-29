using System.Text.Json.Serialization;

namespace Chronicler.Export.Contract;

/// <summary>
/// Source-generated System.Text.Json metadata: no reflection at runtime, which keeps output stable and
/// keeps the door open for trimmed WebAssembly builds (M8).
/// </summary>
[JsonSourceGenerationOptions(
    PropertyNamingPolicy = JsonKnownNamingPolicy.CamelCase,
    WriteIndented = false,
    UseStringEnumConverter = true)]
[JsonSerializable(typeof(WorldDocument))]
[JsonSerializable(typeof(HistoryDocument))]
public sealed partial class ContractJsonContext : JsonSerializerContext;
