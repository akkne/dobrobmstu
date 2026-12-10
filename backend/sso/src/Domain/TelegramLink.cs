namespace Sso.Domain;

public sealed class TelegramLink
{
    public Guid AccountId { get; init; }
    public long? ChatId { get; set; }
    public string Language { get; set; } = "ru";
    public string? SetupStep { get; set; }
    public string? ScheduleGroupId { get; set; }
    public Guid LinkId { get; set; }
    public string? ChallengeHash { get; set; }
    public DateTimeOffset? ChallengeExpiresAt { get; set; }
    public string? PasswordResetHash { get; set; }
    public DateTimeOffset? PasswordResetExpiresAt { get; set; }

    internal void ClearPasswordReset()
    {
        PasswordResetHash = null;
        PasswordResetExpiresAt = null;
    }
}
