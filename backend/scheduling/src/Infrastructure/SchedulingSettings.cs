namespace Scheduling.Infrastructure;

internal sealed class SchedulingSettings
{
    public string Database { get; set; } = "";
    public string Kafka { get; set; } = "";
    public string Redis { get; set; } = "";
    public Uri? Sso { get; set; }
    public Uri? Directory { get; set; }

    internal static Uri? Origin(string? raw) =>
        Uri.TryCreate(raw, UriKind.Absolute, out var address) && address.Scheme is "http" or "https" &&
        address.UserInfo.Length == 0 && address.PathAndQuery == "/" && address.Fragment.Length == 0 ? address : null;
}
