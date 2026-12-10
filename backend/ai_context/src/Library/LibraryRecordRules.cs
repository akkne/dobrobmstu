using System.Text.Json;
using System.Text.Json.Serialization;

namespace AiContext.Library;

public static class LibraryRecordRules
{
    public const string Topic = "library.events.v1";
    public const string Source = "library";
    public const string EntityType = "book";
    public const string Created = "BookCreated";
    public const string Updated = "BookUpdated";
    public const string Revoked = "BookRevoked";
    public static readonly JsonSerializerOptions Json = new(JsonSerializerOptions.Web)
    {
        AllowDuplicateProperties = false,
        PropertyNameCaseInsensitive = false,
        UnmappedMemberHandling = JsonUnmappedMemberHandling.Disallow
    };

    public static bool BmstuId(string? id) => id is { Length: > 6 and <= 24 } &&
        id.StartsWith("bmstu-", StringComparison.Ordinal) && id[6] != '0' && id.AsSpan(6).IndexOfAnyExceptInRange('0', '9') == -1;

    public static string SourceUrl(string id) => $"https://library.bmstu.ru/Catalog/Details/{id[6..]}";

    private static bool Identifier(string? value) => value is { Length: > 0 and <= 128 }
        && value is not ("." or "..") && value.All(c => char.IsAsciiLetterOrDigit(c) || c is '-' or '_' or '.');

    public static string? NormalizeIsbn(string? input)
    {
        if (input == null) return null;
        var clean = string.Concat(input.Where(c => c is not ('-' or ' '))).ToUpperInvariant();
        return clean.Length == 13 && clean.All(char.IsAsciiDigit) ||
               clean.Length == 10 && clean[..9].All(char.IsAsciiDigit) && (char.IsAsciiDigit(clean[9]) || clean[9] == 'X')
            ? clean : null;
    }

    public static LibraryRecord Validate(LibraryRecord? record, DateTimeOffset now)
    {
        static bool Text(string? value, int max) => !string.IsNullOrWhiteSpace(value) &&
            value.Length <= max && !value.Any(char.IsControl);

        if (record == null || !Identifier(record.Id) || !Text(record.Title, 350) ||
            record.Authors is not { Length: > 0 and <= 12 } || record.Authors.Any(x => !Text(x, 160)) ||
            record.Subjects is not { Length: <= 16 } || record.Subjects.Any(x => !Text(x, 160)) ||
            record.Year is < 1400 or > 2200 || record.Publisher != null && !Text(record.Publisher, 200) ||
            !Text(record.Provenance, 200) || record.RetrievedAt.Year < 2000 || record.RetrievedAt > now.AddDays(1) ||
            record.Version < 1 || record.AccessType is not ("catalog" or "restricted" or "open") ||
            !Uri.TryCreate(record.SourceUrl, UriKind.Absolute, out var uri) ||
            uri.Scheme != "https" || uri.Host != "library.bmstu.ru" || !uri.IsDefaultPort ||
            uri.UserInfo.Length != 0 || uri.Fragment.Length != 0 || uri.Query.Length != 0 ||
            !uri.AbsolutePath.StartsWith("/Catalog/Details/", StringComparison.Ordinal) || uri.AbsolutePath.Length > 200 ||
            uri.Segments.Length is < 4 or > 5 || !uri.Segments.Skip(3).All(x => Identifier(x.TrimEnd('/'))))
            throw new InvalidDataException($"Invalid catalog record: {record?.Id}");
        var isbn = NormalizeIsbn(record.Isbn);
        if (record.Isbn != null && isbn == null) throw new InvalidDataException($"Invalid ISBN: {record.Id}");
        return record with { Isbn = isbn, SourceUrl = uri.GetLeftPart(UriPartial.Path).TrimEnd('/'), RetrievedAt = record.RetrievedAt.ToUniversalTime() };
    }
}
