namespace Sso.Application;

public sealed record TokenPair(Profile User, string AccessToken, string RefreshToken, DateTimeOffset AccessExpiresAt, DateTimeOffset RefreshExpiresAt);
