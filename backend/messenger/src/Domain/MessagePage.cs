namespace Messenger.Domain;

public sealed record MessagePage(IReadOnlyList<MessageView> Items, long? NextCursor);
