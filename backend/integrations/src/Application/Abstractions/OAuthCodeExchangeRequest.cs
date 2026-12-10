namespace Integrations.Application.Abstractions;

public sealed class OAuthCodeExchangeRequest(Uri redirectUri, string code, string codeVerifier)
{
    public Uri RedirectUri { get; } = redirectUri;
    public string Code { get; } = code;
    public string CodeVerifier { get; } = codeVerifier;
}
