namespace Integrations.Application;

internal sealed record OAuthStart(Uri AuthorizationUrl, DateTimeOffset ExpiresAt);
