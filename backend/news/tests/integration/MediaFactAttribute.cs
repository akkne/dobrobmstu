using Xunit;

namespace News.Tests.Integration;

internal sealed class MediaFactAttribute : FactAttribute
{
    public MediaFactAttribute()
    {
        if (Environment.GetEnvironmentVariable("NEWS_S3_ENDPOINT") is not { Length: > 0 } ||
            Environment.GetEnvironmentVariable("NEWS_REDIS_CONNECTION") is not { Length: > 0 })
            Skip = "Set real NEWS_S3_* and NEWS_REDIS_CONNECTION settings to run media integration tests.";
    }
}
