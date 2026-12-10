namespace SupportService.Application;

internal sealed record WorkPeriod(int Opened, int Closed, int Reopened, int Replied, int ClosedTickets, int ReopenedAfterClose, double? MeanReplyHours,
    double? MeanResolutionHours, int AiKept, int AiWithdrawn, int AiAnswered, int AiUnavailable);
