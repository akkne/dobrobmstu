using StackExchange.Redis;

namespace PersonalPlanner;

public sealed class TaskPageCache(IConfiguration config) : IDisposable
{
    private readonly Lazy<Task<ConnectionMultiplexer>> _redis = new(() =>
    {
        var settings = ConfigurationOptions.Parse(config["Redis:ConnectionString"] ?? "localhost:6379");
        settings.AbortOnConnectFail = false;
        settings.BacklogPolicy = BacklogPolicy.FailFast;
        settings.ConnectTimeout = 400;
        settings.AsyncTimeout = 400;
        settings.ConnectRetry = 0;
        return ConnectionMultiplexer.ConnectAsync(settings);
    });

    public async Task<string?> ReadAsync(Guid owner, string fingerprint)
    {
        try
        {
            var cache = (await _redis.Value).GetDatabase();
            var value = (string?)await cache.StringGetAsync($"planner:user:{owner}:tasks");
            return value?.StartsWith(fingerprint + "\n", StringComparison.Ordinal) == true ? value[(fingerprint.Length + 1)..] : null;
        }
        catch (RedisException) { return null; }
    }

    public async Task StoreAsync(Guid owner, string fingerprint, string data)
    {
        if (System.Text.Encoding.UTF8.GetByteCount(data) > 65536) return;
        try
        {
            var cache = (await _redis.Value).GetDatabase();
            await cache.StringSetAsync($"planner:user:{owner}:tasks", fingerprint + "\n" + data, TimeSpan.FromSeconds(30));
        }
        catch (RedisException) { }
    }

    public void Dispose()
    {
        if (_redis.IsValueCreated && _redis.Value.IsCompletedSuccessfully) _redis.Value.GetAwaiter().GetResult().Dispose();
    }
}
