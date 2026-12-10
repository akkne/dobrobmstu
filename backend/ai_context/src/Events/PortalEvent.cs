namespace AiContext.Events;

public sealed record PortalEvent(Guid EventId, string Source, string EntityType, string EntityId,
    long EntityVersion, string Type, DateTimeOffset OccurredAt, string Facts);
