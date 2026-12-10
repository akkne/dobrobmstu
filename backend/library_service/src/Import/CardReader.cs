using System.Text.Json;
using AiContext.Library;
using LibraryService.Catalog;

namespace LibraryService.Import;

public static class CardReader
{
    public static IncomingBook Read(JsonElement data, DateTimeOffset now)
    {
        if (data.ValueKind != JsonValueKind.Object)
            throw new InvalidDataException("card_type");

        try { ValidateJson(data); }
        catch (InvalidOperationException ex) { throw new InvalidDataException("invalid_record", ex); }
        var id = "bmstu-" + Field(data, "id");
        if (!LibraryRecordRules.BmstuId(id))
            throw new InvalidDataException("card_id");
        var url = LibraryRecordRules.SourceUrl(id);
        if (!Uri.TryCreate(Field(data, "url"), UriKind.Absolute, out var supplied) ||
            supplied.UserInfo.Length != 0 || supplied.AbsoluteUri.TrimEnd('/') != url)
            throw new InvalidDataException("card_url");

        var authors = List(data, "authors");
        var subjects = List(data, "subjects");
        var isbns = List(data, "isbn").Select(isbn => LibraryRecordRules.NormalizeIsbn(isbn)
                ?? throw new InvalidDataException("invalid_isbn"))
            .Distinct(StringComparer.Ordinal).ToArray();
        var year = Number(data, "year");
        var publisher = Field(data, "publisher");
        var title = Field(data, "title");
        var access = data.TryGetProperty("reading", out var reading) && reading.ValueKind == JsonValueKind.Array &&
            reading.EnumerateArray().Any(link => link.ValueKind == JsonValueKind.Object &&
                link.TryGetProperty("login_link", out var login) && login.ValueKind == JsonValueKind.True)
            ? "restricted" : "catalog";
        try
        {
            var record = LibraryRecordRules.Validate(new(id, title, authors.Take(12).ToArray(), year,
                isbns.FirstOrDefault(), publisher.Length > 0 ? publisher : null, subjects.Take(16).ToArray(),
                url, access, "Публичная карточка НТБ МГТУ", now, 1), now);
            return new(record, authors, subjects, isbns, data.GetRawText());
        }
        catch (InvalidDataException ex)
        {
            throw new InvalidDataException("invalid_record", ex);
        }
    }

    private static void ValidateJson(JsonElement value)
    {
        if (value.ValueKind == JsonValueKind.Object)
        {
            var names = new HashSet<string>(StringComparer.Ordinal);
            foreach (var field in value.EnumerateObject())
            {
                if (!names.Add(field.Name) || field.Name.Contains('\0')) throw new InvalidDataException("invalid_property");
                ValidateJson(field.Value);
            }
        }
        else if (value.ValueKind == JsonValueKind.Array)
        {
            foreach (var item in value.EnumerateArray()) ValidateJson(item);
        }
        else if (value.ValueKind == JsonValueKind.String && value.GetString()!.Contains('\0'))
        {
            throw new InvalidDataException("invalid_storage_value");
        }
    }

    private static string Field(JsonElement data, string key)
    {
        if (!data.TryGetProperty(key, out var field) || field.ValueKind == JsonValueKind.Null) return "";
        if (field.ValueKind == JsonValueKind.String) return Trim(field.GetString()!);
        if (key == "id" && field.ValueKind == JsonValueKind.Number) return field.GetRawText();
        throw new InvalidDataException($"invalid_{key}");
    }

    private static int? Number(JsonElement data, string key)
    {
        if (!data.TryGetProperty(key, out var field) || field.ValueKind == JsonValueKind.Null) return null;
        return field.ValueKind == JsonValueKind.Number && field.TryGetInt32(out var value)
            ? value
            : throw new InvalidDataException($"invalid_{key}");
    }

    private static string[] List(JsonElement data, string key)
    {
        if (!data.TryGetProperty(key, out var field) || field.ValueKind == JsonValueKind.Null) return [];
        if (field.ValueKind != JsonValueKind.Array) throw new InvalidDataException($"invalid_{key}");
        return field.EnumerateArray().Select(x => x.ValueKind == JsonValueKind.String ? Trim(x.GetString()!) :
            throw new InvalidDataException($"invalid_{key}")).Where(x => x.Length != 0)
            .Distinct(StringComparer.OrdinalIgnoreCase).ToArray();
    }

    private static string Trim(string text) => string.Join(' ', text.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries));
}
