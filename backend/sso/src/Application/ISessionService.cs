using Sso.Domain;

namespace Sso.Application;

public interface ISessionService
{
    Task<TokenPair> LoginAsync(string? login, string? password, CancellationToken ct);
    Task<TokenPair> RefreshAsync(string? token, CancellationToken ct);
    Task<(Account Account, Session Session)> AuthenticateAsync(string? token, bool refresh, CancellationToken ct);
    void Logout(Session session);
    Task LogoutAllAsync(Account account, CancellationToken ct);
}
