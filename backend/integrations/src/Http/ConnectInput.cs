using Integrations.Domain;

namespace Integrations.Http;

internal sealed class ConnectInput
{
    public string? Email { get; init; }
    public string? AppSpecificPassword { get; init; }
    public SyncDirection RequestedDirection { get; init; }
    public string? RedirectPath { get; init; }
}
