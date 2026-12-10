using Integrations.Application.Abstractions;

namespace Integrations.Domain;

public sealed class IntegrationConnection
{
    public Guid Id { get; init; }
    public Guid OwnerAccountId { get; init; }
    public string ProviderKey { get; init; } = "";
    public ProviderCategory Category { get; init; }
    public string ExternalAccountId { get; init; } = "";
    public string ExternalAccountLabel { get; set; } = "";
    public ConnectionStatus Status { get; private set; }
    public string[] GrantedScopes { get; set; } = [];
    public DateTimeOffset? LastHealthCheckAt { get; set; }
    public string? LastErrorCode { get; set; }
    public uint RowVersion { get; private set; }
    public DateTimeOffset CreatedAt { get; init; }
    public DateTimeOffset UpdatedAt { get; private set; }

    public bool TryTransition(ConnectionStatus next, DateTimeOffset now)
    {
        if (Status == next)
        {
            return true;
        }

        if (!ConnectionLifecycle.CanTransition(Status, next))
        {
            return false;
        }

        Status = next;
        UpdatedAt = now;
        return true;
    }
}
