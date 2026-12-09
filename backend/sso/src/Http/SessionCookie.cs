namespace Sso.Http;

internal static class SessionCookie
{
    internal const string Name = "__Host-sso";
    internal const string BearerScheme = "Bearer";

    internal static CookieOptions Options() => new()
    {
        HttpOnly = true,
        Secure = true,
        SameSite = SameSiteMode.Strict,
        Path = "/"
    };
}
