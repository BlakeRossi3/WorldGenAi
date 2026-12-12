using System.Runtime.CompilerServices;

namespace Chronicler.Golden.Tests;

/// <summary>
/// Compares output against a committed fixture. Run with CHRONICLER_UPDATE_GOLDENS=1 to rewrite fixtures
/// deliberately (then bump EngineInfo.EngineVersion if world output changed, and note it in DEVLOG).
/// </summary>
internal static class GoldenFile
{
    public static void Verify(string fixtureName, string actual, [CallerFilePath] string callerPath = "")
    {
        string sourcePath = Path.Combine(Path.GetDirectoryName(callerPath)!, "Fixtures", fixtureName);
        actual = actual.ReplaceLineEndings("\n");
        if (Environment.GetEnvironmentVariable("CHRONICLER_UPDATE_GOLDENS") == "1")
        {
            File.WriteAllText(sourcePath, actual);
            return;
        }
        Assert.True(File.Exists(sourcePath), $"Missing fixture {sourcePath}. Run tests with CHRONICLER_UPDATE_GOLDENS=1 to create it.");
        string expected = File.ReadAllText(sourcePath).ReplaceLineEndings("\n");
        Assert.Equal(expected, actual);
    }
}
