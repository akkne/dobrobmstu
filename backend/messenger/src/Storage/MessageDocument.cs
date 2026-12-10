using Messenger.Domain;
using MongoDB.Bson.Serialization.Attributes;

namespace Messenger.Storage;

internal sealed record MessageDocument(
    [property: BsonId] string Id,
    [property: BsonElement("conversationId")] string ConversationId,
    [property: BsonElement("seq")] long Seq,
    [property: BsonElement("authorId")] string AuthorId,
    [property: BsonElement("clientMessageId")] string ClientMessageId,
    [property: BsonElement("text")] string Text,
    [property: BsonElement("sentAt")] DateTime SentAt)
{
    public MessageView ToView() => new(Id, ConversationId, Seq, AuthorId, ClientMessageId, Text, SentAt);
}
