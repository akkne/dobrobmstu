using Sso.Domain;

namespace Sso.Application;

public interface IAccountService
{
    Profile Register(string? address, string? name, string? password, Role role, string? leadGroupId = null);
    Profile Rename(Account account, string? name);
    void Delete(Account account, string? password);
    Task<UserPage> ListUsersAsync(Guid? cursor, int limit, CancellationToken ct);
    Task<Account> GetUserAsync(Guid id, CancellationToken ct);
    Task DeleteUserAsync(Account admin, Guid id, CancellationToken ct);
    Task<Profile> SetAccessAsync(Account admin, Guid id, Role? role, bool? disabled, CancellationToken ct, string? leadGroupId = null);
}
