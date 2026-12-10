namespace Sso.Application;

public sealed class DatabaseUnavailableException(Exception cause) : Exception("Database unavailable.", cause);
