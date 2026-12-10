using Microsoft.AspNetCore.Http.Features;
using Microsoft.Extensions.Options;

namespace AcademicDirectory.Infrastructure;

public static class DirectoryServices
{
    public static IServiceCollection AddDirectory(this IServiceCollection services, IConfiguration config)
    {
        services.AddOptions<DirectorySettings>().Configure(o =>
        {
            o.Database = config.GetConnectionString("Database") ?? "";
            o.SchedulingBaseUrl = config["Scheduling:BaseUrl"] ?? "http://scheduling:8080";
            o.SsoBaseUrl = config["Sso:BaseUrl"] ?? "";
            o.BootstrapServers = config["Kafka:BootstrapServers"] ?? "";
            o.Redis = config["Redis:ConnectionString"] ?? "";
        })
            .Validate(o => !string.IsNullOrWhiteSpace(o.Database), "Set ConnectionStrings__Database.")
            .Validate(o => DirectorySettings.IsHttpOrigin(o.SchedulingBaseUrl), "Set Scheduling__BaseUrl to an HTTP(S) origin.")
            .Validate(o => DirectorySettings.IsHttpOrigin(o.SsoBaseUrl), "Set Sso__BaseUrl to an HTTP(S) origin.")
            .Validate(o => !string.IsNullOrWhiteSpace(o.BootstrapServers), "Set Kafka__BootstrapServers.")
            .Validate(o => !string.IsNullOrWhiteSpace(o.Redis), "Set Redis__ConnectionString.")
            .ValidateOnStart();
        services.AddDbContext<DirectoryDb>((sp, b) => b.UseNpgsql(sp.GetRequiredService<IOptions<DirectorySettings>>().Value.Database));
        services.AddHttpClient<SsoClient>((sp, c) =>
        {
            c.BaseAddress = new Uri(sp.GetRequiredService<IOptions<DirectorySettings>>().Value.SsoBaseUrl);
            c.Timeout = TimeSpan.FromSeconds(4);
        }).ConfigurePrimaryHttpMessageHandler(() => new HttpClientHandler { AllowAutoRedirect = false, UseCookies = false });
        services.AddHttpClient<IGradebookSchedule, GradebookScheduleClient>((sp, c) =>
        {
            c.BaseAddress = new Uri(sp.GetRequiredService<IOptions<DirectorySettings>>().Value.SchedulingBaseUrl);
            c.Timeout = TimeSpan.FromSeconds(4);
        }).ConfigurePrimaryHttpMessageHandler(() => new HttpClientHandler { AllowAutoRedirect = false, UseCookies = false });
        services.Configure<FormOptions>(o => o.MultipartBodyLengthLimit = GradeCsv.MaxBytes + 8192);
        services.Configure<RouteHandlerOptions>(o => o.ThrowOnBadRequest = true);
        services.AddHttpContextAccessor();
        services.AddScoped(s => (Actor)s.GetRequiredService<IHttpContextAccessor>().HttpContext!.Items[typeof(Actor)]!);
        services.AddSingleton(TimeProvider.System);
        services.AddSingleton<RoomCache>();
        services.AddScoped<EventJournal>();
        services.AddScoped<DirectoryAccess>();
        services.AddScoped<CatalogCommands>();
        services.AddScoped<MembershipCommands>();
        services.AddScoped<DirectoryQueries>();
        services.AddScoped<GradeRegister>();
        services.AddScoped<LessonGradebook>();
        services.AddSingleton<IEventTransport, KafkaTransport>();
        services.AddHostedService<OutboxPublisher>();
        return services;
    }
}
