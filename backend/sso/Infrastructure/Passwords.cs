using Microsoft.AspNetCore.Identity;
using Sso.Application;
using Sso.Domain;

namespace Sso.Infrastructure;

public sealed class Passwords : IPasswords
{
    private readonly PasswordHasher<object> _hasher = new();
    private readonly string _dummyHash;

    public Passwords() => _dummyHash = Hash(Rules.IssueToken());

    public string Hash(string password) => _hasher.HashPassword(this, password);
    public bool Matches(string? storedHash, string password) =>
        _hasher.VerifyHashedPassword(this, storedHash ?? _dummyHash, password) != PasswordVerificationResult.Failed
        && storedHash != null;
}
