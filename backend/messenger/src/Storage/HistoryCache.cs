using System.Text.Json;
using Messenger.Domain;
using StackExchange.Redis;

namespace Messenger.Storage;

internal sealed class HistoryCache(IConnectionMultiplexer redis)
{
    private static readonly TimeSpan Lifetime = TimeSpan.FromSeconds(30);

    public async Task<MessagePage?> GetAsync(string key, CancellationToken cancellationToken)
    {
        if (!redis.IsConnected)
        {
            return null;
        }
        try
        {
            var value = await redis.GetDatabase().StringGetAsync(key).WaitAsync(cancellationToken);
            return value.HasValue ? JsonSerializer.Deserialize<MessagePage>(value.ToString()) : null;
        }
        catch (RedisException)
        {
            return null;
        }
        catch (JsonException)
        {
            return null;
        }
    }

    public async Task SetAsync(string key, MessagePage page, CancellationToken cancellationToken)
    {
        if (redis.IsConnected)
        {
            try
            {
                await redis.GetDatabase().StringSetAsync(key, JsonSerializer.Serialize(page), Lifetime)
                    .WaitAsync(cancellationToken);
            }
            catch (RedisException)
            {
                // A failed cache fill leaves MongoDB authoritative for the next read.
            }
        }
    }
}
