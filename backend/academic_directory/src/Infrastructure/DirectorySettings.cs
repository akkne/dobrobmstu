namespace AcademicDirectory.Infrastructure;

public sealed class DirectorySettings
{
    public string SchedulingBaseUrl { get; set; } = "";
    public string Database { get; set; } = "";
    public string BootstrapServers { get; set; } = "";
    public string Redis { get; set; } = "";
    public string SsoBaseUrl { get; set; } = "";

    public static bool IsHttpOrigin(string value) =>
        Uri.TryCreate(value, UriKind.Absolute, out var uri) && (uri.Scheme == "http" || uri.Scheme == "https") &&
        uri.UserInfo.Length == 0 && uri.AbsolutePath == "/" && uri.Query.Length == 0 && uri.Fragment.Length == 0;
}
