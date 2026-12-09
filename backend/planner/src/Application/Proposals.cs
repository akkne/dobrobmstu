using System.Text.Json.Nodes;
using Microsoft.EntityFrameworkCore;

namespace PersonalPlanner;

public sealed class Proposals(PlannerStore store, PlannerDb db, Access access, Calendar calendar, Preferences preferences, TimeProvider clock)
{
    private async Task<(bool Done, int Minutes)> WorkAsync(PlannerEntry target, Guid user, int fallback, CancellationToken ct)
    {
        var fields = target.Fields;
        if (target.Kind == Types.Assignment)
        {
            var progress = await store.Active(Types.Progress).SingleOrDefaultAsync(e => e.OwnerId == user && e.TargetId == target.Id, ct);
            fields = progress?.Fields ?? WorkItems.DefaultProgress();
        }
        var now = clock.GetUtcNow();
        var blocks = await store.Active(Types.Block).Where(e => e.OwnerId == user && e.TargetId == target.Id && e.EndsAt > now)
            .Select(e => new { e.StartsAt, e.EndsAt }).ToListAsync(ct);
        var bookedMinutes = (int)blocks.Sum(b => (b.EndsAt!.Value - b.StartsAt!.Value).TotalMinutes);
        return (fields.Text("status") == "done", Math.Max(0, ((int?)fields["estimatedMinutes"] ?? fallback) - bookedMinutes));
    }

    public async Task<JsonObject> CreateAsync(Guid user, JsonObject input, CancellationToken ct)
    {
        input.Only("from", "to", "targets");
        var range = Input.Range(input.Instant("from"), input.Instant("to"), 31);
        var now = clock.GetUtcNow();
        if (range.End <= now) throw PlannerError.Invalid("to");
        var pref = await preferences.GetAsync(user, ct);
        var rules = PlanningRules.Parse(pref?.Fields ?? PlanningRules.Defaults());
        var data = await calendar.LoadAsync(user, range, false, ct, includeAdjacentDay: true);
        var targets = new List<PlannerEntry>();
        if (input.ContainsKey("targets"))
        {
            foreach (var node in input.Array("targets", 100))
                targets.Add(await access.TargetAsync(node as JsonObject ?? throw PlannerError.Invalid("targets"), user, ct));
        }
        else
        {
            targets.AddRange(await store.Active(Types.Task).Where(e => e.OwnerId == user && e.Status != "done").ToListAsync(ct));
            targets.AddRange(data.Assignments);
        }
        var planner = new SlotPlanner(rules, data.Busy(), data.Blocks.Select(CalendarData.Interval).ToList());
        var items = new JsonArray();
        var unscheduled = new JsonArray();
        foreach (var target in targets.DistinctBy(t => t.Id).OrderBy(t => t.DueAt ?? DateTimeOffset.MaxValue).ThenBy(t => t.Id))
        {
            var (done, minutes) = await WorkAsync(target, user, rules.Preferred, ct);
            if (done) continue;
            var targetRef = Input.Json(new { kind = target.Kind, id = target.Id });
            var until = target.DueAt.HasValue && target.DueAt < range.End ? target.DueAt.Value : range.End;
            var slots = planner.Allocate(new(range.Start > now ? range.Start : now, until), minutes, 256 - items.Count);
            foreach (var slot in slots)
            {
                items.Add(Input.Json(new { itemId = Guid.NewGuid(), target = targetRef, startsAt = slot.Start, endsAt = slot.End }));
                minutes -= (int)(slot.End - slot.Start).TotalMinutes;
            }
            if (minutes > 0) unscheduled.Add(Input.Json(new { target = targetRef, remainingMinutes = minutes, reason = "insufficient_time" }));
        }
        var entry = store.Create(Types.Proposal, user);
        entry.StartsAt = range.Start;
        entry.EndsAt = range.End;
        var fields = Input.Json(new
        {
            from = range.Start,
            to = range.End,
            status = "draft",
            expiresAt = now.AddMinutes(30),
            preferencesRevision = pref?.Revision ?? 0,
            items,
            unscheduled
        });
        store.Change(entry, fields);
        return store.View(entry);
    }

    public async Task<JsonObject> ReadAsync(Guid id, Guid user, CancellationToken ct)
    {
        var entry = await access.ReadAsync(Types.Proposal, id, user, ct);
        var result = store.View(entry);
        foreach (var node in result.Array("items", 256).Concat(result["unscheduled"]!.AsArray()).Cast<JsonObject>()
            .Select(i => i.Object("target")).DistinctBy(t => t.Uuid("id")))
            await access.TargetAsync(node, user, ct);
        return result;
    }

