using System.Net.Sockets;
using AcademicDirectory.Infrastructure;
using Npgsql;
using Xunit;

namespace AcademicDirectory.Tests;

public sealed class DependencyTests
{
    [Theory]
    [InlineData("http://sso:8080", true)]
    [InlineData("https://sso.example/", true)]
    [InlineData("https://sso.example/path", false)]
    [InlineData("http://user@sso.example", false)]
    [InlineData("file:///example", false)]
    public void SsoOrigin_ConfiguredAddress_RequiresAnHttpOrigin(string address, bool expected) =>
        Assert.Equal(expected, DirectorySettings.IsHttpOrigin(address));

    [Fact]
    public void DatabaseUnavailable_ConnectionLostInsideEfException_RecognizesOwnerFailure()
    {
        var network = new NpgsqlException("connection failed", new SocketException());
        Assert.True(DatabaseFailures.IsUnavailable(new InvalidOperationException("operation failed", network)));
    }
}
