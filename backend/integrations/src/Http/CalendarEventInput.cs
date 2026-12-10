using Integrations.Domain;

namespace Integrations.Http;

internal sealed record CalendarEventInput(UnifiedCalendarEvent Event, long? ExpectedRevision = null);