    public async Task<object> ConfirmAsync(Guid id, Guid user, string key, JsonObject input, CancellationToken ct)
    {
        input.Only("revision", "itemIds");
        if (string.IsNullOrWhiteSpace(key) || key.Length > 128 || key.Any(char.IsControl)) throw PlannerError.Invalid("Idempotency-Key");
        var selected = input.Array("itemIds", 256).Select(n => n is JsonValue value && value.TryGetValue<string>(out var text) && Guid.TryParse(text, out var guid) ? guid : throw PlannerError.Invalid("itemIds")).Order().ToArray();
        if (selected.Length == 0 || selected.Distinct().Count() != selected.Length) throw PlannerError.Invalid("itemIds");
        var revision = input.Number("revision", 1, int.MaxValue);
        var signature = $"{id}/{revision}/{string.Join(',', selected)}";
        var existing = await db.Confirmations.FindAsync([user, key], ct);
        if (existing is not null)
        {
            if (existing.Request != signature) throw new PlannerError(409, "idempotency_conflict", "This key already identifies another selection.", "Этот ключ уже относится к другому выбору.");
            var prior = await access.ReadAsync(Types.Proposal, id, user, ct);
            var priorTargets = prior.Fields.Array("items", 256).Cast<JsonObject>().Where(item => selected.Contains(item.Uuid("itemId")))
                .Select(item => item.Object("target")).Where(t => t.Text("kind") == Types.Assignment).DistinctBy(t => t.Uuid("id"));
            foreach (var target in priorTargets) await access.TargetAsync(target, user, ct);
            return new { blockIds = existing.BlockIds };
        }
        var proposal = await access.ReadAsync(Types.Proposal, id, user, ct);
        input.Revision(proposal.Revision);
        var fields = proposal.Fields;
        var now = clock.GetUtcNow();
        if (fields.Text("status") != "draft" || fields.Instant("expiresAt") <= now) throw PlannerError.Stale();
        var pref = await preferences.GetAsync(user, ct);
        if ((pref?.Revision ?? 0L) != (long?)fields["preferencesRevision"]) throw PlannerError.Stale();
        var rules = PlanningRules.Parse(pref?.Fields ?? PlanningRules.Defaults());
        var data = await calendar.LoadAsync(user, new(proposal.StartsAt!.Value, proposal.EndsAt!.Value), false, ct, includeAdjacentDay: true);
        var busy = data.Busy();
        var study = data.Blocks.Select(CalendarData.Interval).ToList();
        var items = fields.Array("items", 256).Cast<JsonObject>().ToDictionary(i => i.Uuid("itemId"));
        var result = new List<Guid>();
        var needed = new Dictionary<Guid, int>();
        foreach (var itemId in selected)
        {
            if (!items.TryGetValue(itemId, out var item)) throw PlannerError.Invalid("itemIds");
            var target = await access.TargetAsync(item.Object("target"), user, ct);
            var slot = new Period(item.Instant("startsAt"), item.Instant("endsAt"));
            var duration = (int)(slot.End - slot.Start).TotalMinutes;
            var (done, estimate) = await WorkAsync(target, user, rules.Preferred, ct);
            if (!needed.TryGetValue(target.Id, out var remaining))
                remaining = estimate;
            if (done || slot.Start < now || slot.End > target.DueAt || rules.UsedMinutes(slot.Start, study) + duration > rules.Daily || remaining < duration)
                throw PlannerError.Conflict(new { itemId, startsAt = slot.Start, endsAt = slot.End });
            Calendar.EnsureFree(slot, busy, itemId);
            Calendar.EnsureFree(slot, study.Select(s => new Period(s.Start.AddMinutes(-rules.Break), s.End.AddMinutes(rules.Break))).ToList(), itemId);
            study.Add(slot);
            needed[target.Id] = remaining - duration;
            var block = store.Create(Types.Block, user);
            calendar.SaveBlock(block, Input.Json(new { target = item["target"], startsAt = slot.Start, endsAt = slot.End, origin = "proposal", status = "planned", proposalId = id }), target.Id, slot);
            result.Add(block.Id);
        }
        fields["status"] = "confirmed";
        store.Change(proposal, fields);
        db.Confirmations.Add(new Confirmation { OwnerId = user, Key = key, Request = signature, BlockIds = result.ToArray() });
        return new { blockIds = result };
    }
}
