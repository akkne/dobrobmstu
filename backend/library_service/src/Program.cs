using LibraryService;
using LibraryService.Http;
using LibraryService.Storage;

var builder = WebApplication.CreateBuilder(args);
builder.AddLibrary();
var app = builder.Build();
await using (var scope = app.Services.CreateAsyncScope())
{
    if (await CatalogCommands.RunAsync(args, scope.ServiceProvider, CancellationToken.None) is { } exitCode)
        return exitCode;
}
app.MapLibrary();
await app.RunAsync();
return 0;
