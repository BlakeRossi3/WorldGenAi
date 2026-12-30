using Chronicler.Core;
using Chronicler.Export;
using Chronicler.Geometry;
using Chronicler.Peoples;
using Chronicler.Sim;
using Chronicler.Worldgen;
using System.IO.Compression;
using Microsoft.AspNetCore.ResponseCompression;

var builder = WebApplication.CreateBuilder(args);
const string DevCors = "dev";
builder.Services.AddCors(options => options.AddPolicy(DevCors, policy =>
    policy.WithOrigins("http://localhost:5173", "http://127.0.0.1:5173").AllowAnyHeader().WithMethods("GET")));
builder.Services.AddResponseCompression(options =>
    options.MimeTypes = ResponseCompressionDefaults.MimeTypes.Concat(["application/octet-stream"]));
builder.Services.Configure<BrotliCompressionProviderOptions>(options => options.Level = CompressionLevel.Optimal);

var app = builder.Build();
app.UseResponseCompression();
app.UseCors(DevCors);

const int Kept = 2; // some 700 MB each, and a small host has 2 GB
ThreadPool.SetMinThreads(32, 32); // many requests wait for a world being made: they mustn't keep those that needn't waiting too
var recent = new List<(uint Seed, Lazy<GeneratedWorld> World, Lazy<TerrainDetail> Detail, Lazy<Settlements> People, Lazy<History> History)>(); // the worlds last asked for, newest at the end
(uint Seed, Lazy<GeneratedWorld> World, Lazy<TerrainDetail> Detail, Lazy<Settlements> People, Lazy<History> History) Recall(WorldSeed seed)
{
    lock (recent)
    {
        int at = recent.FindIndex(entry => entry.Seed == seed.Value);
        // Lazy: requests that arrive together wait for one world instead of each making it.
        var world = new Lazy<GeneratedWorld>(() => WorldGenerator.Generate(seed));
        var detail = new Lazy<TerrainDetail>(() => new TerrainDetail(world.Value));
        var history = new Lazy<History>(() => HistoryMaker.Make(world.Value));
        var entry = at >= 0 ? recent[at] : (seed.Value, world, detail, new(() => new Settlements(detail.Value, history.Value.Centres)), history);
        if (at >= 0 || recent.Count == Kept)
        {
            recent.RemoveAt(Math.Max(at, 0));
        }
        recent.Add(entry);
        return entry;
    }
}

app.MapGet("/api/health", () => Results.Ok(new { status = "ok", engineVersion = EngineInfo.EngineVersion }));

// Worlds and tiles are pure functions of (seed, engineVersion), so responses can be cached aggressively.
app.MapGet("/api/worlds/{seed}", (string seed, HttpContext http) =>
{
    if (!WorldSeed.TryParse(seed, out WorldSeed worldSeed))
    {
        return BadSeed();
    }
    Cacheable(http, $"{worldSeed}");
    return Results.Bytes(WorldExporter.ToJsonBytes(WorldExporter.ToDocument(Recall(worldSeed).World.Value)), "application/json");
});

// Answers once the server can draw the world close up. The page asks as soon as it opens: a server just started takes half a minute, and
// what it has told before comes from the cache in front of it, so it wouldn't begin before someone zooms in (PERF-008).
app.MapGet("/api/worlds/{seed}/ready", (string seed, HttpContext http) =>
{
    if (!WorldSeed.TryParse(seed, out WorldSeed worldSeed))
    {
        return BadSeed();
    }
    http.Response.Headers.CacheControl = "no-store";
    return Results.Ok(Recall(worldSeed).People.Value.Roads.Count);
});

app.MapGet("/api/worlds/{seed}/tiles/{z:int}/{x:int}/{y:int}", (string seed, int z, int x, int y, HttpContext http) =>
{
    if (!WorldSeed.TryParse(seed, out WorldSeed worldSeed))
    {
        return BadSeed();
    }
    (_, _, Lazy<TerrainDetail> ground, Lazy<Settlements> people, _) = Recall(worldSeed);
    TerrainDetail detail = ground.Value;
    if (z < 0 || z > TerrainDetail.MaxZoom || x < 0 || x >= 1 << z || y < 0 || y >= detail.Rows(z))
    {
        return Results.NotFound();
    }
    Cacheable(http, $"{worldSeed}-{z}-{x}-{y}");
    // A URL naming this engine version (?v=) can never change: let browsers keep it for good (ZOOM-015).
    if (http.Request.Query["v"] == EngineInfo.EngineVersion)
    {
        http.Response.Headers.CacheControl = "public, max-age=31536000, immutable";
    }
    TerrainTile tile = detail.Tile(z, x, y);
    return Results.Bytes(TileExporter.ToBytes(tile, z < Settlements.VillagesFrom ? LandUse.Wild : people.Value.Of(tile, z, x, y)), "application/octet-stream");
});

