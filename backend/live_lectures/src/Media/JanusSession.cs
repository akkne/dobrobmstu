using System.Collections.Concurrent;
using System.Net.Http.Json;
using System.Text.Json.Nodes;

namespace LiveLectures.Media;

internal sealed class JanusSession(HttpClient http, string root)
{
    private readonly ConcurrentDictionary<string, TaskCompletionSource<JsonObject>> _pending = new();
    private readonly CancellationTokenSource _polling = new();
    private string? _session;
    private string? _handle;
    private volatile bool _connected;
    private Task? _pollTask;
    public bool Connected => _connected;
    public bool Failed => _polling.IsCancellationRequested;

    public async Task AttachAsync(CancellationToken ct)
    {
        var created = await PostAsync(root, new() { ["janus"] = "create" }, ct);
        if (created["data"]?["id"] is not JsonValue id) throw new HttpRequestException("Janus session not created");
        _session = root + "/" + id;
        var attached = await PostAsync(_session, new() { ["janus"] = "attach", ["plugin"] = "janus.plugin.videoroom" }, ct);
        if (attached["data"]?["id"] is not JsonValue handleId) throw new HttpRequestException("Janus handle not attached");
        _handle = _session + "/" + handleId;
        _pollTask = PollAsync();
    }

    private async Task<JsonObject> PostAsync(string url, JsonObject request, CancellationToken ct)
    {
        request["transaction"] ??= Guid.NewGuid().ToString("N");
        using var response = await http.PostAsJsonAsync(url, request, ct);
        response.EnsureSuccessStatusCode();
        var result = await response.Content.ReadFromJsonAsync<JsonObject>(ct) ?? throw new HttpRequestException("Empty Janus response");
        return result;
    }

    internal async Task<JsonObject> MessageAsync(object body, CancellationToken ct, JsonNode? jsep = null, int? allowedError = null)
    {
        var id = Guid.NewGuid().ToString("N");
        var completion = new TaskCompletionSource<JsonObject>(TaskCreationOptions.RunContinuationsAsynchronously);
        _pending[id] = completion;
        try
        {
            var request = new JsonObject
            {
                ["janus"] = "message",
                ["transaction"] = id,
                ["body"] = System.Text.Json.JsonSerializer.SerializeToNode(body)
            };
            if (jsep != null) request["jsep"] = jsep;
            var result = await PostAsync(_handle!, request, ct);
            if ((string?)result["janus"] == "ack") result = await completion.Task.WaitAsync(ct);
            if (result["error"] != null || result["plugindata"]?["data"] is not JsonObject data || (data["error_code"] != null && (int?)data["error_code"] != allowedError))
                throw new HttpRequestException("Janus rejected the VideoRoom operation");
            return result;
        }
        finally { _pending.TryRemove(id, out _); }
    }

    private async Task PollAsync()
    {
        try
        {
            while (!_polling.IsCancellationRequested)
            {
                var evt = await http.GetFromJsonAsync<JsonObject>(_session + "?rid=" + DateTimeOffset.UtcNow.ToUnixTimeMilliseconds(), _polling.Token);
                if (evt == null) break;
                if ((string?)evt["transaction"] is string key && _pending.TryGetValue(key, out var waiter)) waiter.TrySetResult(evt);
                switch ((string?)evt["janus"])
                {
                    case "webrtcup": _connected = true; break;
                    case "hangup": case "timeout": case "detached": case "error": return;
                }
            }
        }
        catch (Exception ex) when (ex is HttpRequestException or OperationCanceledException or System.Text.Json.JsonException) { }
        finally
        {
            _connected = false;
            _polling.Cancel();
            foreach (var waiter in _pending.Values) waiter.TrySetException(new HttpRequestException("Janus session closed"));
        }
    }

    public async Task KeepAliveAsync(CancellationToken ct)
    {
        if (_session is null) return;
        var response = await PostAsync(_session, new() { ["janus"] = "keepalive" }, ct);
        if ((string?)response["janus"] != "ack") throw new HttpRequestException("Janus keepalive rejected");
    }

    public async Task DestroyAsync(CancellationToken ct)
    {
        if (_session != null)
        {
            var result = await PostAsync(_session, new() { ["janus"] = "destroy" }, ct);
            if ((string?)result["janus"] != "success" && (int?)result["error"]?["code"] != 458)
                throw new HttpRequestException("Janus session destruction not confirmed");
        }
        _polling.Cancel();
        if (_pollTask != null) await _pollTask;
        _polling.Dispose();
        http.Dispose();
    }
}
