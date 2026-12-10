namespace Messenger.Domain;

public sealed record ConversationView(string Id, string[] MemberIds, DateTimeOffset CreatedAt, long LastSeq);
