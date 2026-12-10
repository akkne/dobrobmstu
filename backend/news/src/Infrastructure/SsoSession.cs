using System.Net;
using System.Net.Http.Headers;
using System.Text.Json;
using Microsoft.Extensions.Options;
using News.Application;
using News.Configuration;
using News.Domain;

namespace News.Infrastructure;

internal sealed class SsoSession(HttpClient client, IOptions<NewsOptions> options)
{
    public const string Cookie = "__Host-sso";
    public const string Bearer = "Bearer";

    public async Task<Guid> RequireAdminAsync(SessionCredential credential, CancellationToken ct)
    {
        using var request = new HttpRequestMessage(HttpMethod.Get, new Uri(new Uri(options.Value.SsoOrigin), "/api/v1/users/me"));
        if (credential.IsCookie)
            request.Headers.Add("Cookie", $"{Cookie}={Uri.EscapeDataString(credential.Token)}");
        else
            request.Headers.Authorization = new AuthenticationHeaderValue(Bearer, credential.Token);

        try
        {
            using var response = await client.SendAsync(request, ct);
            if (response.StatusCode is HttpStatusCode.Unauthorized or HttpStatusCode.Forbidden)
                throw new NewsException(NewsError.Unauthorized);
            if (!response.IsSuccessStatusCode)
                throw new NewsException(NewsError.IdentityUnavailable);

            var profile = await response.Content.ReadFromJsonAsync<SsoProfile>(ct);
            if (profile is null || profile.Id == Guid.Empty || profile.Role is not ("admin" or "student" or "teacher"))
                throw new NewsException(NewsError.IdentityUnavailable);
            if (profile.Disabled)
                throw new NewsException(NewsError.Unauthorized);
            if (profile.Role != "admin")
                throw new NewsException(NewsError.Forbidden);
            return profile.Id;
        }
        catch (Exception ex) when (ex is HttpRequestException or JsonException ||
            ex is OperationCanceledException && !ct.IsCancellationRequested)
        {
            throw new NewsException(NewsError.IdentityUnavailable);
        }
    }
}
