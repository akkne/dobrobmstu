using System.Diagnostics.Metrics;

namespace AcademicDirectory.Application;

public static class ImportMetrics
{
    private static readonly Counter<long> Rows = new Meter("AcademicDirectory.Imports").CreateCounter<long>("portal_directory_grade_import_rows", "{row}");

    public static void Count(string outcome, long rows) => Rows.Add(rows, new KeyValuePair<string, object?>("outcome", outcome));
    public static void Committed(GradeImport result)
    {
        Count("created", result.Created);
        Count("updated", result.Updated);
        Count("unchanged", result.Unchanged);
    }
}
