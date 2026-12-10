namespace Messenger.Domain;

public sealed record MessengerCommand(
    string CommandId,
    string Type,
    string ActorId,
    string? ConversationId,
    string? ClientMessageId,
    string[]? MemberIds,
    string? Text,
    string? IdempotencyKey);
