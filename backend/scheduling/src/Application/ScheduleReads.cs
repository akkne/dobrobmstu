using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Scheduling.Domain;
using Scheduling.Infrastructure;

namespace Scheduling.Application;

public sealed class ScheduleReads(SchedulingDb db, IOwners owners, Placements placements, ScheduleCache cache, CatalogScheduleReads catalog)
{
    public async Task<object> TeachingAsync(Actor actor, Interval time, int skip, int limit, CancellationToken ct)
    {
        var rows = await Teaching(actor).Where(x => x.StartsAt < time.End && time.Start < x.EndsAt)
            .OrderBy(x => x.StartsAt).ThenBy(x => x.Id).Skip(skip).Take(limit + 1).ToListAsync(ct);
        return new { items = rows.Take(limit).Select(TeachingLesson.From), nextCursor = rows.Count > limit ? (skip + limit).ToString() : null };
    }

    public async Task<TeachingLesson> TeachingLessonAsync(Actor actor, string id, CancellationToken ct) =>
        TeachingLesson.From(await Teaching(actor).SingleOrDefaultAsync(x => x.Id == id, ct) ?? throw Fault.Hidden());

    public async Task<object> ConferenceLessonAsync(Actor actor, string id, CancellationToken ct)
    {
        if (actor.Role != "student") throw Fault.Forbidden();
        var candidates = id.Contains(':')
            ? await catalog.ConferenceCandidatesAsync(id, ct)
            : await db.Lessons.AsNoTracking().Where(x => x.Id == id && x.Status == "scheduled").ToArrayAsync(ct);
        Lesson? selected = null;
        foreach (var lesson in candidates)
        {
            if (!await placements.VisibleAsync(lesson, actor, ct)) continue;
            if (selected is not null) throw Fault.Hidden();
            selected = lesson;
        }
        if (selected?.TeacherAccountId is not Guid teacher) throw Fault.Hidden();
        return new { selected.Id, teacherAccountId = teacher };
    }

    public async Task<object> GradebookScheduleAsync(Actor actor, Interval time, int skip, int limit, CancellationToken ct)
    {
        actor.RequireAdmin();
        var rows = await db.Lessons.AsNoTracking().Where(x => x.Status == "scheduled" &&
            x.StartsAt >= time.Start && x.StartsAt < time.End)
            .OrderBy(x => x.StartsAt).ThenBy(x => x.Id).Skip(skip).Take(limit + 1).ToListAsync(ct);
        return new
        {
            items = rows.Take(limit).Select(GradebookLesson.From),
            nextCursor = rows.Count > limit ? (skip + limit).ToString() : null
        };
    }

    public async Task<GradebookLesson> GradebookLessonAsync(Actor actor, string id, CancellationToken ct)
    {
        var lessons = actor.IsAdmin ? db.Lessons.AsNoTracking().Where(x => x.Status == "scheduled") : Teaching(actor);
        return GradebookLesson.From(await lessons.SingleOrDefaultAsync(x => x.Id == id, ct) ?? throw Fault.Hidden());
    }

    private IQueryable<Lesson> Teaching(Actor actor)
    {
        actor.RequireTeacher();
        return db.Lessons.AsNoTracking().Where(x => x.Status == "scheduled" && x.TeacherAccountId == actor.Id);
    }

    public async Task<SchedulePage> GroupAsync(Actor actor, string group, Interval time, int skip, int limit, CancellationToken ct, bool includeCatalog = false)
    {
        var access = await owners.AccessAsync(group, ct);
        if (!access.CanRead) throw Fault.Hidden();
        if (includeCatalog && await db.CatalogScheduleEntries.AnyAsync(ct) &&
            !await db.Lessons.AnyAsync(lesson => lesson.GroupIds.Contains(group), ct))
        {
            var name = await owners.GroupNameAsync(group, ct);
            return await catalog.PlannerScheduleAsync(group, name, time, skip, limit, ct);
        }
        var version = await db.Gates.Where(x => x.Id == "commands").Select(x => x.Version).SingleAsync(ct);
        var identity = JsonSerializer.Serialize(new { group, access.SubgroupIds, actor.IsAdmin, time, skip, limit, version });
        return await cache.ReadAsync(identity, async () =>
        {
            var query = db.Lessons.AsNoTracking().Where(x => x.Status == "scheduled" && x.GroupIds.Contains(group) &&
                x.StartsAt < time.End && time.Start < x.EndsAt);
            if (!actor.IsAdmin)
                query = query.Where(x => x.SubgroupIds.Length == 0 || x.SubgroupIds.Intersect(access.SubgroupIds).Any());
            var rows = await query.OrderBy(x => x.StartsAt).ThenBy(x => x.Id).Skip(skip).Take(limit + 1).ToListAsync(ct);
            return new(rows.Take(limit).Select(LessonView.From).ToArray(), rows.Count > limit ? (skip + limit).ToString() : null);
        });
    }

    public async Task<bool> IsVisibleChangeAsync(Actor actor, string id, long revision, CancellationToken ct)
    {
        var lesson = await db.Lessons.AsNoTracking().SingleOrDefaultAsync(x => x.Id == id && x.Revision == revision, ct);
        return lesson is not null && await placements.VisibleAsync(lesson, actor, ct);
    }

