using AiContext.Events;
using AiContext.Storage;
using AiContext.Search;
using Microsoft.EntityFrameworkCore;

var builder = WebApplication.CreateBuilder(args);
var database = builder.Configuration.GetConnectionString("Database") ?? throw new InvalidOperationException("Set ConnectionStrings__Database");
builder.Services.AddDbContext<ContextDb>(options => options.UseNpgsql(database));
builder.Services.AddSingleton(TimeProvider.System);
builder.Services.AddScoped<IEventSink, EventSink>();
builder.Services.AddHostedService<KafkaWorker>();
builder.Services.AddSingleton<IndexMetrics>();
builder.Services.AddScoped<ISearchIndex, ElasticIndex>();
builder.Services.AddScoped<IndexQueue>();
builder.Services.AddHostedService<IndexWorker>();
builder.Services.AddHttpClient("elastic", client =>
{
    client.BaseAddress = new Uri(builder.Configuration["Elasticsearch:BaseUrl"] ?? "http://elasticsearch:9200");
    client.Timeout = TimeSpan.FromSeconds(5);
}).ConfigurePrimaryHttpMessageHandler(() => new HttpClientHandler { UseCookies = false, AllowAutoRedirect = false }).RemoveAllLoggers();
var app = builder.Build();
await using (var scope = app.Services.CreateAsyncScope())
{
    var db = scope.ServiceProvider.GetRequiredService<ContextDb>();
    await db.Database.MigrateAsync();
    if (args is ["reindex"])
    {
        await IndexQueue.ReplayAsync(db, TimeProvider.System, CancellationToken.None);
        return;
    }
}
app.MapGet("/health/ready", async (ContextDb db, CancellationToken ct) =>
    await db.Database.CanConnectAsync(ct) ? Results.Ok(new { status = "ready" }) : Results.StatusCode(503));
await app.RunAsync();
