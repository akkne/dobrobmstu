using Microsoft.EntityFrameworkCore;
using SupportService.Http;
using SupportService.Infrastructure;

var builder = WebApplication.CreateBuilder(args);
builder.AddSupport();
var app = builder.Build();
await using (var scope = app.Services.CreateAsyncScope())
{
    await scope.ServiceProvider.GetRequiredService<SupportDb>().Database.MigrateAsync();
}
app.UseRateLimiter();
app.MapSupport();
await app.RunAsync();
