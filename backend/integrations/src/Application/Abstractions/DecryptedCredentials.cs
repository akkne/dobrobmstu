namespace Integrations.Application.Abstractions;

public sealed class DecryptedCredentials
{
    public string? AccountName { get; init; }
    public string? AccessToken { get; init; }
    public string? RefreshToken { get; init; }
    public DateTimeOffset? ExpiresAt { get; init; }
    public string? AppSpecificPassword { get; init; }
    public Uri? PrincipalUrl { get; init; }
    public IReadOnlyList<string> Scopes { get; init; } = [];
}
