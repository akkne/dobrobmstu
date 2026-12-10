using System.Net;
using System.Net.Http.Headers;
using System.Security.Cryptography;
using System.Text;
using AiContext.Application;

namespace AiContext.Http;

internal sealed class ContextIdentity(HttpClient sso, ServiceToken token)
{
    private sealed record Profile(Guid Id, string Role, bool? Disabled);

    internal async Task<Guid> ResolveAsync(HttpRequest request, CancellationToken ct)
    {
        if (!request.Headers.TryGetValue("X-AI-Context-Token", out var presented) || presented.Count != 1 ||
            presented[0] is not { Length: <= 256 } candidate || !token.Matches(candidate))
            throw new ContextError("service_unauthorized", 401);

        using var lookup = new HttpRequestMessage(HttpMethod.Get, "/api/v1/users/me");
        if (request.Headers.TryGetValue("Authorization", out var authorization))
        {
            if (authorization.Count != 1 || authorization[0] is not { Length: <= 4096 } value ||
                !AuthenticationHeaderValue.TryParse(value, out var header) ||
                !header.Scheme.Equals("Bearer", StringComparison.OrdinalIgnoreCase) || string.IsNullOrWhiteSpace(header.Parameter))
                throw new ContextError("unauthorized", 401);
            lookup.Headers.Authorization = header;
        }
        else if (request.Cookies["__Host-sso"] is { Length: > 0 and <= 4096 } cookie &&
            cookie.All(c => c is > ' ' and <= '~' and not (';' or ',')))
            lookup.Headers.TryAddWithoutValidation("Cookie", "__Host-sso=" + cookie);
        else
            throw new ContextError("unauthorized", 401);

        try
        {
            using var response = await sso.SendAsync(lookup, ct);
            if (response.StatusCode is HttpStatusCode.Unauthorized or HttpStatusCode.Forbidden)
                throw new ContextError("unauthorized", 401);
            response.EnsureSuccessStatusCode();
            var profile = await response.Content.ReadFromJsonAsync<Profile>(ct);
            if (profile is not { Disabled: false, Role: "student" or "teacher" or "admin" } || profile.Id == Guid.Empty)
                throw new ContextError("unauthorized", 401);
            return profile.Id;
        }
        catch (Exception error) when (error is HttpRequestException or System.Text.Json.JsonException ||
            error is OperationCanceledException && !ct.IsCancellationRequested)
        {
            throw new ContextError("sso_unavailable");
        }
    }
}

internal sealed class ServiceToken(string secret)
{
    private readonly byte[] _hash = SHA256.HashData(Encoding.UTF8.GetBytes(secret));
    internal bool Matches(string candidate) =>
        CryptographicOperations.FixedTimeEquals(_hash, SHA256.HashData(Encoding.UTF8.GetBytes(candidate)));
}
