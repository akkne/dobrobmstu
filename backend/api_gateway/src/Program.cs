using ApiGateway.Configuration;
using ApiGateway.Http;
using ApiGateway.Messenger;

var builder = WebApplication.CreateBuilder(args);
builder.AddGateway();
var app = builder.Build();
app.UseMiddleware<ForwardingErrors>();
app.MapMessengerCommands();
app.MapReverseProxy();
app.Run();

public partial class Program;
