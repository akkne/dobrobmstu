using Sso.Domain;

namespace Sso.Application;

public interface IAccounts
{
    Task<Account?> FindByEmailAsync(string email, CancellationToken ct);
    Task<Account?> FindByIdAsync(Guid id, CancellationToken ct);
    Task<List<Account>> ListAsync(Guid? after, int limit, CancellationToken ct);
    Task<List<DirectoryEntry>> FindDirectoryEntriesAsync(Guid callerId, IReadOnlyList<string> terms, Guid[] ids, Role? role, int limit, CancellationToken ct);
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
