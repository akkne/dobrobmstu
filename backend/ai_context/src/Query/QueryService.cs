using AiContext.Events;
using AiContext.Library;
using AiContext.Search;
using AiContext.Storage;
using Microsoft.EntityFrameworkCore;

namespace AiContext.Query;

public sealed class QueryService(ContextDb db, IOwners owners, ISearchIndex index, TimeProvider clock, LibraryCatalog library)
{
    public async Task<object> ExecuteAsync(QueryRequest request, SessionHeaders session, CancellationToken ct)
    {
        var user = await owners.VerifyUserAsync(session, ct);
        var schedule = request.Intent is "nextLesson" or "nextLessonTeacher" or "scheduleOnDate";
        if (request.GroupId != null && !((schedule || request.Intent == "timeAdvice") ? ScheduleGroup.ValidName(request.GroupId) : Streams.Identifier(request.GroupId))) throw Invalid();
        if (request.GroupId != null && request.Intent is "changes" or "current" or "search")
            await owners.VerifyGroupAsync(request.GroupId, session, ct);
        var facts = new List<CurrentFact>();
        var hasGaps = false;
        ScheduleGroup? resolvedGroup = null;
        switch (request.Intent)
        {
            case "current":
                if (!Streams.Topics.Values.Contains(request.Source) || !Streams.Identifier(request.EntityType) || !Streams.Identifier(request.EntityId)) throw Invalid();
                var current = await owners.ReadAsync(request.Source!, request.EntityType!, request.EntityId!, session, ct);
                if (current == null || !await InGroupAsync(current, request.GroupId, session, ct)) throw new QueryFailure(404, "hidden");
                facts.Add(current);
                break;
            case "timeAdvice":
                var from = clock.GetUtcNow();
                var until = from.AddDays(2);
                ScheduleGroup? adviceGroup = null;
                try { adviceGroup = await owners.ScheduleGroupAsync(request.GroupId, user, session, ct); }
                catch (QueryFailure failure) when (failure.Code == "group_required") { }
                IReadOnlyList<CatalogLesson>? published = null;
                if (adviceGroup != null)
                {
                    published = await owners.CatalogLessonsAsync(adviceGroup.Name, from, until, false, session, ct, includeOngoing: true);
                    if (published == null && !adviceGroup.FromDirectory) throw new QueryFailure(503, "incomplete_schedule");
                }
                var advice = await owners.TimeAdviceAsync(from, until, published ?? [], session, ct);
                return new { from, to = until, groupName = adviceGroup?.Name, advice };
            case "groupAccess":
                if (request.GroupId == null) throw Invalid();
                await owners.VerifyGroupAsync(request.GroupId, session, ct);
                break;
            case "nextLesson":
            case "nextLessonTeacher":
            case "scheduleOnDate":
                if (request.Intent == "scheduleOnDate" && (request.From == null || request.To == null))
                    throw Invalid();
                var start = request.From ?? clock.GetUtcNow();
                var end = request.To ?? ShiftDays(start, 7);
                ValidateWindow(start, end);
                if (request.Intent == "scheduleOnDate" && end - start > TimeSpan.FromDays(1)) throw Invalid();
                var group = await owners.ScheduleGroupAsync(request.GroupId, user, session, ct);
                resolvedGroup = group;
                var catalog = await owners.CatalogLessonsAsync(group.Name, start, end, request.Intent != "scheduleOnDate", session, ct);
                if (catalog != null) return new { groupId = group.Id, groupName = group.Name, catalogLessons = catalog };
                if (!group.FromDirectory) throw new QueryFailure(503, "incomplete_schedule");
                await foreach (var entry in owners.ScheduleAsync(group.Id, start, end, session, ct))
                {
                    var lesson = await owners.ReadAsync("scheduling", "lesson", entry.Id, session, ct);
                    if (lesson == null) throw new QueryFailure(503, "incomplete_schedule");
                    // The group list authorizes this revision and subgroup. A move requires another list read.
                    if (lesson.EntityVersion != entry.Revision || !lesson.Data.TryGetProperty("startsAt", out var field) ||
                        !field.TryGetDateTimeOffset(out var at) || at != entry.StartsAt) throw new QueryFailure(503, "incomplete_schedule");
                    if (Cancelled(lesson)) continue;
                    facts.Add(lesson);
                    if (facts.Count > 100) throw new QueryFailure(503, "too_many_results");
                    if (request.Intent == "scheduleOnDate") continue;
                    if (request.Intent == "nextLessonTeacher" &&
                        await owners.LessonTeacherAsync(lesson.EntityId, lesson.EntityVersion, session, ct) is { } teacher)
                        facts.Add(teacher);
                    break;
                }
                break;
            case "changes":
                var to = request.To ?? clock.GetUtcNow();
                var since = request.From ?? ShiftDays(to, -1);
                ValidateWindow(since, to);
                var changes = await (from p in db.Projections
                                     join h in db.History on p.LatestEventId equals h.EventId
                                     where !p.Suppressed && h.OccurredAt >= since.ToUniversalTime() && h.OccurredAt < to.ToUniversalTime()
                                     orderby h.OccurredAt descending, h.EventId
                                     select new { h.Source, h.EntityType, h.EntityId, h.EntityVersion, h.Type, h.OccurredAt, p.MissingVersions })
                    .Take(ElasticIndex.CandidateLimit).ToListAsync(ct);
                foreach (var change in changes)
                {
                    var fact = await owners.ReadAsync(change.Source, change.EntityType, change.EntityId, session, ct);
                    if (fact?.EntityVersion != change.EntityVersion || !await InGroupAsync(fact, request.GroupId, session, ct)) continue;
                    facts.Add(fact with { EventType = change.Type, OccurredAt = change.OccurredAt });
                    hasGaps |= change.MissingVersions > 0;
                }
                break;
            case "librarySearch":
                if (request.GroupId != null || string.IsNullOrWhiteSpace(request.Query) || request.Query.Length > 256) throw Invalid();
                facts.AddRange(await library.SearchAsync(request.Query.Trim(), ct));
                break;
            case "search":
                if (string.IsNullOrWhiteSpace(request.Query) || request.Query.Length > 256) throw Invalid();
                IReadOnlyList<Candidate> hits;
                try { hits = await index.SearchAsync(request.Query, ct); }
                catch (MissingIndexException)
                {
                    if (await db.Projections.AnyAsync(ct)) throw new QueryFailure(503, "search_unavailable");
                    hits = [];
                }
                catch (HttpRequestException) { throw new QueryFailure(503, "search_unavailable"); }
                foreach (var hit in hits)
                {
                    if (!await db.Projections.AnyAsync(p => p.Source == hit.Source && p.EntityType == hit.EntityType &&
                        p.EntityId == hit.EntityId && p.EntityVersion == hit.EntityVersion && !p.Suppressed, ct)) continue;
                    var fact = await owners.ReadAsync(hit.Source, hit.EntityType, hit.EntityId, session, ct);
                    if (fact?.EntityVersion == hit.EntityVersion && SafeFacts.Matches(fact, request.Query) && await InGroupAsync(fact, request.GroupId, session, ct)) facts.Add(fact);
                }
                break;
            default: throw Invalid();
        }
        var result = new
        {
            facts,
            sources = facts.Select(f => new
            {
                source = f.Source,
                kind = f.EntityType,
                id = f.EntityId,
                version = f.EntityVersion,
                href = f.Source == LibraryCatalog.Source ? f.Data.GetProperty("sourceUrl").GetString()
                : $"/internal/v1/context/{f.EntityType}/{f.EntityId}"
            }),
            completeness = new
            {
                mode = request.Intent is "current" or "nextLesson" or "nextLessonTeacher" or "scheduleOnDate" or "groupAccess" ? "owner" : request.Intent == "librarySearch" ? "catalog" : "observedCurrentVersions",
                historyComplete = false,
                hasVersionGaps = hasGaps,
                observedFrom = facts.Select(x => x.OccurredAt).Min()
            }
        };
        return resolvedGroup != null ? new { groupId = resolvedGroup.Id, groupName = resolvedGroup.Name, result.facts, result.sources, result.completeness } : result;
    }

