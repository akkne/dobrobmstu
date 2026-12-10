using System.Globalization;
using Microsoft.EntityFrameworkCore;
using Microsoft.Net.Http.Headers;
using Microsoft.Extensions.Options;
using News.Configuration;
using News.Application;
using News.Domain;
using News.Infrastructure;

namespace News.Http;

internal static class NewsRoutes
{
    private const string AdminPath = "/api/v1/admin/news";

    internal static void MapNews(this WebApplication app)
    {
        var published = app.MapGroup("/api/v1/news");
        published.MapGet("", async (int? limit, string? cursor, NewsService news, CancellationToken ct) =>
            await ListAsync(news, limit, cursor, publicOnly: true, status: null, PublicNews.From, ct));
        published.MapGet("/{id:guid}", async (Guid id, NewsService news, CancellationToken ct) =>
            PublicNews.From(await news.ReadAsync(id, publicOnly: true, ct)));

        var admin = app.MapGroup(AdminPath).AddEndpointFilter<AdminFilter>();
        admin.MapGet("", async (int? limit, string? cursor, string? status, NewsService news, CancellationToken ct) =>
            await ListAsync(news, limit, cursor, publicOnly: false, ParseStatus(status), AdminNews.From, ct));
        admin.MapGet("/{id:guid}", async (Guid id, NewsService news, CancellationToken ct) =>
            AdminNews.From(await news.ReadAsync(id, publicOnly: false, ct)));
        admin.MapGet("/overview", NewsOverview.ReadAsync);
        admin.MapPost("", CreateAsync);
        admin.MapPatch("/{id:guid}", ReviseAsync);
        admin.MapDelete("/{id:guid}", DeleteAsync);
        MediaRoutes.Map(published, admin);

        app.MapGet("/health/live", () => Results.Ok(new { status = "live" }));
        app.MapGet("/health/ready", async (NewsDb db, IMediaObjects media, IOptions<MediaOptions> options, CancellationToken ct) =>
        {
            await db.Articles.AnyAsync(ct);
            if (options.Value.Enabled)
                await media.ProbeAsync(ct);
            return Results.Ok(new { status = "ready" });
        });
    }

    private static async Task<IResult> CreateAsync(CreateNewsInput input, NewsCaller caller, NewsService news, CancellationToken ct)
    {
        if (input.Title is null || input.Body is null || ParseStatus(input.Status) is not { } status)
            throw new NewsException(NewsError.InvalidInput);
        var article = await news.CreateAsync(caller.Id, input.Title, input.Body, status, ct);
        return Results.Created($"{AdminPath}/{article.Id:D}", AdminNews.From(article));
    }

    private static async Task<AdminNews> ReviseAsync(Guid id, ReviseNewsInput input, NewsService news, CancellationToken ct) =>
        AdminNews.From(await news.ReviseAsync(id, input.Revision, input.Title, input.Body, ParseStatus(input.Status), ct));

    private static async Task<IResult> DeleteAsync(Guid id, HttpRequest request, NewsService news, CancellationToken ct)
    {
        await news.DeleteAsync(id, ReadRevision(request), ct);
        return Results.NoContent();
    }

    internal static long ReadRevision(HttpRequest request)
    {
        if (!request.Headers.TryGetValue(HeaderNames.IfMatch, out var values) || values.Count != 1 ||
            values[0] is not { Length: > 2 } tag || tag[0] != '"' || tag[^1] != '"' ||
            !long.TryParse(tag.AsSpan(1, tag.Length - 2), NumberStyles.None, CultureInfo.InvariantCulture, out var revision) || revision <= 0)
            throw new NewsException(NewsError.InvalidInput);

        return revision;
    }

    private static async Task<NewsPage<T>> ListAsync<T>(NewsService news, int? limit, string? cursor,
        bool publicOnly, NewsStatus? status, Func<Article, T> present, CancellationToken ct)
    {
        var query = new NewsQuery(publicOnly, status, limit ?? 50, CursorCodec.Decode(cursor, publicOnly, status));
        var rows = await news.ListAsync(query, ct);
        var items = rows.Take(query.Limit).Select(present).ToArray();
        if (rows.Count <= query.Limit)
            return new(items, null);

        var last = rows[query.Limit - 1];
        var timestamp = publicOnly ? last.PublishedAt!.Value : last.UpdatedAt;
        return new(items, CursorCodec.Encode(new(timestamp, last.Id), publicOnly, status));
    }

    private static NewsStatus? ParseStatus(string? value) => value switch
    {
        null => null,
        "draft" => NewsStatus.Draft,
        "published" => NewsStatus.Published,
        _ => throw new NewsException(NewsError.InvalidInput)
    };
}
