using System.Globalization;

namespace AcademicDirectory.Domain;

public static class LessonPoints
{
    private static readonly HashSet<string> Kinds = new(StringComparer.Ordinal)
    {
        "seminar", "homework", "midterm", "lab", "practice", "test", "project", "credit", "exam", "other"
    };

    public static string Kind(string kind) =>
        Kinds.Contains(kind) ? kind : throw DirectoryError.Invalid("assessmentKind");

    public static (string Value, string Scale) Format(decimal points, decimal maxPoints)
    {
        if (maxPoints is <= 0 or > 100 || decimal.Round(maxPoints, 2) != maxPoints)
            throw DirectoryError.Invalid("maxPoints");
        if (points < 0 || points > maxPoints || decimal.Round(points, 2) != points)
            throw DirectoryError.Invalid("points");
        return (points.ToString("0.##", CultureInfo.InvariantCulture), maxPoints.ToString("0.##", CultureInfo.InvariantCulture));
    }

    public static (string Value, string Scale) FromText(string value, string scale)
    {
        if (!decimal.TryParse(value, NumberStyles.AllowDecimalPoint, CultureInfo.InvariantCulture, out var points))
            throw DirectoryError.Invalid("value");
        if (!decimal.TryParse(scale, NumberStyles.AllowDecimalPoint, CultureInfo.InvariantCulture, out var maxPoints))
            throw DirectoryError.Invalid("scale");
        return Format(points, maxPoints);
    }
}
