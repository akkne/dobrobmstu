using Sso.Domain;

namespace Sso.Application;

public sealed class AccountService(IAccounts store, IPasswords passwords, IAccountRecovery recovery) : IAccountService
{
    public Profile Register(string? address, string? name, string? password, Role role, string? leadGroupId = null)
    {
        var account = new Account
        {
            Email = Rules.Email(address),
            DisplayName = Rules.DisplayName(name),
            PasswordHash = passwords.Hash(Rules.NewPassword(password)),
            Role = role,
            LeadGroupId = Rules.LeadGroup(role, leadGroupId)
        };
        store.Add(account);
        recovery.IssueVerification(account);
        return Profile.From(account);
    }

    public Profile Rename(Account account, string? name)
    {
        account.DisplayName = Rules.DisplayName(name);
        return Profile.From(account);
    }

    public void Delete(Account account, string? password)
    {
        passwords.RequireMatch(account.PasswordHash, password);
        store.Remove(account);
    }

    public async Task<UserPage> ListUsersAsync(Guid? cursor, int limit, CancellationToken ct)
    {
        if (limit is < 1 or > AccountLimits.MaximumPageSize) throw new AccountError(Failure.InvalidInput);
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

    public async Task<Profile> SetAccessAsync(Account admin, Guid id, Role? role, bool? disabled, CancellationToken ct, string? leadGroupId = null)
    {
        if (id == admin.Id) throw new AccountError(Failure.Forbidden);
        if (role is null && disabled is null && leadGroupId is null) throw new AccountError(Failure.InvalidInput);
        var target = await GetUserAsync(id, ct);
        target.Role = role ?? target.Role;
        target.LeadGroupId = Rules.LeadGroup(target.Role, leadGroupId ?? (target.Role == Role.Lead ? target.LeadGroupId : null));
        target.Disabled = disabled ?? target.Disabled;
        await store.ClearSessionsAsync(id, ct);
        await store.ClearActionsAsync(id, MailPurpose.ResetPassword, ct);
        await store.ClearActionsAsync(id, MailPurpose.VerifyEmail, ct);
        return Profile.From(target);
    }
}
