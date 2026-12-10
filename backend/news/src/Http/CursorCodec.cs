using System.Buffers.Binary;
using Microsoft.AspNetCore.WebUtilities;
using News.Application;
using News.Domain;

namespace News.Http;

internal static class CursorCodec
{
    private const int Size = 26;

    internal static string Encode(ArticleCursor cursor, bool publicOnly, NewsStatus? status)
    {
        var data = new byte[Size];
        data[0] = publicOnly ? (byte)1 : (byte)0;
        data[1] = status is { } value ? (byte)((int)value + 1) : (byte)0;
        BinaryPrimitives.WriteInt64BigEndian(data.AsSpan(2), cursor.Timestamp.UtcTicks);
        cursor.Id.TryWriteBytes(data.AsSpan(10));
        return WebEncoders.Base64UrlEncode(data);
    }

    internal static ArticleCursor? Decode(string? cursor, bool publicOnly, NewsStatus? status)
    {
        if (cursor is null)
            return null;
        if (cursor.Length != 35 || cursor.Any(c => !char.IsAsciiLetterOrDigit(c) && c is not ('-' or '_')))
            throw new NewsException(NewsError.InvalidInput);
        try
        {
            var data = WebEncoders.Base64UrlDecode(cursor);
            if (data.Length != Size || data[0] != (publicOnly ? 1 : 0) ||
                data[1] != (status is { } value ? (int)value + 1 : 0))
                throw new NewsException(NewsError.InvalidInput);
            var time = new DateTimeOffset(BinaryPrimitives.ReadInt64BigEndian(data.AsSpan(2)), TimeSpan.Zero);
            var id = new Guid(data.AsSpan(10));
            return id == Guid.Empty ? throw new NewsException(NewsError.InvalidInput) : new(time, id);
        }
        catch (Exception ex) when (ex is FormatException or ArgumentOutOfRangeException)
        {
            throw new NewsException(NewsError.InvalidInput);
        }
    }
}
