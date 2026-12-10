namespace Integrations.Http;

internal sealed record ConnectReply(Guid? ConnectionId, Uri? AuthorizationUrl, DateTimeOffset? ExpiresAt,
    string? BrowserBinding);
