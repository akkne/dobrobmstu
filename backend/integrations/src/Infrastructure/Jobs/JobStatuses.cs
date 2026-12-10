namespace Integrations.Infrastructure.Jobs;

internal static class JobStatuses
{
    internal const string Pending = "pending";
    internal const string Running = "running";
    internal const string Succeeded = "succeeded";
    internal const string Retry = "retry_scheduled";
    internal const string Dead = "dead_letter";
    internal const string Cancelled = "cancelled";

    internal static readonly string[] Active = [Pending, Running, Retry];
}
