using System.Net;
using System.Net.Http.Headers;
using Microsoft.AspNetCore.Http.Features;
using Microsoft.Extensions.Options;
using News.Application;
using News.Configuration;
using News.Domain;

namespace News.Http;

internal static class MediaRoutes
{
    private const string Item = "/{id:guid}/attachments/{attachmentId:guid}";

    internal static void Map(RouteGroupBuilder published, RouteGroupBuilder admin)
    {
        published.MapGet(Item, async (Guid id, Guid attachmentId, HttpContext http, MediaService media, IHttpClientFactory clients, CancellationToken ct) =>
            await SendAsync(id, attachmentId, true, http, media, clients, ct));
        admin.MapGet(Item, async (Guid id, Guid attachmentId, HttpContext http, MediaService media, IHttpClientFactory clients, CancellationToken ct) =>
            await SendAsync(id, attachmentId, false, http, media, clients, ct));
        admin.MapPost("/{id:guid}/attachments", AddAsync);
        admin.MapDelete(Item, async (Guid id, Guid attachmentId, HttpRequest request, MediaService service, CancellationToken ct) =>
            AdminNews.From(await service.RemoveAsync(id, attachmentId, NewsRoutes.ReadRevision(request), ct)));
        admin.MapPut("/{id:guid}/attachments", async (Guid id, EditMediaInput input, MediaService service, CancellationToken ct) =>
            AdminNews.From(await service.EditAsync(id, input.Revision, input.CoverAttachmentId,
                input.Attachments ?? throw new NewsException(NewsError.InvalidInput), ct)));
    }

    private static async Task<IResult> AddAsync(Guid id, HttpContext http, MediaService service, MediaUpload upload,
        MediaLimits limits, UploadSlots slots, IOptions<MediaOptions> options, CancellationToken ct)
    {
        if (!options.Value.Enabled)
            throw new NewsException(NewsError.MediaUnavailable);
        var revision = NewsRoutes.ReadRevision(http.Request);
        var maxBody = limits.MaximumUploadBytes + 65536;
        if (http.Request.ContentLength > maxBody)
            throw new NewsException(NewsError.MediaTooLarge);
        if (http.Features.Get<IHttpMaxRequestBodySizeFeature>() is { IsReadOnly: false } feature)
            feature.MaxRequestBodySize = maxBody;
        if (!slots.TryAcquire())
            throw new NewsException(NewsError.UploadBusy);

        using var deadline = CancellationTokenSource.CreateLinkedTokenSource(ct);
        deadline.CancelAfter(MediaService.UploadBudget);
        var path = Path.Combine(Path.GetTempPath(), $"news-upload-{Guid.NewGuid():N}");
        try
        {
            await using var target = new FileStream(path, FileMode.CreateNew, FileAccess.ReadWrite, FileShare.Read,
                65536, FileOptions.Asynchronous | FileOptions.DeleteOnClose);
            var file = await upload.ReadAsync(http.Request, target, deadline.Token);
            var article = await service.AddAsync(id, revision, file, deadline.Token);
            var created = article.Attachments[^1];
            return Results.Created($"/api/v1/admin/news/{id:D}/attachments/{created.Id:D}", AdminNews.From(article));
        }
        catch (OperationCanceledException) when (!ct.IsCancellationRequested)
        {
            throw new NewsException(NewsError.MediaUnavailable);
        }
        finally
        {
            slots.Release();
        }
    }

    private static async Task SendAsync(Guid id, Guid attachmentId, bool publicOnly, HttpContext http,
        MediaService service, IHttpClientFactory clients, CancellationToken ct)
    {
        var link = await service.ResolveAsync(id, attachmentId, publicOnly, ct);
        using var client = clients.CreateClient("news-media");
        using var request = new HttpRequestMessage(HttpMethod.Get, link.SignedUrl);
        if (http.Request.Headers.TryGetValue("Range", out var range))
        {
            if (!RangeHeaderValue.TryParse(range.ToString(), out var parsed) || parsed.Unit != "bytes" || parsed.Ranges.Count != 1)
            {
                InvalidRange(http, link.Attachment.SizeBytes);
                return;
            }
            request.Headers.Range = parsed;
        }
        try
        {
            using var upstream = await client.SendAsync(request, HttpCompletionOption.ResponseHeadersRead, ct);
            if (upstream.StatusCode == HttpStatusCode.RequestedRangeNotSatisfiable)
            {
                InvalidRange(http, link.Attachment.SizeBytes);
                return;
            }
            if (!upstream.IsSuccessStatusCode)
                throw new NewsException(NewsError.MediaUnavailable);

            http.Response.StatusCode = (int)upstream.StatusCode;
            http.Response.ContentType = link.Attachment.MediaType;
            http.Response.ContentLength = upstream.Content.Headers.ContentLength;
            http.Response.Headers.AcceptRanges = "bytes";
            http.Response.Headers["Content-Security-Policy"] = "default-src 'none'; sandbox";
            if (upstream.Content.Headers.ContentRange is { } contentRange)
                http.Response.Headers.ContentRange = contentRange.ToString();
            var disposition = new ContentDispositionHeaderValue("inline") { FileNameStar = link.Attachment.DisplayName };
            http.Response.Headers.ContentDisposition = disposition.ToString();
            await upstream.Content.CopyToAsync(http.Response.Body, ct);
        }
        catch (Exception ex) when (ex is HttpRequestException || ex is OperationCanceledException && !ct.IsCancellationRequested)
        {
            if (http.Response.HasStarted)
                http.Abort();
            else
                throw new NewsException(NewsError.MediaUnavailable);
        }
    }

    private static void InvalidRange(HttpContext http, long size)
    {
        http.Response.StatusCode = StatusCodes.Status416RangeNotSatisfiable;
        http.Response.Headers.ContentRange = $"bytes */{size}";
    }
}
