namespace SupportService.Domain;

internal sealed class Ticket
{
    public Guid Id { get; init; }
    public long Sequence { get; private set; }
    public Guid? OwnerId { get; init; }
    public string? ContactEmail { get; init; }
    public Guid CommandId { get; init; }
    public string RequestHash { get; init; } = "";
    public string Service { get; internal set; } = "";
    public string? Location { get; private set; }
    public string? Description { get; private set; }
    public string Status { get; private set; } = SupportRules.Pending;
    public DateTimeOffset CreatedAt { get; init; }
    public DateTimeOffset? DecidedAt { get; private set; }
    public int Revision { get; private set; }
    public int Attempt { get; private set; } = 1;
    public Advice? Advice { get; private set; }

    public string WorkStatus { get; private set; } = WorkRules.New;
    public string Priority { get; private set; } = "normal";
    public string? Topic { get; private set; }
    public string? Building { get; private set; }
    public Guid? AssigneeId { get; private set; }
    public Guid? RelatedTicketId { get; private set; }
    public DateTimeOffset? FirstReplyAt { get; private set; }
    public DateTimeOffset? ClosedAt { get; private set; }
    public DateTimeOffset? AiCompletedAt { get; private set; }
    public string? AiOutcome { get; private set; }
    public int ReopenCount { get; private set; }

    internal void Assign(Guid? id)
    {
        AssigneeId = id;
        if (WorkStatus == WorkRules.New && id.HasValue) WorkStatus = WorkRules.InProgress;
    }

    internal void Transfer(string service)
    {
        Service = service;
        AssigneeId = null;
        WorkStatus = WorkRules.New;
    }

    internal void Classify(string priority, string? topic, string? building)
    {
        Priority = priority;
        Topic = topic;
        Building = building;
    }

    internal void Link(Guid? relatedId) => RelatedTicketId = relatedId;

    internal void Reply(DateTimeOffset now, bool clarification)
    {
        FirstReplyAt ??= now;
        WorkStatus = clarification ? WorkRules.Waiting : WorkRules.InProgress;
    }

    internal void Close(DateTimeOffset now)
    {
        ClosedAt = now;
        WorkStatus = WorkRules.Closed;
    }

    internal void Reopen()
    {
        ClosedAt = null;
        ReopenCount++;
        WorkStatus = AssigneeId.HasValue ? WorkRules.InProgress : WorkRules.New;
    }

    internal void Resume() => WorkStatus = WorkRules.InProgress;

    internal void AdvanceWorkRevision() => Revision++;

    internal void SetText(string? location, string description)
    {
        Location = location;
        Description = description;
    }

    internal void RecordAdvice(Advice? advice, DateTimeOffset now)
    {
        Revision++;
        Advice = advice;
        Status = advice is null ? SupportRules.Unavailable : SupportRules.Ready;
        AiCompletedAt = now;
        AiOutcome = Status;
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
