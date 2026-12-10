namespace Integrations.Infrastructure.Jobs;

internal sealed record SyncCheckpoint(Guid JobId, bool Full, string? PageToken, string? FinalCursor, bool Complete);
