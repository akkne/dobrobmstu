using System.Globalization;
using System.Text;
using System.Text.Json.Nodes;

namespace LiveLectures.Media;

internal sealed record AudioDescription(string Type, string Sdp)
{
    internal JsonObject ToJanus() => new() { ["type"] = Type, ["sdp"] = Sdp, ["trickle"] = false };

    internal void Validate(bool publishing)
    {
        if (Type != (publishing ? "offer" : "answer") || string.IsNullOrEmpty(Sdp))
            throw new LiveException(400, "invalid_input");
        if (Encoding.UTF8.GetByteCount(Sdp) > 65536) throw new LiveException(413, "payload_too_large");

        var lines = Sdp.Replace("\r\n", "\n").Split('\n', StringSplitOptions.RemoveEmptyEntries);
        if (lines.Length == 0 || lines[0] != "v=0" || lines.Any(line => line.Contains('\r') || line.Contains('\0')))
            throw new LiveException(400, "invalid_input");
        var media = Array.FindIndex(lines, line => line.StartsWith("m=", StringComparison.Ordinal));
        if (media < 0) throw new LiveException(400, "unsupported_media");

        var profile = lines[media].Split(' ', StringSplitOptions.RemoveEmptyEntries);
        var attributes = lines[(media + 1)..];
        if (profile.Length < 4 || profile[0] != "m=audio" || profile[2] != "UDP/TLS/RTP/SAVPF" ||
            !ushort.TryParse(profile[1], NumberStyles.None, CultureInfo.InvariantCulture, out var port) || port == 0 ||
            attributes.Any(line => line.StartsWith("m=", StringComparison.Ordinal)))
            throw new LiveException(400, "unsupported_media");
        var directions = lines.Where(line => line is "a=sendonly" or "a=recvonly" or "a=sendrecv" or "a=inactive").ToArray();
        if (directions.Length != 1 || directions[0] != (publishing ? "a=sendonly" : "a=recvonly"))
            throw new LiveException(400, "unsupported_media");

        var codecs = attributes.Where(line => line.StartsWith("a=rtpmap:", StringComparison.Ordinal))
            .Select(line => line[9..].Split(' ', StringSplitOptions.RemoveEmptyEntries));
        if (!codecs.Any(codec => codec.Length == 2 && profile.Skip(3).Contains(codec[0]) &&
            string.Equals(codec[1], "opus/48000/2", StringComparison.OrdinalIgnoreCase)))
            throw new LiveException(400, "unsupported_media");
        if (attributes.Where(line => line.StartsWith("a=ssrc:", StringComparison.Ordinal)).Select(line => line.Split(' ')[0]).Distinct().Skip(1).Any() ||
            attributes.Count(line => line.StartsWith("a=msid:", StringComparison.Ordinal)) > 1 ||
            attributes.Any(line => line.StartsWith("a=simulcast:", StringComparison.Ordinal) || line.StartsWith("a=rid:", StringComparison.Ordinal)))
            throw new LiveException(400, "unsupported_media");
    }
}
