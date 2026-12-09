using System.Globalization;
using System.Threading.RateLimiting;

namespace LiveLectures;

public sealed class RoomRateLimit : IDisposable
{
    private readonly PartitionedRateLimiter<Guid> limiter = PartitionedRateLimiter.Create<Guid, Guid>(user =>
        RateLimitPartition.GetTokenBucketLimiter(user, _ => new TokenBucketRateLimiterOptions
        {
            TokenLimit = 60,
            TokensPerPeriod = 3,
            ReplenishmentPeriod = TimeSpan.FromSeconds(1),
            QueueLimit = 0,
            AutoReplenishment = true
        }));

    public void Check(Guid userId, HttpResponse response)
    {
        using var lease = limiter.AttemptAcquire(userId);
        if (lease.IsAcquired) return;
        var retry = lease.TryGetMetadata(MetadataName.RetryAfter, out var duration)
            ? Math.Max(1, (int)Math.Ceiling(duration.TotalSeconds)) : 1;
        response.Headers.RetryAfter = retry.ToString(CultureInfo.InvariantCulture);
        throw new LiveException(429, "rate_limited");
    }

    public void Dispose() => limiter.Dispose();
}
