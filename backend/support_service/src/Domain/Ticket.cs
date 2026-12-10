namespace SupportService.Domain;

internal sealed class Ticket
{
    public Guid Id { get; init; }
    public long Sequence { get; private set; }
    public Guid? OwnerId { get; init; }
    public string? ContactEmail { get; init; }
    public Guid CommandId { get; init; }
    public string RequestHash { get; init; } = "";
    public string Service { get; init; } = "";
    public string? Location { get; private set; }
    public string? Description { get; private set; }
    public string Status { get; private set; } = SupportRules.Pending;
    public DateTimeOffset CreatedAt { get; init; }
    public DateTimeOffset? DecidedAt { get; private set; }
    public int Revision { get; private set; }
    public int Attempt { get; private set; } = 1;
    public Advice? Advice { get; private set; }

    internal void SetText(string? location, string description)
    {
        Location = location;
        Description = description;
    }

    internal void RecordAdvice(Advice? advice)
    {
        Revision++;
        Advice = advice;
        Status = advice is null ? SupportRules.Unavailable : SupportRules.Ready;
    }

    internal void ScheduleRetry()
    {
        Revision++;
        Attempt++;
    }

    internal void Decide(string status, DateTimeOffset now)
    {
        Revision++;
        Status = status;
        DecidedAt = now;
        if (status == SupportRules.Withdrawn)
        {
            Location = null;
            Description = null;
            Advice = null;
        }
    }
}
