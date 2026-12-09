namespace LiveLectures;

public sealed class LiveRoom
{
    public Guid Id { get; set; }
    public Guid HostUserId { get; set; }
    public required string HostDisplayName { get; set; }
    public required string Title { get; set; }
    public string State { get; set; } = "live";
    public DateTimeOffset? PreparedAt { get; set; }
    public DateTimeOffset? StartedAt { get; set; }
    public DateTimeOffset? HostDeadlineAt { get; set; }
    public DateTimeOffset? EndedAt { get; set; }
    public long InviteVersion { get; set; } = 1;
    public DateTimeOffset InviteUntil { get; set; }
    public long AccessRevision { get; set; }
}
