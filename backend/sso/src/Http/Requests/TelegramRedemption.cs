namespace Sso.Http.Requests;

internal sealed record TelegramRedemption(string Token, long ChatId, string Language);
