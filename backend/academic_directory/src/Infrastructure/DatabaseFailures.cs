using Npgsql;

namespace AcademicDirectory.Infrastructure;

public static class DatabaseFailures
{
    public static bool IsUnavailable(Exception exception)
    {
        for (Exception? cause = exception; cause != null; cause = cause.InnerException)
        {
            if (cause is TimeoutException || cause is NpgsqlException { IsTransient: true }) return true;
        }
        return false;
    }
}
