using Sso.Domain;

namespace Sso.Application;

public interface IAccountRecovery
{
    void IssueVerification(Account account);
    Task ChangePasswordAsync(Account account, string? current, string? replacement, CancellationToken ct);
    Task RequestVerificationAsync(string? address, CancellationToken ct);
    Task ConfirmEmailAsync(string? token, CancellationToken ct);
    Task<TelegramChallenge?> IssueTelegramResetAsync(long chatId, CancellationToken ct);
    Task ResetPasswordAsync(string? token, string? replacement, CancellationToken ct);
    Task RevokePasswordResetAsync(Guid id, CancellationToken ct);
}
