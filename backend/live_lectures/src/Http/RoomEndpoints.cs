using Microsoft.AspNetCore.WebUtilities;
using Microsoft.EntityFrameworkCore;
using System.Text;
using System.Globalization;

namespace LiveLectures;

public static class RoomEndpoints
{
    internal const string Prefix = "/api/v1/live-rooms";
    public static void MapRooms(this WebApplication app)
    {
        app.MapGet(Prefix, ListAsync);
        var room = app.MapGroup(Prefix + "/{roomId:guid}");
        room.MapPut("", CreateAsync);
        room.MapGet("", GetAsync);
        room.MapPut("/end", EndAsync);
        room.MapGet("/invitation", InvitationAsync);
        room.MapPost("/invitation/rotate", RotateAsync);
        room.MapPut("/admissions/{admissionId:guid}", AdmissionEndpoints.AdmitAsync);
        room.MapPut("/presence", AdmissionEndpoints.HeartbeatAsync);
        room.MapDelete("/presence", AdmissionEndpoints.LeaveAsync);
        room.MapGet("/participants", AdmissionEndpoints.RosterAsync);
        room.MapDelete("/participants/{userId:guid}", AdmissionEndpoints.RemoveAsync);
        room.MapGet("/removals", AdmissionEndpoints.RemovalsAsync);
        room.MapPut("/removals/{userId:guid}/invitation", AdmissionEndpoints.PersonalAsync);
    }

    internal static object Dto(LiveRoom r) => new { r.Id, r.Title, host = new { id = r.HostUserId, displayName = r.HostDisplayName }, r.State, r.StartedAt, r.EndedAt };
    internal static async Task<LiveRoom> FindAsync(LectureDb db, Guid id, CancellationToken ct) =>
        await db.LiveRooms.FindAsync([id], ct) ?? throw RoomAccessReader.Hidden();
    internal static LiveProfile Teacher(HttpContext ctx)
    {
        var p = LiveProfile.Of(ctx);
        return p.Role == "teacher" ? p : throw new LiveException(403, "forbidden");
    }
    internal static async Task<LiveRoom> OwnerAsync(LectureDb db, Guid id, HttpContext ctx, CancellationToken ct)
    {
        var p = Teacher(ctx);
        var room = await FindAsync(db, id, ct);
        return p.Id == room.HostUserId ? room : throw RoomAccessReader.Hidden();
    }

    private static async Task<IResult> ListAsync(HttpContext ctx, IDbContextFactory<LectureDb> factory, int? limit, string? cursor, CancellationToken ct)
    {
        var host = Teacher(ctx);
        var size = limit ?? 50;
        if (size is < 1 or > 100) throw new LiveException(400, "invalid_input");
        await using var db = await factory.CreateDbContextAsync(ct);
        var query = db.LiveRooms.AsNoTracking().Where(r => r.HostUserId == host.Id && r.State != "ended");
        if (cursor != null)
        {
            try
            {
                var parts = Encoding.UTF8.GetString(WebEncoders.Base64UrlDecode(cursor)).Split('/');
                if (parts.Length != 2 || !long.TryParse(parts[0], CultureInfo.InvariantCulture, out var ticks) || !Guid.TryParseExact(parts[1], "D", out var id))
                    throw new FormatException();
                var time = new DateTimeOffset(ticks, TimeSpan.Zero);
                query = query.Where(r => r.StartedAt < time || r.StartedAt == time && r.Id.CompareTo(id) < 0);
            }
            catch (Exception ex) when (ex is FormatException or ArgumentException) { throw new LiveException(400, "invalid_input"); }
        }
        var rows = await query.OrderByDescending(r => r.StartedAt).ThenByDescending(r => r.Id).Take(size + 1).ToListAsync(ct);
        var key = rows.Count > size ? WebEncoders.Base64UrlEncode(Encoding.UTF8.GetBytes(FormattableString.Invariant($"{rows[size - 1].StartedAt.UtcTicks}/{rows[size - 1].Id:D}"))) : null;
        return Results.Ok(new { items = rows.Take(size).Select(Dto), nextCursor = key });
    }

