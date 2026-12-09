using Npgsql;

namespace News.Configuration;

internal sealed class NewsOptions
{
    [ConfigurationKeyName("NEWS_DB_CONNECTION")]
    public string? Connection { get; set; }
    [ConfigurationKeyName("NEWS_SSO_ORIGIN")]
    public string SsoOrigin { get; set; } = "http://127.0.0.1:8001";
    [ConfigurationKeyName("NEWS_PORTAL_ORIGIN")]
    public string PortalOrigin { get; set; } = "http://127.0.0.1:8000";

    public bool HasDatabase()
    {
        if (string.IsNullOrWhiteSpace(Connection))
            return false;
        try
        {
            var connection = new NpgsqlConnectionStringBuilder(Connection);
            return !string.IsNullOrWhiteSpace(connection.Host) && !string.IsNullOrWhiteSpace(connection.Database);
        }
        catch (ArgumentException)
        {
            return false;
        }
    }

    public static bool IsOrigin(string? raw) =>
        Uri.TryCreate(raw, UriKind.Absolute, out var address) &&
        address.Scheme is "http" or "https" && address.AbsolutePath == "/" &&
        address.UserInfo.Length == 0 && address.Query.Length == 0 && address.Fragment.Length == 0;
}
