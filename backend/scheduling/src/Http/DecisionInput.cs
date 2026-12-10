namespace Scheduling.Http;

public sealed record DecisionInput(long Revision, string Decision, string? Reason);
