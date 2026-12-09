using LiveLectures;
using LiveLectures.Media;
using System.Text.Json.Serialization;

var builder = WebApplication.CreateBuilder(args);
builder.WebHost.ConfigureKestrel(o => o.Limits.MaxRequestBodySize = 128 * 1024);
builder.Services.ConfigureHttpJsonOptions(o => o.SerializerOptions.UnmappedMemberHandling = JsonUnmappedMemberHandling.Disallow);
builder.Services.Configure<RouteHandlerOptions>(o => o.ThrowOnBadRequest = true);
builder.Services.AddMedia(builder.Configuration);
builder.Services.AddRooms(builder.Configuration);
var app = builder.Build();
app.UseMiddleware<LiveMiddleware>();
app.MapGet("/health/ready", (LectureLifecycle service) => service.Ready ? Results.Ok() : Results.StatusCode(503));
app.MapRooms();
app.MapChatAccess();
app.MapMedia();
app.Run();
