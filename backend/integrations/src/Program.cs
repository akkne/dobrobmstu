using Integrations.Application.Abstractions;
using Integrations.Configuration;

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
builder.Services.AddIntegrations(builder.Configuration);

var app = builder.Build();
if (builder.Configuration.GetValue<bool>("GOOGLE_CALENDAR_ENABLED")
    || builder.Configuration.GetValue<bool>("APPLE_CALDAV_ENABLED")
    || !string.IsNullOrEmpty(builder.Configuration["INTEGRATIONS_MASTER_KEYS"]))
{
    app.Services.GetRequiredService<IMasterKeyProvider>();
}

app.MapHealthChecks("/health/live", new() { Predicate = _ => false });
app.MapHealthChecks("/health/ready");
await app.RunAsync();
