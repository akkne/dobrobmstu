namespace LiveLectures.Media;

internal sealed class MediaOptions
{
    public string Janus { get; set; } = "http://janus:8088/janus";
    public string JanusAdmin { get; set; } = "http://janus:7088/admin";
    public string TurnHost { get; set; } = "127.0.0.1";
    public string? TurnTlsHost { get; set; }
    public string TurnSecret { get; set; } = "";
}