    public async Task<object> WholeGroupScheduleAsync(string group, Interval time, CancellationToken ct)
    {
        if (group.Length > 128) throw Fault.Invalid();
        var items = await db.Lessons.AsNoTracking().Where(x => x.Status == "scheduled" &&
                x.GroupIds.Contains(group) && x.SubgroupIds.Length == 0 &&
                x.StartsAt < time.End && time.Start < x.EndsAt)
            .OrderBy(x => x.StartsAt).ThenBy(x => x.Id)
            .Select(x => new { x.Id, x.Title, x.StartsAt, x.EndsAt, x.Room }).ToArrayAsync(ct);
        return new { items };
    }

    public async Task<object> RoomsAsync(Interval time, int capacity, string[] equipment, int skip, int limit, CancellationToken ct)
    {
        if (capacity < 0 || equipment.Length > 20 || equipment.Any(x => x.Length > 100)) throw Fault.Invalid();
        var query = db.Rooms.AsNoTracking().Where(room => room.Capacity >= capacity &&
            !db.Lessons.Any(x => x.Status == "scheduled" && x.RoomId == room.Id && x.StartsAt < time.End && time.Start < x.EndsAt) &&
            !db.Requests.Any(x => x.Kind == "booking" && x.Status == "approved" && x.RoomId == room.Id && x.StartsAt < time.End && time.Start < x.EndsAt));
        foreach (var item in equipment) query = query.Where(room => room.Equipment.Contains(item));
        var rows = await query.OrderBy(x => x.Id).Skip(skip).Take(limit + 1).ToListAsync(ct);
        return new { items = rows.Take(limit), nextCursor = rows.Count > limit ? (skip + limit).ToString() : null };
    }

    public async Task<object> RoomScheduleAsync(string roomId, Interval time, int skip, int limit, CancellationToken ct)
    {
        if (!await db.Rooms.AnyAsync(x => x.Id == roomId, ct)) throw Fault.Hidden();
        var lessons = db.Lessons.AsNoTracking().Where(x => x.Status == "scheduled" &&
            x.RoomId == roomId && x.StartsAt < time.End && time.Start < x.EndsAt)
            .Select(x => new { Kind = "lesson", x.StartsAt, x.EndsAt });
        var reservations = db.Requests.AsNoTracking().Where(x => x.Kind == "booking" && x.Status == "approved" &&
            x.RoomId == roomId && x.StartsAt < time.End && time.Start < x.EndsAt)
            .Select(x => new { Kind = "reservation", x.StartsAt, x.EndsAt });
        var rows = await lessons.Concat(reservations).OrderBy(x => x.StartsAt).ThenBy(x => x.EndsAt)
            .ThenBy(x => x.Kind).Skip(skip).Take(limit + 1).ToListAsync(ct);
        return new
        {
            items = rows.Take(limit).Select(x => new RoomOccupancy(x.Kind, x.StartsAt, x.EndsAt)),
            nextCursor = rows.Count > limit ? (skip + limit).ToString() : null
        };
    }

    public async Task<object> OwnRequestsAsync(Actor actor, int skip, int limit, CancellationToken ct)
    {
        var rows = await db.Requests.AsNoTracking().Where(x => x.AuthorId == actor.Id)
            .OrderByDescending(x => x.CreatedAt.HasValue).ThenByDescending(x => x.CreatedAt).ThenBy(x => x.Id)
            .Skip(skip).Take(limit + 1).ToListAsync(ct);
        return new { items = rows.Take(limit).Select(RequestView.From), nextCursor = rows.Count > limit ? (skip + limit).ToString() : null };
    }

    public async Task<RequestView> RequestAsync(Actor actor, Guid id, CancellationToken ct)
    {
        var row = await db.Requests.AsNoTracking().SingleOrDefaultAsync(x => x.Id == id && (x.AuthorId == actor.Id || actor.IsAdmin), ct);
        return row == null ? throw Fault.Hidden() : RequestView.From(row);
    }

    public async Task<object> ContextAsync(Actor actor, string entityType, string entityId, CancellationToken ct)
    {
        if (entityType == "request" && Guid.TryParse(entityId, out var id))
        {
            var r = await RequestAsync(actor, id, ct);
            return new { entityType, entityId, entityVersion = r.Revision, data = new { r.Kind, r.Status, r.RoomId, r.StartsAt, r.EndsAt } };
        }
        if (entityType != "lesson") throw Fault.Hidden();
        var lesson = await db.Lessons.AsNoTracking().SingleOrDefaultAsync(x => x.Id == entityId && x.Status == "scheduled", ct);
        if (lesson == null || !await placements.VisibleAsync(lesson, actor, ct)) throw Fault.Hidden();
        if (!await db.Lessons.AnyAsync(x => x.Id == entityId && x.Revision == lesson.Revision, ct)) throw Fault.Down();
        return new
        {
            entityType,
            entityId,
            entityVersion = lesson.Revision,
            data = new
            {
                lesson.Id,
                lesson.Title,
                lesson.StartsAt,
                lesson.EndsAt,
                lesson.Room,
                lesson.RoomId,
                lesson.Status,
                lesson.Revision,
                lesson.TeacherAccountId
            }
        };
    }
}
