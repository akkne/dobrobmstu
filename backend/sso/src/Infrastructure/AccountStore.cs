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

    public Task<List<DirectoryEntry>> FindDirectoryEntriesAsync(Guid callerId, IReadOnlyList<string> terms,
        Guid[] ids, Role? role, int limit, CancellationToken ct)
    {
        var accounts = db.Accounts.AsNoTracking().Where(a => !a.Disabled && a.Id != callerId);
        if (ids.Length != 0) accounts = accounts.Where(a => ids.Contains(a.Id));
        if (role is not null) accounts = accounts.Where(a => a.Role == role);
        var entries = accounts.Select(a => new
        {
            a.Id,
            FullName = a.Role == Role.Student || a.Role == Role.Lead ? a.StudentFullName ?? a.DisplayName : a.DisplayName,
            a.Role,
            GroupName = a.Role == Role.Student ? a.StudentGroupName : a.Role == Role.Lead ? a.StudentGroupName ?? a.LeadGroupId : null,
            GroupId = a.Role == Role.Student || a.Role == Role.Lead ? a.StudentGroupId : null,
            LeadGroupId = a.Role == Role.Lead ? a.LeadGroupId : null,
            StudyMode = a.Role == Role.Student || a.Role == Role.Lead ? a.StudyMode : null
        });
        foreach (var term in terms)
        {
            var escaped = term.Replace("\\", "\\\\").Replace("%", "\\%").Replace("_", "\\_");
            var pattern = $"%{escaped}%";
            entries = entries.Where(a => EF.Functions.ILike(a.FullName, pattern, "\\"));
        }
        return entries.OrderBy(a => a.FullName).ThenBy(a => a.Id).Take(limit)
            .Select(a => new DirectoryEntry(a.Id, a.FullName, a.Role, a.GroupName, a.GroupId, a.LeadGroupId, a.StudyMode)).ToListAsync(ct);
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
