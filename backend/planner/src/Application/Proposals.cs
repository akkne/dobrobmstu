using System.Text;
using System.Text.Json.Nodes;
using Microsoft.EntityFrameworkCore;

namespace PersonalPlanner;

public sealed class Proposals(PlannerStore store, PlannerDb db, Access access, Calendar calendar, Preferences preferences, WorkItems work, TimeProvider clock, IOwners owners)
{
    private async Task<(bool Done, int Minutes, int Priority)> WorkAsync(PlannerEntry target, Guid user, int fallback, CancellationToken ct)
    {
        var fields = target.Fields;
        if (target.Kind == Types.Assignment)
        {
            var progress = await store.Active(Types.Progress).SingleOrDefaultAsync(e => e.OwnerId == user && e.TargetId == target.Id, ct);
            fields = progress?.Fields ?? WorkItems.DefaultProgress();
        }
        var now = clock.GetUtcNow();
        var blocks = await store.Active(Types.Block).Where(e => e.OwnerId == user && e.TargetId == target.Id).ToListAsync(ct);
        var bookedMinutes = blocks.Sum(block => WorkFields.AllocatedMinutes(
            CalendarData.Interval(block), (string?)block.Fields["status"] == "done", now, target.DueAt));
        var priority = (string?)(fields["personalPriority"] ?? fields["priority"]) switch { "high" => 0, "low" => 2, _ => 1 };
        return (fields.Text("status") == "done", Math.Max(0, ((int?)fields["estimatedMinutes"] ?? fallback) - bookedMinutes), priority);
    }

    public Task<JsonObject> CreateAsync(Guid user, JsonObject input, CancellationToken ct) =>
        CalculateAsync(user, input, null, ct);

    public Task<JsonObject> AdviseAsync(Guid user, JsonObject input, CancellationToken ct)
    {
        input.Only("from", "to", "busy");
        var range = Input.Range(input.Instant("from"), input.Instant("to"), 2);
        var busy = input.Array("busy", 100).Select(node =>
        {
            var fields = node as JsonObject ?? throw PlannerError.Invalid("busy");
            var interval = Input.Range(fields.Instant("startsAt"), fields.Instant("endsAt"), 2);
            if (!interval.Intersects(range)) throw PlannerError.Invalid("busy");
            return interval;
        }).ToList();
        return CalculateAsync(user, Input.Json(new { from = range.Start, to = range.End }), busy, ct);
    }

