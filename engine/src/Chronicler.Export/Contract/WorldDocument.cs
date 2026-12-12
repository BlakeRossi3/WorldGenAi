using System.ComponentModel;

namespace Chronicler.Export.Contract;

// The JSON contract between the engine and the web app. TypeScript types are generated from these records
// (`chronicler types`), so they are the single source of truth. [Description] becomes a TSDoc comment.
// Changing a shape here requires bumping ContractInfo.SchemaVersion.

/// <summary>Root of an exported world.</summary>
[Description("Root of an exported world (engine → web contract).")]
public sealed record WorldDocument(
    [property: Description("Version of this JSON shape. The web app refuses versions it does not know.")] int SchemaVersion,
    [property: Description("Engine version that generated the world; a different engine may generate a different world from the same seed.")] string EngineVersion,
    [property: Description("World seed (unsigned 32-bit integer).")] uint Seed,
    [property: Description("Map dimensions and resolution.")] MapInfo Map,
    [property: Description("Mesh sites.")] PointSet Points);

/// <summary>Map dimensions and resolution.</summary>
[Description("Map dimensions and resolution.")]
public sealed record MapInfo(
    [property: Description("Width in map units.")] double Width,
    [property: Description("Height in map units.")] double Height,
    [property: Description("Minimum distance between mesh points, in map units.")] double Spacing);

/// <summary>A compact list of 2D points.</summary>
[Description("A compact list of 2D points.")]
public sealed record PointSet(
    [property: Description("Number of points.")] int Count,
    [property: Description("Flat coordinates [x0, y0, x1, y1, ...], rounded to 2 decimals.")] double[] Xy);

/// <summary>Contract-level constants.</summary>
public static class ContractInfo
{
    /// <summary>Current version of the JSON shape. Bump on any breaking or additive change to the records.</summary>
    public const int SchemaVersion = 1;
}
