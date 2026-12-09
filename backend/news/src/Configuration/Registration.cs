using System.Text.Json.Serialization;
using Microsoft.AspNetCore.Routing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using News.Application;
using News.Http;
using News.Infrastructure;

namespace News.Configuration;

internal static class Registration
{
    public static void AddNews(this WebApplicationBuilder builder)
    {
        builder.Services.AddOptions<NewsOptions>().Bind(builder.Configuration)
            .Validate(options => options.HasDatabase(), "Set NEWS_DB_CONNECTION.")
            .Validate(options => NewsOptions.IsOrigin(options.SsoOrigin), "Set NEWS_SSO_ORIGIN to an HTTP origin.")
            .Validate(options => NewsOptions.IsOrigin(options.PortalOrigin), "Set NEWS_PORTAL_ORIGIN to an HTTP origin.")
            .ValidateOnStart();

        builder.Services.ConfigureHttpJsonOptions(options =>
            options.SerializerOptions.UnmappedMemberHandling = JsonUnmappedMemberHandling.Disallow);
        builder.Services.Configure<RouteHandlerOptions>(options => options.ThrowOnBadRequest = true);
        builder.WebHost.ConfigureKestrel(options => options.Limits.MaxRequestBodySize = 1_048_576);

        builder.Services.AddDbContext<NewsDb>((services, db) =>
            db.UseNpgsql(services.GetRequiredService<IOptions<NewsOptions>>().Value.Connection));
        builder.Services.AddSingleton(TimeProvider.System);
        builder.Services.AddSingleton<NewsMetrics>();
        builder.Services.AddScoped<INewsStore, NewsStore>();
        builder.Services.AddScoped<NewsService>();
        builder.Services.AddHttpClient<SsoSession>(client => client.Timeout = TimeSpan.FromSeconds(5))
            .ConfigurePrimaryHttpMessageHandler(() => new HttpClientHandler
            {
                AllowAutoRedirect = false,
                UseCookies = false
            });
        builder.Services.AddScoped<AdminFilter>();
        builder.Services.AddScoped<NewsCaller>();
    }
}
