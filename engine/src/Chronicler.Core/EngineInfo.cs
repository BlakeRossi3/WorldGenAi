namespace Chronicler.Core;

/// <summary>Version information that is embedded in every exported world.</summary>
public static class EngineInfo
{
    /// <summary>
    /// Version of the generation output. Bump it whenever the same seed produces a different world,
    /// and update the golden fixtures in the same commit (see CLAUDE.md, "Determinism").
    /// </summary>
    public const string EngineVersion = "0.19.0";
}
