using AiContext.Events;
using AiContext.Library;
using AiContext.Query;
using AiContext.Search;
using AiContext.Storage;
using Microsoft.EntityFrameworkCore;

namespace AiContext.Http;

public static class ServiceSetup
{
    public static void AddContextService(this WebApplicationBuilder builder)
    {
        var config = builder.Configuration;
        var services = builder.Services;
        services.AddDbContext<ContextDb>(options => options.UseNpgsql(config.GetConnectionString("Database")
            ?? throw new InvalidOperationException("Set ConnectionStrings__Database")));
        services.AddOptions<ContextSettings>().BindConfiguration("Context").Validate(x => !string.IsNullOrWhiteSpace(x.ServiceKey),
            "Set Context__ServiceKey").Validate(x => string.IsNullOrEmpty(x.QuarantineKey) ||
            Convert.TryFromBase64String(x.QuarantineKey, new byte[32], out var size) && size == 32, "Context__QuarantineKey must encode 32 bytes").ValidateOnStart();
        services.AddSingleton<RejectionArchive>();
        services.AddSingleton(TimeProvider.System);
        services.AddSingleton<IndexMetrics>();
        services.AddScoped<ElasticIndex>();
        services.AddScoped<ISearchIndex>(provider => provider.GetRequiredService<ElasticIndex>());
        services.AddScoped<LibraryCatalog>();
        services.AddScoped<IndexQueue>();
        services.AddScoped<IEventSink, EventSink>();
        services.AddScoped<IOwners, OwnerClient>();
        services.AddScoped<QueryService>();
        services.AddHostedService<IndexWorker>();
        services.AddHostedService<KafkaWorker>();
        AddClient("sso", "Sso", "http://sso:8080");
        AddClient("scheduling", "Scheduling", "http://scheduling:8080");
        AddClient("academic_directory", "Directory", "http://academic-directory:8080");
        AddClient("portal", "Portal", "http://portal-service:8080");
        AddClient("planner", "Planner", "http://planner:8080");
        AddClient("elastic", "Elasticsearch", "http://elasticsearch:9200");

        void AddClient(string name, string section, string defaultAddress)
        {
            if (!Uri.TryCreate(config[$"{section}:BaseUrl"] ?? defaultAddress, UriKind.Absolute, out var address) ||
                address.Scheme is not ("http" or "https") || address.UserInfo.Length != 0 || address.PathAndQuery != "/" || address.Fragment.Length != 0)
                throw new InvalidOperationException($"Check {section}__BaseUrl");
            services.AddHttpClient(name, client =>
            {
                client.BaseAddress = address;
                client.Timeout = TimeSpan.FromSeconds(5);
                client.MaxResponseContentBufferSize = 1024 * 1024;
            }).ConfigurePrimaryHttpMessageHandler(() => new HttpClientHandler { UseCookies = false, AllowAutoRedirect = false }).RemoveAllLoggers();
        }
    }
}
