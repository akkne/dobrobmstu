using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;
using Microsoft.VisualBasic.FileIO;

namespace AcademicDirectory.Application;

public static partial class GradeCsv
{
    public const int MaxBytes = 1024 * 1024;
    private static readonly string[] Header = ["studentProfileId", "offeringId", "assessmentId", "value", "scale", "assessedAt"];

    [GeneratedRegex(@"\A\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,7})?(Z|[+-]\d{2}:\d{2})\z")]
    private static partial Regex TimestampFormat();

    public static DateTimeOffset Timestamp(string? value) =>
        value != null && TimestampFormat().IsMatch(value) &&
        DateTimeOffset.TryParse(value, CultureInfo.InvariantCulture, DateTimeStyles.None, out var stamp)
            ? stamp.ToUniversalTime().AddTicks(-(stamp.Ticks % 10)) : throw DirectoryError.Invalid("assessedAt");

    public static GradeLine Validate(GradeInput input, long row)
    {
        try
        {
            return new(row, Rules.Id(input.StudentProfileId, Header[0]), Rules.Id(input.OfferingId, Header[1]),
                Rules.Id(input.AssessmentId, Header[2]), Rules.Text(input.Value, Header[3]), Rules.Text(input.Scale, Header[4]), Timestamp(input.AssessedAt));
        }
        catch (DirectoryError e) { throw DirectoryError.Invalid(e.Field!, row == 0 ? null : row); }
    }

    public static List<GradeLine> Read(byte[] bytes)
    {
        if (bytes.Length > MaxBytes) throw DirectoryError.Invalid("file");
        string contents;
        try { contents = new UTF8Encoding(false, true).GetString(bytes).TrimStart('\uFEFF'); }
        catch (DecoderFallbackException) { throw DirectoryError.Invalid("encoding", 1); }
        using var parser = new TextFieldParser(new StringReader(contents)) { HasFieldsEnclosedInQuotes = true, TrimWhiteSpace = false };
        parser.SetDelimiters(",");
        var rows = new List<GradeLine>();
        var keys = new HashSet<(string, string, string)>();
        try
        {
            if (!(parser.ReadFields() ?? []).SequenceEqual(Header)) throw DirectoryError.Invalid("header", 1);
            while (!parser.EndOfData)
            {
                var row = parser.LineNumber;
                if (rows.Count == 1000) throw DirectoryError.Invalid("file", row);
                var fields = parser.ReadFields();
                if (fields?.Length != 6) throw DirectoryError.Invalid("columns", row);
                var line = Validate(new(fields[0], fields[1], fields[2], fields[3], fields[4], fields[5]), row);
                if (!keys.Add((line.StudentProfileId, line.OfferingId, line.AssessmentId))) throw DirectoryError.Invalid("assessmentId", row);
                rows.Add(line);
            }
        }
        catch (MalformedLineException) { throw DirectoryError.Invalid("columns", parser.ErrorLineNumber); }
        if (rows.Count == 0) throw DirectoryError.Invalid("file", 2);
        return rows;
    }
}
