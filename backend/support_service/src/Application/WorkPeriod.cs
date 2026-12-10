namespace SupportService.Application;

internal sealed record WorkPeriod(int Opened, int Closed, int Reopened, int Replied, double? MeanReplyHours,
    double? MeanResolutionHours, int AiKept, int AiWithdrawn, int AiAnswered, int AiUnavailable);
