using Microsoft.Extensions.Hosting;
using Notifications;

var builder = Host.CreateApplicationBuilder(args);
builder.Services.AddNotifications(builder.Configuration);
using var host = builder.Build();
await host.RunAsync();
