using Xunit;

namespace Scheduling.Integration.Tests;

public sealed class LiveKafkaFactAttribute : FactAttribute
{
    public LiveKafkaFactAttribute()
    {
        if (string.IsNullOrWhiteSpace(Environment.GetEnvironmentVariable("SCHEDULING_TEST_KAFKA")))
            Skip = "Set SCHEDULING_TEST_KAFKA to an isolated Kafka broker.";
    }
}
