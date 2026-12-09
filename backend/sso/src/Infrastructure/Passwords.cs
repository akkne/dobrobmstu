using Microsoft.AspNetCore.Identity;
using Sso.Application;
using Sso.Domain;

namespace Sso.Infrastructure;

public sealed class Passwords : IPasswords
{
    private readonly PasswordHasher<object> _hasher = new();
    private readonly string _dummyHash;

    public Passwords(ITokens tokens) => _dummyHash = Hash(tokens.Issue());

    public void RequireMatch(string storedHash, string? password)
    {
        if (password is not { Length: > 0 and <= AccountLimits.MaximumPasswordLength } || !Matches(storedHash, password))
            throw new AccountError(Failure.InvalidCredentials);
    }

    public string Hash(string password) => _hasher.HashPassword(this, password);
    public bool Matches(string? storedHash, string password) =>
        _hasher.VerifyHashedPassword(this, storedHash ?? _dummyHash, password) != PasswordVerificationResult.Failed
        && storedHash != null;
}
