using AiContext.Library;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace AiContext.Events;

public static class EventReader
{
    private static readonly string[] Fields = ["eventId", "source", "entityType", "entityId", "entityVersion", "type", "occurredAt", "data", "schemaVersion"];

    public static string? Read(Delivery message, out PortalEvent? parsed, DateTimeOffset? now = null)
    {
        parsed = null;
        if (!Streams.Topics.TryGetValue(message.Topic, out var source)) return "topic";
        if (message.Value is not { Length: > 0 and <= 262144 }) return "size";
        try
        {
            using var json = JsonDocument.Parse(message.Value);
            var e = json.RootElement;
            if (e.ValueKind != JsonValueKind.Object || !e.EnumerateObject().Select(p => p.Name).Order().SequenceEqual(Fields.Order())) return "envelope";
            if (!e.GetProperty("schemaVersion").TryGetInt32(out var schema) || schema != 1) return "schema";
            if (e.GetProperty("source").GetString() != source) return "source";
            var kind = e.GetProperty("entityType").GetString();
            var id = e.GetProperty("entityId").GetString();
            var type = e.GetProperty("type").GetString();
            if (!Streams.Identifier(kind) || !Streams.Identifier(id) || !Streams.Identifier(type)) return "identifier";
            if (message.Key is null || !message.Key.AsSpan().SequenceEqual(Encoding.UTF8.GetBytes($"{kind}/{id}"))) return "key";
            if (!e.GetProperty("eventId").TryGetGuid(out var eventId) || eventId == Guid.Empty) return "event_id";
            if (!e.GetProperty("entityVersion").TryGetInt64(out var version) || version < 1) return "version";
            var date = e.GetProperty("occurredAt");
            if (!date.TryGetDateTimeOffset(out var at) || date.GetString() is not { } iso ||
                !(iso.EndsWith('Z') || iso.Length >= 6 && iso[^6] is '+' or '-' && iso[^3] == ':')) return "time";
            var data = e.GetProperty("data");
            if (data.ValueKind != JsonValueKind.Object) return "data";
            var occurredAt = new DateTimeOffset(at.UtcTicks - at.UtcTicks % 10, TimeSpan.Zero);
            if (source == LibraryCatalog.Source)
            {
                var reason = LibraryEvents.Read(data, kind!, id!, version, type!, now ?? DateTimeOffset.UtcNow, out var metadata);
                if (reason != null) return reason;
                parsed = new(eventId, source, kind!, id!, version, type!, occurredAt, metadata);
                return null;
            }
            var facts = new JsonObject();
            foreach (var field in data.EnumerateObject())
            {
                if (source == "planner" && PlannerFacts.Read(field) is { } plannerValue)
                    facts[field.Name] = JsonSerializer.SerializeToNode(plannerValue);
                if (field.Name is "groupIds" or "subgroupIds" && field.Value.ValueKind == JsonValueKind.Array &&
                    field.Value.GetArrayLength() <= 256 && field.Value.EnumerateArray().All(x => x.ValueKind == JsonValueKind.String && Streams.Identifier(x.GetString())))
                    facts[field.Name] = JsonSerializer.SerializeToNode(field.Value);
                if (field.Value.ValueKind != JsonValueKind.String) continue;
                var value = field.Value.GetString();
                if (field.Name is "roomId" or "groupId" or "subgroupId" or "offeringId" or "previousRoomId"
                    && Streams.Identifier(value)) facts[field.Name] = value;
                if (field.Name is "startsAt" or "endsAt" or "dueAt" && field.Value.TryGetDateTimeOffset(out var instant))
                    facts[field.Name] = instant.ToUniversalTime().ToString("O");
                if ((source != "planner" && field.Name == "title" || source == "academic_directory" && kind == "room" && field.Name is "number" or "building")
                    && value is { Length: > 0 and <= 256 } && !value.Any(char.IsControl)) facts[field.Name] = value;
            }
            parsed = new(eventId, source, kind!, id!, version, type!, occurredAt, facts.ToJsonString());
            return null;
        }
        catch (JsonException) { return "json"; }
        catch (InvalidOperationException) { return "field_type"; }
    }
}
