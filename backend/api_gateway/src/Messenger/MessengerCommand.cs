using System.Security.Cryptography;
using System.Text.Json;

namespace ApiGateway.Messenger;

public sealed record MessengerCommand(
    Guid CommandId, string Type, Guid ActorId, Guid ConversationId, Guid? ClientMessageId,
    Guid[]? MemberIds, string? Text, string IdempotencyKey)
{
    private const string CreateType = "createConversation";
    private const string SendType = "sendMessage";

    internal static MessengerCommand Create(Guid actorId, string? key, Guid[]? requested)
    {
        if (key is not { Length: >= 1 and <= 128 } || key.Any(ch => ch < '!' || ch > '~')
            || requested is not { Length: >= 1 and <= 100 } || requested.Contains(Guid.Empty))
            throw MessengerFailure.InvalidInput();

        var members = requested.Append(actorId).Distinct().Order().ToArray();
        if (members.Length is < 2 or > 100) throw MessengerFailure.InvalidInput();

        var conversationId = StableId(new { type = CreateType, actorId, key });
        var commandId = StableId(new { type = CreateType, actorId, key, members });
        return new(commandId, CreateType, actorId, conversationId, null, members, null, key);
    }

    internal static MessengerCommand Send(Guid actorId, string conversation, string clientMessage, string? text)
    {
        if (!Guid.TryParseExact(conversation, "D", out var conversationId) || conversationId == Guid.Empty
            || !Guid.TryParseExact(clientMessage, "D", out var clientMessageId) || clientMessageId == Guid.Empty
            || string.IsNullOrWhiteSpace(text) || text.Length > 4000)
            throw MessengerFailure.InvalidInput();

        var commandId = StableId(new { type = SendType, actorId, conversationId, clientMessageId, text });
        return new(commandId, SendType, actorId, conversationId, clientMessageId, null, text, clientMessageId.ToString());
    }

    private static Guid StableId<T>(T identity)
    {
        var bytes = SHA256.HashData(JsonSerializer.SerializeToUtf8Bytes(identity));
        bytes[6] = (byte)((bytes[6] & 0x0f) | 0x80);
        bytes[8] = (byte)((bytes[8] & 0x3f) | 0x80);
        return new Guid(bytes.AsSpan(0, 16), bigEndian: true);
    }
}
