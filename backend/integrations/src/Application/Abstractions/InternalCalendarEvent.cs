using Integrations.Domain;

namespace Integrations.Application.Abstractions;

internal sealed record InternalCalendarEvent(Guid Id, long Revision, UnifiedCalendarEvent? Value, Guid? OriginSyncConfigId);
