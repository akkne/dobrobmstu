using System.Diagnostics.Metrics;

namespace ApiGateway.Operations;

internal sealed partial class OperationExport(IMeterFactory meters, ILogger<OperationExport> logger)
{
    internal const string MeterName = "Portal.Gateway";
    internal const string DurationName = "portal.gateway.request.duration";
    private readonly Histogram<double> durationSeconds =
        meters.Create(MeterName).CreateHistogram<double>(DurationName, "s");

    internal void Record(string operation, int status, TimeSpan duration)
    {
        durationSeconds.Record(duration.TotalSeconds,
            new KeyValuePair<string, object?>("operation", operation),
            new KeyValuePair<string, object?>("status_class", $"{status / 100}xx"));
        Completed(logger, operation, status);
    }

    [LoggerMessage(1, LogLevel.Information, "operation={operation} status={status}")]
    private static partial void Completed(ILogger logger, string operation, int status);
}
