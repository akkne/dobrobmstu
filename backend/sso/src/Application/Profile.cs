using Sso.Domain;

namespace Sso.Application;

public sealed record Profile(Guid Id, string Email, string DisplayName, Role Role, bool EmailVerified, bool Disabled)
{
    public static Profile From(Account account) =>
        new(account.Id, account.Email, account.DisplayName, account.Role, account.EmailVerified, account.Disabled);
}
