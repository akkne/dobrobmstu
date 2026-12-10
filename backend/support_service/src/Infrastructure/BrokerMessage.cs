namespace SupportService.Infrastructure;

internal sealed record BrokerMessage(Guid EventId, int Attempt);
