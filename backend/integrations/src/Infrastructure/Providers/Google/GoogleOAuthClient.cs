using System.Net;
using System.Net.Http.Headers;
using System.Text.Json;
using Integrations.Application;
using Integrations.Application.Abstractions;
using Integrations.Domain;
using Microsoft.AspNetCore.WebUtilities;

namespace Integrations.Infrastructure.Providers.Google;

internal sealed class GoogleOAuthClient(ProviderHttp http, IConfiguration configuration, TimeProvider timeProvider)
{
    internal const string CalendarListScope = "https://www.googleapis.com/auth/calendar.calendarlist.readonly";
    internal const string ReadScope = "https://www.googleapis.com/auth/calendar.events.readonly";
    internal const string WriteScope = "https://www.googleapis.com/auth/calendar.events";
    private const string AuthUrl = "https://accounts.google.com/o/oauth2/v2/auth";
    private const string TokenUrl = "https://oauth2.googleapis.com/token";

    internal Uri BuildAuthorizationUrl(OAuthAuthorizationRequest request)
    {
        var scope = request.Direction == SyncDirection.ImportOnly ? ReadScope : WriteScope;
        return new Uri(QueryHelpers.AddQueryString(AuthUrl, new Dictionary<string, string?>
        {
            ["client_id"] = RequiredSetting("GOOGLE_OAUTH_CLIENT_ID"),
            ["redirect_uri"] = request.RedirectUri.AbsoluteUri,
            ["response_type"] = "code",
            ["access_type"] = "offline",
            ["prompt"] = "consent select_account",
            ["include_granted_scopes"] = "true",
            ["scope"] = $"openid email {CalendarListScope} {scope}",
            ["state"] = request.State,
            ["code_challenge"] = request.CodeChallenge,
            ["code_challenge_method"] = "S256"
        }));
    }

    internal async Task<(string Id, string Label, DecryptedCredentials Credentials)> ExchangeAsync(
        OAuthCodeExchangeRequest request, CancellationToken cancellationToken)
    {
        var credentials = await GrantAsync(new()
        {
            ["grant_type"] = "authorization_code",
            ["code"] = request.Code,
            ["redirect_uri"] = request.RedirectUri.AbsoluteUri,
            ["code_verifier"] = request.CodeVerifier
        }, null, cancellationToken);

        using var profile = new HttpRequestMessage(HttpMethod.Get, "https://openidconnect.googleapis.com/v1/userinfo");
        profile.Headers.Authorization = new AuthenticationHeaderValue("Bearer", credentials.AccessToken);
        using var response = await http.SendAsync(profile, cancellationToken);
        if (!response.IsSuccessStatusCode)
        {
            throw http.MapError(response);
        }

        using var document = await http.ReadJsonAsync(response, cancellationToken);
        return (document.RootElement.RequiredText("sub"), document.RootElement.Text("email") ?? "Google Calendar", credentials);
    }

    internal Task<DecryptedCredentials> RefreshAsync(DecryptedCredentials previous, CancellationToken cancellationToken) =>
        GrantAsync(new()
        {
            ["grant_type"] = "refresh_token",
            ["refresh_token"] = previous.RefreshToken ?? throw ProviderHttp.Error(IntegrationErrorCategory.ReauthorizationRequired)
        }, previous, cancellationToken);

    internal async Task RevokeAsync(DecryptedCredentials credentials, CancellationToken cancellationToken)
    {
        var token = credentials.RefreshToken ?? credentials.AccessToken;
        if (token is null)
        {
            return;
        }

        using var request = new HttpRequestMessage(HttpMethod.Post, "https://oauth2.googleapis.com/revoke")
        {
            Content = new FormUrlEncodedContent(new Dictionary<string, string> { ["token"] = token })
        };
        using var response = await http.SendAsync(request, cancellationToken);
        if (!response.IsSuccessStatusCode)
        {
            using var details = await http.ReadJsonAsync(response, cancellationToken);
            if (response.StatusCode != HttpStatusCode.BadRequest || details.RootElement.Text("error") != "invalid_token")
            {
                throw http.MapError(response);
            }
        }
    }

    private async Task<DecryptedCredentials> GrantAsync(Dictionary<string, string> grant, DecryptedCredentials? previous,
        CancellationToken cancellationToken)
    {
        grant["client_id"] = RequiredSetting("GOOGLE_OAUTH_CLIENT_ID");
        grant["client_secret"] = RequiredSetting("GOOGLE_OAUTH_CLIENT_SECRET");
        using var request = new HttpRequestMessage(HttpMethod.Post, TokenUrl) { Content = new FormUrlEncodedContent(grant) };
        using var response = await http.SendAsync(request, cancellationToken);
        if (!response.IsSuccessStatusCode)
        {
            if (response.StatusCode == HttpStatusCode.BadRequest)
            {
                using var problem = await http.ReadJsonAsync(response, cancellationToken);
                if (problem.RootElement.Text("error") == "invalid_grant")
                {
                    throw ProviderHttp.Error(IntegrationErrorCategory.ReauthorizationRequired);
                }
            }

            throw http.MapError(response);
        }

        using var document = await http.ReadJsonAsync(response, cancellationToken);
        var body = document.RootElement;
        var expires = body.Get("expires_in");
        if (expires.ValueKind != JsonValueKind.Number || !expires.TryGetInt32(out var seconds) || seconds is <= 0 or > 86400
            || !string.Equals(body.Text("token_type"), "Bearer", StringComparison.OrdinalIgnoreCase))
        {
            throw ProviderHttp.Error(IntegrationErrorCategory.InvalidProviderResponse);
        }

        var scopes = body.Text("scope")?.Split(' ', StringSplitOptions.RemoveEmptyEntries) ?? previous?.Scopes.ToArray() ?? [];
        if (!scopes.Contains(CalendarListScope) || !(scopes.Contains(ReadScope) || scopes.Contains(WriteScope)))
        {
            throw ProviderHttp.Error(IntegrationErrorCategory.PermissionDenied);
        }

        return new DecryptedCredentials
        {
            AccessToken = body.RequiredText("access_token"),
            RefreshToken = body.Text("refresh_token") ?? previous?.RefreshToken
                ?? throw ProviderHttp.Error(IntegrationErrorCategory.ReauthorizationRequired),
            ExpiresAt = timeProvider.GetUtcNow().AddSeconds(seconds),
            Scopes = scopes
        };
    }

    private string RequiredSetting(string key) => configuration[key] is { Length: > 0 } value ? value
        : throw ProviderHttp.Error(IntegrationErrorCategory.ProviderUnavailable);
}
