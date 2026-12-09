using Microsoft.EntityFrameworkCore;

namespace LiveLectures;

public sealed class RoomAccessReader(IDbContextFactory<LectureDb> factory, TimeProvider clock, RoomTokens tokens) : IRoomAccess
{
    internal static LiveException Hidden() => new(404, "not_found");
    internal static void Live(LiveRoom room, DateTimeOffset now)
    {
        if (room.State == "prepared") throw new LiveException(409, "room_not_started");
        if (room.State != "live" || room.HostDeadlineAt <= now) throw new LiveException(409, "room_closed");
    }

    internal static void Verify(HttpContext context, LiveProfile user, LiveRoom room, RoomMember? member, RoomTokens tokens)
    {
        if (member == null) throw Hidden();
        if (user.Role == "teacher" && room.HostUserId == user.Id && member.Role == "host") return;
        if (user.Role != "student" || member.Role != "listener" ||
            !RoomTokens.Matches(context.Request.Headers["X-Live-Admission"].ToString(), tokens.Admission(room.Id, user.Id, member.AdmissionId)))
            throw Hidden();
    }

    public async Task<RoomAccess> RequireAsync(HttpContext context, Guid roomId, CancellationToken cancellationToken)
    {
        var user = LiveProfile.Of(context);
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        var row = await (from r in db.LiveRooms.AsNoTracking()
                         join m in db.RoomMembers.AsNoTracking() on r.Id equals m.RoomId
                         where r.Id == roomId && m.UserId == user.Id
                         select new { Room = r, Member = m }).SingleOrDefaultAsync(cancellationToken)
                         ?? throw Hidden();
        Verify(context, user, row.Room, row.Member, tokens);
        var now = clock.GetUtcNow();
        Live(row.Room, now);
        if (row.Member.State is "removing" or "removed") throw new LiveException(403, "participant_removed");
        if (row.Member.State != "present" || row.Member.ExpiresAt <= now) throw new LiveException(410, "admission_expired");
        return new(roomId, user.Id, row.Member.DisplayName, row.Member.AdmissionId, row.Member.Role == "host", row.Room.AccessRevision, row.Member.ExpiresAt);
    }
}