    private async Task<bool> InGroupAsync(CurrentFact fact, string? group, SessionHeaders session, CancellationToken ct)
    {
        if (group == null || fact.Source != "scheduling" || fact.EntityType != "lesson") return SafeFacts.InGroup(fact, group);
        if (!fact.Data.TryGetProperty("startsAt", out var start) || !start.TryGetDateTimeOffset(out var at))
            throw new QueryFailure(503, "owner_unavailable");
        await foreach (var entry in owners.ScheduleAsync(group, at, at.AddTicks(10), session, ct))
            if (entry.Id == fact.EntityId && entry.Revision == fact.EntityVersion) return true;
        return false;
    }

    private static DateTimeOffset ShiftDays(DateTimeOffset date, int days)
    {
        try { return date.AddDays(days); }
        catch (ArgumentOutOfRangeException) { throw Invalid(); }
    }

    private static bool Cancelled(CurrentFact lesson) =>
        lesson.Data.TryGetProperty("cancelled", out var flag) && flag.ValueKind == System.Text.Json.JsonValueKind.True ||
        lesson.Data.TryGetProperty("status", out var status) && status.ValueKind == System.Text.Json.JsonValueKind.String && status.GetString() is "cancelled" or "canceled";

    private static void ValidateWindow(DateTimeOffset from, DateTimeOffset to)
    {
        if (to <= from || to - from > TimeSpan.FromDays(31)) throw Invalid();
    }

    private static QueryFailure Invalid() => new(400, "invalid_query");
}
