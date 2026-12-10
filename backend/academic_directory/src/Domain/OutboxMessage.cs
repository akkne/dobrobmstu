namespace AcademicDirectory.Domain;

public sealed record OutboxMessage(Guid Id, string EntityType, string EntityId, long EntityVersion, string Envelope, DateTimeOffset OccurredAt, DateTimeOffset? PublishedAt);
