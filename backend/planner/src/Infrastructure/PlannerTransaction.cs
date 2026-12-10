using Microsoft.EntityFrameworkCore;

namespace PersonalPlanner;

public sealed class PlannerTransaction(PlannerDb db) : IPlannerTransaction
{
    public async Task<T> WriteAsync<T>(Func<Task<T>> action, CancellationToken ct)
    {
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        // All calendar writers and reminder processing acquire this row before reading mutable state.
        await db.Gates.Where(g => g.Id == 1).ExecuteUpdateAsync(set => set.SetProperty(g => g.Counter, g => g.Counter + 1), ct);
        var result = await action();
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return result;
    }
}
