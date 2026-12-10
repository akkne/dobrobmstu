using Sso.Domain;

namespace Sso.Application;

public sealed class AccountService(IAccounts store, IPasswords passwords, IAccountRecovery recovery, IStudyGroupCatalog groups) : IAccountService
{
    public Profile Register(string? address, string? name, string? password, Role role, string? leadGroupId = null)
        => AddAccount(Rules.Email(address), Rules.DisplayName(name), Rules.NewPassword(password), role, Rules.LeadGroup(role, leadGroupId), null);

    public async Task<Profile> RegisterStudentAsync(string? address, string? name, string? password,
        StudentProfileDraft? draft, CancellationToken ct)
    {
        var email = Rules.Email(address);
        var displayName = Rules.DisplayName(name ?? draft?.FullName);
        var validatedPassword = Rules.NewPassword(password);
        var studentProfile = draft is null ? null : await ResolveStudentProfileAsync(draft, ct);
        return AddAccount(email, displayName, validatedPassword, Role.Student, null, studentProfile);
    }

    private Profile AddAccount(string email, string displayName, string password, Role role, string? leadGroupId, StudentProfile? studentProfile)
    {
        var account = new Account
        {
            Email = email,
            DisplayName = displayName,
            PasswordHash = passwords.Hash(password),
            Role = role,
            LeadGroupId = leadGroupId
        };
        if (studentProfile is not null) ApplyStudentProfile(account, studentProfile);
        store.Add(account);
        recovery.IssueVerification(account);
        return Profile.From(account);
    }

    public async Task<StudentProfile> UpdateStudentProfileAsync(Account account, StudentProfileDraft draft, CancellationToken ct)
    {
        if (account.Role is not (Role.Student or Role.Lead)) throw new AccountError(Failure.Forbidden);
        var profile = await ResolveStudentProfileAsync(draft, ct);
        ApplyStudentProfile(account, profile);
        return profile;
    }

    private async Task<StudentProfile> ResolveStudentProfileAsync(StudentProfileDraft draft, CancellationToken ct)
    {
        var fullName = Rules.DisplayName(draft.FullName);
        var group = Rules.RequiredText(draft.Group, AccountLimits.GroupIdLength);
        var studentIdNumber = Rules.RequiredText(draft.StudentIdNumber, AccountLimits.StudentIdNumberLength);
        var studyMode = Rules.StudyMode(draft.StudyMode);
        var match = await groups.ResolveAsync(group, ct) ?? throw new AccountError(Failure.StudyGroupNotFound);
        return new(fullName, match.Id, match.Name, studentIdNumber, studyMode);
    }

    private static void ApplyStudentProfile(Account account, StudentProfile profile)
    {
        account.StudentFullName = profile.FullName;
        account.StudentGroupId = profile.GroupId;
        account.StudentGroupName = profile.GroupName;
        account.StudentIdNumber = profile.StudentIdNumber;
        account.StudyMode = profile.StudyMode;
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

    public async Task<DirectoryPage> SearchDirectoryAsync(string? query, Role? role, int limit, CancellationToken ct)
    {
        if (limit is < 1 or > 50) throw new AccountError(Failure.InvalidInput);
        var trimmed = query?.Trim();
        if (trimmed is { Length: > 100 } || (trimmed != null && trimmed.Any(char.IsControl)))
            throw new AccountError(Failure.InvalidInput);
        var accounts = await store.SearchDirectoryAsync(string.IsNullOrEmpty(trimmed) ? null : trimmed, role, limit, ct);
        return new(accounts.Select(DirectoryEntry.From).ToList());
    }

    public async Task<DirectoryEntry> GetDirectoryEntryAsync(Guid id, CancellationToken ct)
    {
        var account = await store.FindByIdAsync(id, ct);
        if (account is null || account.Disabled) throw new AccountError(Failure.NotFound);
        return DirectoryEntry.From(account);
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
        await recovery.RevokePasswordResetAsync(id, ct);
        await store.ClearActionsAsync(id, MailPurpose.VerifyEmail, ct);
        return Profile.From(target);
    }
}
