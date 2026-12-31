using Chronicler.Core;
using Chronicler.Core.Random;
using Chronicler.Geometry;

namespace Chronicler.Worldgen;

/// <summary>Runs the world-generation pipeline. Pure: same seed and settings give the same world.</summary>
public static class WorldGenerator
{
    /// <summary>Most terrain rolls tried before the last one is kept anyway.</summary>
    public const int MaxTerrainAttempts = 8;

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
        // Terrain is rerolled from its attempt streams until it passes the gate (QA-002); attempt 0 is the plain
        // "terrain" stream. After MaxTerrainAttempts the last attempt stands.
        float[] elevation;
        List<Volcano> volcanoes;
        Hydrology water;
        Geography land;
        var rolls = new List<TerrainMetrics>();
        do
        {
            (elevation, volcanoes) = template.Apply(mesh, WorldRng.DeriveAttempt(seed.Key, "terrain", rolls.Count), settings.Width, settings.Height);
            Geography.CleanCoast(mesh, elevation);
            water = Hydrology.Compute(mesh, elevation);
            land = Geography.Compute(mesh, elevation, water.Cover);
            rolls.Add(TerrainMetrics.Measure(mesh, water.Cover, land.LandmassSizes));
        }
        while (rolls.Count < MaxTerrainAttempts && rolls[^1].Failures(template.Archetype).Length > 0);
        volcanoes.RemoveAll(v => water.Cover[v.Region] != Water.Land); // a cone that never broke the surface, or too small an island to keep
        Climate climate = Climate.Compute(mesh, water, settings.Height, WorldRng.Derive(seed.Key, "climate"), WorldRng.Derive(seed.Key, "wind"));
        water = water.Rain(climate.Rainfall);
        List<River> rivers = Rivers.Trace(mesh, water, WorldRng.Derive(seed.Key, "meanders"));
        int courses = rivers.Count; // the arms of deltas come after
        IReadOnlyList<Delta> deltas = Deltas.Build(mesh, elevation, water, climate, rivers, WorldRng.Derive(seed.Key, "deltas"));
        IReadOnlyList<Oxbow> oxbows = Oxbows.Find(mesh, water, rivers, courses, WorldRng.Derive(seed.Key, "oxbows"));
        return new GeneratedWorld(seed, settings, mesh, template.Archetype, rolls, elevation, water, land, volcanoes,
            rivers, deltas, oxbows, climate, land.Reefs(mesh, elevation, water.Cover, climate.Temperature),
            Biomes.Classify(mesh, elevation, water, land, climate));
    }
}
