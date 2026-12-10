using System.Globalization;
using System.Text.Json;

namespace AiContext.Events;

public static class PlannerFacts
{
    // Planner uses structured deadlines and target references. Copy only fields defined by those contracts.
    public static JsonElement? Read(JsonProperty field)
    {
        var value = field.Value;
        if (field.Name is "enabled" or "removed" && value.ValueKind is JsonValueKind.True or JsonValueKind.False) return value;
        if (field.Name == "ownerUserId" && value.ValueKind == JsonValueKind.String && value.TryGetGuid(out _)) return value;
        if (field.Name == "due" && value.ValueKind == JsonValueKind.Null) return value;
        if (value.ValueKind != JsonValueKind.Object || !String(value, "kind", out var kind)) return null;

        if (field.Name == "due")
        {
            if (!String(value, "timeZone", out var timeZone) || timeZone.Length > 128 ||
                !timeZone.All(c => char.IsAsciiLetterOrDigit(c) || c is '/' or '_' or '-' or '+')) return null;
            if (kind == "date" && String(value, "date", out var date) && DateOnly.TryParseExact(date, "yyyy-MM-dd",
                CultureInfo.InvariantCulture, DateTimeStyles.None, out _)) return JsonSerializer.SerializeToElement(new { kind, date, timeZone });
            if (kind == "dateTime" && value.TryGetProperty("at", out var at) && at.ValueKind == JsonValueKind.String && at.TryGetDateTimeOffset(out _))
                return JsonSerializer.SerializeToElement(new { kind, at, timeZone });
        }
        if (!String(value, "id", out var id) || !Streams.Identifier(id)) return null;
        if (field.Name == "target" && kind is "personalTask" or "groupAssignment" && Guid.TryParse(id, out _))
            return JsonSerializer.SerializeToElement(new { kind, id });
        if (field.Name == "audience" && kind == "group") return JsonSerializer.SerializeToElement(new { kind, id });
        if (field.Name == "audience" && kind == "subgroup" && String(value, "groupId", out var groupId) && Streams.Identifier(groupId))
            return JsonSerializer.SerializeToElement(new { kind, id, groupId });
        return null;
    }

    private static bool String(JsonElement value, string name, out string text)
    {
        text = "";
        if (!value.TryGetProperty(name, out var item) || item.ValueKind != JsonValueKind.String) return false;
        text = item.GetString()!;
        return text.Length > 0;
    }
}
