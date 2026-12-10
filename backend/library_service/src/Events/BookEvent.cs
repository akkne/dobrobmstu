using AiContext.Library;

namespace LibraryService.Events;

internal sealed record BookEvent(Guid EventId, string Source, string EntityType, string EntityId,
    long EntityVersion, string Type, DateTimeOffset OccurredAt, int SchemaVersion, LibraryRecord Data);
