using System.Net.Mail;
using System.Security.Cryptography;
using System.Text;

namespace Sso.Domain;

public enum Role { Student, Teacher, Admin }
public enum MailPurpose { VerifyEmail, ResetPassword }
public enum Failure { InvalidInput, InvalidCredentials, Unauthorized, Forbidden, DuplicateEmail, InvalidToken, NotFound, Conflict, EmailUnconfirmed }

public sealed class AccountError(Failure reason) : Exception(reason.ToString())
{
    public Failure Reason { get; } = reason;
}

public static class Rules
{
    public static string Email(string? value)
    {
        var email = value?.Trim();
        if (email is null || email.Length > 254 || !MailAddress.TryCreate(email, out var address)
            || address.Address != email || !email.Contains('@') || email.Any(char.IsControl))
            throw new AccountError(Failure.InvalidInput);
        return email.ToLowerInvariant();
    }

    public static string DisplayName(string? value)
    {
        var name = value?.Trim();
        return name is { Length: > 0 and <= 100 } && !name.Any(char.IsControl)
            ? name : throw new AccountError(Failure.InvalidInput);
    }

    public static string NewPassword(string? value) =>
        value is { Length: >= 12 and <= 128 } ? value : throw new AccountError(Failure.InvalidInput);

    public static string IssueToken() => Convert.ToHexStringLower(RandomNumberGenerator.GetBytes(32));

    public static string Digest(string? token)
    {
        if (token is not { Length: 64 } || !token.All(char.IsAsciiHexDigit))
            throw new AccountError(Failure.InvalidToken);
        return Convert.ToHexStringLower(SHA256.HashData(Encoding.ASCII.GetBytes(token)));
    }
}

public sealed class Account
{
    public Guid Id { get; init; } = Guid.NewGuid();
    public required string Email { get; init; }
    public required string DisplayName { get; set; }
    public required string PasswordHash { get; set; }
    public Role Role { get; set; }
    public bool EmailVerified { get; set; }
    public bool Disabled { get; set; }
}

public sealed class Session
{
    public Guid Id { get; init; } = Guid.NewGuid();
    public required Guid AccountId { get; init; }
    public required string AccessHash { get; set; }
    public required string RefreshHash { get; set; }
    public DateTimeOffset AccessUntil { get; set; }
    public DateTimeOffset RefreshUntil { get; init; }
}

public sealed class EmailAction
{
    public Guid Id { get; init; } = Guid.NewGuid();
    public required Guid AccountId { get; init; }
    public MailPurpose Purpose { get; init; }
    public required string TokenHash { get; init; }
    public DateTimeOffset ExpiresAt { get; init; }
}
