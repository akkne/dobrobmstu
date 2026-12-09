using System.Collections.Concurrent;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json.Nodes;
using Microsoft.Extensions.Options;

namespace LiveLectures.Media;

internal sealed class MediaRooms(
    IOptions<MediaOptions> options,
    IHttpClientFactory clients,
    TimeProvider clock,
    ILogger<MediaRooms> logger) : BackgroundService, IMediaControl
{
    private readonly ConcurrentDictionary<Guid, MediaRoom> _rooms = new();

    private DateTimeOffset Deadline(RoomAccess owner)
    {
        var deadline = clock.GetUtcNow().AddSeconds(45);
        return deadline < owner.ExpiresAt ? deadline : owner.ExpiresAt;
    }

    private JanusSession NewSession() => new(clients.CreateClient("janus"), options.Value.Janus.TrimEnd('/'));
    private static long Number(JsonObject result, string field) =>
        result["plugindata"]?["data"]?[field] is JsonValue value && value.TryGetValue<long>(out var number)
            ? number : throw new HttpRequestException("Missing Janus resource identifier");
    private static AudioDescription Description(JsonNode? jsep, string expectedType)
    {
        if (jsep?["type"] is not JsonValue kind || !kind.TryGetValue<string>(out var type) || type != expectedType ||
            jsep["sdp"] is not JsonValue value || !value.TryGetValue<string>(out var sdp) || string.IsNullOrWhiteSpace(sdp))
            throw new HttpRequestException("Janus returned an invalid session description");
        return new AudioDescription(type, sdp);
    }

    private object Reservation(Guid id, MediaConnection connection, object? remote)
    {
        var host = options.Value.TurnHost;
        var secret = options.Value.TurnSecret;
        var turnExpiry = clock.GetUtcNow().AddHours(1);
        var tlsHost = options.Value.TurnTlsHost ?? host;
        var username = $"{turnExpiry.ToUnixTimeSeconds()}:{connection.Owner.UserId:N}";
        var credential = Convert.ToBase64String(HMACSHA1.HashData(Encoding.UTF8.GetBytes(secret), Encoding.UTF8.GetBytes(username)));
        object[] servers = [new { urls = new[] { $"stun:{host}:3478" } }, new { urls = new[] { $"turn:{host}:3478?transport=udp", $"turn:{host}:3478?transport=tcp", $"turns:{tlsHost}:5349?transport=tcp" }, username, credential }];
        return new { id, roomId = connection.Owner.RoomId, mode = connection.Owner.IsHost ? "publish" : "listen", expiresAt = connection.Expires, turnExpiresAt = turnExpiry, iceServers = servers, remoteDescription = remote };
    }

    public async Task<IResult> RunAsync(string operation, Guid id, RoomAccess owner, AudioDescription? input, Func<Task<RoomAccess>> recheck, CancellationToken ct)
    {
        MediaRoom room;
        while (true)
        {
            room = _rooms.GetOrAdd(owner.RoomId, _ => new MediaRoom());
            await room.Gate.WaitAsync(ct);
            if (!room.Retired) break;
            room.Gate.Release();
        }
        try
        {
            await SweepAsync(room, ct);
            if (room.Connections.TryGetValue(id, out var existing))
            {
                if (existing.Owner.UserId != owner.UserId || existing.Owner.AdmissionId != owner.AdmissionId) throw new LiveException(404, "not_found");
                switch (operation)
                {
                    case "delete": await DropAsync(room, id, ct); return Results.NoContent();
                    case "reserve": return Results.Ok(existing.Reservation);
                    case "lease":
                        existing.Expires = Deadline(owner);
                        return Results.Ok(new { expiresAt = existing.Expires });
                    case "description":
                        return await NegotiateAsync(room, id, owner, existing, input!, recheck, ct);
                }
            }
            if (operation == "delete") return Results.NoContent();
            if (room.Closed.ContainsKey(id)) throw new LiveException(410, "connection_expired");
            if (operation != "reserve") throw new LiveException(404, "not_found");
            return await ReserveAsync(room, id, owner, recheck, ct);
        }
        finally { room.Gate.Release(); }
    }

    private async Task<IResult> NegotiateAsync(MediaRoom room, Guid id, RoomAccess owner, MediaConnection existing,
        AudioDescription input, Func<Task<RoomAccess>> recheck, CancellationToken ct)
    {
        input.Validate(owner.IsHost);
        if (existing.Submitted != null)
        {
            if (existing.Submitted != input) throw new LiveException(409, "negotiation_conflict");
            return Results.Ok(existing.Negotiation);
        }
        try
        {
            var result = owner.IsHost
                ? await existing.Session.MessageAsync(new { request = "publish", audiocodec = "opus", video = false, data = false }, ct, input.ToJanus())
                : await existing.Session.MessageAsync(new { request = "start", room = room.Number }, ct, input.ToJanus());
            await RecheckAsync(owner, recheck);
            existing.Negotiation = new { remoteDescription = owner.IsHost ? Description(result["jsep"], "answer") : null };
            existing.Submitted = input;
            return Results.Ok(existing.Negotiation);
        }
        finally { if (existing.Submitted == null) await DropAsync(room, id, CancellationToken.None); }
    }

    private async Task<IResult> ReserveAsync(MediaRoom room, Guid id, RoomAccess owner,
        Func<Task<RoomAccess>> recheck, CancellationToken ct)
    {
        if (room.Closed.Count >= 2048) throw new LiveException(429, "rate_limited");
        if (room.Connections.Values.Any(c => c.Owner.AdmissionId == owner.AdmissionId)) throw new LiveException(409, "connection_exists");
        if (!owner.IsHost && !room.Connections.Values.Any(c => c.Owner.IsHost && c.Submitted != null && c.Session.Connected))
            throw new LiveException(409, "publisher_unavailable");
        var connection = new MediaConnection(owner, NewSession(), Deadline(owner));
        room.Connections[id] = connection;
        try
        {
            await connection.Session.AttachAsync(ct);
            object? remote = null;
            if (owner.IsHost)
            {
                var created = await connection.Session.MessageAsync(new { request = "create", description = $"lecture-{owner.RoomId:N}", publishers = 1, audiocodec = "opus", is_private = false, permanent = false }, ct);
                room.Number = Number(created, "room");
                var joined = await connection.Session.MessageAsync(new { request = "join", room = room.Number, ptype = "publisher" }, ct);
                room.Feed = Number(joined, "id");
            }
            else
            {
                var joined = await connection.Session.MessageAsync(new { request = "join", room = room.Number, ptype = "subscriber", streams = new[] { new { feed = room.Feed } } }, ct);
                remote = Description(joined["jsep"], "offer");
            }
            await RecheckAsync(owner, recheck);
            connection.Reservation = Reservation(id, connection, remote);
            return Results.Created($"/api/v1/live-rooms/{owner.RoomId}/connections/{id}", connection.Reservation);
        }
        finally { if (connection.Reservation == null) await DropAsync(room, id, CancellationToken.None); }
    }

    private static async Task RecheckAsync(RoomAccess expected, Func<Task<RoomAccess>> recheck)
    {
        var current = await recheck();
        if (current.UserId != expected.UserId || current.AdmissionId != expected.AdmissionId || current.IsHost != expected.IsHost)
            throw new LiveException(403, "forbidden");
    }

    private async Task DropAsync(MediaRoom room, Guid id, CancellationToken ct)
    {
        if (!room.Connections.TryGetValue(id, out var entry)) return;
        using var limit = CancellationTokenSource.CreateLinkedTokenSource(ct);
        limit.CancelAfter(TimeSpan.FromSeconds(10));
        if (entry.Owner.IsHost)
        {
            foreach (var other in room.Connections.Where(x => !x.Value.Owner.IsHost).Select(x => x.Key).ToArray())
                await DropAsync(room, other, limit.Token);
            if (room.Number != 0)
            {
                if (entry.Session.Failed)
                {
                    var control = NewSession();
                    try
                    {
                        await control.AttachAsync(limit.Token);
                        await control.MessageAsync(new { request = "destroy", room = room.Number }, limit.Token, allowedError: 426);
                    }
                    finally { await control.DestroyAsync(limit.Token); }
                }
                else await entry.Session.MessageAsync(new { request = "destroy", room = room.Number }, limit.Token, allowedError: 426);
            }
            room.Number = 0;
        }
        await entry.Session.DestroyAsync(limit.Token);
        room.Closed[id] = clock.GetUtcNow().AddSeconds(45);
        room.Connections.Remove(id);
    }

    private async Task SweepAsync(MediaRoom room, CancellationToken ct)
    {
        var now = clock.GetUtcNow();
        foreach (var item in room.Connections.Where(x => x.Value.Expires <= now || x.Value.Session.Failed).ToArray()) await DropAsync(room, item.Key, ct);
        foreach (var item in room.Closed.Where(x => x.Value <= now).ToArray()) room.Closed.Remove(item.Key);
    }

    public async Task CloseAsync(Guid roomId, Guid? admissionId, CancellationToken ct)
    {
        if (!_rooms.TryGetValue(roomId, out var room)) return;
        await room.Gate.WaitAsync(ct);
        try
        {
            foreach (var pair in room.Connections.Where(x => admissionId == null || x.Value.Owner.AdmissionId == admissionId).ToArray())
                await DropAsync(room, pair.Key, ct);
        }
        finally { room.Gate.Release(); }
    }

    public async Task<IReadOnlySet<Guid>> ConnectedAdmissionsAsync(Guid roomId, CancellationToken ct)
    {
        if (!_rooms.TryGetValue(roomId, out var room)) return new HashSet<Guid>();
        await room.Gate.WaitAsync(ct);
        try { return room.Connections.Values.Where(x => x.Session.Connected && x.Expires > clock.GetUtcNow()).Select(x => x.Owner.AdmissionId).ToHashSet(); }
        finally { room.Gate.Release(); }
    }

    public async Task RecoverAsync(CancellationToken ct)
    {
        var session = NewSession();
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(ct);
        timeout.CancelAfter(TimeSpan.FromSeconds(10));
        try
        {
            // The elected controller exclusively owns this SFU. Close the prior controller's
            // transports before reopening admission, including silent subscriber handles.
            await CloseOrphanSessionsAsync(timeout.Token);
            await session.AttachAsync(timeout.Token);
            var result = await session.MessageAsync(new { request = "list" }, timeout.Token);
            foreach (var item in result["plugindata"]!["data"]!["list"]!.AsArray())
                if (((string?)item?["description"])?.StartsWith("lecture-", StringComparison.Ordinal) == true)
                    await session.MessageAsync(new { request = "destroy", room = (long)item!["room"]! }, timeout.Token);
        }
        finally { await session.DestroyAsync(timeout.Token); }
    }

    private async Task CloseOrphanSessionsAsync(CancellationToken ct)
    {
        var root = options.Value.JanusAdmin.TrimEnd('/');
        var adminKey = Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes("live-janus-admin:" + options.Value.TurnSecret)));
        using var http = clients.CreateClient("janus");
        async Task<JsonObject> SendAsync(string url, string operation)
        {
            using var response = await http.PostAsJsonAsync(url, new { janus = operation, transaction = Guid.NewGuid().ToString("N"), admin_secret = adminKey }, ct);
            response.EnsureSuccessStatusCode();
            var data = await response.Content.ReadFromJsonAsync<JsonObject>(ct);
            if (data == null || ((string?)data["janus"] != "success" && (int?)data["error"]?["code"] != 458))
                throw new HttpRequestException("Janus administration failed");
            return data;
        }
        var result = await SendAsync(root, "list_sessions");
        if (result["sessions"] is not JsonArray sessions) throw new HttpRequestException("Missing Janus session list");
        foreach (var existing in sessions)
            await SendAsync(root + "/" + (long)existing!, "destroy_session");
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var timer = new PeriodicTimer(TimeSpan.FromSeconds(2));
        while (await timer.WaitForNextTickAsync(stoppingToken))
        {
            await Task.WhenAll(_rooms.Select(pair => MaintainAsync(pair, stoppingToken)));
        }
    }

    private async Task MaintainAsync(KeyValuePair<Guid, MediaRoom> pair, CancellationToken stoppingToken)
    {
        var room = pair.Value;
        await room.Gate.WaitAsync(stoppingToken);
        try
        {
            await SweepAsync(room, stoppingToken);
            // Janus ends orphaned sessions within 12 seconds of controller failure.
            // Refresh only live reservations; the browser must renew access separately.
            var now = clock.GetUtcNow();
            var due = room.Connections.Values.Where(c => c.Expires > now && c.LastKeepAlive <= now.AddSeconds(-4)).ToArray();
            using var keepAliveLimit = CancellationTokenSource.CreateLinkedTokenSource(stoppingToken);
            keepAliveLimit.CancelAfter(TimeSpan.FromSeconds(2));
            await Task.WhenAll(due.Select(async c =>
            {
                await c.Session.KeepAliveAsync(keepAliveLimit.Token);
                c.LastKeepAlive = now;
            }));
            if (room.Connections.Count == 0 && room.Closed.Count == 0)
            {
                room.Retired = true;
                _rooms.TryRemove(pair);
            }
        }
        catch (Exception ex) when (ex is HttpRequestException or OperationCanceledException) { logger.LogWarning("Media cleanup pending for {RoomId}", pair.Key); }
        finally { room.Gate.Release(); }
    }
}
