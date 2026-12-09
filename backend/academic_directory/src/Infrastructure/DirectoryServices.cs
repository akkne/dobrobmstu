using Microsoft.AspNetCore.Http.Features;

namespace AcademicDirectory.Infrastructure;

public static class DirectoryServices
{
    public static IServiceCollection AddDirectory(this IServiceCollection services, IConfiguration config)
    {
        services.AddDbContext<DirectoryDb>(b => b.UseNpgsql(config.GetConnectionString("Database")
            ?? throw new InvalidOperationException("Set ConnectionStrings__Database.")));
        services.AddHttpClient<SsoClient>(c =>
        {
            c.BaseAddress = new Uri(config["Sso:BaseUrl"] ?? throw new InvalidOperationException("Set Sso__BaseUrl."));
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
        services.AddSingleton<IEventTransport, KafkaTransport>();
        services.AddHostedService<OutboxPublisher>();
        return services;
    }
}
