using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;
using Xunit;

namespace Notifications.Tests;

public sealed class KafkaOptionsTests
{
    [Theory]
    [InlineData(null)]
    [InlineData("  ")]
    public void BootstrapServers_WhenMissing_ReportsSettingName(string? address)
    {
        var configuration = new ConfigurationBuilder().AddInMemoryCollection(
            new Dictionary<string, string?> { ["Kafka:BootstrapServers"] = address }).Build();
        var services = new ServiceCollection();
        services.AddNotifications(configuration);
        using var provider = services.BuildServiceProvider();

        var error = Assert.Throws<OptionsValidationException>(
            () => provider.GetRequiredService<IOptions<KafkaOptions>>().Value);
        Assert.Contains("Kafka__BootstrapServers", error.Message);
    }
}
