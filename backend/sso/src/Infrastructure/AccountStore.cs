using Microsoft.EntityFrameworkCore;
using Sso.Application;
using Sso.Domain;

namespace Sso.Infrastructure;

public sealed class AccountStore(IdentityDatabase db) : IAccounts
{
    public Task<Account?> FindByEmailAsync(string email, CancellationToken ct) =>
        db.Accounts.SingleOrDefaultAsync(a => a.Email == email, ct);

    public Task<Account?> FindByIdAsync(Guid id, CancellationToken ct) =>
        db.Accounts.SingleOrDefaultAsync(a => a.Id == id, ct);

    public Task<List<Account>> ListAsync(Guid? after, int limit, CancellationToken ct) =>
        db.Accounts.Where(a => after == null || a.Id.CompareTo(after.Value) > 0)
            .OrderBy(a => a.Id).Take(limit).ToListAsync(ct);

    public Task<List<Account>> SearchDirectoryAsync(string? query, Role? role, int limit, CancellationToken ct)
    {
        var accounts = db.Accounts.AsNoTracking().Where(a => !a.Disabled);
        if (role is not null)
            accounts = accounts.Where(a => a.Role == role.Value);
        if (!string.IsNullOrWhiteSpace(query))
        {
            var escaped = query
                .Replace(@"\", @"\\", StringComparison.Ordinal)
                .Replace("%", @"\%", StringComparison.Ordinal)
                .Replace("_", @"\_", StringComparison.Ordinal);
            var pattern = $"%{escaped}%";
            accounts = accounts.Where(a =>
                EF.Functions.ILike(a.DisplayName, pattern, @"\") ||
                (a.StudentFullName != null && EF.Functions.ILike(a.StudentFullName, pattern, @"\")) ||
                (a.StudentGroupName != null && EF.Functions.ILike(a.StudentGroupName, pattern, @"\")) ||
                (a.LeadGroupId != null && EF.Functions.ILike(a.LeadGroupId, pattern, @"\")));
        }
        return accounts
            .OrderBy(a => a.StudentFullName ?? a.DisplayName)
            .ThenBy(a => a.Id)
            .Take(limit)
            .ToListAsync(ct);
    }

    public Task<Session?> FindSessionAsync(string hash, bool refresh, CancellationToken ct) =>
        db.Sessions.SingleOrDefaultAsync(s => refresh ? s.RefreshHash == hash : s.AccessHash == hash, ct);

    public Task<EmailAction?> FindActionAsync(string hash, MailPurpose purpose, CancellationToken ct) =>
        db.EmailActions.SingleOrDefaultAsync(a => a.TokenHash == hash && a.Purpose == purpose, ct);

    public Task ClearActionsAsync(Guid id, MailPurpose purpose, CancellationToken ct) =>
        db.EmailActions.Where(a => a.AccountId == id && a.Purpose == purpose).ExecuteDeleteAsync(ct);

    public Task ClearSessionsAsync(Guid id, CancellationToken ct) =>
        db.Sessions.Where(s => s.AccountId == id).ExecuteDeleteAsync(ct);

    public void Add(Account account) => db.Accounts.Add(account);
    public void Add(Session session) => db.Sessions.Add(session);
    public void Add(EmailAction action) => db.EmailActions.Add(action);
    public void Remove(Account account) => db.Accounts.Remove(account);
    public void Remove(Session session) => db.Sessions.Remove(session);
}
