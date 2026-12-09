using Microsoft.EntityFrameworkCore;
using System.Text.Json.Nodes;

namespace PersonalPlanner;

public sealed class Access(PlannerStore store, IOwners owners)
{
    public static string AudienceGroup(JsonObject audience)
    {
        if (audience.Choice("kind", "group", "subgroup") == "group")
        {
            audience.Only("kind", "id");
            return audience.Identifier("id");
        }
        audience.Only("kind", "id", "groupId");
        audience.Identifier("id");
        return audience.Identifier("groupId");
    }

    public async Task<bool> AssignmentAsync(PlannerEntry e, bool publish, CancellationToken ct)
    {
        var access = await owners.AccessAsync(e.GroupId!, ct);
        var audience = e.Fields.Object("audience");
        return access.CanRead && (!publish || access.CanPublish) &&
            (audience.Text("kind") == "group" || access.SubgroupIds.Contains(audience.Text("id"), StringComparer.Ordinal));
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

    public async Task<List<PlannerEntry>> AssignmentsAsync(Guid user, string[] groups, CancellationToken ct)
    {
        var candidates = await store.Active(Types.Assignment).Where(a => groups.Contains(a.GroupId!)).ToListAsync(ct);
        var visible = new List<PlannerEntry>();
        foreach (var group in candidates.GroupBy(a => a.GroupId!))
        {
            var access = await owners.AccessAsync(group.Key, ct);
            if (!access.CanRead) continue;
            visible.AddRange(group.Where(a =>
            {
                var audience = a.Fields.Object("audience");
                return audience.Text("kind") == "group" || access.SubgroupIds.Contains(audience.Text("id"));
            }));
        }
        return visible;
    }
}
