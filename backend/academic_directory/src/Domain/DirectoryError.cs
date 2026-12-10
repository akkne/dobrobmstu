namespace AcademicDirectory.Domain;

public sealed class DirectoryError(int status, string code, string? field = null, long? row = null) : Exception(code)
{
    public int Status { get; } = status;
    public string Code { get; } = code;
    public string? Field { get; } = field;
    public long? Row { get; } = row;

    public static DirectoryError Invalid(string field, long? row = null) => new(400, "invalid_input", field, row);
    public static DirectoryError Missing() => new(404, "not_found");
    public static DirectoryError Conflict() => new(409, "conflict");
    public static DirectoryError Unavailable() => new(503, "owner_unavailable");
}