// Where the summits of the ranges, then the volcanoes, stand on the detailed ground: x, y (map units), metres.
app.MapGet("/api/worlds/{seed}/summits", (string seed, HttpContext http) =>
{
    if (!WorldSeed.TryParse(seed, out WorldSeed worldSeed))
    {
        return BadSeed();
    }
    TerrainDetail detail = Recall(worldSeed).Detail.Value;
    GeneratedWorld world = detail.World;
    Cacheable(http, $"{worldSeed}-summits");
    return Results.Ok(world.Land.Ranges.Select(r => world.Mesh.RegionPosition(r.Peak)).Select(site => detail.Summit(site.X, site.Y))
        .Concat(detail.Volcanoes).Select(at => new[] { at.X, at.Y, at.Metres }));
});

// How high each river's water stands, metres, at each point of its course.
app.MapGet("/api/worlds/{seed}/rivers", (string seed, HttpContext http) =>
{
    if (!WorldSeed.TryParse(seed, out WorldSeed worldSeed))
    {
        return BadSeed();
    }
    Cacheable(http, $"{worldSeed}-rivers");
    return Results.Ok(Recall(worldSeed).Detail.Value.RiverSurfaces.Select(river => river.Select(level => Math.Round((level - Heightmap.SeaLevel) * TerrainDetail.MetresPerElevation, 1))));
});

// Where lava has run, for each volcano: its flows, the longest first, each a line of x, y (map units).
app.MapGet("/api/worlds/{seed}/lava", (string seed, HttpContext http) =>
{
    if (!WorldSeed.TryParse(seed, out WorldSeed worldSeed))
    {
        return BadSeed();
    }
    TerrainDetail detail = Recall(worldSeed).Detail.Value;
    Cacheable(http, $"{worldSeed}-lava");
    return Results.Ok(detail.Volcanoes.Select((_, i) => detail.LavaFlows(i).Select(flow => flow.SelectMany(at => new[] { Math.Round(at.X, 4), Math.Round(at.Y, 4) }))));
});

// The towns, greatest first: name, kind (0 the capital, 1 cities, 2 towns), x, y (map units).
app.MapGet("/api/worlds/{seed}/towns", (string seed, HttpContext http) =>
{
    if (!WorldSeed.TryParse(seed, out WorldSeed worldSeed))
    {
        return BadSeed();
    }
    Cacheable(http, $"{worldSeed}-towns");
    return Results.Ok(Recall(worldSeed).People.Value.Towns.Select(town => new { town.Name, town.Kind, town.At.X, town.At.Y }));
});

// All that happened there, from the first campfires to the last year (HistoryExporter).
app.MapGet("/api/worlds/{seed}/history", (string seed, HttpContext http) =>
{
    if (!WorldSeed.TryParse(seed, out WorldSeed worldSeed))
    {
        return BadSeed();
    }
    Cacheable(http, $"{worldSeed}-history");
    return Results.Bytes(HistoryExporter.ToBytes(Recall(worldSeed).History.Value), "application/octet-stream");
});

// Where one of the great works of its history stands, by its place in the history's list: x, y (map units), what it is built of, the year's mean
// temperature, rainfall in mm. Empty if it is in a town, or no place would do.
app.MapGet("/api/worlds/{seed}/works/{number:int}", (string seed, int number, HttpContext http) =>
{
    if (!WorldSeed.TryParse(seed, out WorldSeed worldSeed))
    {
        return BadSeed();
    }
    (_, Lazy<GeneratedWorld> world, _, Lazy<Settlements> people, Lazy<History> history) = Recall(worldSeed);
    if (number < 0 || number >= history.Value.Monuments.Count)
    {
        return Results.NotFound();
    }
    Cacheable(http, $"{worldSeed}-work-{number}");
    Monument work = history.Value.Monuments[number];
    Vec2 cell = world.Value.Mesh.RegionPosition(world.Value.RegionOfCell(work.Cell));
    WorkSite? found = work.What switch
    {
        Work.Harbour => people.Value.LightFor(cell),
        Work.Library => people.Value.Beside(cell, 130)?.Camp ?? people.Value.SiteFor(number, cell, height: false),
        Work.Fort or Work.Temple or Work.Mound or Work.Stones => people.Value.SiteFor(number, cell, work.What == Work.Fort),
        _ => null,
    };
    return Results.Ok(found is WorkSite site
            ? [site.At.X, site.At.Y, (int)site.Walls, site.Celsius, site.Rain]
            : Array.Empty<double>());
});

// Where the deadliest battle of one of its wars was fought, by the war's place in the history's list: as for a work.
app.MapGet("/api/worlds/{seed}/battles/{number:int}", (string seed, int number, HttpContext http) =>
{
    if (!WorldSeed.TryParse(seed, out WorldSeed worldSeed))
    {
        return BadSeed();
    }
    (_, Lazy<GeneratedWorld> world, _, Lazy<Settlements> people, Lazy<History> history) = Recall(worldSeed);
    if (number < 0 || number >= history.Value.Wars.Count)
    {
        return Results.NotFound();
    }
    Cacheable(http, $"{worldSeed}-battle-{number}");
    return Results.Ok(history.Value.Wars[number].Greatest is Battle battle
        && people.Value.SiteFor(-1 - number, world.Value.Mesh.RegionPosition(world.Value.RegionOfCell(battle.Cell)), height: false) is WorkSite site
            ? [site.At.X, site.At.Y, (int)site.Walls, site.Celsius, site.Rain]
            : Array.Empty<double>());
});

