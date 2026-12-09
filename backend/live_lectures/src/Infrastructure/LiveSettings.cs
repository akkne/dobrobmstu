namespace LiveLectures;

public sealed record LiveSettings(string Connection, Uri Sso, Uri Portal, byte[] SigningKey)
{
    public static LiveSettings Load(IConfiguration config)
    {
        static Uri Origin(string? raw, string key) =>
            Uri.TryCreate(raw, UriKind.Absolute, out var uri) && (uri.Scheme == "https" || uri.Scheme == "http" && (uri.IsLoopback || key == "LIVE_SSO_ORIGIN"))
            && uri.PathAndQuery == "/" && uri.Fragment == "" && uri.UserInfo == "" ? uri : throw new InvalidOperationException(key);
        var key = new byte[256];
        if (!Convert.TryFromBase64String(config["LIVE_SIGNING_KEY"] ?? "", key, out var count) || count < 32)
            throw new InvalidOperationException("LIVE_SIGNING_KEY");
        return new(config["LIVE_DB_CONNECTION"] ?? throw new InvalidOperationException("LIVE_DB_CONNECTION"),
            Origin(config["LIVE_SSO_ORIGIN"], "LIVE_SSO_ORIGIN"), Origin(config["LIVE_PORTAL_ORIGIN"], "LIVE_PORTAL_ORIGIN"), key[..count]);
    }
}
