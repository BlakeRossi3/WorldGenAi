using Chronicler.Core;
using Chronicler.Core.Random;
using Chronicler.Geometry;

namespace Chronicler.Worldgen;

/// <summary>Runs the world-generation pipeline. Pure: same seed and settings give the same world.</summary>
public static class WorldGenerator
{
    /// <summary>Name of the RNG stream for mesh sampling. Part of the determinism contract.</summary>
    public const string MeshStream = "mesh";

    /// <summary>Generates a world.</summary>
    public static GeneratedWorld Generate(WorldSeed seed, WorldGenSettings? settings = null)
    {
        settings ??= WorldGenSettings.Default;
        settings.Validate();

        Pcg32 meshRng = WorldRng.Derive(seed.Key, MeshStream);
        IReadOnlyList<Vec2> points = PoissonDiscSampler.Sample(meshRng, settings.Width, settings.Height, settings.Spacing);

        return new GeneratedWorld(seed, settings, points);
    }
}
