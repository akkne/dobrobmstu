using System.Text.Json;

namespace AiContext.Query;

public static class SafeFacts
{
    private static readonly HashSet<string> Scalars = new(StringComparer.Ordinal)
    {
        "id", "title", "name", "label", "kind", "status", "code", "room", "roomId", "lessonId", "taskId", "groupId",
        "subgroupId", "offeringId", "assignmentId", "teacherId", "startsAt", "endsAt", "dueAt", "deadline",
        "at", "date", "capacity", "cancelled", "completed", "revision", "role", "value", "scale", "assessedAt", "assessmentId"
    };

    public static JsonElement Current(JsonElement data)
    {
        var output = new Dictionary<string, JsonElement>();
        foreach (var field in data.EnumerateObject())
        {
            if (Scalars.Contains(field.Name) && (field.Value.ValueKind is JsonValueKind.Number or JsonValueKind.True or JsonValueKind.False
                or JsonValueKind.Null || field.Value.ValueKind == JsonValueKind.String && field.Value.GetString()!.Length <= 1024))
                output[field.Name] = field.Value;
            if (field.Name is "groupIds" or "subgroupIds" && field.Value.ValueKind == JsonValueKind.Array &&
                field.Value.EnumerateArray().All(x => x.ValueKind == JsonValueKind.String && Events.Streams.Identifier(x.GetString())))
                output[field.Name] = field.Value;
        }
        return JsonSerializer.SerializeToElement(output);
    }

    public static bool Matches(CurrentFact fact, string query)
    {
        var visible = fact.Data.EnumerateObject().Where(p => p.Name is "title" or "roomId" or "groupId" or "offeringId")
            .Where(p => p.Value.ValueKind == JsonValueKind.String).Select(p => p.Value.GetString())
            .Prepend(fact.EntityType).Prepend(fact.EntityId);
        return query.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries).Any(word =>
            visible.Any(value => value?.Contains(word, StringComparison.OrdinalIgnoreCase) == true));
    }

    public static bool InGroup(CurrentFact fact, string? group)
    {
        if (group == null || fact.EntityType == "group" && fact.EntityId == group) return true;
        if (fact.Data.TryGetProperty("groupId", out var id) && id.ValueKind == JsonValueKind.String && id.GetString() == group) return true;
        return fact.Data.TryGetProperty("groupIds", out var groups) && groups.EnumerateArray().Any(x => x.GetString() == group);
    }
}
