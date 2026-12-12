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
        IReadOnlyList<Vec2> boundary = BoundaryPoints.Generate(settings.Width, settings.Height, settings.Spacing);
        IReadOnlyList<Vec2> sites = PoissonDiscSampler.Sample(meshRng, settings.Width, settings.Height, settings.Spacing);
        sites = LloydRelaxation.Relax(boundary, sites, settings.Width, settings.Height, settings.RelaxIterations);
        DualMesh mesh = DualMeshBuilder.Build(boundary, sites);

        return new GeneratedWorld(seed, settings, mesh);
    }
}
