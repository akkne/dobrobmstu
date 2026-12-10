using Integrations.Application.Abstractions;
using Integrations.Domain;
using Integrations.Infrastructure.Storage;

namespace Integrations.Infrastructure.Jobs;

internal sealed record SyncSession(
    IntegrationSyncJob Job,
    IntegrationConnection Connection,
    IntegrationSyncConfig Config,
    ExternalCalendar Calendar,
    DecryptedCredentials Credentials,
    ICalendarReadProvider Reader,
    ICalendarWriteProvider? Writer);
