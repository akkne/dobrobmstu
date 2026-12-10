var builder = WebApplication.CreateBuilder(args);
builder.Services.AddDirectory(builder.Configuration);
var app = builder.Build();
await using (var scope = app.Services.CreateAsyncScope())
{
    await scope.ServiceProvider.GetRequiredService<DirectoryDb>().Database.MigrateAsync();
}
app.UseMiddleware<DirectoryMiddleware>();
app.MapDirectory();
await app.RunAsync();
