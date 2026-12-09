using Sso.Domain;

namespace Sso.Application;

public sealed class SessionService(IAccounts store, IPasswords passwords, ITokens tokens, MailSettings email, TimeProvider clock) : ISessionService
{
    public async Task<TokenPair> LoginAsync(string? login, string? password, CancellationToken ct)
    {
        if (password is not { Length: > 0 and <= AccountLimits.MaximumPasswordLength })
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
            RefreshUntil = clock.GetUtcNow().Add(TokenLifetimes.Session)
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
        var access = tokens.Issue();
        var refresh = tokens.Issue();
        session.AccessHash = tokens.Digest(access);
        session.RefreshHash = tokens.Digest(refresh);
        var accessUntil = clock.GetUtcNow().Add(TokenLifetimes.Access);
        session.AccessUntil = accessUntil < session.RefreshUntil ? accessUntil : session.RefreshUntil;
        return new(Profile.From(account), access, refresh, session.AccessUntil, session.RefreshUntil);
    }

    public async Task<(Account Account, Session Session)> AuthenticateAsync(string? token, bool refresh, CancellationToken ct)
    {
        if (!tokens.IsValid(token))
            throw new AccountError(Failure.Unauthorized);
        var session = await store.FindSessionAsync(tokens.Digest(token), refresh, ct);
        if (session is null || (refresh ? session.RefreshUntil : session.AccessUntil) <= clock.GetUtcNow())
            throw new AccountError(Failure.Unauthorized);
        var account = await store.FindByIdAsync(session.AccountId, ct);
        if (account is null || account.Disabled || (email.Enabled && !account.EmailVerified))
            throw new AccountError(Failure.Unauthorized);
        return (account, session);
    }

    public void Logout(Session session) => store.Remove(session);
    public Task LogoutAllAsync(Account account, CancellationToken ct) => store.ClearSessionsAsync(account.Id, ct);
}
