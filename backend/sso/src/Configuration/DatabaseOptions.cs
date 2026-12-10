using Npgsql;

namespace Sso.Configuration;

internal sealed class DatabaseOptions
{
    internal const string ConnectionName = "Sso";
    internal string? ConnectionString { get; set; }

    [ConfigurationKeyName("SSO_DB_HOST")]
    public string? Host { get; set; }

    [ConfigurationKeyName("SSO_DB_PORT")]
    public int Port { get; set; }

    [ConfigurationKeyName("SSO_DB_NAME")]
    public string? Database { get; set; }

    [ConfigurationKeyName("SSO_DB_USER")]
    public string? Username { get; set; }

    [ConfigurationKeyName("SSO_DB_PASSWORD")]
    public string? Password { get; set; }

    internal bool IsValid()
    {
        if (ConnectionString is null)
            return !string.IsNullOrWhiteSpace(Host) && Port is >= 1 and <= 65535
                && !string.IsNullOrWhiteSpace(Database) && !string.IsNullOrWhiteSpace(Username)
                && !string.IsNullOrEmpty(Password);

        try
        {
            var connection = new NpgsqlConnectionStringBuilder(ConnectionString);
            return !string.IsNullOrWhiteSpace(connection.Host) && connection.Port is >= 1 and <= 65535;
        }
        catch (ArgumentException)
        {
            return false;
        }
    }

    internal string GetConnectionString() => ConnectionString ?? new NpgsqlConnectionStringBuilder
    {
        Host = Host,
        Port = Port,
        Database = Database,
        Username = Username,
        Password = Password
    }.ConnectionString;
}
