namespace Integrations.Application;

internal sealed record OAuthResult(string RedirectPath, Guid? ConnectionId);
