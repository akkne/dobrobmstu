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

public sealed class BidirectionalSyncTests
{
    [Fact]
    public async Task Sync_WhenCreateTimesOutAfterCommit_ResumesWithoutDuplicatesAndMergesSubsequentEdits()
    {
        await using var test = new TestDatabase();
        await using var setup = test.Open();
        await setup.Database.MigrateAsync();
        var time = TimeProvider.System;
        var owner = Guid.NewGuid();
        var first = Seed(setup, owner, "first", time.GetUtcNow());
        var second = Seed(setup, owner, "second", time.GetUtcNow());
        var keys = JsonSerializer.Serialize(new Dictionary<string, string>
        {
            ["test"] = Convert.ToBase64String(RandomNumberGenerator.GetBytes(32))
        });
        var protector = new CredentialProtector(new AesGcmEnvelopeProtector(new EnvironmentMasterKeyProvider(keys, "test")), time);
        foreach (var connection in new[] { first.Connection, second.Connection })
        {
            var credential = new IntegrationCredential { ConnectionId = connection.Id };
            protector.Protect(connection, credential, new DecryptedCredentials());
            setup.IntegrationCredentials.Add(credential);
        }
        var calendar = new IntegrationCalendarStore(setup, time);
        var start = time.GetUtcNow().AddDays(1);
        var initial = new UnifiedCalendarEvent("Personal", "Initial", "Room",
            new EventTimeSpec(null, null, start, start.AddHours(1), null, null, null));
        var eventId = Guid.NewGuid();
        await calendar.ApplyAsync(owner, first.Config.Id, eventId, null, initial, null, CancellationToken.None);
        await setup.SaveChangesAsync();
        setup.ChangeTracker.Clear();

        var provider = new TestCalendar();
        var registry = new ProviderRegistry([provider]);
        var availability = new ProviderAvailability(new ConfigurationBuilder().AddInMemoryCollection(
            new Dictionary<string, string?> { ["Integrations:Providers:calendar_fixture:Enabled"] = "true" }).Build());

        async Task<IntegrationSyncJob> RunAsync(IntegrationSyncConfig config, bool queueNew = true)
        {
            await using var db = test.Open();
            var token = CancellationToken.None;
            var queue = new SyncJobQueue(db, time);
            if (queueNew)
            {
                await queue.EnqueueAsync(owner, config.ConnectionId, config.Id, JobKinds.Manual, token);
                await db.SaveChangesAsync();
            }
            var worker = Guid.NewGuid();
            var job = Assert.IsType<IntegrationSyncJob>(await queue.ClaimAsync(worker, token));
            var domain = new IntegrationCalendarStore(db, time);
            var guard = new SyncWriteGuard(db, time);
            var sync = new SynchronizationEngine(db, registry, availability, new CredentialManager(db, protector, time),
                domain, new SyncEventReconciler(db, domain, guard, time, new IntegrationOutbox(db, time)), guard, time);
            IntegrationError? error = null;
            try
            {
                await sync.RunAsync(job, token);
            }
            catch (IntegrationException exception)
            {
                error = exception.Error;
            }

            await queue.FinishAsync(job.Id, worker, error, false, token);
            return await db.IntegrationSyncJobs.AsNoTracking().SingleAsync(record => record.Id == job.Id, token);
        }

        var interrupted = await RunAsync(first.Config);
        Assert.Equal(JobStatuses.Retry, interrupted.Status);
        Assert.Equal(1, provider.Creates);
        Assert.Empty(await setup.ExternalEntityMappings.AsNoTracking().ToListAsync());
        await setup.IntegrationSyncJobs.Where(row => row.Id == interrupted.Id)
            .ExecuteUpdateAsync(setters => setters.SetProperty(row => row.NextRunAt, time.GetUtcNow().AddSeconds(-1)));

        Assert.Equal(JobStatuses.Succeeded, (await RunAsync(first.Config, queueNew: false)).Status);
        Assert.Equal(1, provider.Creates);
        var mapping = Assert.Single(await setup.ExternalEntityMappings.AsNoTracking().ToListAsync());
        Assert.Equal(eventId, mapping.InternalEntityId);
        Assert.Single(await setup.IntegrationCalendarEvents.ToListAsync());

        var outside = provider.Events[("first", mapping.ExternalEntityId)];
        provider.Events[("first", mapping.ExternalEntityId)] = outside with
        {
            ETag = "external-edit",
            Event = initial with { Description = "Provider edit" }
        };
        var local = await calendar.FindAsync(owner, first.Config.Id, eventId, CancellationToken.None);
        await calendar.ApplyAsync(owner, first.Config.Id, eventId, local!.Revision, initial with { Location = "Local edit" }, null,
            CancellationToken.None);
        await setup.SaveChangesAsync();
        setup.ChangeTracker.Clear();

        Assert.Equal(JobStatuses.Succeeded, (await RunAsync(first.Config)).Status);
        var merged = await calendar.FindAsync(owner, first.Config.Id, eventId, CancellationToken.None);
        Assert.Equal("Local edit", merged?.Value?.Location);
        Assert.Equal("Provider edit", merged?.Value?.Description);
        Assert.Equal("Local edit", provider.Events[("first", mapping.ExternalEntityId)].Event?.Location);

        Assert.Equal(JobStatuses.Succeeded, (await RunAsync(second.Config)).Status);
        Assert.Empty(await calendar.ListAsync(owner, second.Config.Id, CancellationToken.None));
        Assert.DoesNotContain(provider.Events.Keys, key => key.Item1 == "second");

        await calendar.ApplyAsync(owner, first.Config.Id, eventId, merged!.Revision, null, null, CancellationToken.None);
        await setup.SaveChangesAsync();
        setup.ChangeTracker.Clear();
        Assert.Equal(JobStatuses.Succeeded, (await RunAsync(first.Config)).Status);
        Assert.Empty(provider.Events);
        Assert.NotNull(await setup.ExternalEntityMappings.AsNoTracking().Select(row => row.TombstonedAt).SingleAsync());
    }

