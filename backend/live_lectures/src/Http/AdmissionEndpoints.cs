using Microsoft.EntityFrameworkCore;

namespace LiveLectures;

public static class AdmissionEndpoints
{
    internal static Task<IResult> AdmitAsync(Guid roomId, Guid admissionId, InvitationInput body, HttpContext ctx,
        RoomStore store, RoomTokens tokens, CancellationToken ct) => store.WriteAsync(async (db, now, cancellation) =>
    {
        var user = LiveProfile.Of(ctx);
        if (user.Role != "student") throw new LiveException(403, "forbidden");
        if (admissionId == Guid.Empty || body.Token is not { Length: > 0 and <= 256 } secret) throw new LiveException(400, "invalid_input");
        var room = await db.LiveRooms.FindAsync([roomId], cancellation) ?? throw new LiveException(404, "invalid_invitation");
        var member = await db.RoomMembers.FindAsync([roomId, user.Id], cancellation);
        var digest = RoomTokens.Digest(secret);
        bool duplicate = member?.AdmissionId == admissionId && RoomTokens.Matches(member.AcceptedInviteHash, digest);
        bool general = RoomTokens.Matches(secret, tokens.Invite(roomId, null, room.InviteVersion, room.InviteUntil)) && now < room.InviteUntil;
        bool personal = member?.PersonalInviteUntil is { } until && now < until &&
            RoomTokens.Matches(secret, tokens.Invite(roomId, user.Id, member.PersonalInviteVersion, until));
        if (!duplicate && !general && !personal) throw new LiveException(404, "invalid_invitation");
        RoomAccessReader.Live(room, now);
        if (member?.State is "removed" or "removing" && !personal) throw new LiveException(403, "participant_removed");
        if (duplicate)
        {
            if (member!.State != "present" || member.ExpiresAt <= now) throw new LiveException(410, "admission_expired");
            return Results.Ok(Admission(room, member, tokens));
        }
        if (member?.AdmissionId == admissionId || await db.RoomMembers.AnyAsync(m => m.RoomId == roomId && m.AdmissionId == admissionId, cancellation) ||
            await db.AccessChanges.AnyAsync(c => c.RoomId == roomId && c.TargetAdmissionId == admissionId, cancellation))
            throw new LiveException(409, "id_conflict");
        if (member?.State == "present" && member.ExpiresAt > now) throw new LiveException(409, "admission_exists");
        if (await db.RoomMembers.CountAsync(m => m.RoomId == roomId && m.Role == "listener" && m.State == "present" && m.ExpiresAt > now, cancellation) >= 100)
            throw new LiveException(409, "room_full");
        if (member == null)
        {
            member = new RoomMember { RoomId = roomId, UserId = user.Id, DisplayName = user.DisplayName, Role = "listener" };
            db.RoomMembers.Add(member);
        }
        else if (member.State == "present") RoomStore.Revoke(db, room, member, "expire", now);
        member.AdmissionId = admissionId;
        member.AcceptedInviteHash = digest;
        member.JoinedAt = now;
        member.LastSeenAt = now;
        member.ExpiresAt = now.AddSeconds(45);
        member.State = "present";
        member.DisplayName = user.DisplayName;
        member.PersonalInviteUntil = null;
        member.RemovedAt = null;
        return Results.Created($"{RoomEndpoints.Prefix}/{roomId}/admissions/{admissionId}", Admission(room, member, tokens));
    }, ct);

    private static object Admission(LiveRoom room, RoomMember member, RoomTokens tokens) => new
    {
        room = RoomEndpoints.Dto(room),
        member.AdmissionId,
        admissionToken = tokens.Admission(room.Id, member.UserId, member.AdmissionId),
        member.ExpiresAt
    };

    internal static Task<IResult> HeartbeatAsync(Guid roomId, HttpContext ctx, RoomStore store, RoomTokens tokens, CancellationToken ct) =>
        store.WriteAsync(async (db, now, cancellation) =>
        {
            var room = await RoomEndpoints.FindAsync(db, roomId, cancellation);
            var user = LiveProfile.Of(ctx);
            var member = await db.RoomMembers.FindAsync([roomId, user.Id], cancellation) ?? throw RoomAccessReader.Hidden();
            RoomAccessReader.Verify(ctx, user, room, member, tokens);
            RoomAccessReader.Live(room, now);
            if (member.State is "removed" or "removing") throw new LiveException(403, "participant_removed");
            if (member.State != "present" || member.ExpiresAt <= now)
            {
                if (member.Role != "host") throw new LiveException(410, "admission_expired");
                if (member.State == "present") RoomStore.Revoke(db, room, member, "expire", now);
                member.AdmissionId = Guid.NewGuid();
                member.State = "present";
                member.JoinedAt = now;
            }
            if (member.Role == "host") room.HostDeadlineAt = now.AddMinutes(2);
            member.ExpiresAt = now.AddSeconds(45);
            member.LastSeenAt = now;
            return Results.Ok(new { member.ExpiresAt });
        }, ct);

