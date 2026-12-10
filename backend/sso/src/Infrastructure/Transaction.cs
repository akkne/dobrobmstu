using System.Data;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using Sso.Application;
using Sso.Domain;

namespace Sso.Infrastructure;

public sealed class Transaction(IdentityDatabase db) : ITransaction
{
    private const int MaximumAttempts = 3;

    public async Task<T> RunAsync<T>(Func<Task<T>> work, CancellationToken ct)
    {
        for (var attempt = 1; ; attempt++)
        {
            try
            {
                return await RunOnceAsync(work, ct);
            }
            catch (Exception ex) when (ex.GetBaseException() is PostgresException { SqlState: PostgresErrorCodes.UniqueViolation, ConstraintName: DatabaseIndexes.AccountEmail })
            {
                throw new AccountError(Failure.DuplicateEmail);
            }
            catch (Exception ex) when (ex is DbUpdateConcurrencyException ||
                ex.GetBaseException() is PostgresException { SqlState: PostgresErrorCodes.SerializationFailure or PostgresErrorCodes.DeadlockDetected } ||
                ex.GetBaseException() is PostgresException { SqlState: PostgresErrorCodes.UniqueViolation, ConstraintName: DatabaseIndexes.AccountMailPurpose or DatabaseIndexes.TelegramChat or DatabaseIndexes.TelegramAccount })
            {
                if (attempt >= MaximumAttempts) throw new AccountError(Failure.Conflict);
                db.ChangeTracker.Clear();
            }
            catch (Exception ex) when (DatabaseErrors.IsUnavailable(ex))
            {
                throw new DatabaseUnavailableException(ex);
            }
        }
    }

    private async Task<T> RunOnceAsync<T>(Func<Task<T>> work, CancellationToken ct)
    {
        await using var transaction = await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct);
        var result = await work();
        await db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);
        return result;
    }
}
