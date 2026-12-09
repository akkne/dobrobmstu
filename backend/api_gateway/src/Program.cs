using ApiGateway.Configuration;
using ApiGateway.Http;

var builder = WebApplication.CreateBuilder(args);
builder.AddGateway();
var app = builder.Build();
app.UseMiddleware<ForwardingErrors>();
app.MapReverseProxy();
app.Run();

public partial class Program;
