namespace ApiGateway.Messenger;

public interface ICommandPublisher
{
    Task PublishAsync(MessengerCommand command, CancellationToken cancellationToken);
}
