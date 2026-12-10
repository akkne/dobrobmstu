using System.Buffers;
using System.IO;
using System.Security.Cryptography;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.Net.Http.Headers;
using News.Application;
using News.Domain;
using News.Infrastructure;

namespace News.Http;

internal sealed class MediaUpload(MediaLimits limits, MediaProbe probe)
{
    internal async Task<UploadFile> ReadAsync(HttpRequest request, FileStream target, CancellationToken ct)
    {
        if (!MediaTypeHeaderValue.TryParse(request.ContentType, out var type) ||
            !string.Equals(type.MediaType.Value, "multipart/form-data", StringComparison.OrdinalIgnoreCase))
            throw new NewsException(NewsError.UnsupportedMedia);
        var boundary = HeaderUtilities.RemoveQuotes(type.Boundary).Value;
        if (string.IsNullOrWhiteSpace(boundary) || boundary.Length > 70)
            throw new NewsException(NewsError.InvalidInput);

        var reader = new MultipartReader(boundary, request.Body)
        {
            HeadersCountLimit = 12,
            HeadersLengthLimit = 4096,
            BodyLengthLimit = limits.MaximumUploadBytes + 1
        };
        try
        {
            var section = await reader.ReadNextSectionAsync(ct);
            if (section is null || !ContentDispositionHeaderValue.TryParse(section.ContentDisposition, out var disposition) ||
                !disposition.IsFileDisposition() || HeaderUtilities.RemoveQuotes(disposition.Name) != "file")
                throw new NewsException(NewsError.InvalidInput);

            var supplied = HeaderUtilities.RemoveQuotes(disposition.FileNameStar.HasValue ? disposition.FileNameStar : disposition.FileName).Value;
            var name = Sanitize(supplied);
            var buffer = ArrayPool<byte>.Shared.Rent(65536);
            using var hash = IncrementalHash.CreateHash(HashAlgorithmName.SHA256);
            try
            {
                var read = await section.Body.ReadAtLeastAsync(buffer.AsMemory(0, 4096), 4096, false, ct);
                var detected = MediaProbe.Detect(buffer.AsSpan(0, read));
                if (section.ContentType is { } claimed && (!MediaTypeHeaderValue.TryParse(claimed, out var advertised) ||
                    (!string.Equals(advertised.MediaType.Value, detected, StringComparison.OrdinalIgnoreCase) &&
                        !string.Equals(advertised.MediaType.Value, "application/octet-stream", StringComparison.OrdinalIgnoreCase))))
                    throw new NewsException(NewsError.UnsupportedMedia);

                var limit = detected switch
                {
                    "application/pdf" => limits.PdfBytes,
                    "video/mp4" or "video/webm" => limits.VideoBytes,
                    _ => limits.ImageBytes
                };
                long total = 0;
                while (read > 0)
                {
                    total += read;
                    if (total > limit)
                        throw new NewsException(NewsError.MediaTooLarge);
                    hash.AppendData(buffer.AsSpan(0, read));
                    await target.WriteAsync(buffer.AsMemory(0, read), ct);
                    read = await section.Body.ReadAsync(buffer.AsMemory(), ct);
                }
                if (await reader.ReadNextSectionAsync(ct) is not null)
                    throw new NewsException(NewsError.InvalidInput);

                await target.FlushAsync(ct);
                await probe.ValidateAsync(target.Name, detected, ct);
                target.Position = 0;
                return new(target, name, detected, total, Convert.ToHexStringLower(hash.GetHashAndReset()));
            }
            finally
            {
                ArrayPool<byte>.Shared.Return(buffer);
            }
        }
        catch (InvalidDataException)
        {
            throw new NewsException(NewsError.InvalidInput);
        }
    }

    private static string Sanitize(string? supplied)
    {
        var name = Path.GetFileName((supplied ?? "").Replace('\\', '/')).Trim();
        if (name.Length is < 1 or > 160 || name is "." or ".." || name.Any(char.IsControl))
            throw new NewsException(NewsError.InvalidInput);
        return name;
    }
}
