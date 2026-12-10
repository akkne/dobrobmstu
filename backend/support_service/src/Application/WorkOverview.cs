namespace SupportService.Application;

internal sealed record WorkOverview(DateTimeOffset UpdatedAt, DateTimeOffset From, DateTimeOffset PreviousFrom,
    int Open, int Unassigned, int AwaitingReply, int Overdue, int Access, int WaitingForAi,
    WorkPeriod Current, WorkPeriod Previous, IReadOnlyDictionary<string, int> OpenByService);
