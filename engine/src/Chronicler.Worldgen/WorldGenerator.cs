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

        // Stream names ("mesh", "archetype", "terrain") are part of the determinism contract.
        IReadOnlyList<Vec2> boundary = BoundaryPoints.Generate(settings.Width, settings.Height, settings.Spacing);
        IReadOnlyList<Vec2> sites = PoissonDiscSampler.Sample(WorldRng.Derive(seed.Key, "mesh"), settings.Width, settings.Height, settings.Spacing);
        sites = LloydRelaxation.Relax(boundary, sites, settings.Width, settings.Height, settings.RelaxIterations);
        DualMesh mesh = DualMeshBuilder.Build(boundary, sites);

        // The archetype has its own stream, so choosing (or overriding) it never shifts the terrain draws.
        TerrainTemplate template = settings.Archetype is { } archetype
            ? TerrainTemplate.Get(archetype)
            : WorldRng.Derive(seed.Key, "archetype").Pick(TerrainTemplate.All);
        (float[] elevation, List<Volcano> volcanoes) = template.Apply(mesh, WorldRng.Derive(seed.Key, "terrain"), settings.Width, settings.Height);
        Geography.CleanCoast(mesh, elevation);
        Hydrology water = Hydrology.Compute(mesh, elevation);
        Geography land = Geography.Compute(mesh, elevation, water.Cover);
        Climate climate = Climate.Compute(mesh, water, settings.Height, WorldRng.Derive(seed.Key, "climate"), WorldRng.Derive(seed.Key, "wind"));
        water = water.Rain(climate.Rainfall);
        return new GeneratedWorld(seed, settings, mesh, template.Archetype, elevation, water, land, volcanoes,
            Rivers.Trace(mesh, water, WorldRng.Derive(seed.Key, "meanders")), climate, land.Reefs(mesh, elevation, water.Cover, climate.Temperature),
            Biomes.Classify(mesh, elevation, water, land, climate));
    }
}
