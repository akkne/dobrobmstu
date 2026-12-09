using PersonalPlanner;

var builder = WebApplication.CreateBuilder(args);
builder.Services.AddPlanner(builder.Configuration);
var app = builder.Build();
app.UsePlannerErrors();
app.MapPlanner();
await app.MigratePlannerAsync();
await app.RunAsync();
