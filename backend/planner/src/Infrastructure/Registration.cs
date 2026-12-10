using Microsoft.EntityFrameworkCore;

namespace PersonalPlanner;

public static class Registration
{
    public static void AddPlanner(this IServiceCollection services, IConfiguration config)
    {
        services.AddDbContext<PlannerDb>(options => options.UseNpgsql(config.GetConnectionString("Database") ?? throw new InvalidOperationException("Set ConnectionStrings__Database")));
        services.AddHttpContextAccessor();
        foreach (var name in new[] { "Sso", "Directory", "Scheduling" })
        {
            services.AddHttpClient(name, client =>
            {
                if (!Uri.TryCreate(config[$"{name}:BaseUrl"], UriKind.Absolute, out var address) || address.Scheme is not ("http" or "https") || !string.IsNullOrEmpty(address.UserInfo))
                    throw new InvalidOperationException($"Set {name}__BaseUrl");
                client.BaseAddress = address;
                client.Timeout = TimeSpan.FromSeconds(4);
                client.MaxResponseContentBufferSize = 4 * 1024 * 1024;
            }).ConfigurePrimaryHttpMessageHandler(() => new SocketsHttpHandler { AllowAutoRedirect = false, UseCookies = false });
        }
        services.AddScoped<IOwners, Owners>();
        services.AddScoped<IPlannerTransaction, PlannerTransaction>();
        services.AddScoped<PlannerStore>();
        services.AddScoped<WorkItems>();
        services.AddScoped<Access>();
        services.AddScoped<Calendar>();
        services.AddScoped<TeachingCalendar>();
        services.AddScoped<LessonHomework>();
        services.AddScoped<EventCommands>();
        services.AddScoped<Lists>();
        services.AddScoped<Reminders>();
        services.AddScoped<Preferences>();
        services.AddScoped<Proposals>();
        services.AddScoped<Workload>();
        services.AddSingleton(TimeProvider.System);
        services.AddSingleton<TaskPageCache>();
        services.AddHostedService<OutboxPublisher>();
        services.AddHostedService<ReminderWorker>();
        services.Configure<RouteHandlerOptions>(options => options.ThrowOnBadRequest = true);
        services.Configure<Microsoft.AspNetCore.Server.Kestrel.Core.KestrelServerOptions>(options => options.Limits.MaxRequestBodySize = 128 * 1024);
    }

    public static async Task MigratePlannerAsync(this WebApplication app)
    {
        await using var scope = app.Services.CreateAsyncScope();
        await scope.ServiceProvider.GetRequiredService<PlannerDb>().Database.MigrateAsync();
    }
}
