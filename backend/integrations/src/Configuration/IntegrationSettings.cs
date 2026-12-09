using Npgsql;

namespace Integrations.Configuration;

public sealed class IntegrationSettings
{
    public string RunMode { get; init; } = "all";
    public int ConnectionLimit { get; init; } = 5;
    public int CalendarLimit { get; init; } = 15;

    public static bool IsValid(IntegrationSettings settings) =>
        settings.RunMode is "all" or "api" or "worker"
        && settings.ConnectionLimit is >= 1 and <= 100
        && settings.CalendarLimit is >= 1 and <= 100;

    public static string GetConnectionString(Func<string, string?> read)
    {
        if (read("ConnectionStrings__Integrations") is { Length: > 0 } connectionString)
        {
            return connectionString;
        }

        string Required(string name) =>
            read(name) is { Length: > 0 } value ? value : throw new InvalidOperationException($"Set {name}.");

        var portValue = read("INTEGRATIONS_DB_PORT") ?? "5432";
        if (!int.TryParse(portValue, out var port) || port is < 1 or > 65535)
        {
            throw new InvalidOperationException("Set INTEGRATIONS_DB_PORT to a valid port.");
        }

        return new NpgsqlConnectionStringBuilder
        {
            Host = Required("INTEGRATIONS_DB_HOST"),
            Port = port,
            Database = Required("INTEGRATIONS_DB_NAME"),
            Username = Required("INTEGRATIONS_DB_USER"),
            Password = Required("INTEGRATIONS_DB_PASSWORD")
        }.ConnectionString;
    }
}
