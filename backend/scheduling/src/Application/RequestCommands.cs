using Scheduling.Domain;
using Scheduling.Http;
using Scheduling.Infrastructure;

namespace Scheduling.Application;

public sealed class RequestCommands(SchedulingDb db, Placements placements, EventWriter events, TimeProvider clock)
{
    public async Task<CommandResult> CreateAsync(Actor actor, CreateRequest input, CancellationToken ct)
    {
        if (input.Kind is not ("booking" or "transfer") || (input.Kind == "transfer") != (input.LessonId != null)) throw Fault.Invalid();
        var time = Interval.Create(Interval.Parse(input.StartsAt), Interval.Parse(input.EndsAt));
        long? lessonRevision = null;
        if (input.LessonId != null)
        {
            var lesson = await db.Lessons.FindAsync([Ids.Check(input.LessonId)], ct);
            if (lesson == null || lesson.Status != "scheduled" || lesson.TeacherAccountId != actor.Id ||
                !await placements.VisibleAsync(lesson, actor, ct)) throw Fault.Hidden();
            lessonRevision = lesson.Revision;
        }
        var room = await placements.RefreshRoomAsync(Ids.Check(input.RoomId), ct);
        if (await placements.IsOccupiedAsync(room.Id, time, input.LessonId, ct)) throw Fault.Busy();
        var request = new RoomRequest
        {
            Id = Guid.NewGuid(),
            AuthorId = actor.Id,
            Kind = input.Kind,
            RoomId = room.Id,
            LessonId = input.LessonId,
            LessonRevision = lessonRevision,
            CreatedAt = clock.GetUtcNow(),
            StartsAt = time.Start,
            EndsAt = time.End
        };
        db.Requests.Add(request);
        events.RequestChanged("BookingRequested", request);
        return CommandResult.Ok(RequestView.From(request), 201);
    }

    public async Task<CommandResult> ReserveAsync(Actor actor, ReservationInput input, CancellationToken ct)
    {
        var time = Interval.Create(Interval.Parse(input.StartsAt), Interval.Parse(input.EndsAt));
        var room = await placements.RefreshRoomAsync(Ids.Check(input.RoomId), ct);
        var now = clock.GetUtcNow();
        if (time.Start <= now) throw Fault.Invalid();
        if (await placements.IsOccupiedAsync(room.Id, time, null, ct)) throw Fault.Busy();

        var reservation = new RoomRequest
        {
            Id = Guid.NewGuid(),
            AuthorId = actor.Id,
            Kind = "booking",
            CreatedAt = now,
            RoomId = room.Id,
            StartsAt = time.Start,
            EndsAt = time.End,
            Status = "approved",
            DecidedBy = actor.Id,
            DecidedAt = now
        };
        db.Requests.Add(reservation);
        events.RequestChanged("BookingApproved", reservation);
        return CommandResult.Ok(RequestView.From(reservation), 201);
    }

    public async Task<CommandResult> DecideAsync(Actor actor, Guid id, DecisionInput input, CancellationToken ct)
    {
        if (input.Decision is not ("approve" or "reject") || input.Reason?.Length > 500) throw Fault.Invalid();
        var request = await PendingAsync(id, input.Revision, null, ct);
        Fault? conflict = null;
        if (input.Decision == "approve") conflict = await ApproveAsync(request, ct);
        request.Status = conflict != null ? "conflict" : input.Decision == "approve" ? "approved" : "rejected";
        request.Reason = conflict?.Code ?? input.Reason?.Trim();
        request.DecidedBy = actor.Id;
        request.DecidedAt = clock.GetUtcNow();
        request.Revision++;
        var type = request.Status switch { "approved" => "BookingApproved", "conflict" => "BookingConflict", _ => "BookingRejected" };
        events.RequestChanged(type, request);
        return conflict == null ? CommandResult.Ok(RequestView.From(request)) : new(409, conflict.Code, true);
    }

    private async Task<Fault?> ApproveAsync(RoomRequest request, CancellationToken ct)
    {
        Lesson? lesson = null;
        if (request.LessonId != null)
        {
            lesson = await db.Lessons.FindAsync([request.LessonId], ct);
            if (lesson?.Status != "scheduled" || lesson.Revision != request.LessonRevision || lesson.TeacherAccountId != request.AuthorId) return Fault.Stale();
        }
        var room = await placements.RefreshRoomAsync(request.RoomId, ct);
        if (await placements.IsOccupiedAsync(room.Id, new(request.StartsAt, request.EndsAt), lesson?.Id, ct)) return Fault.Busy();
        if (lesson != null)
        {
            var previous = (Lesson)db.Entry(lesson).CurrentValues.ToObject();
            lesson.StartsAt = request.StartsAt;
            lesson.EndsAt = request.EndsAt;
            lesson.RoomId = room.Id;
            lesson.Room = room.Label;
            lesson.Revision++;
            events.LessonChanged("LessonRescheduled", lesson, previous);
        }
        return null;
    }

    public async Task<CommandResult> CancelAsync(Actor actor, Guid id, long revision, CancellationToken ct)
    {
        var request = await PendingAsync(id, revision, actor.Id, ct);
        request.Status = "cancelled";
        request.Revision++;
        events.RequestChanged("BookingCancelled", request);
        return CommandResult.Ok(RequestView.From(request));
    }

    private async Task<RoomRequest> PendingAsync(Guid id, long revision, Guid? author, CancellationToken ct)
    {
        var request = await db.Requests.FindAsync([id], ct);
        if (request == null || author.HasValue && request.AuthorId != author) throw Fault.Hidden();
        if (request.Status != "pending" || request.Revision != revision) throw Fault.Stale();
        return request;
    }
}
