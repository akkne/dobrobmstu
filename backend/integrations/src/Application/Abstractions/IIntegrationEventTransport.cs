namespace Integrations.Application.Abstractions;

internal interface IIntegrationEventTransport
{
    Task SendAsync(string topic, string key, string json, CancellationToken cancellationToken);
}
