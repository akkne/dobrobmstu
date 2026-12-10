using Sso.Domain;

namespace Sso.Application;

internal sealed record TelegramIdentity(Guid Id, Role Role, long ChatId, string Language, string AccessToken);
