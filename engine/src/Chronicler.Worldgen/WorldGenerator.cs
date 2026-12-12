using Chronicler.Core;
using Chronicler.Core.Random;
using Chronicler.Geometry;

namespace Chronicler.Worldgen;

/// <summary>Runs the world-generation pipeline. Pure: same seed and settings give the same world.</summary>
public static class WorldGenerator
{
    /// <summary>Generates a world.</summary>
    public static GeneratedWorld Generate(WorldSeed seed, WorldGenSettings? settings = null)
    {
        settings ??= WorldGenSettings.Default;
        settings.Validate();

        // Stream names ("mesh", "terrain") are part of the determinism contract.
        IReadOnlyList<Vec2> boundary = BoundaryPoints.Generate(settings.Width, settings.Height, settings.Spacing);
        IReadOnlyList<Vec2> sites = PoissonDiscSampler.Sample(WorldRng.Derive(seed.Key, "mesh"), settings.Width, settings.Height, settings.Spacing);
        sites = LloydRelaxation.Relax(boundary, sites, settings.Width, settings.Height, settings.RelaxIterations);
        DualMesh mesh = DualMeshBuilder.Build(boundary, sites);

        float[] elevation = PlaceholderTerrain(mesh, WorldRng.Derive(seed.Key, "terrain"), settings);
        return new GeneratedWorld(seed, settings, mesh, elevation);
    }

    // Temporary until heightmap templates land (WG-005/WG-006): one central continent plus a few smaller hills.
    private static float[] PlaceholderTerrain(DualMesh mesh, Pcg32 rng, WorldGenSettings settings)
    {
        float[] elevation = new float[mesh.RegionCount];
        Heightmap.Hill(mesh, elevation, rng, RandomCell(mesh, rng, settings, 0.4), height: 0.8f, decay: 0.95f);
        for (int i = 0; i < 4; i++)
        {
            Heightmap.Hill(mesh, elevation, rng, RandomCell(mesh, rng, settings, 0.2), rng.NextFloat(0.3f, 0.5f), rng.NextFloat(0.85f, 0.9f));
        }
        return elevation;
    }

    // A random interior cell whose site lies at least `margin` (fraction of the map) away from every edge.
    private static int RandomCell(DualMesh mesh, Pcg32 rng, WorldGenSettings settings, double margin)
    {
        while (true)
        {
            int r = rng.NextInt(mesh.BoundaryRegionCount, mesh.SolidRegionCount);
            Vec2 p = mesh.RegionPosition(r);
            if (p.X > margin * settings.Width && p.X < (1 - margin) * settings.Width && p.Y > margin * settings.Height && p.Y < (1 - margin) * settings.Height)
            {
                return r;
            }
        }
    }
}
