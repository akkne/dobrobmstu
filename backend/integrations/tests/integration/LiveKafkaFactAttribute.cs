using Xunit;

namespace Integrations.Integration.Tests;

public sealed class LiveKafkaFactAttribute : FactAttribute
{
    public LiveKafkaFactAttribute()
    {
        if (string.IsNullOrWhiteSpace(Environment.GetEnvironmentVariable("INTEGRATIONS_TEST_KAFKA")))
        {
            Skip = "Set INTEGRATIONS_TEST_KAFKA to a dedicated test broker.";
        }
    }
}
