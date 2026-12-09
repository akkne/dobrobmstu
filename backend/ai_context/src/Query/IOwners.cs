namespace AiContext.Query;

public interface IOwners
{
    Task VerifyUserAsync(SessionHeaders session, CancellationToken ct);
    Task<CurrentFact?> ReadAsync(string source, string kind, string id, SessionHeaders session, CancellationToken ct);
    Task<IReadOnlyList<string>> ScheduleAsync(string group, DateTimeOffset from, DateTimeOffset to, SessionHeaders session, CancellationToken ct);
}
