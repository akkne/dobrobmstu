using Scheduling.Http;
using Scheduling.Infrastructure;

var builder = WebApplication.CreateBuilder(args);
builder.AddScheduling();
var app = builder.Build();
await app.MigrateSchedulingAsync();
app.Use(Errors.HandleAsync);
app.MapScheduling();
await app.RunAsync();

public partial class Program;
