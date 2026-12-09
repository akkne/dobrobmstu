using System.Data;
using Npgsql;

namespace AcademicDirectory.Http;

public sealed class TransactionFilter : IEndpointFilter
{
    public async ValueTask<object?> InvokeAsync(EndpointFilterInvocationContext context, EndpointFilterDelegate next)
    {
        var http = context.HttpContext;
        var db = http.RequestServices.GetRequiredService<DirectoryDb>();
        var ct = http.RequestAborted;
        var read = HttpMethods.IsGet(http.Request.Method);
        for (var attempt = 1; ; attempt++)
        {
            await using var tx = await db.Database.BeginTransactionAsync(read ? IsolationLevel.RepeatableRead : IsolationLevel.Serializable, ct);
            try
            {
                var response = await next(context);
                await db.SaveChangesAsync(ct);
                await tx.CommitAsync(ct);
                if (http.Items.Remove(typeof(GradeImport), out var value) && value is GradeImport result)
                    ImportMetrics.Committed(result);
                return response;
            }
            catch (Exception ex) when (ex.GetBaseException() is PostgresException { SqlState: "23505" or "40001" or "40P01" })
            {
                if (attempt >= 3) throw DirectoryError.Conflict();
                http.Items.Remove(typeof(GradeImport));
                db.ChangeTracker.Clear();
            }
            catch (DbUpdateException ex) when (ex.GetBaseException() is PostgresException { SqlState: "23503" or "23502" })
            {
                throw DirectoryError.Invalid("reference");
            }
        }
    }
}
