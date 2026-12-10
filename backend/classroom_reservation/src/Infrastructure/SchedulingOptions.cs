namespace ClassroomReservation.Infrastructure;

public sealed class SchedulingOptions
{
    public string BaseUrl { get; set; } = "";

    public static bool IsOrigin(string? address) =>
        Uri.TryCreate(address, UriKind.Absolute, out var uri)
        && uri.Scheme is "http" or "https" && uri.Host.Length > 0
        && uri.AbsolutePath == "/" && uri.UserInfo.Length == 0
        && uri.Query.Length == 0 && uri.Fragment.Length == 0;
}
