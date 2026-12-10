using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Scheduling.Application;
using StackExchange.Redis;

namespace Scheduling.Infrastructure;

public sealed class ScheduleCache(IConnectionMultiplexer redis)
{
    // At most 256 keys and 64 KiB per value. The full digest distinguishes collisions.
    public async Task<SchedulePage> ReadAsync(string identity, Func<Task<SchedulePage>> load)
    {
        var digest = SHA256.HashData(Encoding.UTF8.GetBytes(identity));
        var prefix = Convert.ToHexString(digest) + "\n";
        var key = $"scheduling:group:page:{digest[0]:X2}";
        var db = redis.GetDatabase();
        try
        {
            var value = (string?)await db.StringGetAsync(key);
            if (value?.StartsWith(prefix, StringComparison.Ordinal) == true &&
                JsonSerializer.Deserialize<SchedulePage>(value.AsSpan(prefix.Length), CommandResult.Options) is { } hit) return hit;
        }
        catch (Exception ex) when (ex is RedisException or JsonException) { }
        var fresh = await load();
        var body = prefix + JsonSerializer.Serialize(fresh, CommandResult.Options);
        if (Encoding.UTF8.GetByteCount(body) <= 65536)
        {
            try { await db.StringSetAsync(key, body, TimeSpan.FromSeconds(45)); }
            catch (RedisException) { }
        }
        return fresh;
    }
}
