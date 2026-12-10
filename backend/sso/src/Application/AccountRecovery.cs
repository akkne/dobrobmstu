using Sso.Domain;

namespace Sso.Application;

internal sealed class AccountRecovery(IAccounts store, ITelegramLinks links, IPasswords passwords, IPaymentMail mail,
    ITokens tokens, MailSettings email, TimeProvider clock) : IAccountRecovery
{
    public void IssueVerification(Account account)
    {
        if (email.Enabled)
            IssueVerificationMail(account);
    }

    public async Task ChangePasswordAsync(Account account, string? current, string? replacement, CancellationToken ct)
    {
        passwords.RequireMatch(account.PasswordHash, current);
        await SetPasswordAsync(account, replacement, await links.FindAsync(account.Id, ct), ct);
    }

    public async Task<TelegramChallenge?> IssueTelegramResetAsync(long chatId, CancellationToken ct)
    {
        if (chatId <= 0 || await links.FindByChatAsync(chatId, ct) is not { } link ||
            await store.FindByIdAsync(link.AccountId, ct) is not { Disabled: false } account ||
            (email.Enabled && !account.EmailVerified))
            return null;

        var token = tokens.Issue();
        var expires = clock.GetUtcNow().Add(TokenLifetimes.TelegramPasswordReset);
        link.PasswordResetHash = tokens.Digest(token);
        link.PasswordResetExpiresAt = expires;
        return new(token, expires);
    }

    public async Task ResetPasswordAsync(string? token, string? replacement, CancellationToken ct)
    {
        if (!tokens.IsValid(token) ||
            await links.FindPasswordResetAsync(tokens.Digest(token), ct) is not { ChatId: not null } link ||
            link.PasswordResetExpiresAt is not DateTimeOffset expires || expires <= clock.GetUtcNow() ||
            await store.FindByIdAsync(link.AccountId, ct) is not { Disabled: false } account ||
            (email.Enabled && !account.EmailVerified))
            throw new AccountError(Failure.InvalidToken);

        await SetPasswordAsync(account, replacement, link, ct);
    }

    public async Task RevokePasswordResetAsync(Guid id, CancellationToken ct)
    {
        if (await links.FindAsync(id, ct) is { } link)
            link.ClearPasswordReset();
    }

    private async Task SetPasswordAsync(Account account, string? replacement, TelegramLink? link, CancellationToken ct)
    {
        account.PasswordHash = passwords.Hash(Rules.NewPassword(replacement));
        link?.ClearPasswordReset();
        await store.ClearSessionsAsync(account.Id, ct);
    }

    public async Task RequestVerificationAsync(string? address, CancellationToken ct)
    {
        var normalized = Rules.Email(address);
        if (!email.Enabled) return;
        var account = await store.FindByEmailAsync(normalized, ct);
        if (account is null || account.Disabled || account.EmailVerified)
            return;
        await store.ClearActionsAsync(account.Id, MailPurpose.VerifyEmail, ct);
        IssueVerificationMail(account);
    }

    private void IssueVerificationMail(Account account)
    {
        var token = tokens.Issue();
        var action = new EmailAction
        {
            AccountId = account.Id,
            Purpose = MailPurpose.VerifyEmail,
            TokenHash = tokens.Digest(token),
            ExpiresAt = clock.GetUtcNow().Add(TokenLifetimes.EmailAction)
        };
        store.Add(action);
        mail.Enqueue(action, account.Email, token);
    }

    public async Task ConfirmEmailAsync(string? token, CancellationToken ct)
    {
        if (!email.Enabled) throw new AccountError(Failure.InvalidToken);
        var action = await store.FindActionAsync(tokens.Digest(token), MailPurpose.VerifyEmail, ct);
        if (action is null || action.ExpiresAt <= clock.GetUtcNow())
            throw new AccountError(Failure.InvalidToken);
        var account = await store.FindByIdAsync(action.AccountId, ct);
        if (account is null || account.Disabled) throw new AccountError(Failure.InvalidToken);
        await store.ClearActionsAsync(account.Id, MailPurpose.VerifyEmail, ct);
        account.EmailVerified = true;
    }
}
