using System.Net;
using System.Net.Http.Headers;
using System.Text.Json;
using Integrations.Application;

namespace Integrations.Http;

internal sealed class SsoIdentityClient(IHttpClientFactory factory, IConfiguration configuration)
{
    internal const string ClientName = "integration-sso";

    internal async Task<Guid> AuthenticateAsync(HttpContext context)
    {
        var requestHeaders = context.Request.Headers;
        var hasAuth = requestHeaders.TryGetValue("Authorization", out var bearer);
        if (!SameSite(context) || hasAuth && (bearer.Count != 1
            || !AuthenticationHeaderValue.TryParse(bearer[0], out var header)
            || !header.Scheme.Equals("Bearer", StringComparison.OrdinalIgnoreCase) || header.Parameter is not { Length: > 0 and <= 256 }))
        {
            throw Error(IntegrationErrorCategory.Unauthenticated);
        }

        var token = context.Request.Cookies["__Host-sso"];
        if (!hasAuth && (token is null || token.Length is 0 or > 256 || token.Any(character => !char.IsAsciiLetterOrDigit(character)
            && character is not ('_' or '-'))))
        {
            throw Error(IntegrationErrorCategory.Unauthenticated);
        }

        if (!Uri.TryCreate(configuration["INTEGRATIONS_SSO_BASE_URL"] ?? "http://sso:8080", UriKind.Absolute, out var origin)
            || origin.Scheme is not ("http" or "https") || origin.UserInfo.Length != 0 || origin.PathAndQuery != "/" || origin.Fragment.Length != 0)
        {
            throw Error(IntegrationErrorCategory.ProviderUnavailable);
        }

        using var request = new HttpRequestMessage(HttpMethod.Get, new Uri(origin, "/api/v1/users/me"));
        if (hasAuth)
        {
            request.Headers.TryAddWithoutValidation("Authorization", bearer[0]);
        }
        else
        {
            request.Headers.TryAddWithoutValidation("Cookie", $"__Host-sso={token}");
        }

        try
        {
            using var client = factory.CreateClient(ClientName);
            using var response = await client.SendAsync(request, context.RequestAborted);
            if (response.StatusCode is HttpStatusCode.Unauthorized or HttpStatusCode.Forbidden)
            {
                throw Error(IntegrationErrorCategory.Unauthenticated);
            }
            if (!response.IsSuccessStatusCode)
            {
                throw Error(IntegrationErrorCategory.ProviderUnavailable);
            }

            using var body = JsonDocument.Parse(await response.Content.ReadAsByteArrayAsync(context.RequestAborted));
            if (!body.RootElement.TryGetProperty("id", out var id) || !id.TryGetGuid(out var owner)
                || !body.RootElement.TryGetProperty("role", out var role) || role.GetString() is not ("student" or "teacher" or "admin"))
            {
                throw Error(IntegrationErrorCategory.Unauthenticated);
            }
            return owner;
        }
        catch (Exception exception) when (exception is HttpRequestException or JsonException or InvalidOperationException
            || exception is OperationCanceledException && !context.RequestAborted.IsCancellationRequested)
        {
            throw Error(IntegrationErrorCategory.ProviderUnavailable);
        }
    }

    private static bool SameSite(HttpContext context)
    {
        if (HttpMethods.IsGet(context.Request.Method) || HttpMethods.IsHead(context.Request.Method))
        {
            return true;
        }

        return context.Request.Headers["Sec-Fetch-Site"].ToString() is not ("cross-site" or "same-site");
    }

    private static IntegrationException Error(IntegrationErrorCategory category) => new(new(category));
}
