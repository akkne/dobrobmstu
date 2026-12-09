using Microsoft.AspNetCore.Http;
using Xunit;

namespace LiveLectures.Tests;

public sealed class RoomRateLimitTests
{
    [Fact]
    public void Check_WhenOneProfileConsumesBurst_ReturnsRetryDelayAndLeavesAnotherProfileAvailable()
    {
        using var limiter = new RoomRateLimit();
        var user = Guid.NewGuid();
        var response = new DefaultHttpContext().Response;
        for (var i = 0; i < 60; i++) limiter.Check(user, response);
        var failure = Assert.Throws<LiveException>(() => limiter.Check(user, response));
        Assert.Equal(429, failure.StatusCode);
        Assert.Equal("rate_limited", failure.Code);
        Assert.True(int.Parse(response.Headers.RetryAfter.ToString()) >= 1);
        limiter.Check(Guid.NewGuid(), new DefaultHttpContext().Response);
    }
}
