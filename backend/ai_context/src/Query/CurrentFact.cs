using System.Text.Json;

namespace AiContext.Query;

public sealed record CurrentFact(string Source, string EntityType, string EntityId, long EntityVersion, JsonElement Data,
    string? EventType = null, DateTimeOffset? OccurredAt = null);
