using Microsoft.EntityFrameworkCore;
using Sso.Application;

namespace Sso.Infrastructure;

internal sealed class DatabaseReadinessCheck(IdentityDatabase db) : IReadinessCheck
{
    public async Task CheckAsync(CancellationToken ct)
    {
        try
        {
            await db.Accounts.Select(account => account.Id).Take(1).ToListAsync(ct);
        }
        catch (Exception ex) when (DatabaseErrors.IsUnavailable(ex))
        {
            throw new DatabaseUnavailableException(ex);
        }
    }
}
