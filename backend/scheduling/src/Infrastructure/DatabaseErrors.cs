using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace Scheduling.Infrastructure;

internal static class DatabaseErrors
{
    internal static bool IsUnavailable(Exception error) => error is NpgsqlException or TimeoutException or DbUpdateException ||
        error is InvalidOperationException { InnerException: NpgsqlException or TimeoutException };
}
