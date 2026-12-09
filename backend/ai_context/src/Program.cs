using AiContext.Http;
using AiContext.Search;
using AiContext.Storage;
using Microsoft.EntityFrameworkCore;

var builder = WebApplication.CreateBuilder(args);
builder.WebHost.ConfigureKestrel(options => options.Limits.MaxRequestBodySize = 16 * 1024);
builder.AddContextService();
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
app.MapContext();
await app.RunAsync();
