namespace Messenger.Domain;

public interface IMessengerStore
{
    Task InitializeAsync(CancellationToken cancellationToken);
    Task<string[]> ApplyAsync(MessengerCommand command, CancellationToken cancellationToken);
    Task<IReadOnlyList<ConversationView>> ListAsync(string actorId, CancellationToken cancellationToken);
    Task<MessagePage?> HistoryAsync(string actorId, string conversationId, long? cursor, int limit, CancellationToken cancellationToken);
    Task<CommandResult?> ResultAsync(string actorId, string commandId, CancellationToken cancellationToken);
    Task<long> MessageCountAsync(CancellationToken cancellationToken);
}
