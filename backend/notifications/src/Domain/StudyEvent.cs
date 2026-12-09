namespace Notifications.Domain;

public sealed record StudyEvent(Guid EventId, Guid RecipientId, string Type, string Text,
    DateTimeOffset? ScheduledAt, DateTimeOffset ExpiresAt, string? Group = null,
    int? DefaultLeadMinutes = null, string? SourceRef = null, long Version = 0, DateTimeOffset? RemovedStart = null)
{
    public bool IsValid() => EventId != Guid.Empty && RecipientId != Guid.Empty &&
        Type != null && Preferences.Defaults.ContainsKey(Type) &&
        !string.IsNullOrWhiteSpace(Text) && Text.Length <= 4096 &&
        ExpiresAt > DateTimeOffset.UnixEpoch && (ScheduledAt == null ||
            (ScheduledAt >= DateTimeOffset.UnixEpoch && ScheduledAt < ExpiresAt)) &&
        DefaultLeadMinutes is null or >= 0 and <= 1440 && Group?.Length is not > 256 &&
        SourceRef?.Length is not > 256 && Version >= 0 &&
        (RemovedStart == null || (Type == "scheduleChange" && !string.IsNullOrEmpty(Group)));
}
