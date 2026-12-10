namespace Integrations.Application.Abstractions;

public interface IWebhookCapableProvider : IIntegrationProvider
{
    Task<WebhookSubscription> SubscribeAsync(DecryptedCredentials credentials, ExternalCalendar calendar,
        Guid channelId, Uri callbackUrl, string verifier, CancellationToken cancellationToken);

    Task UnsubscribeAsync(DecryptedCredentials credentials, WebhookSubscription subscription,
        CancellationToken cancellationToken);

    WebhookNotification? ParseNotification(IReadOnlyDictionary<string, string> headers);
}
