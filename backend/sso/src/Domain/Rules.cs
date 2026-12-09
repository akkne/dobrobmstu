using System.Net.Mail;

namespace Sso.Domain;

public static class Rules
{
    public static string Email(string? value)
    {
        var email = value?.Trim();
        if (email is null || email.Length > AccountLimits.EmailLength || !MailAddress.TryCreate(email, out var address)
            || address.Address != email || !email.Contains('@') || email.Any(char.IsControl))
            throw new AccountError(Failure.InvalidInput);
        return email.ToLowerInvariant();
    }

    public static string DisplayName(string? value)
    {
        var name = value?.Trim();
        return name is { Length: > 0 and <= AccountLimits.DisplayNameLength } && !name.Any(char.IsControl)
            ? name : throw new AccountError(Failure.InvalidInput);
    }

    public static string NewPassword(string? value) =>
        value is { Length: >= AccountLimits.MinimumPasswordLength and <= AccountLimits.MaximumPasswordLength } ? value : throw new AccountError(Failure.InvalidInput);
}
