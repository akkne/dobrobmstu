namespace Messenger.Domain;

public sealed record CommandResult(string CommandId, string Status, string? ResourceId, string? Code);
