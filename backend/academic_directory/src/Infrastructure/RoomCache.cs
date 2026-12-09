using Microsoft.Extensions.Options;
using System.Text.Json;
using StackExchange.Redis;

namespace AcademicDirectory.Infrastructure;

public sealed class RoomCache(IOptions<DirectorySettings> settings) : IDisposable
{
    private readonly Lazy<Task<ConnectionMultiplexer>> _redis = new(() =>
    {
        var options = ConfigurationOptions.Parse(settings.Value.Redis);
        options.AbortOnConnectFail = false;
        options.ConnectTimeout = 400;
        options.AsyncTimeout = 400;
        options.ConnectRetry = 0;
        options.BacklogPolicy = BacklogPolicy.FailFast;
        return ConnectionMultiplexer.ConnectAsync(options);
    });

    public async Task<RoomCard> GetAsync(string id, long version, DirectoryDb db, CancellationToken ct)
    {
        var key = $"directory:room:{id}:{version}";
        IDatabase? cache = null;
        try
        {
            cache = (await _redis.Value.WaitAsync(TimeSpan.FromMilliseconds(450), ct)).GetDatabase();
            var value = await cache.StringGetAsync(key);
            if (value.HasValue && JsonSerializer.Deserialize<RoomCard>(value.ToString()) is { } hit && hit.Id == id && hit.Equipment != null) return hit;
        }
        catch (Exception ex) when (ex is RedisException or TimeoutException or JsonException) { }

        var card = await db.Rooms.Where(x => x.Id == id).Select(x => new RoomCard(x.Id, x.Number, x.Building, x.Capacity, x.Equipment))
            .SingleOrDefaultAsync(ct) ?? throw DirectoryError.Missing();
        if (cache != null)
        {
            try { await cache.StringSetAsync(key, JsonSerializer.Serialize(card), TimeSpan.FromSeconds(30)); }
            catch (Exception ex) when (ex is RedisException or TimeoutException) { }
        }
        return card;
    }

    public void Dispose()
    {
        if (_redis.IsValueCreated && _redis.Value.IsCompletedSuccessfully)
            _redis.Value.GetAwaiter().GetResult().Dispose();
    }
}
