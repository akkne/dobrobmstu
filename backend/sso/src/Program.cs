using Sso.Configuration;
using Sso.Http;

public partial class Program
{
    public static async Task Main(string[] args)
    {
        var builder = WebApplication.CreateBuilder(args);
        builder.AddSso();
        builder.ConfigureSsoHttp();
        await using var app = builder.Build();
        if (await ServiceCommands.TryRunAsync(args, app.Services))
            return;

        app.UseMiddleware<Errors>();
        app.UseRateLimiter();
        app.MapReadiness();
        app.MapSso();
        app.MapTelegram();
        await app.RunAsync();
    }
}
