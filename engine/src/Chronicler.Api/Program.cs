using Chronicler.Core;
using Chronicler.Export;
using Chronicler.Geometry;
using Chronicler.Peoples;
using Chronicler.Sim;
using Chronicler.Worldgen;
using System.IO.Compression;
using System.Net;
using System.Text.Json;
using Microsoft.AspNetCore.Mvc;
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
var recent = new List<Known>(); // the worlds last asked for, newest at the end
Known Recall(WorldSeed seed)
{
    lock (recent)
    {
        int at = recent.FindIndex(entry => entry.Seed == seed.Value);
        Known entry = at >= 0 ? recent[at] : new Known(seed, Told);
        if (at >= 0 || recent.Count == Kept)
        {
            recent.RemoveAt(Math.Max(at, 0));
        }
        recent.Add(entry);
        return entry;
    }
}

// What another server has found of the world, from the cache in front of them all; null if there is none, or no answer.
string? site = Environment.GetEnvironmentVariable("CHRONICLER_SITE") ??
    (Environment.GetEnvironmentVariable("VERCEL_ENV") == "production" ? $"https://{Environment.GetEnvironmentVariable("VERCEL_PROJECT_PRODUCTION_URL")}" : null);
var web = new HttpClient(new HttpClientHandler { AutomaticDecompression = DecompressionMethods.All }) { Timeout = TimeSpan.FromSeconds(40) };
async Task<Found?> Told(WorldSeed seed)
{
    try
    {
        return site is null ? null : await web.GetFromJsonAsync<Found>($"{site}/api/worlds/{seed}/found?v={EngineInfo.EngineVersion}");
    }
    catch (Exception e) when (e is HttpRequestException or TaskCanceledException or JsonException)
    {
        return null;
    }
}

// Better words for a story, if whoever runs the server gave it a key for Claude (D-118); else "no content", and the story is told as it is.
// Not on the public site: there anyone could have any text rewritten at our cost, until the server finds the stories itself.
string? key = builder.Configuration["CHRONICLER_ANTHROPIC_KEY"];
Storyteller? teller = string.IsNullOrEmpty(key) || Environment.GetEnvironmentVariable("VERCEL_ENV") is not null ? null : Storyteller.With(key, app.Logger);
app.MapPost("/api/retell", [RequestSizeLimit(16_000)] async (Story story) =>
    teller is not null && await teller.Retell(story) is Retelling told ? Results.Ok(told) : Results.NoContent());

app.MapGet("/api/health", () => Results.Ok(new { status = "ok", engineVersion = EngineInfo.EngineVersion }));

// Worlds and tiles are pure functions of (seed, engineVersion), so responses can be cached aggressively.
app.MapGet("/api/worlds/{seed}", (string seed, HttpContext http) =>
{
    if (!WorldSeed.TryParse(seed, out WorldSeed worldSeed))
    {
        return BadSeed();
    }
    Cacheable(http, $"{worldSeed}");
    return Results.Bytes(WorldExporter.ToPackedBytes(WorldExporter.ToDocument(Recall(worldSeed).World.Value)), "application/octet-stream");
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
    return Results.Ok(Recall(worldSeed).Best.Value.People.Roads.Count);
});

// What takes long to find of a world, for servers that have just started (D-103): worked out here if it isn't known, never asked for in turn.
app.MapGet("/api/worlds/{seed}/found", (string seed, string v, HttpContext http) =>
{
    if (!WorldSeed.TryParse(seed, out WorldSeed worldSeed) || v != EngineInfo.EngineVersion)
    {
        return Results.NotFound();
    }
    Cacheable(http, $"{worldSeed}-found");
    Known known = Recall(worldSeed);
    return Results.Ok(Found.Of(known.Own.Value, known.History.Value));
});

