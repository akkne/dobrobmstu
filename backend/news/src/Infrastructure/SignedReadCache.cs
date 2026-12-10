using Microsoft.Extensions.Caching.Distributed;
using Microsoft.Extensions.Options;
using News.Application;
using News.Configuration;
using StackExchange.Redis;

namespace News.Infrastructure;

internal sealed class SignedReadCache(IEnumerable<IDistributedCache> caches, IOptions<MediaOptions> options,
    NewsMetrics metrics) : ISignedReadCache
{
    private readonly IDistributedCache? _cache = caches.SingleOrDefault();

    public async Task<Uri?> ReadAsync(string key, CancellationToken ct)
    {
        if (_cache is null)
            return null;
        try
        {
            var raw = await _cache.GetStringAsync(key, ct).WaitAsync(TimeSpan.FromSeconds(1), ct);
            if (Uri.TryCreate(raw, UriKind.Absolute, out var uri) &&
                uri.GetLeftPart(UriPartial.Authority) == new Uri(options.Value.Endpoint!).GetLeftPart(UriPartial.Authority))
            {
                metrics.RecordCacheRead("hit");
                return uri;
            }
            metrics.RecordCacheRead("miss");
        }
        catch (Exception ex) when (ex is RedisException or TimeoutException)
        {
            metrics.RecordCacheRead("unavailable");
        }
        return null;
    }

    public async Task StoreAsync(string key, Uri url, CancellationToken ct)
    {
        if (_cache is null)
            return;
        try
        {
            var ttl = new DistributedCacheEntryOptions { AbsoluteExpirationRelativeToNow = TimeSpan.FromSeconds(options.Value.CacheSeconds) };
            await _cache.SetStringAsync(key, url.AbsoluteUri, ttl, ct).WaitAsync(TimeSpan.FromSeconds(1), ct);
        }
        catch (Exception ex) when (ex is RedisException or TimeoutException)
        {
            // The signed URL is still valid. Redis is optional.
        }
    }
}
