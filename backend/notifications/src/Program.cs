using Microsoft.EntityFrameworkCore;
using Notifications;
using Notifications.Http;
using Notifications.Infrastructure;
using Notifications.Push;

var builder = WebApplication.CreateBuilder(args);
builder.Services.AddNotifications(builder.Configuration);
var app = builder.Build();
await using (var scope = app.Services.CreateAsyncScope())
    await scope.ServiceProvider.GetRequiredService<NotificationDatabase>().Database.MigrateAsync();
app.MapNotifications();
app.MapDelivery();
app.MapDeliveryOverview();
app.MapPushDevices();
await app.RunAsync();
