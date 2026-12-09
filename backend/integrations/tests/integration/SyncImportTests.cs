using System.Security.Cryptography;
using System.Text.Json;
using Integrations.Application;
using Integrations.Application.Abstractions;
using Integrations.Configuration;
using Integrations.Domain;
using Integrations.Infrastructure.Jobs;
using Integrations.Infrastructure.Security;
using Integrations.Infrastructure.Storage;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Xunit;

namespace Integrations.Integration.Tests;

public sealed class SyncImportTests
{
    [Fact]
    public async Task Sync_WhenCursorExpires_RebuildsSnapshotWithoutDuplicatingEvents()
    {
        await using var test = new TestDatabase();
        var provider = new ImportProvider();
        var registry = new ProviderRegistry([provider]);
        var availability = new ProviderAvailability(new ConfigurationBuilder().AddInMemoryCollection(
            new Dictionary<string, string?> { ["Integrations:Providers:test_calendar:Enabled"] = "true" }).Build());
        var time = TimeProvider.System;
        var keys = JsonSerializer.Serialize(new Dictionary<string, string>
        {
            ["test"] = Convert.ToBase64String(RandomNumberGenerator.GetBytes(32))
        });
        var protector = new CredentialProtector(new AesGcmEnvelopeProtector(new EnvironmentMasterKeyProvider(keys, "test")), time);

        await using var setup = test.Open();
        await setup.Database.MigrateAsync();
        var connection = new IntegrationConnection
        {
            Id = Guid.NewGuid(),
            OwnerAccountId = Guid.NewGuid(),
            ProviderKey = "test_calendar",
            ExternalAccountId = "test",
            ExternalAccountLabel = "Test",
            CreatedAt = time.GetUtcNow()
        };
        connection.TryTransition(ConnectionStatus.Connected, time.GetUtcNow());
        var credential = new IntegrationCredential { ConnectionId = connection.Id };
        protector.Protect(connection, credential, new DecryptedCredentials());
        var resource = new ExternalResource
        {
            Id = Guid.NewGuid(),
            ConnectionId = connection.Id,
            ExternalResourceId = "test",
            DisplayName = "Test",
            AccessRole = CalendarAccessRole.Reader
        };
        var config = new IntegrationSyncConfig
        {
            Id = Guid.NewGuid(),
            OwnerAccountId = connection.OwnerAccountId,
            ConnectionId = connection.Id,
            ExternalResourceId = resource.Id,
            IsEnabled = true,
            Direction = SyncDirection.ImportOnly,
            InternalTargetKind = "personal_calendar",
            InternalTargetId = "personal"
        };
        setup.AddRange(connection, credential, resource, config, new IntegrationSyncState { SyncConfigId = config.Id });
        await setup.SaveChangesAsync();

        async Task SyncAsync()
        {
            await using var db = test.Open();
            var token = CancellationToken.None;
            var queue = new SyncJobQueue(db, time);
            await queue.EnqueueAsync(connection.OwnerAccountId, connection.Id, config.Id, JobKinds.Manual, token);
            await db.SaveChangesAsync();
            var worker = Guid.NewGuid();
            var job = Assert.IsType<IntegrationSyncJob>(await queue.ClaimAsync(worker, token));
            var domain = new IntegrationCalendarStore(db, time);
            var guard = new SyncWriteGuard(db, time);
            var reconciler = new SyncEventReconciler(db, domain, guard, time, new IntegrationOutbox(db, time));
            var engine = new SynchronizationEngine(db, registry, availability, new CredentialManager(db, protector, time),
                domain, reconciler, guard, time);
            await engine.RunAsync(job, token);
            await queue.FinishAsync(job.Id, worker, null, false, token);
        }

        await SyncAsync();
        var original = Assert.Single(await setup.ExternalEntityMappings.AsNoTracking().ToListAsync());
        provider.Expire = true;
        await SyncAsync();
        var rebuilt = Assert.Single(await setup.ExternalEntityMappings.AsNoTracking().ToListAsync());

        Assert.Equal(original.InternalEntityId, rebuilt.InternalEntityId);
        Assert.Single(await setup.IntegrationCalendarEvents.ToListAsync());
        Assert.Equal("recovered", await setup.IntegrationSyncStates.AsNoTracking().Select(row => row.SyncToken).SingleAsync());
    }

    private sealed class ImportProvider : ICalendarReadProvider, ICalendarIncrementalSyncProvider, ICredentialInteractiveProvider
    {
        private static readonly ExternalCalendarEvent Item = new("id", "etag",
            new UnifiedCalendarEvent("Fixture", null, null, new(DateOnly.FromDateTime(DateTime.UtcNow), DateOnly.FromDateTime(DateTime.UtcNow).AddDays(1),
                null, null, null, null, null)));
        public bool Expire { get; set; }
        public ProviderDescriptor Descriptor { get; } =
            new("test_calendar", ProviderCategory.Calendar, AuthKind.AppSpecificPassword, "Тест", "Test");
        public ProviderCapabilities Capabilities { get; } = new([ProviderCapability.CalendarRead, ProviderCapability.IncrementalSyncToken], 100);

        public Task<CalendarDeltaPage> ListEventsAsync(DecryptedCredentials credentials, ExternalCalendar calendar,
            string? pageToken, CancellationToken cancellationToken) =>
            Task.FromResult(new CalendarDeltaPage([Item], NextCursor: Expire ? "recovered" : "initial"));
        public Task<ExternalCalendarEvent?> GetEventAsync(DecryptedCredentials credentials, ExternalCalendar calendar,
            string externalEventId, CancellationToken cancellationToken) => Task.FromResult<ExternalCalendarEvent?>(Item);
        public Task<CalendarDeltaPage> SyncIncrementalAsync(DecryptedCredentials credentials, ExternalCalendar calendar,
            string cursor, string? pageToken, CancellationToken cancellationToken) =>
            throw new IntegrationException(new(IntegrationErrorCategory.CursorExpired));
        public Task<ProviderHealthResult> CheckHealthAsync(DecryptedCredentials credentials, CancellationToken cancellationToken) =>
            Task.FromResult(new ProviderHealthResult());
        public Task<ProviderAuthorization> AuthenticateAndDiscoverAsync(InteractiveCredentialInput input,
            CancellationToken cancellationToken) => Task.FromResult(new ProviderAuthorization("test", "Test", new(), []));
    }
}
