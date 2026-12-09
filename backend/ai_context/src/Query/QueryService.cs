using AiContext.Events;
using AiContext.Search;
using AiContext.Storage;
using Microsoft.EntityFrameworkCore;

namespace AiContext.Query;

public sealed class QueryService(ContextDb db, IOwners owners, ISearchIndex index, TimeProvider clock)
{
    public async Task<object> ExecuteAsync(QueryRequest request, SessionHeaders session, CancellationToken ct)
    {
        await owners.VerifyUserAsync(session, ct);
        if (request.GroupId != null && !Streams.Identifier(request.GroupId)) throw Invalid();
        var facts = new List<CurrentFact>();
        var hasGaps = false;
        switch (request.Intent)
        {
            case "current":
                if (!Streams.Topics.Values.Contains(request.Source) || !Streams.Identifier(request.EntityType) || !Streams.Identifier(request.EntityId)) throw Invalid();
                var current = await owners.ReadAsync(request.Source!, request.EntityType!, request.EntityId!, session, ct);
                if (current == null || !SafeFacts.InGroup(current, request.GroupId)) throw new QueryFailure(404, "hidden");
                facts.Add(current);
                break;
            case "nextLesson":
                if (request.GroupId == null) throw Invalid();
                var start = request.From ?? clock.GetUtcNow();
                var end = request.To ?? start.AddDays(7);
                ValidateWindow(start, end);
                var lessons = await owners.ScheduleAsync(request.GroupId, start, end, session, ct);
                // The list and the detail read can straddle a move to a different group, time, or room.
                foreach (var id in lessons)
                {
                    var lesson = await owners.ReadAsync("scheduling", "lesson", id, session, ct);
                    if (lesson == null || !SafeFacts.InGroup(lesson, request.GroupId)) continue;
                    if (!lesson.Data.TryGetProperty("startsAt", out var field) || !field.TryGetDateTimeOffset(out var at))
                        throw new QueryFailure(503, "owner_unavailable");
                    if (at >= start && at < end && !Cancelled(lesson)) facts.Add(lesson);
                }
                facts = facts.OrderBy(x => x.Data.GetProperty("startsAt").GetDateTimeOffset()).ThenBy(x => x.EntityId).Take(1).ToList();
                break;
            case "changes":
                var to = request.To ?? clock.GetUtcNow();
                var since = request.From ?? to.AddDays(-1);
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
                    if (fact?.EntityVersion != change.EntityVersion || !SafeFacts.InGroup(fact, request.GroupId)) continue;
                    facts.Add(fact with { EventType = change.Type, OccurredAt = change.OccurredAt });
                    hasGaps |= change.MissingVersions > 0;
                }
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
                    var fact = await owners.ReadAsync(hit.Source, hit.EntityType, hit.EntityId, session, ct);
                    if (fact?.EntityVersion == hit.EntityVersion && SafeFacts.InGroup(fact, request.GroupId) && SafeFacts.Matches(fact, request.Query)) facts.Add(fact);
                }
                break;
            default: throw Invalid();
        }
        return new
        {
            facts,
            sources = facts.Select(f => new { source = f.Source, kind = f.EntityType, id = f.EntityId, version = f.EntityVersion, href = $"/internal/v1/context/{f.EntityType}/{f.EntityId}" }),
            completeness = new
            {
                mode = request.Intent is "current" or "nextLesson" ? "owner" : "observedCurrentVersions",
                historyComplete = false,
                hasVersionGaps = hasGaps,
                observedFrom = facts.Select(x => x.OccurredAt).Min()
            }
        };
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
