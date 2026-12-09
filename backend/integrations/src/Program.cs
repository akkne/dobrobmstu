using Integrations.Configuration;
using Integrations.Infrastructure.Storage;
using Microsoft.EntityFrameworkCore;

if (args is ["migrate"])
{
    await using var database = new DesignTimeDatabaseFactory().CreateDbContext([]);
    await database.Database.MigrateAsync();
    return;
}

var builder = WebApplication.CreateBuilder(args);
builder.Services.AddIntegrations(builder.Configuration);

var app = builder.Build();
app.MapHealthChecks("/health/live", new() { Predicate = _ => false });
app.MapHealthChecks("/health/ready");
await app.RunAsync();
