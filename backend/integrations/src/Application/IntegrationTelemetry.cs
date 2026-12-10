using System.Diagnostics;
using System.Diagnostics.Metrics;

namespace Integrations.Application;

internal static class IntegrationTelemetry
{
    internal const string InstrumentationName = "Burmalstu.Integrations";
    internal static readonly ActivitySource Traces = new(InstrumentationName);
    private static readonly Meter Instruments = new(InstrumentationName);

    internal static readonly Counter<long> JobAttempts = Instruments.CreateCounter<long>("portal.integrations.job_attempts", "{attempt}");
    internal static readonly Histogram<double> JobDuration = Instruments.CreateHistogram<double>("portal.integrations.job_duration", "s");
    internal static readonly Counter<long> CredentialRefreshes = Instruments.CreateCounter<long>("portal.integrations.credential_refreshes", "{attempt}");
    internal static readonly Counter<long> Webhooks = Instruments.CreateCounter<long>("portal.integrations.webhooks", "{notification}");
    internal static readonly Counter<long> OutboxErrors = Instruments.CreateCounter<long>("portal.integrations.outbox_errors", "{error}");
    internal static readonly Counter<long> OutboxPublished = Instruments.CreateCounter<long>("portal.integrations.outbox_published", "{event}");

    private static long _queueDepth;
    private static double _oldestJob;
    private static double _oldestOutbox;

    static IntegrationTelemetry()
    {
        Instruments.CreateObservableGauge("portal.integrations.queue_depth", () => Interlocked.Read(ref _queueDepth), "{job}");
        Instruments.CreateObservableGauge("portal.integrations.queue_oldest", () => Volatile.Read(ref _oldestJob), "s");
        Instruments.CreateObservableGauge("portal.integrations.outbox_oldest", () => Volatile.Read(ref _oldestOutbox), "s");
    }

    internal static void UpdateQueueSnapshot(long depth, double oldestJob, double oldestOutbox)
    {
        Interlocked.Exchange(ref _queueDepth, depth);
        Volatile.Write(ref _oldestJob, oldestJob);
        Volatile.Write(ref _oldestOutbox, oldestOutbox);
    }

    internal static void RecordJob(string kind, string result, double seconds)
    {
        var tags = new TagList { { "kind", kind }, { "outcome", result } };
        JobAttempts.Add(1, tags);
        JobDuration.Record(seconds, tags);
    }
}
