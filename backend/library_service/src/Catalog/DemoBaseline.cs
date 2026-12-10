using System.Text.Json;
using AiContext.Library;

namespace LibraryService.Catalog;

internal sealed class DemoBaseline
{
    private readonly Dictionary<string, LibraryRecord> _records;

    public DemoBaseline()
    {
        using var stream = typeof(DemoBaseline).Assembly.GetManifestResourceStream("BmstuDemo.json")
            ?? throw new InvalidOperationException("Missing BMSTU demo baseline");
        _records = JsonSerializer.Deserialize<LibraryRecord[]>(stream, LibraryRecordRules.Json)!
            .ToDictionary(x => x.Id, StringComparer.Ordinal);
    }

    public bool Conflicts(string id, string[] isbns) => _records.Values.Any(x => x.Id != id &&
        LibraryRecordRules.NormalizeIsbn(x.Isbn) is { } isbn && isbns.Contains(isbn, StringComparer.Ordinal));

    public LibraryRecord? Find(string id) => _records.GetValueOrDefault(id);
}