    private async Task<JsonObject> CalculateAsync(Guid user, JsonObject input, List<Period>? adviceBusy, CancellationToken ct)
    {
        input.Only("from", "to", "targets", "newTasks", "existingTitles", "additionalBusyIntervals", "allowedWindows", "dailyLimits");
        var assisted = input.ContainsKey("newTasks");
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
        var constraints = new JsonObject();
        foreach (var key in new[] { "additionalBusyIntervals", "allowedWindows", "dailyLimits" })
            if (input.ContainsKey(key)) constraints[key] = input[key]?.DeepClone();
        var temporary = ProposalConstraints.Parse(constraints, range, rules.Zone);
        rules = temporary.Apply(rules);
        var busy = data.Busy();
        busy.AddRange(temporary.Busy);
        if (adviceBusy != null) busy.AddRange(adviceBusy);
        var planner = new SlotPlanner(rules, busy, data.OccupiedBlocks.ToList());

        var known = targets.Select(t => TitleKey(t.Fields.Text("title"))).ToList();
        if (input.ContainsKey("existingTitles"))
        {
            foreach (var node in input.Array("existingTitles", 10))
                if (node is not JsonValue value || !value.TryGetValue<string>(out var label) ||
                    string.IsNullOrWhiteSpace(label) || label.Length > 200 || known.Count(x => x == TitleKey(label)) != 1)
                    return Input.Json(new { status = "needsClarification" });
        }

        var draftTasks = new JsonArray();
        var candidates = new List<Candidate>();
        foreach (var target in targets.DistinctBy(t => t.Id))
        {
            var (done, minutes, priority) = await WorkAsync(target, user, rules.Preferred, ct);
            if (!done && minutes > 0)
                candidates.Add(new(target.Kind, target.Id, target.Fields.Text("title"), target.DueAt, minutes, priority));
        }
        if (assisted)
        {
            var personalTitles = await PersonalTitlesAsync(user, ct);
            known.AddRange(personalTitles);
            foreach (var node in input.Array("newTasks", 10))
            {
                var task = node as JsonObject ?? throw PlannerError.Invalid("newTasks");
                task.Only("title", "estimatedMinutes", "priority", "due", "category", "subjectHint");
                if (task["subjectHint"] is not null)
                {
                    var hint = TitleKey(task.Text("subjectHint", 240));
                    var matches = (await owners.OfferingNamesAsync(ct))
                        .Where(pair => TitleKey(pair.Value) == hint).Take(2).ToArray();
                    if (matches.Length == 1) task["offeringId"] = matches[0].Key;
                }
                task.Remove("subjectHint");
                WorkFields.ValidateClassification(task);
                var title = task.Text("title");
                var key = TitleKey(title);
                if (known.Contains(key)) return Input.Json(new { status = "needsClarification" });
                known.Add(key);
                var minutes = task.Number("estimatedMinutes", 1, 10080);
                var priority = task.Choice("priority", "low", "normal", "high") switch { "high" => 0, "low" => 2, _ => 1 };
                var due = Input.Due(task);
                var draftId = Guid.NewGuid();
                candidates.Add(new("draftTask", draftId, title, due, minutes, priority));
                draftTasks.Add(Input.Json(new { id = draftId, task }));
            }
        }
        var items = new JsonArray();
        var unscheduled = new JsonArray();
        foreach (var candidate in candidates.OrderBy(t => t.Due ?? DateTimeOffset.MaxValue)
            .ThenBy(t => t.Priority).ThenBy(t => t.Id))
        {
            var minutes = candidate.Minutes;
            var targetRef = Input.Json(new { kind = candidate.Kind, id = candidate.Id });
            var until = candidate.Due.HasValue && candidate.Due < range.End ? candidate.Due.Value : range.End;
            var earliest = range.Start > now ? range.Start : now;
            if (earliest < until)
            {
                var slots = planner.Allocate(new(earliest, until), minutes, 256 - items.Count);
                foreach (var slot in slots)
                {
                    items.Add(Input.Json(new { itemId = Guid.NewGuid(), target = targetRef, title = candidate.Title, startsAt = slot.Start, endsAt = slot.End }));
                    minutes -= (int)(slot.End - slot.Start).TotalMinutes;
                }
            }
            if (minutes > 0) unscheduled.Add(Input.Json(new { target = targetRef, title = candidate.Title, remainingMinutes = minutes, reason = "insufficient_time" }));
        }
        if (adviceBusy != null)
        {
            var suggestions = items.Cast<JsonObject>().Take(3).Select(i => new
            {
                title = (string?)i.Text("title"),
                startsAt = i.Instant("startsAt"),
                endsAt = i.Instant("endsAt")
            }).ToList();
            if (candidates.Count == 0)
                foreach (var slot in planner.Allocate(new(range.Start > now ? range.Start : now, range.End), rules.Preferred, 1))
                    suggestions.Add(new { title = (string?)null, startsAt = slot.Start, endsAt = slot.End });
            return Input.Json(new
            {
                timeZone = rules.Zone.Id,
                taskCount = candidates.Count,
                breakMinutes = rules.Break,
                nearestDueAt = candidates.Select(c => c.Due).Min(),
                remainingMinutes = unscheduled.Sum(i => i!.AsObject().Number("remainingMinutes", 1, 10080)),
                suggestions
            });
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
            draftTasks,
            constraints,
            limits = new { timeZone = rules.Zone.Id, maxStudyMinutesPerDay = rules.Daily, breakMinutes = rules.Break },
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
            .Select(i => i.Object("target")).Where(t => t.Text("kind") != "draftTask").DistinctBy(t => t.Uuid("id")))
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
            return new { blockIds = existing.BlockIds, createdTaskIds = prior.Fields["createdTaskIds"] ?? new JsonArray() };
        }
        var proposal = await access.ReadAsync(Types.Proposal, id, user, ct);
        input.Revision(proposal.Revision);
        var fields = proposal.Fields;
        var now = clock.GetUtcNow();
        if (fields.Text("status") != "draft") throw PlannerError.Stale();
        if (fields.Instant("expiresAt") <= now)
            throw new PlannerError(409, "proposal_expired", "This proposal has expired.", "Срок действия предложения истёк.");
        var pref = await preferences.GetAsync(user, ct);
        if ((pref?.Revision ?? 0L) != (long?)fields["preferencesRevision"]) throw PlannerError.Stale();
        var rules = PlanningRules.Parse(pref?.Fields ?? PlanningRules.Defaults());
        var range = new Period(proposal.StartsAt!.Value, proposal.EndsAt!.Value);
        var temporary = ProposalConstraints.Parse(fields["constraints"] as JsonObject ?? new JsonObject(), range, rules.Zone);
        rules = temporary.Apply(rules);
        var data = await calendar.LoadAsync(user, range, false, ct, includeAdjacentDay: true);
        var busy = data.Busy();
        busy.AddRange(temporary.Busy);
        var study = data.OccupiedBlocks.ToList();
        var items = fields.Array("items", 256).Cast<JsonObject>().ToDictionary(i => i.Uuid("itemId"));
        var result = new List<Guid>();
        var needed = new Dictionary<Guid, int>();
        var materialized = new Dictionary<Guid, Guid>();
        var drafts = (fields["draftTasks"] as JsonArray ?? new JsonArray()).Cast<JsonObject>()
            .ToDictionary(d => d.Uuid("id"), d => d.Object("task"));
        var newBlocks = new List<(string Kind, Guid TargetId, Period Slot)>();
        foreach (var itemId in selected)
        {
            if (!items.TryGetValue(itemId, out var item)) throw PlannerError.Invalid("itemIds");
            var targetRef = item.Object("target");
            var targetId = targetRef.Uuid("id");
            var kind = targetRef.Text("kind");
            var slot = new Period(item.Instant("startsAt"), item.Instant("endsAt"));
            var duration = (int)(slot.End - slot.Start).TotalMinutes;
            int estimate;
            bool done;
            DateTimeOffset? due;
            if (kind == "draftTask")
            {
                if (!drafts.TryGetValue(targetId, out var task)) throw PlannerError.Invalid("itemIds");
                estimate = task.Number("estimatedMinutes", 1, 10080);
                due = Input.Due(task);
                done = false;
            }
            else
            {
                var target = await access.TargetAsync(targetRef, user, ct);
                (done, estimate, _) = await WorkAsync(target, user, rules.Preferred, ct);
                due = target.DueAt;
            }
            var remaining = needed.GetValueOrDefault(targetId, estimate);
            if (done || slot.Start < now || slot.End > due || !rules.Allows(slot) ||
                duration < rules.Minimum || rules.UsedMinutes(slot.Start, study) + duration > rules.DailyOn(slot.Start) || remaining < duration)
                throw PlannerError.Conflict(new { itemId, startsAt = slot.Start, endsAt = slot.End });
            Calendar.EnsureFree(slot, busy, itemId);
            Calendar.EnsureFree(slot, study.Select(s => new Period(s.Start.AddMinutes(-rules.Break), s.End.AddMinutes(rules.Break))).ToList(), itemId);
            study.Add(slot);
            needed[targetId] = remaining - duration;
            newBlocks.Add((kind, targetId, slot));
        }
        var selectedDrafts = newBlocks.Where(b => b.Kind == "draftTask").Select(b => b.TargetId).Distinct().ToArray();
        if (selectedDrafts.Length > 0)
        {
            var existingTitles = await PersonalTitlesAsync(user, ct);
            foreach (var draftId in selectedDrafts)
            {
                var task = drafts[draftId];
                if (!existingTitles.Add(TitleKey(task.Text("title"))))
                    throw new PlannerError(409, "draft_task_conflict", "A task with this name now exists. Recalculate the plan.", "Задача с таким названием уже есть. Пересчитайте план.");
                var saved = await work.SaveTaskAsync(user, null, task, ct);
                materialized[draftId] = saved.Uuid("id");
            }
        }
        foreach (var (kind, targetId, slot) in newBlocks)
        {
            var target = new { kind = kind == "draftTask" ? Types.Task : kind, id = materialized.GetValueOrDefault(targetId, targetId) };
            var block = store.Create(Types.Block, user);
            calendar.SaveBlock(block, Input.Json(new { target, startsAt = slot.Start, endsAt = slot.End, origin = "proposal", status = "planned", proposalId = id }), target.id, slot);
            result.Add(block.Id);
        }
        var taskIds = materialized.Values.ToArray();
        fields["createdTaskIds"] = Input.Json(new { ids = taskIds })["ids"]!.DeepClone();
        fields["status"] = "confirmed";
        store.Change(proposal, fields);
        db.Confirmations.Add(new Confirmation { OwnerId = user, Key = key, Request = signature, BlockIds = result.ToArray() });
        return new { blockIds = result, createdTaskIds = taskIds };
    }

    private sealed record Candidate(string Kind, Guid Id, string Title, DateTimeOffset? Due, int Minutes, int Priority);

    private static string TitleKey(string title) => string.Join(" ", title.Normalize(NormalizationForm.FormKC)
        .Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries)).ToUpperInvariant();

    private async Task<HashSet<string>> PersonalTitlesAsync(Guid user, CancellationToken ct)
    {
        var tasks = await store.Active(Types.Task).Where(t => t.OwnerId == user).ToListAsync(ct);
        return tasks.Select(t => TitleKey(t.Fields.Text("title"))).ToHashSet(StringComparer.Ordinal);
    }

}
