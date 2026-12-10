namespace Scheduling.Infrastructure;

public sealed class Gate
{
    public required string Id { get; set; }
    public long Version { get; set; }
}
