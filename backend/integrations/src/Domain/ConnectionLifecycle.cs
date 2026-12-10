namespace Integrations.Domain;

public static class ConnectionLifecycle
{
    public static bool CanTransition(ConnectionStatus current, ConnectionStatus next) =>
        (current, next) switch
        {
            (ConnectionStatus.Validating, ConnectionStatus.Connected or ConnectionStatus.ReauthorizationRequired) => true,
            (ConnectionStatus.Connected, ConnectionStatus.Paused or ConnectionStatus.ReauthorizationRequired) => true,
            (ConnectionStatus.Paused, ConnectionStatus.Connected or ConnectionStatus.ReauthorizationRequired) => true,
            (ConnectionStatus.ReauthorizationRequired, ConnectionStatus.Connected) => true,
            (ConnectionStatus.Disconnecting, ConnectionStatus.Disconnected) => true,
            (_, ConnectionStatus.Disconnecting) => current is not ConnectionStatus.Disconnecting and not ConnectionStatus.Disconnected,
            _ => false
        };

    public static bool AllowsSynchronization(ConnectionStatus status) => status == ConnectionStatus.Connected;
}
