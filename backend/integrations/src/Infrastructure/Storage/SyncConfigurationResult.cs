namespace Integrations.Infrastructure.Storage;

internal sealed record SyncConfigurationResult(IntegrationSyncConfig Config, IntegrationSyncState State, Guid? InitialSyncJobId);