// Where those camped who stormed a city, by the disaster's place in the history's list: as for a work, then x, y of the city.
app.MapGet("/api/worlds/{seed}/camps/{number:int}", (string seed, int number, HttpContext http) =>
{
    if (!WorldSeed.TryParse(seed, out WorldSeed worldSeed))
    {
        return BadSeed();
    }
    (_, Lazy<GeneratedWorld> world, _, Lazy<Settlements> people, Lazy<History> history) = Recall(worldSeed);
    if (number < 0 || number >= history.Value.Disasters.Count)
    {
        return Results.NotFound();
    }
    Cacheable(http, $"{worldSeed}-camp-{number}");
    return Results.Ok(people.Value.Beside(world.Value.Mesh.RegionPosition(world.Value.RegionOfCell(history.Value.Disasters[number].Cell)), 210) is (WorkSite camp, Vec2 town)
        ? [camp.At.X, camp.At.Y, (int)camp.Walls, camp.Celsius, camp.Rain, town.X, town.Y]
        : Array.Empty<double>());
});

// Where a cave is in one of the map's cells, by its number: as for a work, then x, y of a point in front of it.
app.MapGet("/api/worlds/{seed}/caves/{number:int}", (string seed, int number, HttpContext http) =>
{
    if (!WorldSeed.TryParse(seed, out WorldSeed worldSeed))
    {
        return BadSeed();
    }
    (_, Lazy<GeneratedWorld> world, _, Lazy<Settlements> people, _) = Recall(worldSeed);
    if (number < 0 || number >= world.Value.CellCount)
    {
        return Results.NotFound();
    }
    Cacheable(http, $"{worldSeed}-cave-{number}");
    return Results.Ok(people.Value.CaveFor(number, world.Value.Mesh.RegionPosition(world.Value.RegionOfCell(number))) is (WorkSite cave, Vec2 front)
        ? [cave.At.X, cave.At.Y, (int)cave.Walls, cave.Celsius, cave.Rain, front.X, front.Y]
        : Array.Empty<double>());
});

// A stretch of the road between towns nearest to a point of the map, for an army to march along: x, y of its points (map units). Empty if none is near by.
app.MapGet("/api/worlds/{seed}/roads/{x:int}/{y:int}", (string seed, int x, int y, HttpContext http) =>
{
    if (!WorldSeed.TryParse(seed, out WorldSeed worldSeed))
    {
        return BadSeed();
    }
    Cacheable(http, $"{worldSeed}-road-{x}-{y}");
    return Results.Ok(Recall(worldSeed).People.Value.RoadNear(new Vec2(x, y), 3).SelectMany(at => new[] { at.X, at.Y }));
});

// Where one of the lakes that landslides dammed lies, by its place in the history's list: x, y of the dam's middle (map units), the water's height and that
// of the valley's floor under the dam (metres), both ends of the dam (x, y), the width of the squares its water is told in (map units), then row,
// first and last square of every stretch of water. Empty if no valley there would hold one.
app.MapGet("/api/worlds/{seed}/lakes/{number:int}", (string seed, int number, HttpContext http) =>
{
    if (!WorldSeed.TryParse(seed, out WorldSeed worldSeed))
    {
        return BadSeed();
    }
    (_, Lazy<GeneratedWorld> world, _, Lazy<Settlements> people, Lazy<History> history) = Recall(worldSeed);
    if (number < 0 || number >= history.Value.Lakes.Count)
    {
        return Results.NotFound();
    }
    Cacheable(http, $"{worldSeed}-lake-{number}");
    return Results.Ok(people.Value.LakeFor(world.Value.Mesh.RegionPosition(world.Value.RegionOfCell(history.Value.Lakes[number].Cell))) is DammedLake lake
        ? [(lake.From.X + lake.To.X) / 2, (lake.From.Y + lake.To.Y) / 2, lake.Level, lake.Foot, lake.From.X, lake.From.Y, lake.To.X, lake.To.Y, lake.Pixel, .. lake.Water.SelectMany(at => new double[] { at.Row, at.First, at.Last })]
        : Array.Empty<double>());
});

app.Run();

static IResult BadSeed() => Results.BadRequest(new { error = "Seed must be an integer from 0 to 4294967295." });

static void Cacheable(HttpContext http, string key)
{
    http.Response.Headers.CacheControl = "public, max-age=86400";
    // Vercel keeps answers until the next deployment, so a history is played out once for everyone (D-101).
    http.Response.Headers["Vercel-CDN-Cache-Control"] = "max-age=31536000";
    http.Response.Headers.ETag = $"\"{EngineInfo.EngineVersion}-{key}\"";
}

/// <summary>Exposed for integration tests (WebApplicationFactory).</summary>
public partial class Program;
