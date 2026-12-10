namespace Notifications.Push;

internal sealed record PushDeviceInput(string? Token, string? Platform, string? Language, bool Sound)
{
    internal const int MaximumTokenLength = 256;

    public bool IsValid() =>
        Token is { Length: > 16 and <= MaximumTokenLength } &&
        (Token.StartsWith("ExpoPushToken[", StringComparison.Ordinal) ||
            Token.StartsWith("ExponentPushToken[", StringComparison.Ordinal)) &&
        Token.EndsWith(']') &&
        Token[(Token.IndexOf('[') + 1)..^1].All(c => char.IsAsciiLetterOrDigit(c) || c is '_' or '-') &&
        Platform is "ios" or "android" && Language is "ru" or "en";
}
