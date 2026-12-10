using ClassroomReservation.Application;
using ClassroomReservation.Http;
using ClassroomReservation.Infrastructure;
using Microsoft.Extensions.Options;

var builder = WebApplication.CreateBuilder(args);
builder.Services.AddOptions<SchedulingOptions>()
    .BindConfiguration("Scheduling")
    .Validate(options => SchedulingOptions.IsOrigin(options.BaseUrl), "Configure a trusted Scheduling HTTP(S) origin.")
    .ValidateOnStart();
builder.Services.AddHttpClient<IScheduling, SchedulingClient>((provider, client) =>
{
    client.BaseAddress = new Uri(provider.GetRequiredService<IOptions<SchedulingOptions>>().Value.BaseUrl);
    client.Timeout = TimeSpan.FromSeconds(15);
    client.MaxResponseContentBufferSize = 512 * 1024;
}).ConfigurePrimaryHttpMessageHandler(() => new SocketsHttpHandler { AllowAutoRedirect = false, UseCookies = false });
builder.Services.Configure<RouteHandlerOptions>(options => options.ThrowOnBadRequest = true);

var app = builder.Build();
app.Use(ReservationRoutes.HandleBadRequestAsync);
app.MapClassroomReservation();
await app.RunAsync();
