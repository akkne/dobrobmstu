using Messenger.Domain;
using MongoDB.Bson.Serialization.Attributes;

namespace Messenger.Storage;

internal sealed record CommandReceipt(
    [property: BsonId] string Id,
    [property: BsonElement("actorId")] string ActorId,
    [property: BsonElement("operationKey"), BsonIgnoreIfNull] string? OperationKey,
    [property: BsonElement("fingerprint")] string? Fingerprint,
    [property: BsonElement("status")] string Status,
    [property: BsonElement("resourceId")] string? ResourceId,
    [property: BsonElement("code")] string? Code)
{
    public CommandResult ToResult() => new(Id, Status, ResourceId, Code);
}
