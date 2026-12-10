using Sso.Domain;

namespace Sso.Application;

public sealed class AccountService(IAccounts store, IPasswords passwords, IAccountRecovery recovery, IStudyGroupCatalog groups) : IAccountService
{
    public Profile Register(string? address, string? name, string? password, Role role, string? leadGroupId = null)
        => AddAccount(Rules.Email(address), Rules.DisplayName(name), Rules.NewPassword(password), role, Rules.LeadGroup(role, leadGroupId), null);

    public async Task<Profile> RegisterPublicAsync(string? address, string? name, string? password,
        StudentProfileDraft? draft, Role? role, CancellationToken ct)
    {
        if (role == Role.Teacher && draft is null) return Register(address, name, password, Role.Teacher);
        if (role is not (null or Role.Student) || (role == Role.Student && draft is null))
            throw new AccountError(Failure.InvalidInput);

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

    public async Task<IReadOnlyList<DirectoryEntry>> FindDirectoryEntriesAsync(Guid callerId, string? query,
        Guid[] ids, Role? role, int? limit, CancellationToken ct)
    {
        if (limit is < 1 or > 50) throw new AccountError(Failure.InvalidInput);
        if (ids.Length > 0)
        {
            if (query is not null || role is not null || limit is not null ||
                ids.Length > AccountLimits.MaximumPageSize || ids.Contains(Guid.Empty))
                throw new AccountError(Failure.InvalidInput);
            return await store.FindDirectoryEntriesAsync(callerId, [], ids, null, ids.Length, ct);
        }

        if (query is null)
            return await store.FindDirectoryEntriesAsync(callerId, [], [], role, limit ?? 25, ct);

        var name = Rules.RequiredText(query, AccountLimits.DisplayNameLength);
        if (name.Length < 2) throw new AccountError(Failure.InvalidInput);
        var terms = name.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries);
        return await store.FindDirectoryEntriesAsync(callerId, terms, [], role, limit ?? 20, ct);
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
