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
    public static string? LeadGroup(Role role, string? value)
    {
        if (role != Role.Lead)
        {
            if (value != null) throw new AccountError(Failure.InvalidInput);
            return null;
        }
        var group = value?.Trim();
        if (string.IsNullOrEmpty(group) || group.Length > AccountLimits.GroupIdLength || group.Any(char.IsControl))
            throw new AccountError(Failure.InvalidInput);
        return group;
    }

    public static string Avatar(string value)
    {
        if (value.Length > AccountLimits.AvatarLength) throw new AccountError(Failure.InvalidInput);
        var comma = value.IndexOf(',');
        if (comma < 0) throw new AccountError(Failure.InvalidInput);
        var bytes = new byte[(value.Length - comma) * 3 / 4];
        if (!Convert.TryFromBase64String(value[(comma + 1)..], bytes, out var length))
            throw new AccountError(Failure.InvalidInput);
        ReadOnlySpan<byte> image = bytes.AsSpan(0, length);
        var valid = value[..comma] switch
        {
            "data:image/png;base64" => image.StartsWith(new byte[] { 137, 80, 78, 71, 13, 10, 26, 10 }),
            "data:image/jpeg;base64" => image.StartsWith(new byte[] { 255, 216, 255 }),
            "data:image/webp;base64" => image.Length >= 12 && image.StartsWith("RIFF"u8) &&
                image[8..].StartsWith("WEBP"u8),
            _ => false
        };
        if (!valid) throw new AccountError(Failure.InvalidInput);
        return value;
    }
}
