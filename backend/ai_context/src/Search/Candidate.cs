namespace AiContext.Search;

public sealed record Candidate(string Source, string EntityType, string EntityId, long EntityVersion);
