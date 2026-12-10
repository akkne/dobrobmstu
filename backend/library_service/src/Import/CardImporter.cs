using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using LibraryService.Catalog;
using LibraryService.Storage;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using Npgsql;

namespace LibraryService.Import;

internal sealed class CardImporter(IServiceScopeFactory scopes, IOptions<CatalogOptions> options, TimeProvider clock,
    ILogger<CardImporter> log) : BackgroundService
{
    private const int FileLimit = 64 * 1024 * 1024;
    private readonly Dictionary<string, string> _processed = new(StringComparer.Ordinal);

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        if (string.IsNullOrWhiteSpace(options.Value.ImportPath)) return;
        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                var files = Files(options.Value.ImportPath).Order(StringComparer.Ordinal).ToArray();
                var current = files.ToHashSet(StringComparer.Ordinal);
                foreach (var removed in _processed.Keys.Where(x => !current.Contains(x)).ToArray()) _processed.Remove(removed);
                foreach (var file in files)
                {
                    try { await ImportFileAsync(file, stoppingToken); }
                    catch (IOException ex) { log.LogWarning("Catalog input {File} unavailable ({Failure})", Path.GetFileName(file), ex.GetType().Name); }
                }
            }
            catch (Exception ex) when (ex is NpgsqlException or DbUpdateException or IOException or UnauthorizedAccessException)
            {
                log.LogWarning("Catalog scan deferred ({Failure})", ex.GetType().Name);
            }
            await Task.Delay(TimeSpan.FromSeconds(options.Value.ScanSeconds), stoppingToken);
        }
    }

    internal static IEnumerable<string> Files(string path)
    {
        if (File.Exists(path)) return [path];
        var records = Path.Combine(path, "metadata_records");
        var aggregate = Path.Combine(path, "metadata.json");
        if (Directory.Exists(records)) return Directory.EnumerateFiles(records, "*.json");
        if (File.Exists(aggregate)) return [aggregate];
        return Directory.EnumerateFiles(path, "*.json").Where(x => Path.GetFileName(x) != "books.json");
    }

    private async Task ImportFileAsync(string path, CancellationToken ct)
    {
        var file = Path.GetFileName(path);
        await using var stream = File.OpenRead(path);
        if (stream.Length > FileLimit)
        {
            await ReportAsync(file, null, stream.Length.ToString(System.Globalization.CultureInfo.InvariantCulture), "file_too_large", ct);
            return;
        }
        var bytes = new byte[stream.Length];
        await stream.ReadExactlyAsync(bytes, ct);
        if (stream.Length != bytes.Length) return; // A collector is still writing this file.
        var hash = Convert.ToHexString(SHA256.HashData(bytes));
        if (_processed.GetValueOrDefault(path) == hash) return;

        JsonDocument document;
        try { document = JsonDocument.Parse(bytes.AsMemory(bytes.AsSpan().StartsWith("\uFEFF"u8) ? 3 : 0)); }
        catch (JsonException)
        {
            await ReportAsync(file, null, hash, "invalid_json", ct);
            _processed[path] = hash;
            return;
        }

        using (document)
        {
            if (document.RootElement.ValueKind == JsonValueKind.Array)
            {
                foreach (var card in document.RootElement.EnumerateArray())
                    await ImportCardAsync(file, card, ct);
            }
            else await ImportCardAsync(file, document.RootElement, ct);
        }
        _processed[path] = hash;
    }

    private async Task ImportCardAsync(string file, JsonElement card, CancellationToken ct)
    {
        var id = ReportId(card);
        string reason;
        try
        {
            var incoming = CardReader.Read(card, clock.GetUtcNow());
            await using var scope = scopes.CreateAsyncScope();
            var result = await scope.ServiceProvider.GetRequiredService<ICatalogWriter>().ImportAsync(incoming, ct);
            if (result == ImportResult.Imported) log.LogInformation("Catalog card imported {BookId}", incoming.Record.Id);
            if (result != ImportResult.DuplicateIsbn) return;
            reason = "duplicate_isbn";
        }
        catch (InvalidDataException ex) { reason = ex.Message; }
        catch (JsonException) { reason = "invalid_record"; }
        catch (DbUpdateException ex) when (ex.InnerException is PostgresException pg && pg.SqlState.StartsWith("22", StringComparison.Ordinal))
        {
            reason = "invalid_storage_value";
        }
        var hash = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(card.GetRawText())));
        await ReportAsync(file, id, hash, reason, ct);
    }

    private static string? ReportId(JsonElement card)
    {
        try
        {
            return card.ValueKind == JsonValueKind.Object && card.TryGetProperty("id", out var field) &&
                field.ValueKind is JsonValueKind.Number or JsonValueKind.String && field.ToString() is { Length: <= 24 } value
                ? value : null;
        }
        catch (InvalidOperationException) { return null; }
    }

    private async Task ReportAsync(string file, string? id, string hash, string reason, CancellationToken ct)
    {
        await using var scope = scopes.CreateAsyncScope();
        await scope.ServiceProvider.GetRequiredService<RejectionReport>().AddAsync(file, id, hash, reason, ct);
    }
}
