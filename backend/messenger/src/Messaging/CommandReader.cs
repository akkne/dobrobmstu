using System.Text.Json;
using Messenger.Domain;

namespace Messenger.Messaging;

internal static class CommandReader
{
    internal static MessengerCommand? Read(byte[]? value)
    {
        if (value is null) return null;
        try
        {
            using var document = JsonDocument.Parse(value);
            var body = document.RootElement;
            if (body.ValueKind != JsonValueKind.Object) return null;
            MessengerCommand? command;
            try
            {
                command = body.Deserialize<MessengerCommand>(JsonSerializerOptions.Web);
            }
            catch (JsonException)
            {
                // A malformed payload with an identifiable initiator still needs a durable rejection.
                command = new MessengerCommand(StringField(body, "commandId"), "", StringField(body, "actorId"),
                    null, null, null, null, null);
            }
            return command is not null && CommandRules.IsValidEnvelope(command) ? command : null;
        }
        catch (JsonException)
        {
            return null;
        }
    }

    private static string StringField(JsonElement body, string name) =>
        body.TryGetProperty(name, out var field) && field.ValueKind == JsonValueKind.String ? field.GetString()! : "";
}
