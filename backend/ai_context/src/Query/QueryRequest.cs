namespace AiContext.Query;

public sealed record QueryRequest(string? Intent, string? Source = null, string? EntityType = null, string? EntityId = null,
    string? GroupId = null, DateTimeOffset? From = null, DateTimeOffset? To = null, string? Query = null);
