using System.Net.Sockets;
using Npgsql;

namespace Sso.Infrastructure;

internal static class DatabaseErrors
{
    internal static bool IsUnavailable(Exception error) =>
        error.GetBaseException() is NpgsqlException or SocketException or TimeoutException;
}
