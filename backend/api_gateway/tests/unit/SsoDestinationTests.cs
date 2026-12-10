using ApiGateway.Configuration;
using Xunit;

namespace ApiGateway.Tests.Unit;

public sealed class SsoDestinationTests
{
    [Theory]
    [InlineData("http://sso:8080", true)]
    [InlineData("https://sso.internal/", true)]
    [InlineData(null, false)]
    [InlineData("sso:8080", false)]
    [InlineData("ftp://sso", false)]
    [InlineData("http://user:pass@sso", false)]
    [InlineData("http://sso/api/v1", false)]
    [InlineData("http://sso/?secret=value", false)]
    [InlineData("http://sso/#fragment", false)]
    public void IsValid_UpstreamAddress_RequiresHttpOrigin(string? address, bool expected) =>
        Assert.Equal(expected, new SsoDestination { Address = address }.IsValid());
}
