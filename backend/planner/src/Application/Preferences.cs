using Microsoft.EntityFrameworkCore;
using System.Text.Json.Nodes;

namespace PersonalPlanner;

public sealed class Preferences(PlannerStore store)
{
    public Task<PlannerEntry?> GetAsync(Guid user, CancellationToken ct) =>
        store.Active(Types.Preferences).SingleOrDefaultAsync(e => e.OwnerId == user, ct);

    public async Task<JsonObject> ViewAsync(Guid user, CancellationToken ct)
    {
        var entry = await GetAsync(user, ct);
        if (entry is not null) return store.View(entry);
        var defaults = PlanningRules.Defaults();
        defaults["revision"] = 0;
        defaults["ownerUserId"] = user.ToString();
        return defaults;
    }

    public async Task<JsonObject> SaveAsync(Guid user, JsonObject input, CancellationToken ct)
    {
        input.Only("revision", "timeZone", "weeklyWindows", "preferredBlockMinutes", "minBlockMinutes", "breakMinutes", "maxStudyMinutesPerDay");
        var entry = await GetAsync(user, ct) ?? store.Create(Types.Preferences, user);
        if (entry.Revision > 0 || input.ContainsKey("revision")) input.Revision(entry.Revision);
        var fields = Input.Merge(entry.Revision == 0 ? PlanningRules.Defaults() : entry.Fields, input);
        PlanningRules.Parse(fields);
        store.Change(entry, fields);
        return store.View(entry);
    }
}
