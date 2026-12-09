using System.Security.Cryptography;
using System.Text;

namespace Messenger.Domain;

public static class CommandRules
{
    public const string Create = "createConversation";
    public const string Send = "sendMessage";

    public static bool IsValidEnvelope(MessengerCommand command) =>
        IsId(command.CommandId) && IsId(command.ActorId);

    public static bool IsValid(MessengerCommand command)
    {
        if (!IsValidEnvelope(command) || !IsId(command.ConversationId))
        {
            return false;
        }

        return command.Type switch
        {
            Create => command.MemberIds is { Length: >= 2 and <= 100 } members
                && members.All(IsId)
                && members.SequenceEqual(members.Distinct().Order(StringComparer.Ordinal))
                && members.Contains(command.ActorId)
                && command.IdempotencyKey is { Length: >= 1 and <= 128 } key
                && key.All(c => c is >= '!' and <= '~')
                && command.Text is null && command.ClientMessageId is null,
            Send => IsId(command.ClientMessageId) && command.IdempotencyKey == command.ClientMessageId
                && command.MemberIds is null && command.Text is { Length: <= 4000 } text
                && !string.IsNullOrWhiteSpace(text),
            _ => false
        };
    }

    public static string OperationKey(MessengerCommand command) => command.Type == Create
        ? $"create:{command.ActorId}:{command.IdempotencyKey}"
        : $"send:{command.ActorId}:{command.ConversationId}:{command.ClientMessageId}";

    public static string Fingerprint(MessengerCommand command)
    {
        var payload = command.Type == Create ? string.Join(',', command.MemberIds!) : command.Text!;
        return Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(payload)));
    }

    private static bool IsId(string? value) =>
        Guid.TryParseExact(value, "D", out var id) && id != Guid.Empty && id.ToString("D") == value;
}
