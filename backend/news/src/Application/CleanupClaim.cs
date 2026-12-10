namespace News.Application;

public sealed record CleanupClaim(Guid Id, string Key, int Attempts);
