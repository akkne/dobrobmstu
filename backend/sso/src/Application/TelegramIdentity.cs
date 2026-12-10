using Sso.Domain;

namespace Sso.Application;

internal sealed record TelegramIdentity(Guid Id, Role Role, long ChatId, Guid LinkId, string Language,
    string? SetupStep, string? ScheduleGroupId, string AccessToken);
