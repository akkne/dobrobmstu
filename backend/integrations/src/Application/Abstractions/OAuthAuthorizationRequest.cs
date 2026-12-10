using Integrations.Domain;

namespace Integrations.Application.Abstractions;

public sealed class OAuthAuthorizationRequest(Uri redirectUri, string state, string codeChallenge, SyncDirection direction)
{
    public Uri RedirectUri { get; } = redirectUri;
    public string State { get; } = state;
    public string CodeChallenge { get; } = codeChallenge;
    public SyncDirection Direction { get; } = direction;
}
