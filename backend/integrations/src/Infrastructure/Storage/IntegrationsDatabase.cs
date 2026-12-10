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

    internal DbSet<IntegrationCommandReceipt> IntegrationCommandReceipts => Set<IntegrationCommandReceipt>();
    internal DbSet<IntegrationCalendarEvent> IntegrationCalendarEvents => Set<IntegrationCalendarEvent>();

    internal IQueryable<JobCandidate> ReadJobCandidate(DateTimeOffset instant) =>
        FromExpression(() => ReadJobCandidate(instant));

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.ApplyConfigurationsFromAssembly(typeof(IntegrationsDatabase).Assembly);
        modelBuilder.Entity<JobCandidate>().HasNoKey().ToView("integration_job_candidate");
        modelBuilder.HasDbFunction(() => ReadJobCandidate(default)).HasName("read_integration_job_candidate");
    }
}
