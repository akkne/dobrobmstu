namespace Integrations.Domain;

internal sealed record SyncDecision(SyncAction Action, UnifiedCalendarEvent? Merged = null, string[]? ConflictingFields = null);
