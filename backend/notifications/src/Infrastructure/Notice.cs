using Notifications.Domain;

namespace Notifications.Infrastructure;

internal sealed class Notice
{
    public Guid Id { get; set; }
    public long Version { get; set; }
    public Guid EventId { get; set; }
    public Guid RecipientId { get; set; }
    public required string Type { get; set; }
    public required string Text { get; set; }
    public string? Group { get; set; }
    public string? SourceRef { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset? ScheduledAt { get; set; }
    public DateTimeOffset ExpiresAt { get; set; }
    public DateTimeOffset DueAt { get; set; }
    public DateTimeOffset? DeliveredAt { get; set; }
    public DateTimeOffset? ReadAt { get; set; }
    public bool Visible { get; set; }
    public required string State { get; set; }
    public DateTimeOffset NextAttempt { get; set; }
    public Guid Attempt { get; set; }
    public int Attempts { get; set; }

    public void Schedule(Rule rule)
    {
        var immediate = Type == "scheduleChange" && rule.LeadMinutes == 0;
        var due = immediate ? CreatedAt : ScheduledAt?.AddMinutes(-rule.LeadMinutes) ?? CreatedAt;
        DueAt = due > CreatedAt ? due : CreatedAt;
        Visible = rule.Enabled;
        State = rule.Enabled ? "pending" : "muted";
        NextAttempt = DueAt;
        Attempt = Guid.Empty;
    }
}
