using Routing.Http;

var builder = WebApplication.CreateBuilder(args);
builder.AddRoutingService();
var app = builder.Build();
if (args.Length != 0 && args[0] is "migrate" or "import" or "publish" or "seed" or "initialize")
{
    Environment.ExitCode = await RoutingCommands.RunAsync(app.Services, args);
    return;
}

app.Use(RoutingEndpoints.HandleFailureAsync);
app.MapRoutingService();
await app.RunAsync();

public partial class Program;
