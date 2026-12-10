namespace Sso.Http.Requests;

internal sealed record TelegramPreference(long ChatId, Guid LinkId, string Action, string Value);
