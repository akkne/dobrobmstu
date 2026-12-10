using System.ComponentModel;
using System.Diagnostics;
using System.Text;
using System.Text.Json;
using News.Domain;

namespace News.Infrastructure;

internal sealed class MediaProbe
{
    internal static string Detect(ReadOnlySpan<byte> prefix)
    {
        if (prefix.StartsWith(new byte[] { 0xff, 0xd8, 0xff }))
            return "image/jpeg";
        if (prefix.StartsWith(new byte[] { 137, 80, 78, 71, 13, 10, 26, 10 }))
            return "image/png";
        if (prefix.StartsWith("GIF87a"u8) || prefix.StartsWith("GIF89a"u8))
            return "image/gif";
        if (prefix.Length >= 12 && prefix.StartsWith("RIFF"u8) && prefix[8..].StartsWith("WEBP"u8))
            return "image/webp";
        if (prefix.StartsWith("%PDF-"u8))
            return "application/pdf";
        if (prefix.Length >= 12 && prefix[4..].StartsWith("ftyp"u8))
            return "video/mp4";
        if (prefix.StartsWith(new byte[] { 0x1a, 0x45, 0xdf, 0xa3 }) &&
            prefix.IndexOf(new byte[] { 0x42, 0x82, 0x84, 0x77, 0x65, 0x62, 0x6d }) >= 0)
            return "video/webm";
        throw new NewsException(NewsError.UnsupportedMedia);
    }

    internal async Task ValidateAsync(string path, string mediaType, CancellationToken ct)
    {
        if (mediaType == "application/pdf")
        {
            await RunAsync("qpdf", ["--check", path], ct);
            return;
        }

        var output = await RunAsync("ffprobe",
            ["-v", "error", "-max_alloc", "33554432", "-protocol_whitelist", "file",
                "-show_entries", "stream=codec_name,codec_type,width,height:format=format_name", "-of", "json", path], ct);
        try
        {
            using var json = JsonDocument.Parse(output);
            var container = json.RootElement.GetProperty("format").GetProperty("format_name").GetString();
            var streams = json.RootElement.GetProperty("streams").EnumerateArray().ToArray();
            if (streams.Length is < 1 or > 16)
                throw new NewsException(NewsError.UnsupportedMedia);

            if (mediaType.StartsWith("image/", StringComparison.Ordinal))
            {
                var expected = mediaType switch
                {
                    "image/jpeg" => "mjpeg",
                    "image/png" => "png",
                    "image/webp" => "webp",
                    _ => "gif"
                };
                if (streams.Length != 1 || Codec(streams[0]) != expected || !ValidDimensions(streams[0]))
                    throw new NewsException(NewsError.UnsupportedMedia);

                await RunAsync("ffmpeg", ["-v", "error", "-xerror", "-max_alloc", "33554432",
                    "-protocol_whitelist", "file", "-threads", "1", "-i", path, "-frames:v", "1", "-f", "null", "-"], ct);
            }
            else
            {
                var isMp4 = mediaType == "video/mp4";
                var supportedContainer = isMp4
                    ? container?.Split(',').Contains("mp4") == true
                    : container?.Split(',').Contains("webm") == true;
                var videos = streams.Where(x => StreamKind(x) == "video").ToArray();
                if (!supportedContainer || videos.Length != 1 || !ValidDimensions(videos[0]) ||
                    (isMp4 ? Codec(videos[0]) != "h264" : Codec(videos[0]) is not ("vp8" or "vp9" or "av1")) ||
                    streams.Any(x => StreamKind(x) == "audio" &&
                        (isMp4 ? Codec(x) != "aac" : Codec(x) is not ("opus" or "vorbis"))))
                    throw new NewsException(NewsError.UnsupportedMedia);
            }
        }
        catch (Exception ex) when (ex is JsonException or KeyNotFoundException or InvalidOperationException)
        {
            throw new NewsException(NewsError.UnsupportedMedia);
        }
    }

    private static string? Codec(JsonElement stream) =>
        stream.TryGetProperty("codec_name", out var value) ? value.GetString() : null;

    private static string? StreamKind(JsonElement stream) =>
        stream.TryGetProperty("codec_type", out var value) ? value.GetString() : null;

    private static bool ValidDimensions(JsonElement stream) =>
        stream.GetProperty("width").GetInt32() is > 0 and <= 8192 &&
        stream.GetProperty("height").GetInt32() is > 0 and <= 8192 &&
        (long)stream.GetProperty("width").GetInt32() * stream.GetProperty("height").GetInt32() <= 32_000_000;

    private static async Task<string> RunAsync(string executable, string[] arguments, CancellationToken ct)
    {
        using var process = new Process
        {
            StartInfo = new ProcessStartInfo(executable)
            {
                RedirectStandardOutput = true,
                RedirectStandardError = true,
                UseShellExecute = false
            }
        };
        foreach (var argument in arguments)
            process.StartInfo.ArgumentList.Add(argument);

        using var deadline = CancellationTokenSource.CreateLinkedTokenSource(ct);
        deadline.CancelAfter(TimeSpan.FromSeconds(15));
        try
        {
            process.Start();
            using var kill = deadline.Token.Register(() =>
            {
                try { if (!process.HasExited) process.Kill(entireProcessTree: true); }
                catch (InvalidOperationException) { }
            });
            var output = ReadDiagnosticAsync(process.StandardOutput, 65_536, deadline.Token);
            var errors = ReadDiagnosticAsync(process.StandardError, 8_192, deadline.Token);
            await Task.WhenAll(output, errors, process.WaitForExitAsync(deadline.Token));
            var text = await output;
            var diagnostic = await errors;
            if (process.ExitCode != 0 || text is null || diagnostic is null || !string.IsNullOrWhiteSpace(diagnostic))
                throw new NewsException(NewsError.UnsupportedMedia);
            return text;
        }
        catch (Win32Exception)
        {
            throw new NewsException(NewsError.MediaUnavailable);
        }
        catch (OperationCanceledException) when (!ct.IsCancellationRequested)
        {
            throw new NewsException(NewsError.UnsupportedMedia);
        }
    }

    private static async Task<string?> ReadDiagnosticAsync(StreamReader source, int limit, CancellationToken ct)
    {
        var buffer = new char[4096];
        var result = new StringBuilder();
        var truncated = false;
        int read;
        while ((read = await source.ReadAsync(buffer.AsMemory(), ct)) > 0)
        {
            if (!truncated && result.Length + read <= limit)
                result.Append(buffer, 0, read);
            else
                truncated = true;
        }
        return truncated ? null : result.ToString();
    }
}
