using System.Text.Json.Serialization;

namespace ApiGateway.Messenger;

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
internal sealed record CreateConversationRequest(Guid[]? MemberIds);
