using Microsoft.EntityFrameworkCore;
using System.Text.Json.Nodes;

namespace PersonalPlanner;

public sealed class Access(PlannerStore store, IOwners owners)
{
    public static void SetAudience(PlannerEntry entry, JsonObject fields)
    {
        var audience = fields.Object("audience");
        var kind = audience.Choice("kind", "group", "subgroup", "offering");
        var id = audience.Identifier("id");
        if (kind == "subgroup") audience.Only("kind", "id", "groupId");
        else audience.Only("kind", "id");
        entry.GroupId = kind switch { "subgroup" => audience.Identifier("groupId"), "group" => id, _ => null };
        entry.OfferingId = kind == "offering" ? id : null;
        if (kind == "offering")
        {
            if (fields["offeringId"] is not null && fields.Identifier("offeringId") != id) throw PlannerError.Invalid("offeringId");
            fields["offeringId"] = id;
        }
    }

    private static bool WithinGroup(PlannerEntry entry, GroupAccess access)
    {
        var audience = entry.Fields.Object("audience");
        return access.CanRead && (audience.Text("kind") switch
        {
            "group" => audience.Text("id") == entry.GroupId,
            "subgroup" => audience.Text("groupId") == entry.GroupId && access.SubgroupIds.Contains(audience.Text("id")),
            _ => false
        });
    }

    private static bool WithinOffering(PlannerEntry entry)
    {
        var audience = entry.Fields.Object("audience");
        return entry.GroupId is null && audience.Text("kind") == "offering" && audience.Text("id") == entry.OfferingId;
    }

    public async Task<bool> AssignmentAsync(PlannerEntry entry, bool publish, CancellationToken ct)
    {
        if (entry.OfferingId is { } offeringId && WithinOffering(entry))
        {
            var permission = await owners.OfferingAccessAsync(offeringId, ct);
            return permission.CanRead && (!publish || permission.CanPublish);
        }
        if (entry.GroupId is null) return false;
        var group = await owners.AccessAsync(entry.GroupId, ct);
        return WithinGroup(entry, group) && (!publish || group.CanPublish);
    }

    public async Task<PlannerEntry> ReadAsync(string kind, Guid id, Guid user, CancellationToken ct)
    {
        var entry = await store.GetAsync(kind, id, ct);
        if (kind == Types.Assignment)
        {
            if (!await AssignmentAsync(entry, false, ct)) throw PlannerError.Hidden();
        }
        else
        {
            if (entry.OwnerId != user) throw PlannerError.Hidden();
            if (entry.TargetId is { } targetId)
            {
                var target = await TargetAsync(entry.Fields.Object("target"), user, ct);
                if (target.Id != targetId) throw PlannerError.Hidden();
            }
        }
        return entry;
    }

    public Task<PlannerEntry> TargetAsync(JsonObject target, Guid user, CancellationToken ct)
    {
        target.Only("kind", "id");
        return ReadAsync(target.Choice("kind", Types.Task, Types.Assignment), target.Uuid("id"), user, ct);
    }

    public async Task<List<PlannerEntry>> AssignmentsAsync(string[] groups, string[] offerings, CancellationToken ct)
    {
        var assignments = store.Active(Types.Assignment);
        var visible = new List<PlannerEntry>();
        var groupRows = await assignments.Where(a => a.GroupId != null && groups.Contains(a.GroupId)).ToListAsync(ct);
        foreach (var group in groupRows.GroupBy(a => a.GroupId!))
        {
            var permission = await owners.AccessAsync(group.Key, ct);
            visible.AddRange(group.Where(entry => WithinGroup(entry, permission)));
        }
        var offeringRows = await assignments.Where(a => a.GroupId == null && a.OfferingId != null && offerings.Contains(a.OfferingId)).ToListAsync(ct);
        foreach (var offering in offeringRows.GroupBy(a => a.OfferingId!))
        {
            var permission = await owners.OfferingAccessAsync(offering.Key, ct);
            if (permission.CanRead) visible.AddRange(offering.Where(WithinOffering));
        }
        return visible;
    }
}
