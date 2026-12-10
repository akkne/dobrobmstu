namespace Scheduling.Domain;

public static class Ids
{
    public static string Check(string? value) =>
        value is { Length: > 0 and <= 128 } && value.All(c => char.IsAsciiLetterOrDigit(c) || c is '-' or '_') ? value : throw Fault.Invalid();

    public static string[] Set(string[]? values, bool required)
    {
        if (values is null && required || values?.Length > 32 || required && values?.Length == 0)
            throw Fault.Invalid();
        return (values ?? []).Select(Check).Distinct(StringComparer.Ordinal).Order(StringComparer.Ordinal).ToArray();
    }
}
