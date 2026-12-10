namespace Sso.Application;

public sealed record TelegramChallenge(string Token, DateTimeOffset ExpiresAt);
