using Messenger.Domain;
using MongoDB.Bson.Serialization.Attributes;

namespace Messenger.Storage;

internal sealed record ConversationDocument(
    [property: BsonId] string Id,
    [property: BsonElement("memberIds")] string[] MemberIds,
    [property: BsonElement("createdBy")] string CreatedBy,
    [property: BsonElement("createdAt")] DateTime CreatedAt,
    [property: BsonElement("lastSeq")] long LastSeq)
{
    public ConversationView ToView() => new(Id, MemberIds, CreatedAt, LastSeq);
}
