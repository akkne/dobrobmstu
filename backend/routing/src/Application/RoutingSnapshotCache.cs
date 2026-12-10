using Microsoft.Extensions.Caching.Memory;
using Routing.Domain;

namespace Routing.Application;

internal sealed class RoutingSnapshotCache : IDisposable
{
    private readonly MemoryCache _cache = new(new MemoryCacheOptions { SizeLimit = 16 });

    internal async Task<RoutingData> ReadAsync(Guid revision, IRoutingStore store, CancellationToken cancellation)
    {
        if (_cache.TryGetValue<RoutingData>(revision, out var cached) && cached is not null)
            return cached;
        var data = await store.DataAsync(revision, cancellation);
        _cache.Set(revision, data, new MemoryCacheEntryOptions
        {
            Size = 1,
            AbsoluteExpirationRelativeToNow = TimeSpan.FromMinutes(10)
        });
        return data;
    }

    public void Dispose() => _cache.Dispose();
}
