using System.Text.Json.Serialization;
using AiContext.Application;
using AiContext.Http;
using AiContext.Infrastructure;
using Microsoft.AspNetCore.Routing;
using Npgsql;

var builder = WebApplication.CreateBuilder(args);
var config = builder.Configuration;
var token = config["AI_CONTEXT_SERVICE_TOKEN"];
if (token is not { Length: >= 32 and <= 256 } || token.Any(c => c is <= ' ' or > '~'))
    throw new InvalidOperationException("Set AI_CONTEXT_SERVICE_TOKEN to a shared random credential.");
if (!Uri.TryCreate(config["AI_CONTEXT_SSO_URL"] ?? "http://sso:8080", UriKind.Absolute, out var sso) ||
    sso.Scheme is not ("http" or "https") || sso.UserInfo.Length != 0 ||
    sso.AbsolutePath != "/" || sso.Query.Length != 0 || sso.Fragment.Length != 0)
    throw new InvalidOperationException("Set AI_CONTEXT_SSO_URL to an HTTP(S) origin.");
if (!int.TryParse(config["AI_FRESHNESS_SECONDS"] ?? "900", out var seconds) || seconds is < 1 or > 3600)
    throw new InvalidOperationException("Invalid AI_FRESHNESS_SECONDS.");

var db = new NpgsqlConnectionStringBuilder(config["AI_CONTEXT_DB_CONNECTION"] ?? "")
{
    Timeout = 5,
    CommandTimeout = 5,
    MaxPoolSize = 10
};
if (string.IsNullOrEmpty(db.Host))
{
    db.Host = config["AI_CONTEXT_DB_HOST"] ?? "ai-call-db";
    db.Database = config["AI_CONTEXT_DB_NAME"] ?? "ai_call";
    db.Username = config["AI_CONTEXT_DB_USER"] ?? "ai_call";
    db.Password = config["AI_CONTEXT_DB_PASSWORD"] ?? throw new InvalidOperationException("Set AI_CONTEXT_DB_PASSWORD.");
}
var zone = TimeZoneInfo.FindSystemTimeZoneById(config["AI_UNIVERSITY_TIMEZONE"] ?? "Europe/Moscow");

builder.WebHost.ConfigureKestrel(options => options.Limits.MaxRequestBodySize = 4096);
builder.Services.Configure<RouteHandlerOptions>(options => options.ThrowOnBadRequest = true);
builder.Services.ConfigureHttpJsonOptions(options => options.SerializerOptions.UnmappedMemberHandling = JsonUnmappedMemberHandling.Disallow);
builder.Services.AddSingleton(new ServiceToken(token));
builder.Services.AddSingleton(_ => NpgsqlDataSource.Create(db.ConnectionString));
builder.Services.AddSingleton(services => new ProjectionReader(services.GetRequiredService<NpgsqlDataSource>(),
    TimeProvider.System, zone, TimeSpan.FromSeconds(seconds)));
builder.Services.AddHttpClient<ContextIdentity>(client => { client.BaseAddress = sso; client.Timeout = TimeSpan.FromSeconds(4); })
    .RemoveAllLoggers()
    .ConfigurePrimaryHttpMessageHandler(() => new HttpClientHandler { AllowAutoRedirect = false, UseCookies = false, UseProxy = false });

var app = builder.Build();
app.Use(async (context, next) =>
{
    context.Response.Headers.CacheControl = "no-store";
    try
    {
        await next(context);
    }
    catch (ContextError error) when (!context.Response.HasStarted)
    {
        await Failure(context, error.Status, error.Code);
    }
    catch (BadHttpRequestException error) when (!context.Response.HasStarted)
    {
        await Failure(context, error.StatusCode, "invalid_input");
    }
    catch (Exception error) when (!context.Response.HasStarted && error is (NpgsqlException or TimeoutException))
    {
        await Failure(context, 503, "database_unavailable");
    }
});
var routes = app.MapGroup("/internal/v1/context");
routes.MapPost("/authorize", async (AccessRequest input, HttpRequest request, ContextIdentity identity, ProjectionReader projection, CancellationToken ct) =>
{
    var user = await identity.ResolveAsync(request, ct);
    await projection.AuthorizeAsync(user, ValidGroup(input.GroupId), ct);
    return Results.NoContent();
});
routes.MapPost("/query", async (QueryRequest input, HttpRequest request, ContextIdentity identity, ProjectionReader projection, CancellationToken ct) =>
{
    var user = await identity.ResolveAsync(request, ct);
    var intent = input.Intent switch
    {
        "nextLesson" when input.Day is null => Intent.NextLesson,
        "nextLessonTeacher" when input.Day is null => Intent.NextLessonTeacher,
        "scheduleOnDate" when input.Day.HasValue => Intent.ScheduleOnDate,
        _ => throw new ContextError("invalid_input", 400)
    };
    return await projection.ReadAsync(user, ValidGroup(input.GroupId), intent, input.Day, ct);
});
app.MapGet("/health/ready", async (ProjectionReader projection, CancellationToken ct) =>
{
    await projection.ReadyAsync(ct);
    return Results.Ok(new { status = "ready" });
});
app.MapGet("/health/live", () => Results.Ok(new { status = "live" }));
app.Run();

static string ValidGroup(string? value) => value is { Length: > 0 and <= 128 } && !string.IsNullOrWhiteSpace(value)
    ? value : throw new ContextError("invalid_input", 400);

static Task Failure(HttpContext context, int status, string code)
{
    context.Response.StatusCode = status;
    return context.Response.WriteAsJsonAsync(new { code, requestId = context.TraceIdentifier }, context.RequestAborted);
}

public partial class Program;
