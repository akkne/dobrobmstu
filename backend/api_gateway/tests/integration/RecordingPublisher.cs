using ApiGateway.Messenger;

namespace ApiGateway.Tests.Integration;

internal sealed class RecordingPublisher : ICommandPublisher
{
    internal List<MessengerCommand> Commands { get; } = [];

    public Task PublishAsync(MessengerCommand command, CancellationToken cancellationToken)
    {
        Commands.Add(command);
        return Task.CompletedTask;
    }
}
