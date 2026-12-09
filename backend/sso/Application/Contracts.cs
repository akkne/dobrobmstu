using Sso.Domain;

namespace Sso.Application;

public interface IAccounts
{
    Task<Account?> FindByEmailAsync(string email, CancellationToken ct);
    Task<Account?> FindByIdAsync(Guid id, CancellationToken ct);
    Task<List<Account>> ListAsync(Guid? after, int limit, CancellationToken ct);
    Task<Session?> FindSessionAsync(string hash, bool refresh, CancellationToken ct);
    Task<EmailAction?> FindActionAsync(string hash, MailPurpose purpose, CancellationToken ct);
    Task ClearActionsAsync(Guid id, MailPurpose purpose, CancellationToken ct);
    Task ClearSessionsAsync(Guid id, CancellationToken ct);
    void Add(Account account);
    void Add(Session session);
    void Add(EmailAction action);
    void Remove(Account account);
    void Remove(Session session);
}

public interface IPaymentMail
{
    void Enqueue(EmailAction action, string email, string token);
}

public interface IPasswords
{
    string Hash(string password);
    bool Matches(string? storedHash, string password);
}

public sealed record MailSettings(bool Enabled);
public sealed record Profile(Guid Id, string Email, string DisplayName, Role Role, bool EmailVerified, bool Disabled)
{
    public static Profile From(Account account) =>
        new(account.Id, account.Email, account.DisplayName, account.Role, account.EmailVerified, account.Disabled);
}
public sealed record TokenPair(Profile User, string AccessToken, string RefreshToken, DateTimeOffset AccessExpiresAt, DateTimeOffset RefreshExpiresAt);
public sealed record UserPage(List<Profile> Items, Guid? NextCursor);
