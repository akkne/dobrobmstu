using System.Text.Json;

namespace AiContext.Search;

public static class SearchText
{
    public static IEnumerable<string> Terms(string kind, string id, JsonElement facts)
    {
        yield return kind;
        yield return id;
        foreach (var field in facts.EnumerateObject())
        {
            if (field.Name is "title" or "roomId" or "groupId" or "offeringId" or "number" or "building"
                && field.Value.ValueKind == JsonValueKind.String) yield return field.Value.GetString()!;
        }
    }
}
