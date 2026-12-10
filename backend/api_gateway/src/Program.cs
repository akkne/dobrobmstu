using ApiGateway.Configuration;
using ApiGateway.Http;
using ApiGateway.Messenger;
using ApiGateway.Operations;

var builder = WebApplication.CreateBuilder(args);
builder.AddGateway();
builder.AddOperations();
builder.AddOperationExport();
var app = builder.Build();
app.UseMiddleware<OperationsTelemetry>();
app.UseMiddleware<ForwardingErrors>();
app.MapMessengerCommands();
app.MapOperations();
app.MapReverseProxy();
app.Run();

public partial class Program;
