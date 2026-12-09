using System.Net;
using System.Net.Http.Headers;
using System.Text.Json;

namespace LiveLectures;

public sealed class LiveIdentity(HttpClient client, LiveSettings settings)
{
    public async Task<LiveProfile> ReadAsync(HttpRequest request, CancellationToken cancellationToken)
    {
        using var remote = new HttpRequestMessage(HttpMethod.Get, new Uri(settings.Sso, "/api/v1/users/me"));
        if (request.Headers.ContainsKey("Authorization"))
        {
            if (!AuthenticationHeaderValue.TryParse(request.Headers.Authorization, out var auth) ||
                !auth.Scheme.Equals("Bearer", StringComparison.OrdinalIgnoreCase) || string.IsNullOrWhiteSpace(auth.Parameter))
                throw new LiveException(401, "unauthorized");
            remote.Headers.Authorization = auth;
        }
        else if (request.Cookies.TryGetValue("__Host-sso", out var cookie) && cookie.Length > 0)
        {
            if (!HttpMethods.IsGet(request.Method) && request.Headers.Origin.ToString() != settings.Portal.GetLeftPart(UriPartial.Authority))
                throw new LiveException(403, "forbidden");
            remote.Headers.Add("Cookie", $"__Host-sso={Uri.EscapeDataString(cookie)}");
        }
        else throw new LiveException(401, "unauthorized");

        try
        {
            using var response = await client.SendAsync(remote, cancellationToken);
            if (response.StatusCode is HttpStatusCode.Unauthorized or HttpStatusCode.Forbidden)
                throw new LiveException(401, "unauthorized");
            if (!response.IsSuccessStatusCode) throw new LiveException(503, "identity_unavailable");
            var user = await response.Content.ReadFromJsonAsync<LiveProfile>(cancellationToken);
            if (user is null || user.Id == Guid.Empty || string.IsNullOrWhiteSpace(user.DisplayName) || user.Role is not ("teacher" or "student" or "admin"))
                throw new LiveException(503, "identity_unavailable");
            return user.Disabled ? throw new LiveException(401, "unauthorized") : user;
        }
        catch (Exception ex) when (ex is HttpRequestException or JsonException || ex is OperationCanceledException && !cancellationToken.IsCancellationRequested)
        {
            throw new LiveException(503, "identity_unavailable");
        }
    }
}
