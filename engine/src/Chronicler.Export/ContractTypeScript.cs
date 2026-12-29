using Chronicler.Core;
using Chronicler.Export.Contract;
using Chronicler.Export.TypeScript;

namespace Chronicler.Export;

/// <summary>The generated TypeScript module for the world contract (written to web/src/lib/data/contract.ts).</summary>
public static class ContractTypeScript
{
    /// <summary>Generates the module text.</summary>
    public static string Generate() => TypeScriptGenerator.Generate(
        [typeof(WorldDocument), typeof(HistoryDocument)],
        [
            new("SCHEMA_VERSION", ContractInfo.SchemaVersion),
            new("ENGINE_VERSION", EngineInfo.EngineVersion),
        ]);
}