    private static (IntegrationConnection Connection, IntegrationSyncConfig Config) Seed(IntegrationsDatabase database,
        Guid owner, string account, DateTimeOffset now)
    {
        var connection = new IntegrationConnection
        {
            Id = Guid.NewGuid(),
            OwnerAccountId = owner,
            ProviderKey = "calendar_fixture",
            ExternalAccountId = account,
            ExternalAccountLabel = account,
            CreatedAt = now
        };
        connection.TryTransition(ConnectionStatus.Connected, now);
        var resource = new ExternalResource
        {
            Id = Guid.NewGuid(),
            ConnectionId = connection.Id,
            ExternalResourceId = account,
            DisplayName = account,
            AccessRole = CalendarAccessRole.Writer,
            SupportedCapabilities = [nameof(ProviderCapability.CalendarWrite)]
        };
        var config = new IntegrationSyncConfig
        {
            Id = Guid.NewGuid(),
            OwnerAccountId = owner,
            ConnectionId = connection.Id,
            ExternalResourceId = resource.Id,
            IsEnabled = true,
            Direction = SyncDirection.Bidirectional,
            ConflictPolicy = ConflictPolicy.FieldMerge,
            InternalTargetKind = "personal_calendar",
            InternalTargetId = "default"
        };
        database.AddRange(connection, resource, config, new IntegrationSyncState { SyncConfigId = config.Id });
        return (connection, config);
    }

    private sealed class TestCalendar : ICalendarReadProvider, ICalendarWriteProvider, ICredentialInteractiveProvider
    {
        public int Creates { get; private set; }
        public Dictionary<(string, string), ExternalCalendarEvent> Events { get; } = [];
        public ProviderDescriptor Descriptor { get; } = new("calendar_fixture", ProviderCategory.Calendar,
            AuthKind.AppSpecificPassword, "Календарь", "Calendar");
        public ProviderCapabilities Capabilities { get; } = new([ProviderCapability.CalendarRead, ProviderCapability.CalendarWrite], 50);

        public Task<CalendarDeltaPage> ListEventsAsync(DecryptedCredentials credentials, ExternalCalendar calendar,
            string? pageToken, CancellationToken cancellationToken) =>
            Task.FromResult(new CalendarDeltaPage(Events.Where(item => item.Key.Item1 == calendar.Id).Select(item => item.Value).ToArray()));
        public Task<ExternalCalendarEvent?> GetEventAsync(DecryptedCredentials credentials, ExternalCalendar calendar, string externalEventId,
            CancellationToken cancellationToken) => Task.FromResult(Events.GetValueOrDefault((calendar.Id, externalEventId)));
        public string CreateExternalId(ExternalCalendar calendar, EventWriteOptions options) => options.IntegrationEntityId.ToString("N");

        public Task<ExternalCalendarEvent> CreateEventAsync(DecryptedCredentials credentials, ExternalCalendar calendar,
            UnifiedCalendarEvent calendarEvent, EventWriteOptions options, CancellationToken cancellationToken)
        {
            Creates++;
            var id = CreateExternalId(calendar, options);
            Events.Add((calendar.Id, id), new ExternalCalendarEvent(id, "created", calendarEvent, OperationId: options.OperationId.ToString("N")));
            return Task.FromException<ExternalCalendarEvent>(new IntegrationException(new(IntegrationErrorCategory.Transient)));
        }

        public Task<ExternalCalendarEvent> UpdateEventAsync(DecryptedCredentials credentials, ExternalCalendar calendar,
            ExternalCalendarEvent previous, UnifiedCalendarEvent calendarEvent, EventWriteOptions options, CancellationToken cancellationToken)
        {
            var result = previous with { ETag = "updated", Event = calendarEvent, OperationId = options.OperationId.ToString("N") };
            Events[(calendar.Id, previous.Id)] = result;
            return Task.FromResult(result);
        }

        public Task DeleteEventAsync(DecryptedCredentials credentials, ExternalCalendar calendar, ExternalCalendarEvent previous,
            CancellationToken cancellationToken)
        {
            Events.Remove((calendar.Id, previous.Id));
            return Task.CompletedTask;
        }

        public Task<ProviderAuthorization> AuthenticateAndDiscoverAsync(InteractiveCredentialInput input, CancellationToken cancellationToken) =>
            Task.FromResult(new ProviderAuthorization("fixture", "Fixture", new DecryptedCredentials(), []));
        public Task<ProviderHealthResult> CheckHealthAsync(DecryptedCredentials credentials, CancellationToken cancellationToken) =>
            Task.FromResult(new ProviderHealthResult());
    }
}
