using Microsoft.EntityFrameworkCore;

namespace LiveLectures;

public static class LiveRegistration
{
    public static void AddRooms(this IServiceCollection services, IConfiguration config)
    {
        var settings = LiveSettings.Load(config);
        services.AddSingleton(settings);
        services.AddSingleton(new ChatControlSettings(config));
        services.AddHttpClient(nameof(HttpChatBarrier), c => c.Timeout = TimeSpan.FromSeconds(4))
            .ConfigurePrimaryHttpMessageHandler(() => new HttpClientHandler { AllowAutoRedirect = false, UseCookies = false });
        services.AddSingleton<IChatBarrier, HttpChatBarrier>();
        services.AddSingleton(TimeProvider.System);
        services.AddDbContextFactory<LectureDb>(o => o.UseNpgsql(settings.Connection));
        services.AddSingleton<RoomRateLimit>();
        services.AddSingleton<RoomTokens>();
        services.AddSingleton<RoomStore>();
        services.AddSingleton<IRoomAccess, RoomAccessReader>();
        services.AddHttpClient<LiveIdentity>(c => c.Timeout = TimeSpan.FromSeconds(5))
            .ConfigurePrimaryHttpMessageHandler(() => new HttpClientHandler { AllowAutoRedirect = false, UseCookies = false });
        services.AddSingleton<LectureLifecycle>();
        services.AddHostedService(s => s.GetRequiredService<LectureLifecycle>());
    }
}
