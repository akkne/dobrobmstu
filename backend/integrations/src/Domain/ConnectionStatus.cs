namespace Integrations.Domain;

public enum ConnectionStatus
{
    Validating,
    Connected,
    Paused,
    ReauthorizationRequired,
    Disconnecting,
    Disconnected
}
