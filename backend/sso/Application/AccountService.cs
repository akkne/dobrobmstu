using Sso.Domain;

namespace Sso.Application;

public sealed class AccountService(IAccounts store, IPasswords passwords, IPaymentMail mail, MailSettings email, TimeProvider clock)
{
    public Profile Register(string? address, string? name, string? password, Role role)
    {
        var account = new Account
        {
            Email = Rules.Email(address),
            DisplayName = Rules.DisplayName(name),
            PasswordHash = passwords.Hash(Rules.NewPassword(password)),
            Role = role
        };
        store.Add(account);
        if (email.Enabled)
            IssueMail(account, MailPurpose.VerifyEmail);
        return Profile.From(account);
    }

    public async Task<TokenPair> LoginAsync(string? login, string? password, CancellationToken ct)
    {
        if (password is not { Length: > 0 and <= 128 })
            throw new AccountError(Failure.InvalidInput);
        var account = await store.FindByEmailAsync(Rules.Email(login), ct);
        if (!passwords.Matches(account?.PasswordHash, password) || account is null || account.Disabled)
            throw new AccountError(Failure.InvalidCredentials);
        if (email.Enabled && !account.EmailVerified)
            throw new AccountError(Failure.EmailUnconfirmed);

        var session = new Session
        {
            AccountId = account.Id,
            AccessHash = "",
            RefreshHash = "",
            RefreshUntil = clock.GetUtcNow().AddDays(30)
        };
        store.Add(session);
        return Rotate(account, session);
    }

    public async Task<TokenPair> RefreshAsync(string? token, CancellationToken ct)
    {
        var (account, session) = await AuthenticateAsync(token, true, ct);
        return Rotate(account, session);
    }

    private TokenPair Rotate(Account account, Session session)
    {
        var access = Rules.IssueToken();
        var refresh = Rules.IssueToken();
        session.AccessHash = Rules.Digest(access);
        session.RefreshHash = Rules.Digest(refresh);
        var accessUntil = clock.GetUtcNow().AddMinutes(15);
        session.AccessUntil = accessUntil < session.RefreshUntil ? accessUntil : session.RefreshUntil;
        return new(Profile.From(account), access, refresh, session.AccessUntil, session.RefreshUntil);
    }

    public async Task<(Account Account, Session Session)> AuthenticateAsync(string? token, bool refresh, CancellationToken ct)
    {
        if (token is not { Length: 64 } || !token.All(char.IsAsciiHexDigit))
            throw new AccountError(Failure.Unauthorized);
        var session = await store.FindSessionAsync(Rules.Digest(token), refresh, ct);
        if (session is null || (refresh ? session.RefreshUntil : session.AccessUntil) <= clock.GetUtcNow())
            throw new AccountError(Failure.Unauthorized);
        var account = await store.FindByIdAsync(session.AccountId, ct);
        if (account is null || account.Disabled || (email.Enabled && !account.EmailVerified))
            throw new AccountError(Failure.Unauthorized);
        return (account, session);
    }

    public static Profile Rename(Account account, string? name)
    {
        account.DisplayName = Rules.DisplayName(name);
        return Profile.From(account);
    }

    public void Logout(Session session) => store.Remove(session);
    public Task LogoutAllAsync(Account account, CancellationToken ct) => store.ClearSessionsAsync(account.Id, ct);

    private void CheckPassword(Account account, string? password)
    {
        if (password is not { Length: > 0 and <= 128 } || !passwords.Matches(account.PasswordHash, password))
            throw new AccountError(Failure.InvalidCredentials);
    }

    public void Delete(Account account, string? password)
    {
        CheckPassword(account, password);
        store.Remove(account);
    }

    public async Task ChangePasswordAsync(Account account, string? current, string? replacement, CancellationToken ct)
    {
        CheckPassword(account, current);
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
        var token = Rules.IssueToken();
        var action = new EmailAction
        {
            AccountId = account.Id,
            Purpose = purpose,
            TokenHash = Rules.Digest(token),
            ExpiresAt = clock.GetUtcNow().AddMinutes(30)
        };
        store.Add(action);
        mail.Enqueue(action, account.Email, token);
    }

    public async Task CompleteMailAsync(string? token, MailPurpose purpose, string? password, CancellationToken ct)
    {
        if (!email.Enabled) throw new AccountError(Failure.InvalidToken);
        var action = await store.FindActionAsync(Rules.Digest(token), purpose, ct);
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

    public async Task<UserPage> ListUsersAsync(Guid? cursor, int limit, CancellationToken ct)
    {
        if (limit is < 1 or > 100) throw new AccountError(Failure.InvalidInput);
        var accounts = await store.ListAsync(cursor, limit + 1, ct);
        var items = accounts.Take(limit).Select(Profile.From).ToList();
        return new(items, accounts.Count > limit ? items[^1].Id : null);
    }

    public async Task<Account> GetUserAsync(Guid id, CancellationToken ct) =>
        await store.FindByIdAsync(id, ct) ?? throw new AccountError(Failure.NotFound);

    public async Task DeleteUserAsync(Account admin, Guid id, CancellationToken ct)
    {
        if (id == admin.Id) throw new AccountError(Failure.Forbidden);
        store.Remove(await GetUserAsync(id, ct));
    }

    public async Task<Profile> SetAccessAsync(Account admin, Guid id, Role? role, bool? disabled, CancellationToken ct)
    {
        if (id == admin.Id) throw new AccountError(Failure.Forbidden);
        if (role is null && disabled is null) throw new AccountError(Failure.InvalidInput);
        var target = await GetUserAsync(id, ct);
        target.Role = role ?? target.Role;
        target.Disabled = disabled ?? target.Disabled;
        await store.ClearSessionsAsync(id, ct);
        await store.ClearActionsAsync(id, MailPurpose.ResetPassword, ct);
        await store.ClearActionsAsync(id, MailPurpose.VerifyEmail, ct);
        return Profile.From(target);
    }
}
