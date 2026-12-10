using AiContext.Library;
using Confluent.Kafka;
using LibraryService.Catalog;
using LibraryService.Storage;

namespace LibraryService.Http;

internal static class LibraryEndpoints
{
    public static void MapLibrary(this WebApplication app)
    {
        app.MapGet("/health", () => Results.Ok(new { status = "ok" }));
        app.MapGet("/ready", ReadyAsync);
        app.MapGet("/internal/v1/operations/overview", CatalogOverview.ReadAsync);
        app.MapGet("/books", ListAsync);
        app.MapGet("/books/{id}", FindAsync);
    }

    private static async Task<IResult> ReadyAsync(LibraryDb db, IAdminClient kafka, CancellationToken ct)
    {
        if (!await db.Database.CanConnectAsync(ct)) return Unavailable();
        try
        {
            var info = kafka.GetMetadata(LibraryRecordRules.Topic, TimeSpan.FromSeconds(2));
            if (info.Topics.Any(x => x.Topic == LibraryRecordRules.Topic && !x.Error.IsError &&
                    x.Partitions.Count > 0 && x.Partitions.All(p => !p.Error.IsError && p.Leader >= 0)))
                return Results.Ok(new { status = "ready" });
        }
        catch (KafkaException) { }
        return Unavailable();
    }

    private static IResult Unavailable() =>
        Results.Json(new { status = "unavailable" }, statusCode: StatusCodes.Status503ServiceUnavailable);

    private static async Task<IResult> ListAsync(ICatalogReader catalog, string? q, int? year,
        string? subject, int? page, int? pageSize, CancellationToken ct)
    {
        var query = new BookQuery(q?.Trim(), year, subject?.Trim(), page ?? 1, pageSize ?? 25);
        if (query.Page is < 1 or > 1_000_000 || query.PageSize is < 1 or > 100 ||
            query.Year is < 1400 or > 2200 || query.Search is { Length: > 200 } || query.Subject is { Length: > 160 } ||
            query.Search?.Any(char.IsControl) == true || query.Subject?.Any(char.IsControl) == true)
            return Results.BadRequest(new { code = "invalid_filter" });
        return Results.Ok(await catalog.ListAsync(query, ct));
    }

    private static async Task<IResult> FindAsync(ICatalogReader catalog, string id, CancellationToken ct) =>
        LibraryRecordRules.BmstuId(id) && await catalog.FindAsync(id, ct) is { } result
            ? Results.Ok(result)
            : Results.NotFound(new { code = "book_not_found" });
}
