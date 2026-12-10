using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.EntityFrameworkCore;

namespace PersonalPlanner;

public sealed class PlannerStore(PlannerDb db, TimeProvider clock)
{
    public IQueryable<PlannerEntry> Active(string kind) => db.Entries.Where(e => e.Kind == kind && !e.Removed);
    public async Task<PlannerEntry> GetAsync(string kind, Guid id, CancellationToken ct) =>
        await Active(kind).SingleOrDefaultAsync(e => e.Id == id, ct) ?? throw PlannerError.Hidden();

    public PlannerEntry Create(string kind, Guid owner)
    {
        var entry = new PlannerEntry { Id = Guid.NewGuid(), OwnerId = owner, Kind = kind, CreatedAt = clock.GetUtcNow() };
        db.Entries.Add(entry);
        return entry;
    }

    public void Change(PlannerEntry entry, JsonObject fields, string? eventType = null)
    {
        entry.Fields = fields;
        entry.Revision++;
        entry.UpdatedAt = clock.GetUtcNow();
        if (eventType is null) return;
        var eventId = Guid.NewGuid();
        var data = Facts(entry);
        var envelope = new
        {
            eventId,
            type = eventType,
            schemaVersion = 1,
            source = "planner",
            entityType = entry.Kind,
            entityId = entry.Id,
            entityVersion = entry.Revision,
            occurredAt = entry.UpdatedAt,
            data
        };
        db.Outbox.Add(new OutboxMessage
        {
            EventId = eventId,
            EntityId = entry.Id,
            EntityVersion = entry.Revision,
            Type = eventType,
            PartitionKey = $"{entry.Kind}/{entry.Id}",
            Envelope = JsonSerializer.Serialize(envelope, JsonSerializerOptions.Web),
            OccurredAt = entry.UpdatedAt
        });
    }

    public static JsonObject Facts(PlannerEntry entry)
    {
        var data = new JsonObject();
        if (entry.Kind == Types.Assignment)
        {
            var audience = entry.Fields.Object("audience");
            data["audience"] = audience.DeepClone();
            if (entry.OfferingId is not null) data["offeringId"] = entry.OfferingId;
            else data["groupIds"] = new JsonArray(entry.GroupId);
            if (audience.Text("kind") == "subgroup") data["subgroupIds"] = new JsonArray(audience.Text("id"));
        }
        else data["ownerUserId"] = entry.OwnerId.ToString();
        if (entry.Removed) { data["removed"] = true; return data; }
        if (entry.Kind is Types.Task or Types.Assignment) data["due"] = entry.Fields["due"]?.DeepClone();
        if (entry.Kind is Types.Block or Types.Event)
        {
            data["startsAt"] = entry.StartsAt?.Stamp();
            data["endsAt"] = entry.EndsAt?.Stamp();
        }
        if (entry.TargetId.HasValue) data["target"] = entry.Fields["target"]?.DeepClone();
        if (entry.Kind == Types.Reminder) data["enabled"] = entry.Fields["enabled"]?.DeepClone();
        return data;
    }

    public JsonObject View(PlannerEntry e)
    {
        var view = e.Fields;
        view["id"] = e.Id.ToString();
        view[e.Kind == Types.Assignment ? "authorUserId" : "ownerUserId"] = e.OwnerId.ToString();
        view["revision"] = e.Revision;
        view["createdAt"] = e.CreatedAt.Stamp();
        view["updatedAt"] = e.UpdatedAt.Stamp();
        if (e.Kind is Types.Task or Types.Assignment) view["category"] ??= "other";
        if (e.Kind is Types.Progress or Types.Preferences) view["userId"] = e.OwnerId.ToString();
        if (e.Kind == Types.Progress) view["assignmentId"] = e.TargetId?.ToString();
        if (e.Kind == Types.Task) view["overdue"] = e.DueAt <= clock.GetUtcNow() && (string?)view["status"] != "done";
        return view;
    }
}
