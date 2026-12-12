using Chronicler.Core;
using Chronicler.Export;
using Chronicler.Worldgen;

var builder = WebApplication.CreateBuilder(args);
const string DevCors = "dev";
builder.Services.AddCors(options => options.AddPolicy(DevCors, policy =>
    policy.WithOrigins("http://localhost:5173", "http://127.0.0.1:5173").AllowAnyHeader().WithMethods("GET")));

var app = builder.Build();
app.UseCors(DevCors);

app.MapGet("/api/health", () => Results.Ok(new { status = "ok", engineVersion = EngineInfo.EngineVersion }));

// Worlds are a pure function of (seed, engineVersion), so responses can be cached aggressively.
app.MapGet("/api/worlds/{seed}", (string seed, HttpContext http) =>
{
    if (!WorldSeed.TryParse(seed, out WorldSeed worldSeed))
    {
        return Results.BadRequest(new { error = "Seed must be an integer from 0 to 4294967295." });
    }
    byte[] json = WorldExporter.ToJsonBytes(WorldExporter.ToDocument(WorldGenerator.Generate(worldSeed)));
    http.Response.Headers.CacheControl = "public, max-age=86400";
    http.Response.Headers.ETag = $"\"{EngineInfo.EngineVersion}-{worldSeed}\"";
    return Results.Bytes(json, "application/json");
});

app.Run();

/// <summary>Exposed for integration tests (WebApplicationFactory).</summary>
public partial class Program;
