using System.Security.Cryptography;
using System.Text;
using System.Text.Json.Nodes;

namespace PersonalPlanner;

public sealed class EventCommands(Calendar calendar, PlannerDb db)
{
    private static void ValidateKey(string key)
    {
        if (key.Length is < 1 or > 128 || !key.All(c => char.IsAsciiLetterOrDigit(c) || c is '-' or '_' or '.'))
            throw PlannerError.Invalid("Idempotency-Key");
    }

    private static string ValidateHash(string hash)
    {
        if (hash.Length != 64 || !hash.All(c => char.IsAsciiDigit(c) || c is >= 'a' and <= 'f'))
            throw PlannerError.Invalid("requestHash");
        return hash;
    }

    public async Task<JsonObject?> ReplayAsync(Guid user, string key, string operation, string hash, CancellationToken ct)
    {
        ValidateKey(key);
        var receipt = await db.EventReceipts.FindAsync([user, operation, key], ct);
        if (receipt is null) return null;
        if (receipt.RequestHash != hash)
            throw new PlannerError(409, "idempotency_conflict", "This key belongs to another event request.", "Этот ключ уже относится к другому событию.");
        return JsonNode.Parse(receipt.Result)!.AsObject();
    }

    private async Task<JsonObject> SaveAsync(Guid user, string key, string operation, string hash, JsonObject body, CancellationToken ct)
    {
        var existing = await ReplayAsync(user, key, operation, hash, ct);
        if (existing is not null) return existing;
        var entry = await calendar.EventAsync(user, null, body, ct);
        db.EventReceipts.Add(new EventReceipt
        {
            OwnerId = user,
            Operation = operation,
            Key = key,
            RequestHash = hash,
            Result = entry.ToJsonString()
        });
        return entry;
    }

    public Task<JsonObject> ManualAsync(Guid user, string key, JsonObject body, CancellationToken ct)
    {
        if (string.IsNullOrEmpty(key)) return calendar.EventAsync(user, null, body, ct);
        var hash = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(Canonical(body)!.ToJsonString())));
        return SaveAsync(user, key, "manual", hash, body, ct);
    }

    public async Task<JsonObject> NaturalReplayAsync(Guid user, string key, string hash, CancellationToken ct)
    {
        var prior = await ReplayAsync(user, key, "natural", ValidateHash(hash), ct);
        return prior is null ? Input.Json(new { status = "missing" }) : Input.Json(new { status = "created", @event = prior });
    }

    public async Task<JsonObject> NaturalAsync(Guid user, string key, JsonObject body, CancellationToken ct)
    {
        body.Only("requestHash", "event");
        var created = await SaveAsync(user, key, "natural", ValidateHash(body.Text("requestHash", 64)), body.Object("event"), ct);
        return Input.Json(new { status = "created", @event = created });
    }

    private static JsonNode? Canonical(JsonNode? node) => node switch
    {
        JsonObject obj => new JsonObject(obj.OrderBy(x => x.Key, StringComparer.Ordinal)
            .Select(x => new KeyValuePair<string, JsonNode?>(x.Key, Canonical(x.Value)))),
        JsonArray array => new JsonArray(array.Select(Canonical).ToArray()),
        _ => node?.DeepClone()
    };
}
