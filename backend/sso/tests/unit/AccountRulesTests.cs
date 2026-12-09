using Sso.Domain;
using Xunit;

namespace Sso.Tests;

public sealed class AccountRulesTests
{
    [Fact]
    public void Email_WhenMixedCase_NormalizesLogin() =>
        Assert.Equal("user@example.test", Rules.Email(" User@Example.Test "));

    [Theory]
    [InlineData("")]
    [InlineData("student")]
    [InlineData("Somebody <user@example.test>")]
    public void Email_WhenInvalid_Fails(string email) =>
        Assert.Equal(Failure.InvalidInput, Assert.Throws<AccountError>(() => Rules.Email(email)).Reason);

    [Fact]
    public void NewPassword_WhenAtLengthBoundaries_PreservesValue()
    {
        foreach (var length in new[] { 12, 128 })
            Assert.Equal(new string(' ', length - 1) + "x", Rules.NewPassword(new string(' ', length - 1) + "x"));
        foreach (var length in new[] { 11, 129 })
            Assert.Throws<AccountError>(() => Rules.NewPassword(new string('x', length)));
    }
}
