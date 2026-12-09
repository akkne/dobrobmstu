using System.Security.Cryptography;
using System.Text;
using System.Text.Json.Nodes;
using Microsoft.EntityFrameworkCore;

namespace PersonalPlanner;

public sealed class Lists(PlannerStore store, TaskPageCache cache, IOwners owners, Access access, WorkItems work, TimeProvider clock)
{
    private static (int Limit, Guid? Cursor) Page(IQueryCollection query)
    {
        var limit = query.ContainsKey("limit") ? int.TryParse(query["limit"], out var n) && n is >= 1 and <= 100 ? n : throw PlannerError.Invalid("limit") : 50;
        Guid? cursor = query.ContainsKey("cursor") ? Guid.TryParse(query["cursor"], out var id) ? id : throw PlannerError.Invalid("cursor") : null;
        return (limit, cursor);
    }

    public async Task<object> TasksAsync(Guid user, IQueryCollection query, CancellationToken ct)
    {
        var (limit, cursor) = Page(query);
        var tasks = store.Active(Types.Task).Where(e => e.OwnerId == user);
        if (cursor.HasValue) tasks = tasks.Where(e => e.Id.CompareTo(cursor.Value) > 0);
        if (query.TryGetValue("status", out var status))
        {
            var value = status.ToString();
            if (value is not ("todo" or "inProgress" or "done")) throw PlannerError.Invalid("status");
            tasks = tasks.Where(e => e.Status == value);
        }
        if (query.TryGetValue("offeringId", out var offering)) tasks = tasks.Where(e => e.OfferingId == offering.ToString());
        if (query.TryGetValue("dueFrom", out var from))
        {
            var time = Input.Instant(from, "dueFrom");
            tasks = tasks.Where(e => e.DueAt >= time);
        }
        if (query.TryGetValue("dueTo", out var to))
        {
            var time = Input.Instant(to, "dueTo");
            tasks = tasks.Where(e => e.DueAt < time);
        }
        if (query.TryGetValue("withoutDue", out var without))
        {
            if (!bool.TryParse(without, out var missing)) throw PlannerError.Invalid("withoutDue");
            tasks = tasks.Where(e => (e.DueAt == null) == missing);
        }
        var keys = await tasks.OrderBy(e => e.Id).Select(e => new { e.Id, e.Revision, e.DueAt, e.Status }).Take(limit + 1).ToListAsync(ct);
        var page = keys.Take(limit).ToArray();
        var fingerprint = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(string.Join(',', page.Select(k => $"{k.Id}/{k.Revision}")))));
        var cached = await cache.ReadAsync(user, fingerprint);
        JsonArray items;
        if (cached is not null) items = JsonNode.Parse(cached)!.AsArray();
        else
        {
            var ids = page.Select(k => k.Id).ToArray();
            var rows = await tasks.Where(e => ids.Contains(e.Id)).OrderBy(e => e.Id).ToListAsync(ct);
            items = new JsonArray(rows.Select(store.View).ToArray());
            if (rows.Select(r => (r.Id, r.Revision)).SequenceEqual(page.Select(k => (k.Id, k.Revision))))
                await cache.StoreAsync(user, fingerprint, items.ToJsonString());
        }
        foreach (var item in items.Cast<JsonObject>())
            item["overdue"] = Input.Due(item) <= clock.GetUtcNow() && item.Text("status") != "done";
        return new { items, nextCursor = keys.Count > limit ? (Guid?)page[^1].Id : null };
    }

    public async Task<object> AssignmentsAsync(Guid user, IQueryCollection query, CancellationToken ct)
    {
        var (limit, cursor) = Page(query);
        var hasGroup = query.TryGetValue("groupId", out var group);
        var hasOffering = query.TryGetValue("offeringId", out var offering);
        if (hasGroup && hasOffering) throw PlannerError.Invalid("groupId/offeringId");
        string[] groups = [];
        string[] offerings = [];
        if (hasGroup) groups = [group.ToString()];
        else if (hasOffering) offerings = [offering.ToString()];
        else
        {
            groups = await owners.GroupsAsync(ct);
            offerings = await owners.OfferingsAsync(ct);
        }
        var rows = (await access.AssignmentsAsync(groups, offerings, ct)).Where(e => cursor == null || e.Id.CompareTo(cursor) > 0)
            .OrderBy(e => e.Id).Take(limit + 1).ToArray();
        var items = new List<JsonObject>();
        foreach (var row in rows.Take(limit)) items.Add(await work.AssignmentViewAsync(row, user, ct));
        return new { items, nextCursor = rows.Length > limit ? (Guid?)rows[limit - 1].Id : null };
    }
}
