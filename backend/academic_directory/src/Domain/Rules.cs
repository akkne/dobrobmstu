using System.Text.RegularExpressions;

namespace AcademicDirectory.Domain;

public static partial class Rules
{
    [GeneratedRegex(@"\A[a-zA-Z0-9][a-zA-Z0-9_.-]{0,95}\z")]
    private static partial Regex Identifier();

    public static string Id(string? id, string field = "id") =>
        id != null && Identifier().IsMatch(id) ? id : throw DirectoryError.Invalid(field);

    public static string Text(string? text, string field) =>
        !string.IsNullOrWhiteSpace(text) && text.Length <= 256 ? text.Trim() : throw DirectoryError.Invalid(field);

    public static void Period(DateOnly from, DateOnly? until)
    {
        if (from == default || until <= from) throw DirectoryError.Invalid("validFrom");
    }

    public static bool Active(DateOnly from, DateOnly? until, DateOnly day) =>
        from <= day && (until == null || day < until);
}
