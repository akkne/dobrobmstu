namespace Integrations.Application.Abstractions;

public sealed class WebhookNotification(Guid channelId, string resourceId, string verifier, long messageNumber)
{
    public Guid ChannelId { get; } = channelId;
    public string ResourceId { get; } = resourceId;
    public string Verifier { get; } = verifier;
    public long MessageNumber { get; } = messageNumber;
}
