using Messenger.Configuration;
using Messenger.Http;

var builder = WebApplication.CreateBuilder(args);
builder.Services.AddMessenger(builder.Configuration);
var app = builder.Build();
app.UseMiddleware<RequestErrors>();
app.UseWebSockets();
app.MapMessenger();
app.Run();
