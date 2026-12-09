using AiContext.Events;
using AiContext.Storage;
using Microsoft.EntityFrameworkCore;

var builder = WebApplication.CreateBuilder(args);
var database = builder.Configuration.GetConnectionString("Database") ?? throw new InvalidOperationException("Set ConnectionStrings__Database");
builder.Services.AddDbContext<ContextDb>(options => options.UseNpgsql(database));
builder.Services.AddSingleton(TimeProvider.System);
builder.Services.AddScoped<IEventSink, EventSink>();
builder.Services.AddHostedService<KafkaWorker>();
var app = builder.Build();
await using (var scope = app.Services.CreateAsyncScope())
{
    await scope.ServiceProvider.GetRequiredService<ContextDb>().Database.MigrateAsync();
}
app.MapGet("/health/ready", async (ContextDb db, CancellationToken ct) =>
    await db.Database.CanConnectAsync(ct) ? Results.Ok(new { status = "ready" }) : Results.StatusCode(503));
await app.RunAsync();
