using Microsoft.EntityFrameworkCore;
using News.Configuration;
using News.Http;
using News.Infrastructure;

var builder = WebApplication.CreateBuilder(args);
builder.AddNews();
await using var app = builder.Build();

if (args is ["migrate"])
{
    await using var scope = app.Services.CreateAsyncScope();
    await scope.ServiceProvider.GetRequiredService<NewsDb>().Database.MigrateAsync();
    return;
}

app.UseMiddleware<NewsErrors>();
app.MapNews();
await app.RunAsync();

public partial class Program;