app.MapGet("/api/worlds/{seed}/tiles/{z:int}/{x:int}/{y:int}", (string seed, int z, int x, int y, HttpContext http) =>
{
    if (!WorldSeed.TryParse(seed, out WorldSeed worldSeed))
    {
        return BadSeed();
    }
    Known known = Recall(worldSeed);
    TerrainDetail detail = known.Detail.Value;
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
    return Results.Bytes(TileExporter.ToBytes(tile, z < Settlements.VillagesFrom ? LandUse.Wild : known.Best.Value.People.Of(tile, z, x, y), detail.PixelMetres(z)), "application/octet-stream");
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
    return Results.Ok(Recall(worldSeed).Best.Value.People.Towns.Select(town => new { town.Name, town.Kind, town.At.X, town.At.Y }));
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
    Known known = Recall(worldSeed);
    if (number < 0 || number >= known.Best.Value.Found.Works.Count)
    {
        return Results.NotFound();
    }
    Cacheable(http, $"{worldSeed}-work-{number}");
    (int at, Work what) = known.Best.Value.Found.Works[number];
    Vec2 cell = known.At(at);
    WorkSite? found = what switch
    {
        Work.Harbour => known.Best.Value.People.LightFor(cell),
        Work.Library => known.Best.Value.People.Beside(cell, 130)?.Camp ?? known.Best.Value.People.SiteFor(number, cell, height: false),
        Work.Fort or Work.Temple or Work.Mound or Work.Stones => known.Best.Value.People.SiteFor(number, cell, what == Work.Fort),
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
    Known known = Recall(worldSeed);
    if (number < 0 || number >= known.Best.Value.Found.Battles.Count)
    {
        return Results.NotFound();
    }
    Cacheable(http, $"{worldSeed}-battle-{number}");
    return Results.Ok(known.Best.Value.Found.Battles[number] is int cell && known.Best.Value.People.SiteFor(-1 - number, known.At(cell), height: false) is WorkSite site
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
    Known known = Recall(worldSeed);
    if (number < 0 || number >= known.Best.Value.Found.Disasters.Count)
    {
        return Results.NotFound();
    }
    Cacheable(http, $"{worldSeed}-camp-{number}");
    return Results.Ok(known.Best.Value.People.Beside(known.At(known.Best.Value.Found.Disasters[number]), 210) is (WorkSite camp, Vec2 town)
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
    Known known = Recall(worldSeed);
    if (number < 0 || number >= known.World.Value.CellCount)
    {
        return Results.NotFound();
    }
    Cacheable(http, $"{worldSeed}-cave-{number}");
    return Results.Ok(known.Best.Value.People.CaveFor(number, known.At(number)) is (WorkSite cave, Vec2 front)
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
    return Results.Ok(Recall(worldSeed).Best.Value.People.RoadNear(new Vec2(x, y), 3).SelectMany(at => new[] { at.X, at.Y }));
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
    Known known = Recall(worldSeed);
    if (number < 0 || number >= known.Best.Value.Found.Lakes.Count)
    {
        return Results.NotFound();
    }
    Cacheable(http, $"{worldSeed}-lake-{number}");
    return Results.Ok(known.Best.Value.People.LakeFor(known.At(known.Best.Value.Found.Lakes[number])) is DammedLake lake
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

// What takes long to find of a world, as servers tell each other: its land, and the cells in which its works stand, its wars'
// greatest battles were fought, its disasters struck and its lakes lay, in the order of the history.
internal sealed record Found(Land Land, IReadOnlyList<WorkAt> Works, IReadOnlyList<int?> Battles, IReadOnlyList<int> Disasters, IReadOnlyList<int> Lakes)
{
    public static Found Of(Settlements people, History history) => new(new Land(people.Towns, people.Roads), [.. history.Monuments.Select(work => new WorkAt(work.Cell, work.What))],
        [.. history.Wars.Select(war => war.Greatest?.Cell)], [.. history.Disasters.Select(disaster => disaster.Cell)], [.. history.Lakes.Select(lake => lake.Cell)]);
}

internal readonly record struct WorkAt(int Cell, Work What);

// A world and what is known of it, each made when first asked for: requests that arrive together wait for one instead of each making it.
internal sealed class Known
{
    public Known(WorldSeed seed, Func<WorldSeed, Task<Found?>> told)
    {
        Seed = seed.Value;
        World = new(() => WorldGenerator.Generate(seed));
        Detail = new(() => new TerrainDetail(World.Value));
        History = new(() => HistoryMaker.Make(World.Value));
        Own = new(() => new Settlements(Detail.Value, History.Value.Centres));
        Best = new(() =>
        {
            Task<Found?> asked = Own.IsValueCreated ? Task.FromResult<Found?>(null) : told(seed);
            TerrainDetail detail = Detail.Value; // meanwhile
            return asked.GetAwaiter().GetResult() is Found found ? (new Settlements(detail, found.Land), found) : (Own.Value, Found.Of(Own.Value, History.Value));
        });
    }

    public uint Seed { get; }
    public Lazy<GeneratedWorld> World { get; }
    public Lazy<TerrainDetail> Detail { get; }
    public Lazy<History> History { get; }

    /// <summary>Who lives there, worked out here.</summary>
    public Lazy<Settlements> Own { get; }

    /// <summary>The same and the rest of what there is to find, as another server found it if one has.</summary>
    public Lazy<(Settlements People, Found Found)> Best { get; }

    /// <summary>The middle of a cell.</summary>
    public Vec2 At(int cell) => World.Value.Mesh.RegionPosition(World.Value.RegionOfCell(cell));
}

/// <summary>Exposed for integration tests (WebApplicationFactory).</summary>
public partial class Program;
