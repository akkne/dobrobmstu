using Sso.Domain;

namespace Sso.Application;

public interface IAccountRecovery
{
    void IssueVerification(Account account);
    Task ChangePasswordAsync(Account account, string? current, string? replacement, CancellationToken ct);
    Task RequestMailAsync(string? address, MailPurpose purpose, CancellationToken ct);
    Task CompleteMailAsync(string? token, MailPurpose purpose, string? password, CancellationToken ct);
}
