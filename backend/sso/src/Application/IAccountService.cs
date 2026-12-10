using Sso.Domain;

namespace Sso.Application;

public interface IAccountService
{
    Profile Register(string? address, string? name, string? password, Role role, string? leadGroupId = null);
    Task<Profile> RegisterStudentAsync(string? address, string? name, string? password, StudentProfileDraft? draft, CancellationToken ct);
    Task<StudentProfile> UpdateStudentProfileAsync(Account account, StudentProfileDraft draft, CancellationToken ct);
    Profile Rename(Account account, string? name);
    void Delete(Account account, string? password);
    Task<UserPage> ListUsersAsync(Guid? cursor, int limit, CancellationToken ct);
    Task<DirectoryPage> SearchDirectoryAsync(string? query, Role? role, int limit, CancellationToken ct);
    Task<DirectoryEntry> GetDirectoryEntryAsync(Guid id, CancellationToken ct);
    Task<Account> GetUserAsync(Guid id, CancellationToken ct);
    Task DeleteUserAsync(Account admin, Guid id, CancellationToken ct);
    Task<Profile> SetAccessAsync(Account admin, Guid id, Role? role, bool? disabled, CancellationToken ct, string? leadGroupId = null);
}
