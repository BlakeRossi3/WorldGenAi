using Chronicler.Core;
using Chronicler.Export;
using Chronicler.Geometry;
using Chronicler.Worldgen;
using Microsoft.AspNetCore.ResponseCompression;

var builder = WebApplication.CreateBuilder(args);
const string DevCors = "dev";
builder.Services.AddCors(options => options.AddPolicy(DevCors, policy =>
    policy.WithOrigins("http://localhost:5173", "http://127.0.0.1:5173").AllowAnyHeader().WithMethods("GET")));
builder.Services.AddResponseCompression(options =>
    options.MimeTypes = ResponseCompressionDefaults.MimeTypes.Concat(["application/octet-stream"]));

var app = builder.Build();
app.UseResponseCompression();
app.UseCors(DevCors);

var recent = new List<(uint Seed, Lazy<GeneratedWorld> World, Lazy<TerrainDetail> Detail)>(); // the worlds last asked for, newest at the end
(Lazy<GeneratedWorld> World, Lazy<TerrainDetail> Detail) Recall(WorldSeed seed)
{
    lock (recent)
    {
        int at = recent.FindIndex(entry => entry.Seed == seed.Value);
        // Lazy: requests that arrive together wait for one world instead of each making it.
        var world = new Lazy<GeneratedWorld>(() => WorldGenerator.Generate(seed));
        var entry = at >= 0 ? recent[at] : (seed.Value, world, new(() => new TerrainDetail(world.Value)));
        if (at >= 0 || recent.Count == 4)
        {
            recent.RemoveAt(Math.Max(at, 0));
        }
        recent.Add(entry);
        return (entry.World, entry.Detail);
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
    (Lazy<GeneratedWorld> world, Lazy<TerrainDetail> detail) = Recall(worldSeed);
    _ = Task.Run(() => detail.Value); // takes seconds: under way by the time the map asks for its tiles
    return Results.Bytes(WorldExporter.ToJsonBytes(WorldExporter.ToDocument(world.Value)), "application/json");
});

app.MapGet("/api/worlds/{seed}/tiles/{z:int}/{x:int}/{y:int}", (string seed, int z, int x, int y, HttpContext http) =>
{
    if (!WorldSeed.TryParse(seed, out WorldSeed worldSeed))
    {
        return BadSeed();
    }
    TerrainDetail detail = Recall(worldSeed).Detail.Value;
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
    return Results.Bytes(TileExporter.ToBytes(detail.Tile(z, x, y)), "application/octet-stream");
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

app.Run();

static IResult BadSeed() => Results.BadRequest(new { error = "Seed must be an integer from 0 to 4294967295." });

static void Cacheable(HttpContext http, string key)
{
    http.Response.Headers.CacheControl = "public, max-age=86400";
    http.Response.Headers.ETag = $"\"{EngineInfo.EngineVersion}-{key}\"";
}

/// <summary>Exposed for integration tests (WebApplicationFactory).</summary>
public partial class Program;
