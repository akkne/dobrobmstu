namespace Integrations.Application.Abstractions;

public sealed record WebhookSubscription(Guid ChannelId, string ResourceId, DateTimeOffset ExpiresAt);
