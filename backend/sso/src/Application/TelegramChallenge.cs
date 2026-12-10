namespace Sso.Application;

internal sealed record TelegramChallenge(string Token, DateTimeOffset ExpiresAt);
