using System.Data;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using Sso.Domain;

namespace Sso.Infrastructure;

public sealed class Transaction(IdentityDatabase db)
{
    public async Task<T> RunAsync<T>(Func<Task<T>> work, CancellationToken ct)
    {
        for (var attempt = 1; ; attempt++)
        {
            await using var tx = await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct);
            try
            {
                var result = await work();
                await db.SaveChangesAsync(ct);
                await tx.CommitAsync(ct);
                return result;
            }
            catch (Exception ex) when (ex.GetBaseException() is PostgresException { SqlState: "23505", ConstraintName: "IX_Accounts_Email" })
            {
                throw new AccountError(Failure.DuplicateEmail);
            }
            catch (Exception ex) when (ex is DbUpdateConcurrencyException ||
                ex.GetBaseException() is PostgresException { SqlState: "40001" or "40P01" } ||
                ex.GetBaseException() is PostgresException { SqlState: "23505", ConstraintName: "IX_EmailActions_AccountId_Purpose" })
            {
                if (attempt >= 3) throw new AccountError(Failure.Conflict);
                db.ChangeTracker.Clear();
            }
        }
    }
}