    internal static Task<IResult> LeaveAsync(Guid roomId, HttpContext ctx, RoomStore store, RoomTokens tokens, CancellationToken ct) =>
        store.WriteAsync(async (db, now, cancellation) =>
        {
            var room = await RoomEndpoints.FindAsync(db, roomId, cancellation);
            var user = LiveProfile.Of(ctx);
            var member = await db.RoomMembers.FindAsync([roomId, user.Id], cancellation) ?? throw RoomAccessReader.Hidden();
            RoomAccessReader.Verify(ctx, user, room, member, tokens);
            if (room.State == "ending") return RoomEndpoints.Pending(ctx);
            if (room.State == "ended") return Results.NoContent();
            if (member.State == "present")
            {
                RoomStore.Revoke(db, room, member, "leave", now);
                return RoomEndpoints.Pending(ctx);
            }
            var pending = await db.AccessChanges.AnyAsync(c => c.RoomId == roomId && c.TargetAdmissionId == member.AdmissionId &&
                (!c.ChatApplied || !c.MediaApplied), cancellation);
            return pending ? RoomEndpoints.Pending(ctx) : Results.NoContent();
        }, ct);

    internal static async Task<IResult> RosterAsync(Guid roomId, HttpContext ctx, IRoomAccess access, IDbContextFactory<LectureDb> factory,
        IMediaControl media, TimeProvider clock, CancellationToken ct)
    {
        await access.RequireAsync(ctx, roomId, ct);
        await using var db = await factory.CreateDbContextAsync(ct);
        var asOf = clock.GetUtcNow();
        var rows = await db.RoomMembers.AsNoTracking().Where(m => m.RoomId == roomId && m.State == "present" && m.ExpiresAt > asOf)
            .OrderBy(m => m.Role != "host").ThenBy(m => m.JoinedAt).ThenBy(m => m.UserId).ToListAsync(ct);
        var connected = await media.ConnectedAdmissionsAsync(roomId, ct);
        var items = rows.Select(m => new
        {
            m.UserId,
            m.DisplayName,
            m.Role,
            m.JoinedAt,
            presence = m.LastSeenAt.AddSeconds(20) >= asOf ? "online" : "reconnecting",
            audio = connected.Contains(m.AdmissionId) ? "connected" : "waiting"
        });
        await access.RequireAsync(ctx, roomId, ct);
        return Results.Ok(new { asOf, count = rows.Count, items });
    }

    internal static Task<IResult> RemoveAsync(Guid roomId, Guid userId, HttpContext ctx, RoomStore store, CancellationToken ct) =>
        store.WriteAsync(async (db, now, cancellation) =>
        {
            var room = await RoomEndpoints.OwnerAsync(db, roomId, ctx, cancellation);
            RoomAccessReader.Live(room, now);
            if (room.HostUserId == userId) throw new LiveException(403, "forbidden");
            var member = await db.RoomMembers.FindAsync([roomId, userId], cancellation) ?? throw RoomAccessReader.Hidden();
            if (member.State == "removed") return Results.NoContent();
            if (member.State != "removing") RoomStore.Revoke(db, room, member, "remove", now);
            return RoomEndpoints.Pending(ctx);
        }, ct);

    internal static async Task<IResult> RemovalsAsync(Guid roomId, HttpContext ctx, IDbContextFactory<LectureDb> factory, TimeProvider clock, CancellationToken ct)
    {
        await using var db = await factory.CreateDbContextAsync(ct);
        var room = await RoomEndpoints.OwnerAsync(db, roomId, ctx, ct);
        RoomAccessReader.Live(room, clock.GetUtcNow());
        var items = await db.RoomMembers.AsNoTracking().Where(m => m.RoomId == roomId && (m.State == "removing" || m.State == "removed"))
            .OrderByDescending(m => m.RemovedAt).ThenBy(m => m.UserId).Select(m => new { m.UserId, m.DisplayName, m.RemovedAt }).ToListAsync(ct);
        return Results.Ok(new { items });
    }

    internal static Task<IResult> PersonalAsync(Guid roomId, Guid userId, HttpContext ctx, RoomStore store, RoomTokens tokens, LiveSettings settings, CancellationToken ct) =>
        store.WriteAsync(async (db, now, cancellation) =>
        {
            var room = await RoomEndpoints.OwnerAsync(db, roomId, ctx, cancellation);
            RoomAccessReader.Live(room, now);
            var member = await db.RoomMembers.FindAsync([roomId, userId], cancellation) ?? throw RoomAccessReader.Hidden();
            if (member.State == "removing") return RoomEndpoints.Pending(ctx);
            if (member.State != "removed") throw RoomAccessReader.Hidden();
            if (member.PersonalInviteUntil is null || member.PersonalInviteUntil <= now)
            {
                member.PersonalInviteVersion++;
                member.PersonalInviteUntil = now.AddMinutes(15);
            }
            return RoomEndpoints.Invite(room, member, tokens, settings);
        }, ct);
}