    private static Task<IResult> CreateAsync(Guid roomId, RoomTitle body, HttpContext ctx, RoomStore store, CancellationToken ct) =>
        store.WriteAsync(async (db, now, token) =>
        {
            var host = Teacher(ctx);
            var title = body.Title?.Trim();
            if (roomId == Guid.Empty || string.IsNullOrEmpty(title) || title.EnumerateRunes().Count() > 160) throw new LiveException(400, "invalid_input");
            var room = await db.LiveRooms.FindAsync([roomId], token);
            if (room != null)
            {
                if (room.HostUserId != host.Id) throw RoomAccessReader.Hidden();
                if (room.Title != title) throw new LiveException(409, "id_conflict");
                return Results.Ok(Dto(room));
            }
            if (await db.LiveRooms.AnyAsync(r => r.HostUserId == host.Id && r.State != "ended", token)) throw new LiveException(409, "active_room_exists");
            room = new LiveRoom
            {
                Id = roomId,
                HostUserId = host.Id,
                HostDisplayName = host.DisplayName,
                Title = title,
                StartedAt = now,
                HostDeadlineAt = now.AddMinutes(2),
                InviteUntil = now.AddHours(24)
            };
            db.LiveRooms.Add(room);
            db.RoomMembers.Add(new RoomMember
            {
                RoomId = roomId,
                UserId = host.Id,
                DisplayName = host.DisplayName,
                Role = "host",
                AdmissionId = Guid.NewGuid(),
                JoinedAt = now,
                LastSeenAt = now,
                ExpiresAt = now.AddSeconds(45)
            });
            return Results.Created($"{Prefix}/{roomId}", Dto(room));
        }, ct);

    private static async Task<IResult> GetAsync(Guid roomId, HttpContext ctx, IDbContextFactory<LectureDb> factory, IRoomAccess access, CancellationToken ct)
    {
        await using var db = await factory.CreateDbContextAsync(ct);
        var room = await FindAsync(db, roomId, ct);
        var user = LiveProfile.Of(ctx);
        if (user.Id != room.HostUserId || user.Role != "teacher") await access.RequireAsync(ctx, roomId, ct);
        return Results.Ok(Dto(room));
    }

    private static Task<IResult> EndAsync(Guid roomId, HttpContext ctx, RoomStore store, CancellationToken ct) =>
        store.WriteAsync(async (db, now, token) =>
        {
            var room = await OwnerAsync(db, roomId, ctx, token);
            if (room.State == "ended") return Results.Ok(Dto(room));
            if (room.State == "live") RoomStore.Revoke(db, room, null, "end", now);
            return Pending(ctx, Dto(room));
        }, ct);

    internal static IResult Pending(HttpContext ctx, object? body = null)
    {
        ctx.Response.Headers.RetryAfter = "2";
        return Results.Json(body, statusCode: 202);
    }

    internal static IResult Invite(LiveRoom room, RoomMember? member, RoomTokens tokens, LiveSettings settings)
    {
        long version = member?.PersonalInviteVersion ?? room.InviteVersion;
        var expiresAt = member?.PersonalInviteUntil ?? room.InviteUntil;
        var secret = tokens.Invite(room.Id, member?.UserId, version, expiresAt);
        var url = new Uri(settings.Portal, $"/live/join/{room.Id}#invite={secret}").AbsoluteUri;
        return Results.Ok(new { url, version, expiresAt });
    }

    private static async Task<IResult> InvitationAsync(Guid roomId, HttpContext ctx, IDbContextFactory<LectureDb> factory,
        RoomTokens tokens, LiveSettings settings, TimeProvider clock, CancellationToken ct)
    {
        await using var db = await factory.CreateDbContextAsync(ct);
        var room = await OwnerAsync(db, roomId, ctx, ct);
        RoomAccessReader.Live(room, clock.GetUtcNow());
        return Invite(room, null, tokens, settings);
    }

    private static Task<IResult> RotateAsync(Guid roomId, InviteRotation body, HttpContext ctx, RoomStore store, RoomTokens tokens, LiveSettings settings, CancellationToken ct) =>
        store.WriteAsync(async (db, now, token) =>
        {
            var room = await OwnerAsync(db, roomId, ctx, token);
            RoomAccessReader.Live(room, now);
            if (room.InviteVersion != body.ExpectedVersion) throw new LiveException(409, "invite_changed");
            room.InviteVersion++;
            room.InviteUntil = now.AddHours(24);
            return Invite(room, null, tokens, settings);
        }, ct);
}
