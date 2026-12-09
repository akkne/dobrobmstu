namespace Messenger.Domain;

public sealed record MessageView(
    string Id, string ConversationId, long Seq, string AuthorId, string ClientMessageId,
    string Text, DateTimeOffset SentAt);
