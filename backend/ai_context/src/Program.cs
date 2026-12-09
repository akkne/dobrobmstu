using AiContext.Http;
using AiContext.Storage;

var builder = WebApplication.CreateBuilder(args);
builder.WebHost.ConfigureKestrel(options => options.Limits.MaxRequestBodySize = 16 * 1024);
builder.AddContextService();
var app = builder.Build();
await using (var scope = app.Services.CreateAsyncScope())
{
    if (await RecoveryCommands.RunAsync(args, scope.ServiceProvider, CancellationToken.None)) return;
}
app.MapContext();
await app.RunAsync();
