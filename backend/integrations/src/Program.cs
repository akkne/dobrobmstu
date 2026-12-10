using System.Text.Json;
using System.Text.Json.Serialization;
using Integrations.Application.Abstractions;
using Integrations.Configuration;
using Integrations.Http;

if (args is ["migrate"])
{
    await ServiceCommands.MigrateAsync();
    return;
}

if (args is ["rotate-keys"])
{
    var configuration = new ConfigurationBuilder().AddEnvironmentVariables().Build();
    await ServiceCommands.RotateKeysAsync(ServiceRegistration.ReadMasterKeys(configuration), CancellationToken.None);
    return;
}

var builder = WebApplication.CreateBuilder(args);
builder.Logging.AddFilter("Microsoft.AspNetCore.Hosting.Diagnostics", LogLevel.Warning);
builder.Logging.AddFilter("Microsoft.AspNetCore.HttpLogging", LogLevel.None);
builder.Logging.AddFilter("Microsoft.AspNetCore.Routing.EndpointMiddleware", LogLevel.Warning);
builder.Logging.AddFilter("Microsoft.EntityFrameworkCore", LogLevel.Warning);
builder.WebHost.ConfigureKestrel(options => options.Limits.MaxRequestBodySize = 64 * 1024);
builder.Services.ConfigureHttpJsonOptions(options => options.SerializerOptions.Converters.Add(
    new JsonStringEnumConverter(JsonNamingPolicy.SnakeCaseLower, allowIntegerValues: false)));
builder.Services.AddIntegrations(builder.Configuration);

var app = builder.Build();
if (builder.Configuration.GetValue<bool>("GOOGLE_CALENDAR_ENABLED")
    || builder.Configuration.GetValue<bool>("APPLE_CALDAV_ENABLED")
    || !string.IsNullOrEmpty(builder.Configuration["INTEGRATIONS_MASTER_KEYS"]))
{
    app.Services.GetRequiredService<IMasterKeyProvider>();
}

app.Use((context, next) => ApiErrors.HandleAsync(context, next, app.Logger));
app.UseRateLimiter();
if (app.Configuration.GetValue("mode", app.Configuration.GetValue("INTEGRATIONS_RUN_MODE", "all")) != "worker")
{
    app.MapIntegrations();
    app.MapGet("/internal/v1/operations/overview", IntegrationOverview.ReadAsync);
}
app.MapHealthChecks("/health/live", new() { Predicate = _ => false });
app.MapHealthChecks("/health/ready");
await app.RunAsync();

public partial class Program;
