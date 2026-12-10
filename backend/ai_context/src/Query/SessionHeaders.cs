using System.Net.Http.Headers;

namespace AiContext.Query;

public sealed record SessionHeaders(AuthenticationHeaderValue? Authorization, string? Cookie)
{
    public const string CookieName = "__Host-sso";

    public static SessionHeaders From(HttpRequest request)
    {
        AuthenticationHeaderValue? authorization = null;
        if (request.Headers.Authorization.Count > 0 &&
            (request.Headers.Authorization.Count != 1 || !AuthenticationHeaderValue.TryParse(request.Headers.Authorization[0], out authorization)
            || !authorization.Scheme.Equals("Bearer", StringComparison.OrdinalIgnoreCase) || string.IsNullOrEmpty(authorization.Parameter)))
            throw new QueryFailure(401, "unauthorized");
        request.Cookies.TryGetValue(CookieName, out var cookie);
        if (cookie != null && (cookie.Length is 0 or > 8192 || !cookie.All(c => char.IsAsciiLetterOrDigit(c) || "-._~+/=".Contains(c))))
            throw new QueryFailure(401, "unauthorized");
        if (cookie == null && authorization == null) throw new QueryFailure(401, "unauthorized");
        return new(authorization, cookie);
    }

    public void Apply(HttpRequestMessage message)
    {
        message.Headers.Authorization = Authorization;
        if (Cookie != null) message.Headers.Add("Cookie", $"{CookieName}={Cookie}");
    }
}
