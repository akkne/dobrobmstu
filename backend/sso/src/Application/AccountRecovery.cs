using Sso.Domain;

namespace Sso.Application;

public sealed class AccountRecovery(IAccounts store, IPasswords passwords, IPaymentMail mail, ITokens tokens, MailSettings email, TimeProvider clock) : IAccountRecovery
{
    public void IssueVerification(Account account)
    {
        if (email.Enabled)
            IssueMail(account, MailPurpose.VerifyEmail);
    }

    public async Task ChangePasswordAsync(Account account, string? current, string? replacement, CancellationToken ct)
    {
        passwords.RequireMatch(account.PasswordHash, current);
        await SetPasswordAsync(account, replacement, ct);
    }

    private async Task SetPasswordAsync(Account account, string? replacement, CancellationToken ct)
    {
        account.PasswordHash = passwords.Hash(Rules.NewPassword(replacement));
        await store.ClearSessionsAsync(account.Id, ct);
        await store.ClearActionsAsync(account.Id, MailPurpose.ResetPassword, ct);
    }

    public async Task RequestMailAsync(string? address, MailPurpose purpose, CancellationToken ct)
    {
        var normalized = Rules.Email(address);
        if (!email.Enabled) return;
        var account = await store.FindByEmailAsync(normalized, ct);
        if (account is null || account.Disabled || (purpose == MailPurpose.VerifyEmail && account.EmailVerified))
            return;
        await store.ClearActionsAsync(account.Id, purpose, ct);
        IssueMail(account, purpose);
    }

    private void IssueMail(Account account, MailPurpose purpose)
    {
        var token = tokens.Issue();
        var action = new EmailAction
        {
            AccountId = account.Id,
            Purpose = purpose,
            TokenHash = tokens.Digest(token),
            ExpiresAt = clock.GetUtcNow().Add(TokenLifetimes.EmailAction)
        };
        store.Add(action);
        mail.Enqueue(action, account.Email, token);
    }

    public async Task CompleteMailAsync(string? token, MailPurpose purpose, string? password, CancellationToken ct)
    {
        if (!email.Enabled) throw new AccountError(Failure.InvalidToken);
        var action = await store.FindActionAsync(tokens.Digest(token), purpose, ct);
        if (action is null || action.ExpiresAt <= clock.GetUtcNow())
            throw new AccountError(Failure.InvalidToken);
        var account = await store.FindByIdAsync(action.AccountId, ct);
        if (account is null || account.Disabled) throw new AccountError(Failure.InvalidToken);
        if (purpose == MailPurpose.ResetPassword)
            await SetPasswordAsync(account, password, ct);
        else
            await store.ClearActionsAsync(account.Id, MailPurpose.VerifyEmail, ct);
        account.EmailVerified = true;
    }
}
