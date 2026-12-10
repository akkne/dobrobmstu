using Confluent.Kafka;
using LibraryService.Catalog;
using LibraryService.Events;
using LibraryService.Import;
using LibraryService.Storage;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace LibraryService;

internal static class ServiceRegistration
{
    public static void AddLibrary(this WebApplicationBuilder builder)
    {
        builder.Logging.AddJsonConsole();
        builder.Logging.AddFilter("Microsoft.EntityFrameworkCore.Database.Command", LogLevel.Warning);
        builder.Services.AddOptions<CatalogOptions>().BindConfiguration("Library")
            .Validate(x => x.ScanSeconds is >= 1 and <= 3600, "Library:ScanSeconds must be between 1 and 3600")
            .ValidateOnStart();
        builder.Services.AddOptions<KafkaOptions>().BindConfiguration("Kafka")
            .Validate(x => !string.IsNullOrWhiteSpace(x.BootstrapServers), "Kafka:BootstrapServers is required")
            .ValidateOnStart();

        var connection = builder.Configuration.GetConnectionString("Database");
        if (string.IsNullOrWhiteSpace(connection))
            throw new InvalidOperationException("ConnectionStrings:Database is required");
        builder.Services.AddDbContext<LibraryDb>(options => options.UseNpgsql(connection));
        builder.Services.AddSingleton(TimeProvider.System);
        builder.Services.AddSingleton<DemoBaseline>();
        builder.Services.AddScoped<ICatalogReader, CatalogReader>();
        builder.Services.AddScoped<ICatalogWriter, CatalogWriter>();
        builder.Services.AddScoped<RejectionReport>();
        builder.Services.AddSingleton<IProducer<string, string>>(sp => new ProducerBuilder<string, string>(new ProducerConfig
        {
            BootstrapServers = sp.GetRequiredService<IOptions<KafkaOptions>>().Value.BootstrapServers,
            EnableIdempotence = true,
            Acks = Acks.All,
            AllowAutoCreateTopics = false,
            MessageTimeoutMs = 10000
        }).Build());
        builder.Services.AddSingleton<IAdminClient>(sp => new AdminClientBuilder(new AdminClientConfig
        {
            BootstrapServers = sp.GetRequiredService<IOptions<KafkaOptions>>().Value.BootstrapServers,
            AllowAutoCreateTopics = false
        }).Build());
        builder.Services.AddHostedService<CardImporter>();
        builder.Services.AddHostedService<OutboxPublisher>();
    }
}
