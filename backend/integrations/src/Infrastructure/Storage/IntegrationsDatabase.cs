using Integrations.Domain;
using Microsoft.EntityFrameworkCore;

namespace Integrations.Infrastructure.Storage;

public sealed class IntegrationsDatabase(DbContextOptions<IntegrationsDatabase> options) : DbContext(options)
{
    public DbSet<IntegrationConnection> IntegrationConnections => Set<IntegrationConnection>();
    public DbSet<IntegrationCredential> IntegrationCredentials => Set<IntegrationCredential>();
    public DbSet<IntegrationOAuthState> IntegrationOAuthStates => Set<IntegrationOAuthState>();
    public DbSet<ExternalResource> ExternalResources => Set<ExternalResource>();
    public DbSet<IntegrationSyncConfig> IntegrationSyncConfigs => Set<IntegrationSyncConfig>();
    public DbSet<IntegrationSyncState> IntegrationSyncStates => Set<IntegrationSyncState>();
    public DbSet<ExternalEntityMapping> ExternalEntityMappings => Set<ExternalEntityMapping>();
    public DbSet<IntegrationSyncJob> IntegrationSyncJobs => Set<IntegrationSyncJob>();
    public DbSet<IntegrationWebhookSubscription> IntegrationWebhookSubscriptions => Set<IntegrationWebhookSubscription>();
    public DbSet<IntegrationConflict> IntegrationConflicts => Set<IntegrationConflict>();
    public DbSet<IntegrationOutboxMessage> IntegrationOutboxMessages => Set<IntegrationOutboxMessage>();
    public DbSet<IntegrationAuditLog> IntegrationAuditLogs => Set<IntegrationAuditLog>();

    protected override void OnModelCreating(ModelBuilder modelBuilder) =>
        modelBuilder.ApplyConfigurationsFromAssembly(typeof(IntegrationsDatabase).Assembly);
}
