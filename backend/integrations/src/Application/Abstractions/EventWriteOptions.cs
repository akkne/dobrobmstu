namespace Integrations.Application.Abstractions;

public sealed record EventWriteOptions(Guid TargetId, Guid OperationId, Guid IntegrationEntityId);
