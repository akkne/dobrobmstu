namespace SupportService.Domain;

internal static class WorkRules
{
    internal const string New = "new";
    internal const string InProgress = "in_progress";
    internal const string Waiting = "waiting_requester";
    internal const string Closed = "closed";
    internal const int ReplyHours = 24;
    internal const int ResolutionHours = 72;

    internal static bool IsStatus(string? value) => value is New or InProgress or Waiting or Closed;
    internal static bool IsPriority(string? value) => value is "low" or "normal" or "high" or "urgent";
    internal static bool IsPublic(string action) =>
        action is "reply" or "clarify" or "requester_reply" or "close" or "reopen" or "resolved" or "unresolved";
}
